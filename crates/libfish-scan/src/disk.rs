// crates/libfish-scan/src/disk.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Media folders on disk: listing them, finding videos, and telling gone from unreachable.

//! What's in the media folders: entries, video files (without samples and extras), and whether a
//! file is really gone. Network shares (NFS/SMB) hiccup, so "can't tell" never counts as gone.

use crate::parser;
use crate::quality::{self, Quality};
use anyhow::Context;
use std::path::{Path, PathBuf};

pub const VIDEO_EXT: &[&str] = &["mkv", "mp4", "avi", "m4v", "ts", "m2ts", "wmv", "mov", "webm", "mpg", "mpeg", "flv"];
/// Smaller than this, a video named "sample" or "trailer" is one.
pub const SAMPLE_MAX: u64 = 300 * 1024 * 1024;

/// Does this path have a video file extension? Hidden files never count: macOS writes "._name.mp4"
/// metadata files next to videos on network shares, and partial copies are hidden too.
pub fn is_video(p: &Path) -> bool {
    !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.'))
        && p.extension().and_then(|e| e.to_str()).is_some_and(|e| VIDEO_EXT.contains(&e.to_ascii_lowercase().as_str()))
}

#[derive(Debug, Clone)]
pub struct DirEntry {
    pub name: String,
    pub path: PathBuf,
    pub is_dir: bool,
}

#[derive(Debug, Clone)]
pub struct Video {
    pub path: PathBuf,
    pub size: u64,
}

/// Hidden files, a NAS's own folders, and lost+found.
pub fn skip_name(name: &str) -> bool {
    name.starts_with('.') || name.starts_with('@') || name.starts_with("#recycle") || name.eq_ignore_ascii_case("lost+found")
}

/// Plex's folders for a title's extras ("Featurettes/Bourne Orientation.mkv"): never the title itself.
const EXTRAS_DIRS: &[&str] =
    &["behind the scenes", "deleted scenes", "featurettes", "interviews", "scenes", "shorts", "trailers", "other", "extras", "bonus", "bonus features"];
/// Plex's name endings for extras next to the video ("Alien-featurette.mkv").
const EXTRAS_SUFFIXES: &[&str] = &["-behindthescenes", "-deleted", "-featurette", "-interview", "-scene", "-short", "-trailer", "-other"];

pub fn is_extras_dir(name: &str) -> bool {
    EXTRAS_DIRS.contains(&name.to_lowercase().as_str())
}

/// Is this video an extra: in an extras folder below `title_dir`, or named like one.
pub fn is_extra(title_dir: &str, video: &str) -> bool {
    let rel = video.strip_prefix(title_dir).unwrap_or(video);
    let p = Path::new(rel);
    let in_dir = p.parent().is_some_and(|d| d.components().any(|c| is_extras_dir(&c.as_os_str().to_string_lossy())));
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    in_dir || EXTRAS_SUFFIXES.iter().any(|x| stem.ends_with(x))
}

/// A folder's entries, sorted by name, without hidden and system ones.
pub async fn list_dir(path: &str) -> anyhow::Result<Vec<DirEntry>> {
    let path = PathBuf::from(path);
    tokio::task::spawn_blocking(move || -> anyhow::Result<Vec<DirEntry>> {
        let mut out = Vec::new();
        for e in std::fs::read_dir(&path).with_context(|| "cannot read the folder".to_string())? {
            let e = e?;
            let name = e.file_name().to_string_lossy().into_owned();
            if skip_name(&name) {
                continue;
            }
            // Follow symlinks: a folder may link elsewhere on the share.
            let is_dir = std::fs::metadata(e.path()).map(|m| m.is_dir()).unwrap_or(false);
            out.push(DirEntry { name, path: e.path(), is_dir });
        }
        out.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(out)
    })
    .await?
}

/// Video files under `dir` (up to `depth` levels), without samples, trailers and extras.
pub async fn videos_in(dir: &Path, depth: usize) -> Vec<Video> {
    videos_under(dir, depth, false).await
}

/// Video files under `dir` (up to `depth` levels), without samples; with what looks like an extra
/// when `all` (in a folder of videos that aren't on TMDB, "Scenes/…" is the videos themselves).
pub async fn videos_under(dir: &Path, depth: usize, all: bool) -> Vec<Video> {
    let dir = dir.to_path_buf();
    tokio::task::spawn_blocking(move || {
        fn walk(dir: &Path, depth: usize, all: bool, out: &mut Vec<Video>) {
            let Ok(rd) = std::fs::read_dir(dir) else { return };
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().into_owned();
                if skip_name(&name) {
                    continue;
                }
                let p = e.path();
                let Ok(meta) = std::fs::metadata(&p) else { continue };
                if meta.is_dir() {
                    if depth > 0 && (all || !is_extras_dir(&name)) {
                        walk(&p, depth - 1, all, out);
                    }
                } else if is_video(&p) {
                    let lower = name.to_lowercase();
                    let extra = lower.contains("sample") || lower.contains("trailer");
                    let plex_extra = EXTRAS_SUFFIXES.iter().any(|x| p.file_stem().is_some_and(|s| s.to_string_lossy().to_lowercase().ends_with(x)));
                    if !(extra && meta.len() < SAMPLE_MAX) && (all || !plex_extra) {
                        out.push(Video { path: p, size: meta.len() });
                    }
                }
            }
        }
        let mut out = Vec::new();
        walk(&dir, depth, all, &mut out);
        out.sort_by(|a, b| a.path.cmp(&b.path));
        out
    })
    .await
    .unwrap_or_default()
}

/// Is `p` really gone? Only when the system says it doesn't exist. Any other error (a stale NFS
/// handle, a timeout, a share that's half there) means "can't tell", and the library keeps it:
/// treating those as gone once dropped the files of hundreds of titles while a share hiccuped.
pub async fn gone(p: &str) -> bool {
    match tokio::fs::metadata(p).await {
        Ok(_) => false,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => true,
        Err(e) => {
            tracing::warn!("can't tell whether {p} is still there ({e}); keeping it");
            false
        }
    }
}

/// Is the folder still there and not empty? Checked again right before forgetting files, in case
/// the share dropped out during the scan.
pub async fn folder_ok(path: &str) -> bool {
    list_dir(path).await.is_ok_and(|e| !e.is_empty())
}

pub fn norm(p: &str) -> String {
    p.trim_end_matches('/').to_string()
}

/// Is `path` inside the folder `root`?
pub fn under(path: &str, root: &str) -> bool {
    let root = norm(root);
    path.strip_prefix(&root).is_some_and(|rest| rest.starts_with('/'))
}

pub fn file_name(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// The folder or file directly in `root` that `file` is in (or is), normalised.
pub fn top_entry(root: &str, file: &str) -> Option<String> {
    let first = Path::new(file).strip_prefix(root).ok()?.components().next()?;
    Some(norm(&Path::new(root).join(first).to_string_lossy()))
}

/// Quality from the file name, or else from its folder's name.
pub fn quality_of(p: &Path) -> Quality {
    let q = parser::parse(&file_name(p)).quality;
    if q.id != "unknown" {
        return q;
    }
    p.parent().map(|d| parser::parse(&file_name(d)).quality).unwrap_or(quality::UNKNOWN)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extras() {
        let d = "/m/The Bourne Identity (2002)";
        assert!(is_extra(d, "/m/The Bourne Identity (2002)/Featurettes/Bourne Orientation.mkv"));
        assert!(is_extra(d, "/m/The Bourne Identity (2002)/Behind The Scenes/x.mkv"));
        assert!(is_extra(d, "/m/The Bourne Identity (2002)/Alien-featurette.mkv"));
        assert!(!is_extra(d, "/m/The Bourne Identity (2002)/The Bourne Identity (2002) Bluray-2160p.mkv"));
        assert!(!is_extra("/m/Other People (2016)", "/m/Other People (2016)/Other People (2016).mkv"));
    }

    #[test]
    fn root_prefix() {
        assert!(under("/media/movies/Alien (1979)", "/media/movies/"));
        assert!(!under("/media/movies2/Alien", "/media/movies"));
    }

    #[test]
    fn videos() {
        assert!(is_video(Path::new("/m/Dune (2026)/Dune (2026) WEBDL-1080p.mp4")));
        assert!(!is_video(Path::new("/m/Dune (2026)/._Dune (2026) WEBDL-1080p.mp4")));
        assert!(!is_video(Path::new("/m/Dune (2026)/.Dune (2026).mkv.blofish-partial")));
        assert_eq!(quality_of(Path::new("/m/Heat (1995) Bluray-1080p/heat.mkv")).id, "bluray-1080p");
    }
}

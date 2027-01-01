// crates/libfish-images/src/lib.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Picture cache shared by Blofish and Playfish: fetching, resizing and serving images.

//! Picture cache, shared by Blofish and Playfish. Pictures from TMDB, the Cover Art Archive,
//! Wikimedia, Audible and OpenLibrary are fetched once and kept in a folder; pages then load them
//! from the app, with a long cache lifetime. Grids ask for a width and get a smaller copy, made
//! once and kept next to the original. Covers read from the library's own folders get the same
//! resized copies.
//!
//! Only known image hosts are fetched (and followed through redirects), so an app's picture
//! endpoint can't be used to reach anything else. A picture a host doesn't have is remembered
//! for a day.
//!
//! Layout: `<dir>/<first two hex of key>/<key>` (the original), `<key>-w<width>` (copies),
//! `<key>.missing` (the host didn't have it). A key is a hash of the source.

use anyhow::{Context, bail};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use tokio::sync::{Mutex, Semaphore};

/// The widths copies are made in; a request is rounded up to the next one.
pub const WIDTHS: &[u32] = &[100, 200, 300, 500, 800, 1280];
const MISSING_FOR: Duration = Duration::from_secs(24 * 3600);

/// Hosts pictures are fetched from.
pub fn allowed(u: &url::Url) -> bool {
    if !matches!(u.scheme(), "https" | "http") {
        return false;
    }
    let Some(host) = u.host_str() else { return false };
    const EXACT: &[&str] =
        &["image.tmdb.org", "coverartarchive.org", "covers.openlibrary.org", "thumb.wikimedia.org", "upload.wikimedia.org", "m.media-amazon.com", "images.pluto.tv", "provider-static.plex.tv", "canvas-lb.tubitv.com", "pluto.tv", "www.plex.tv", "mcdn.tubitv.com"];
    const SUFFIX: &[&str] = &[".archive.org", ".ssl-images-amazon.com", ".media-amazon.com", ".fanart.tv", ".audnex.us"];
    host == "archive.org" || EXACT.contains(&host) || SUFFIX.iter().any(|s| host.ends_with(s))
}

/// The cache key of a source (a URL, or a local file's identity).
pub fn key(source: &str) -> String {
    let h = Sha256::digest(source.as_bytes());
    h.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

/// A requested width rounded up to one copies are made in (None: the original).
pub fn snap(w: u32) -> Option<u32> {
    if w == 0 {
        return None;
    }
    Some(WIDTHS.iter().copied().find(|x| *x >= w).unwrap_or(*WIDTHS.last().unwrap()))
}

pub fn mime(bytes: &[u8]) -> &'static str {
    match image::guess_format(bytes) {
        Ok(image::ImageFormat::Png) => "image/png",
        Ok(image::ImageFormat::WebP) => "image/webp",
        Ok(image::ImageFormat::Gif) => "image/gif",
        _ => "image/jpeg",
    }
}

/// Why a remote picture couldn't be had.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Miss {
    /// Not an image host we fetch from.
    NotAllowed,
    /// The host doesn't have it (or didn't answer); remembered for a day.
    NotFound,
}

#[derive(Debug, Default, Clone, serde::Serialize)]
pub struct Stats {
    pub files: u64,
    pub bytes: u64,
}

/// The cover picture in a folder: one named cover/folder/front first, else the first by name.
pub fn folder_cover(dir: &Path) -> Option<PathBuf> {
    let mut images: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()).is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "jpg" | "jpeg" | "png")))
        .filter(|p| !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')))
        .collect();
    let rank = |p: &PathBuf| {
        let n = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        if n.contains("cover") || n.contains("folder") || n.contains("front") { 0 } else { 1 }
    };
    images.sort_by_key(|p| (rank(p), p.clone()));
    images.into_iter().next()
}

/// A cached picture as an HTTP answer. Long lifetimes (a month or more) are public and
/// immutable: the URL names the picture. Shorter ones are private.
#[cfg(feature = "axum")]
pub fn response(bytes: Vec<u8>, max_age: u32) -> axum::response::Response {
    use axum::response::IntoResponse;
    let cache = if max_age >= 86400 * 30 { format!("public, max-age={max_age}, immutable") } else { format!("private, max-age={max_age}") };
    ([(axum::http::header::CONTENT_TYPE, mime(&bytes).to_string()), (axum::http::header::CACHE_CONTROL, cache)], bytes).into_response()
}

pub struct ImageCache {
    dir: PathBuf,
    http: reqwest::Client,
    /// Fetches from image hosts at once.
    fetches: Semaphore,
    /// One fetch or resize per picture at a time (striped by key).
    locks: Vec<Mutex<()>>,
}

impl ImageCache {
    /// A cache in `dir` (made if missing). `user_agent` names the app to image hosts.
    pub fn new(dir: impl Into<PathBuf>, user_agent: &str) -> Self {
        let dir = dir.into();
        if let Err(e) = std::fs::create_dir_all(&dir) {
            tracing::warn!("image cache: cannot create {}: {e}", dir.display());
        }
        let http = reqwest::Client::builder()
            .user_agent(user_agent)
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::custom(|a| if a.previous().len() < 5 && allowed(a.url()) { a.follow() } else { a.stop() }))
            .build()
            .expect("image http client");
        ImageCache { dir, http, fetches: Semaphore::new(8), locks: (0..64).map(|_| Mutex::new(())).collect() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn path_for(&self, key: &str, suffix: &str) -> PathBuf {
        self.dir.join(&key[..2]).join(format!("{key}{suffix}"))
    }

    /// Whether a remote picture is cached at this width (None: the original).
    pub fn has(&self, url: &str, width: Option<u32>) -> bool {
        let suffix = width.map(|w| format!("-w{w}")).unwrap_or_default();
        self.path_for(&key(url), &suffix).exists()
    }

    /// The picture at `width` (None: as it came), from `original` (fetched or read on a miss).
    async fn sized<F, Fut>(&self, key: &str, width: Option<u32>, original: F) -> anyhow::Result<Vec<u8>>
    where
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = anyhow::Result<Vec<u8>>>,
    {
        let orig_path = self.path_for(key, "");
        let sized_path = match width {
            Some(w) => self.path_for(key, &format!("-w{w}")),
            None => orig_path.clone(),
        };
        if let Ok(b) = tokio::fs::read(&sized_path).await {
            touch(&sized_path);
            return Ok(b);
        }
        let _guard = self.locks[usize::from_str_radix(&key[..2], 16).unwrap_or(0) % self.locks.len()].lock().await;
        // Made while we waited?
        if let Ok(b) = tokio::fs::read(&sized_path).await {
            return Ok(b);
        }
        let orig = match tokio::fs::read(&orig_path).await {
            Ok(b) => b,
            Err(_) => {
                let b = original().await?;
                write_atomic(&orig_path, &b).await?;
                b
            }
        };
        let Some(w) = width else { return Ok(orig) };
        let src = orig.clone();
        let small = tokio::task::spawn_blocking(move || shrink(&src, w)).await??;
        match small {
            Some(out) => {
                write_atomic(&sized_path, &out).await?;
                Ok(out)
            }
            // Already small enough: the copy is a link to the original (no extra space; the next
            // request is a plain read).
            None => {
                if tokio::fs::hard_link(&orig_path, &sized_path).await.is_err() {
                    write_atomic(&sized_path, &orig).await?;
                }
                Ok(orig)
            }
        }
    }

    /// A remote picture, from the cache or fetched now.
    pub async fn remote(&self, url: &str, width: Option<u32>) -> Result<Vec<u8>, Miss> {
        let parsed = url::Url::parse(url).map_err(|_| Miss::NotAllowed)?;
        if !allowed(&parsed) {
            return Err(Miss::NotAllowed);
        }
        let k = key(url);
        let missing = self.path_for(&k, ".missing");
        if let Ok(m) = std::fs::metadata(&missing)
            && m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age < MISSING_FOR)
        {
            return Err(Miss::NotFound);
        }
        let r = self
            .sized(&k, width, || async {
                let _permit = self.fetches.acquire().await?;
                let resp = self.http.get(parsed).send().await?;
                if !resp.status().is_success() {
                    bail!("{} returned {}", url, resp.status());
                }
                let bytes = resp.bytes().await?.to_vec();
                image::guess_format(&bytes).context("not an image")?;
                Ok(bytes)
            })
            .await;
        match r {
            Ok(b) => Ok(b),
            Err(e) => {
                tracing::debug!("image cache: {url}: {e:#}");
                let _ = write_atomic(&missing, b"").await;
                Err(Miss::NotFound)
            }
        }
    }

    /// A picture from the library's folders (an album or audiobook cover), resized and cached.
    /// The file's size and time are part of the key, so a replaced cover is picked up.
    pub async fn local(&self, path: &Path, width: Option<u32>) -> anyhow::Result<Vec<u8>> {
        let Some(w) = width else { return Ok(tokio::fs::read(path).await?) };
        let m = tokio::fs::metadata(path).await?;
        let stamp = m.modified().ok().and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
        let k = key(&format!("file:{}:{}:{stamp}", path.display(), m.len()));
        // Only the resized copy is kept: the original is on disk already.
        let sized_path = self.path_for(&k, &format!("-w{w}"));
        if let Ok(b) = tokio::fs::read(&sized_path).await {
            touch(&sized_path);
            return Ok(b);
        }
        let orig = tokio::fs::read(path).await?;
        let src = orig.clone();
        let out = tokio::task::spawn_blocking(move || shrink(&src, w)).await??.unwrap_or(orig);
        write_atomic(&sized_path, &out).await?;
        Ok(out)
    }

    pub async fn stats(&self) -> Stats {
        let d = self.dir.clone();
        tokio::task::spawn_blocking(move || {
            let mut s = Stats::default();
            walk(&d, &mut |_, m| {
                use std::os::unix::fs::MetadataExt;
                s.files += 1;
                // Hard-linked copies share their space.
                s.bytes += m.len() / m.nlink().max(1);
            });
            s
        })
        .await
        .unwrap_or_default()
    }

    /// Removes every cached picture.
    pub async fn clear(&self) -> anyhow::Result<()> {
        let d = self.dir.clone();
        tokio::task::spawn_blocking(move || {
            for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
                let _ = std::fs::remove_dir_all(e.path());
            }
        })
        .await?;
        Ok(())
    }

    /// Removes pictures nobody has looked at for `unused_for` whose key isn't in `keep`, and
    /// downloads left half-written. Returns how many files went.
    pub async fn sweep(&self, keep: HashSet<String>, unused_for: Duration) -> anyhow::Result<usize> {
        let d = self.dir.clone();
        Ok(tokio::task::spawn_blocking(move || {
            let mut removed = 0;
            walk(&d, &mut |p, m| {
                let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let k: String = name.chars().take(32).collect();
                let age = m.modified().ok().and_then(|t| t.elapsed().ok()).unwrap_or_default();
                let stale_part = name.ends_with(".part") && age > Duration::from_secs(3600);
                if (stale_part || (age > unused_for && !keep.contains(&k))) && std::fs::remove_file(p).is_ok() {
                    removed += 1;
                }
            });
            removed
        })
        .await?)
    }
}

/// Mark a file as used now (for clean-up), at most once a day.
fn touch(p: &Path) {
    if let Ok(m) = std::fs::metadata(p)
        && m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > Duration::from_secs(24 * 3600))
        && let Ok(f) = std::fs::File::options().append(true).open(p)
    {
        let _ = f.set_modified(SystemTime::now());
    }
}

async fn write_atomic(p: &Path, bytes: &[u8]) -> anyhow::Result<()> {
    if let Some(parent) = p.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let tmp = p.with_extension("part");
    tokio::fs::write(&tmp, bytes).await?;
    tokio::fs::rename(&tmp, p).await?;
    Ok(())
}

/// A smaller copy: JPEG (PNG when the picture has transparency). None when it's already small.
fn shrink(bytes: &[u8], width: u32) -> anyhow::Result<Option<Vec<u8>>> {
    let img = image::load_from_memory(bytes).context("not an image")?;
    if img.width() <= width {
        return Ok(None);
    }
    let h = ((img.height() as u64 * width as u64) / img.width() as u64).max(1) as u32;
    let small = img.resize_exact(width, h, image::imageops::FilterType::CatmullRom);
    let mut out = std::io::Cursor::new(Vec::new());
    if small.color().has_alpha() {
        small.write_to(&mut out, image::ImageFormat::Png)?;
    } else {
        let rgb = small.to_rgb8();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82).encode_image(&rgb)?;
    }
    Ok(Some(out.into_inner()))
}

fn walk(d: &Path, f: &mut dyn FnMut(&Path, &std::fs::Metadata)) {
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
        let p = e.path();
        match e.metadata() {
            Ok(m) if m.is_dir() => walk(&p, f),
            Ok(m) => f(&p, &m),
            Err(_) => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_pixel(w, h, image::Rgb([200, 30, 30]));
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(img).write_to(&mut out, image::ImageFormat::Png).unwrap();
        out.into_inner()
    }

    fn temp_cache(name: &str) -> ImageCache {
        let dir = std::env::temp_dir().join(format!("libfish-images-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        ImageCache::new(dir, "libfish-images-test")
    }

    #[test]
    fn hosts() {
        let ok = |u: &str| allowed(&url::Url::parse(u).unwrap());
        assert!(ok("https://image.tmdb.org/t/p/w500/x.jpg"));
        assert!(ok("https://coverartarchive.org/release-group/x/front-500"));
        assert!(ok("https://ia800505.us.archive.org/x.jpg"));
        assert!(ok("https://m.media-amazon.com/images/I/x.jpg"));
        assert!(ok("https://images-na.ssl-images-amazon.com/images/S/x.jpg"));
        assert!(!ok("http://10.0.0.1/x.jpg"));
        assert!(!ok("https://evilarchive.org/x.jpg"));
        assert!(!ok("file:///etc/passwd"));
    }

    #[test]
    fn widths() {
        assert_eq!(snap(0), None);
        assert_eq!(snap(150), Some(200));
        assert_eq!(snap(300), Some(300));
        assert_eq!(snap(5000), Some(1280));
    }

    #[test]
    fn shrinks() {
        let small = shrink(&png(1000, 1500), 300).unwrap().unwrap();
        let back = image::load_from_memory(&small).unwrap();
        assert_eq!((back.width(), back.height()), (300, 450));
        assert_eq!(mime(&small), "image/jpeg");
        assert!(shrink(&small, 500).unwrap().is_none(), "already small enough");
    }

    #[tokio::test]
    async fn refuses_other_hosts() {
        let c = temp_cache("hosts");
        assert_eq!(c.remote("http://127.0.0.1/x.jpg", None).await, Err(Miss::NotAllowed));
        assert_eq!(c.remote("not a url", Some(300)).await, Err(Miss::NotAllowed));
    }

    #[tokio::test]
    async fn local_covers_and_sweeping() {
        let c = temp_cache("local");
        let cover = c.dir().join("cover.png");
        std::fs::write(&cover, png(600, 600)).unwrap();
        let small = c.local(&cover, Some(200)).await.unwrap();
        assert_eq!(image::load_from_memory(&small).unwrap().width(), 200);
        let s = c.stats().await;
        assert_eq!(s.files, 2, "the cover and its copy");
        // Only old files go: nothing is old yet.
        assert_eq!(c.sweep(HashSet::new(), Duration::from_secs(3600)).await.unwrap(), 0);
        assert_eq!(c.sweep(HashSet::new(), Duration::ZERO).await.unwrap(), 2);
        c.clear().await.unwrap();
        assert_eq!(c.stats().await.files, 0);
    }

    #[test]
    fn folder_covers() {
        let d = std::env::temp_dir().join(format!("libfish-images-folder-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        for n in ["a.jpg", "Front.JPG", ".hidden-cover.jpg", "notes.txt"] {
            std::fs::write(d.join(n), b"x").unwrap();
        }
        assert_eq!(folder_cover(&d).unwrap().file_name().unwrap(), "Front.JPG");
        std::fs::remove_dir_all(&d).unwrap();
    }
}

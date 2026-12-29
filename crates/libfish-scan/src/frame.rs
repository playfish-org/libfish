// crates/libfish-scan/src/frame.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A frame from a video, as the picture of something that isn't on TMDB.

//! A frame from a video (a fifth of the way in), as the picture of a video that isn't on TMDB.
//! Made with ffmpeg the first time and kept in a folder; a video ffmpeg can't read is noted and
//! not tried again.

use std::path::{Path, PathBuf};
use std::time::Duration;

/// ffmpegs at once making frames (a page of new posters shouldn't take the server's CPUs).
static FFMPEG: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);

/// The frame of `video` kept in `dir` as `<key>.jpg` (`key` names it: a different file, a
/// different key), made now if it isn't there yet. None: ffmpeg can't make one.
pub async fn frame(dir: &Path, key: &str, video: &Path) -> anyhow::Result<Option<PathBuf>> {
    let jpg = dir.join(format!("{key}.jpg"));
    let none = dir.join(format!("{key}.none"));
    if jpg.exists() {
        return Ok(Some(jpg));
    }
    if none.exists() {
        return Ok(None);
    }
    let _turn = FFMPEG.acquire().await?;
    // (Another request may have made it while this one waited.)
    if jpg.exists() {
        return Ok(Some(jpg));
    }
    match make_frame(video, &jpg).await {
        Ok(()) => Ok(Some(jpg)),
        Err(e) => {
            tracing::debug!("no frame from {}: {e:#}", video.display());
            let _ = tokio::fs::write(&none, format!("{e:#}")).await;
            Ok(None)
        }
    }
}

async fn make_frame(video: &Path, jpg: &Path) -> anyhow::Result<()> {
    use tokio::process::Command;
    tokio::fs::create_dir_all(jpg.parent().unwrap_or(Path::new("."))).await?;
    let probe =
        Command::new("ffprobe").args(["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1"]).arg(video).kill_on_drop(true).output();
    let length = match tokio::time::timeout(Duration::from_secs(30), probe).await {
        Ok(Ok(o)) => String::from_utf8_lossy(&o.stdout).trim().parse::<f64>().ok(),
        _ => None,
    };
    // A fifth of the way in is past the opening titles; the start when the length isn't known.
    let at = length.map(|l| (l * 0.2).min(600.0)).unwrap_or(0.0);
    let part = jpg.with_extension("part.jpg");
    for start in [at, 0.0] {
        let run = Command::new("ffmpeg")
            .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", &format!("{start:.2}"), "-i"])
            .arg(video)
            .args(["-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", "-f", "image2"])
            .arg(&part)
            .kill_on_drop(true)
            .output();
        if let Ok(Ok(o)) = tokio::time::timeout(Duration::from_secs(120), run).await
            && o.status.success()
            && tokio::fs::metadata(&part).await.is_ok_and(|m| m.len() > 0)
        {
            tokio::fs::rename(&part, jpg).await?;
            return Ok(());
        }
        if start == 0.0 {
            break;
        }
    }
    let _ = tokio::fs::remove_file(&part).await;
    anyhow::bail!("ffmpeg made no frame")
}

// crates/blofish-model/src/music.rs
// Blofish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for artists, albums and tracks.

use serde::{Deserialize, Serialize};

use crate::{MediaFile, Quality};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Artist {
    pub id: i64,
    /// MusicBrainz id; "local:…" for artists only found on disk.
    pub mbid: String,
    pub name: String,
    pub sort_name: String,
    pub disambiguation: String,
    pub artist_type: Option<String>,
    pub country: Option<String>,
    /// From Wikipedia.
    pub overview: String,
    pub image_url: Option<String>,
    pub backdrop_url: Option<String>,
    pub genres: Vec<String>,
    pub monitored: bool,
    /// all: new studio albums are monitored as they appear.
    #[cfg_attr(feature = "ts", ts(type = r#""all" | "none""#))]
    pub monitor_new: String,
    pub quality_profile_id: i64,
    pub root_folder_id: i64,
    pub path: String,
    /// Monitored albums that are out (or have files)…
    pub album_count: i64,
    /// …and how many of them are complete.
    pub album_file_count: i64,
    pub track_file_count: i64,
    pub size_on_disk: i64,
    pub added_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum AlbumStatus {
    Downloaded,
    Partial,
    Downloading,
    Missing,
    Unreleased,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Album {
    pub id: i64,
    pub artist_id: i64,
    pub mbid: String,
    pub title: String,
    pub disambiguation: String,
    /// "Album", "EP", "Single".
    pub album_type: String,
    /// "Live", "Compilation", "Remix", "Soundtrack", …
    pub secondary_types: Vec<String>,
    pub release_date: Option<String>,
    pub year: Option<i64>,
    pub cover_url: Option<String>,
    pub monitored: bool,
    pub status: AlbumStatus,
    /// 0 until the track list has been fetched.
    pub track_count: i64,
    pub track_file_count: i64,
    pub size_on_disk: i64,
    /// The worst quality among its files.
    pub quality: Option<Quality>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct ArtistDetail {
    #[serde(flatten)]
    pub artist: Artist,
    pub albums: Vec<Album>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Track {
    pub id: i64,
    pub disc: i64,
    pub number: i64,
    pub title: String,
    pub duration_ms: Option<i64>,
    pub file: Option<MediaFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AlbumDetail {
    #[serde(flatten)]
    pub album: Album,
    pub artist_name: String,
    pub tracks: Vec<Track>,
}

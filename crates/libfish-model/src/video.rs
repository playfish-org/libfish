// crates/libfish-model/src/video.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for movies, series and episodes.

use serde::{Deserialize, Serialize};

use crate::MediaFile;

/// What the library pages filter and sort on, from TMDB.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct ListFacts {
    pub genres: Vec<String>,
    pub language: Option<String>,
    pub certification: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum MovieStatus {
    Missing,
    Downloading,
    Downloaded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Movie {
    pub id: i64,
    /// None: a video on disk that isn't on TMDB (Blofish's scan added it as it is).
    pub tmdb_id: Option<i64>,
    pub imdb_id: Option<String>,
    pub title: String,
    pub year: Option<i64>,
    pub overview: String,
    pub poster_url: Option<String>,
    pub backdrop_url: Option<String>,
    pub monitored: bool,
    pub quality_profile_id: i64,
    pub root_folder_id: i64,
    pub path: String,
    pub status: MovieStatus,
    pub file: Option<MediaFile>,
    pub added_at: String,
    #[serde(flatten)]
    pub facts: ListFacts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Series {
    pub id: i64,
    pub tmdb_id: i64,
    pub title: String,
    pub year: Option<i64>,
    pub overview: String,
    pub poster_url: Option<String>,
    pub backdrop_url: Option<String>,
    #[cfg_attr(feature = "ts", ts(type = r#""continuing" | "ended" | "unknown""#))]
    pub status: String,
    pub monitored: bool,
    pub quality_profile_id: i64,
    pub root_folder_id: i64,
    pub path: String,
    /// Counts leave out specials (season 0).
    pub episode_count: i64,
    pub episode_file_count: i64,
    pub added_at: String,
    #[serde(flatten)]
    pub facts: ListFacts,
    /// Bytes of episode files on disk (in the series list only; 0 elsewhere).
    pub size_on_disk: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum EpisodeStatus {
    Missing,
    Downloading,
    Downloaded,
    Unaired,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Episode {
    pub id: i64,
    pub series_id: i64,
    pub season: i64,
    pub episode: i64,
    pub title: String,
    pub air_date: Option<String>,
    pub overview: String,
    pub monitored: bool,
    pub status: EpisodeStatus,
    pub file: Option<MediaFile>,
    /// A frame of the episode (TMDB's), for players to show.
    #[serde(default)]
    pub still_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SeasonGroup {
    pub season: i64,
    pub monitored: bool,
    pub episodes: Vec<Episode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SeriesDetail {
    #[serde(flatten)]
    pub series: Series,
    pub seasons: Vec<SeasonGroup>,
}

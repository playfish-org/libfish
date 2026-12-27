// crates/libfish-model/src/books.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for authors, books and audiobooks.

use serde::{Deserialize, Serialize};

use crate::Quality;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Author {
    pub id: i64,
    /// Which library kind the author is in.
    #[cfg_attr(feature = "ts", ts(type = r#""audiobook" | "book""#))]
    pub kind: String,
    /// Audible or OpenLibrary id ("local:…" when only found on disk).
    pub key: String,
    pub name: String,
    /// "Asimov, Isaac" (the name when unknown).
    pub sort_name: String,
    pub overview: String,
    pub image_url: Option<String>,
    pub monitored: bool,
    #[cfg_attr(feature = "ts", ts(type = r#""all" | "none""#))]
    pub monitor_new: String,
    pub quality_profile_id: i64,
    pub root_folder_id: i64,
    pub path: String,
    /// Books on disk.
    pub book_file_count: i64,
    /// Books on disk or monitored.
    pub book_count: i64,
    pub size_on_disk: i64,
    /// Found on Audible / OpenLibrary.
    pub linked: bool,
    pub added_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum BookStatus {
    Downloaded,
    Downloading,
    Missing,
    Unreleased,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Book {
    pub id: i64,
    pub author_id: i64,
    pub key: String,
    pub title: String,
    pub subtitle: String,
    pub series: Option<String>,
    pub series_position: Option<String>,
    pub release_date: Option<String>,
    pub year: Option<i64>,
    pub cover_url: Option<String>,
    pub overview: String,
    pub narrators: Vec<String>,
    pub runtime_min: Option<i64>,
    pub monitored: bool,
    pub status: BookStatus,
    pub file_path: Option<String>,
    pub file_size: Option<i64>,
    pub file_count: Option<i64>,
    pub quality: Option<Quality>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AuthorDetail {
    #[serde(flatten)]
    pub author: Author,
    pub books: Vec<Book>,
}

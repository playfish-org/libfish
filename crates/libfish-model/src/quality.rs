// crates/libfish-model/src/quality.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for qualities and their ranking.

use serde::{Deserialize, Serialize};

/// What a quality is for: a quality profile holds qualities of one kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum QualityKind {
    Video,
    Audio,
    Ebook,
    Audiobook,
}

/// A rung on a quality ladder. A higher rank is better, compared within one kind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Quality {
    pub id: String,
    pub name: String,
    pub resolution: u32,
    pub source: String,
    pub rank: u32,
    pub kind: QualityKind,
}

/// A file in the library.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct MediaFile {
    pub path: String,
    pub size: i64,
    pub quality: Quality,
    pub imported_at: String,
}

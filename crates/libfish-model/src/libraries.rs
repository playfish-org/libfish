// crates/blofish-model/src/libraries.rs
// Blofish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for libraries and library kinds.

use serde::{Deserialize, Serialize};

/// The kinds of library, as the database and API spell them.
pub const KINDS: &[&str] = &["movie", "tv", "music", "audiobook", "book"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum LibraryKind {
    Movie,
    Tv,
    Music,
    Audiobook,
    Book,
}

/// A library: named root folders of one kind; titles are routed to it by its rules.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Library {
    pub id: i64,
    pub name: String,
    pub slug: String,
    #[cfg_attr(feature = "ts", ts(as = "LibraryKind"))]
    pub kind: String,
    pub icon: String,
    /// Sidebar order, and the order rules are tried in.
    pub position: i64,
    /// Takes titles no other library's rules match (one per kind).
    pub is_default: bool,
    /// TV: absolute episode numbers for search, import and naming.
    pub anime: bool,
    /// The default for titles added to it.
    pub quality_profile_id: Option<i64>,
    /// Any rule matches; within a rule every non-empty list must match.
    pub rules: Vec<Rule>,
    pub built_in: bool,
    pub root_folders: Vec<RootFolder>,
}

/// One way into a library: every list that isn't empty must share a value with the title
/// (case-insensitive). A rule with every list empty matches nothing.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(rename = "LibraryRule"))]
pub struct Rule {
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub languages: Vec<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub certifications: Vec<String>,
}

impl Rule {
    pub fn is_empty(&self) -> bool {
        self.genres.is_empty() && self.languages.is_empty() && self.keywords.is_empty() && self.certifications.is_empty()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "sqlx", derive(sqlx::FromRow))]
pub struct RootFolder {
    pub id: i64,
    pub path: String,
    #[cfg_attr(feature = "ts", ts(as = "LibraryKind"))]
    pub media_type: String,
    /// The library it belongs to (every root folder has one; NULL only before migration 0005).
    #[cfg_attr(feature = "sqlx", sqlx(default))]
    pub library_id: Option<i64>,
    /// Bytes free on its disk (in folder lists only).
    #[cfg_attr(feature = "sqlx", sqlx(skip))]
    pub free_space: Option<u64>,
}

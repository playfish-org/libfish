// crates/libfish-model/src/changes.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Data types for the library change feed.

use serde::{Deserialize, Serialize};

/// What kind of thing changed in the library.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "sqlx", derive(sqlx::Type))]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "sqlx", sqlx(rename_all = "snake_case"))]
pub enum ChangeEntity {
    Movie,
    Series,
    Episode,
    Artist,
    Album,
    Track,
    Author,
    Book,
    Library,
    RootFolder,
}

/// Something in the library was added, changed or deleted. Only the latest change of each
/// item is kept, so a client that was away sees one entry per item, not its whole history.
/// Fetch the item (or its parent) to see what it is now.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "sqlx", derive(sqlx::FromRow))]
pub struct LibraryChange {
    /// Change number; increases with every change.
    pub seq: i64,
    pub entity: ChangeEntity,
    #[cfg_attr(feature = "sqlx", sqlx(rename = "entity_id"))]
    pub id: i64,
    /// The series, artist, album, author or library the item belongs to.
    pub parent_id: Option<i64>,
    pub deleted: bool,
    pub changed_at: String,
}

/// GET /api/sync?since=<seq>.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SyncPage {
    /// Ask with this next time.
    pub seq: i64,
    /// The client is too far behind (or new): fetch the whole library again. `seq` is from
    /// before that fetch, so nothing that changes during it is missed.
    pub reset: bool,
    pub changes: Vec<LibraryChange>,
    /// More changes are waiting: ask again straight away.
    pub more: bool,
}

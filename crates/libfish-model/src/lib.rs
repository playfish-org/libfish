// crates/libfish-model/src/lib.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Shared library data model for Blofish and Playfish, with TypeScript generation.

//! The Blofish library as its API serves it: movies, series, music and books, with their files
//! and qualities. Plain data only (no database, no HTTP), so Blofish (which serves it) and
//! Playfish (which reads it) share one definition, and the web app's TypeScript types are
//! generated from it (`cargo test -p blofish-model --features ts`).
//!
//! Fields that hold a fixed set of words but come from the database as text stay `String`
//! here, and are typed for TypeScript with `#[ts(as = ..)]` or `#[ts(type = ..)]`.

mod acting;
mod books;
mod changes;
mod libraries;
mod music;
mod quality;
mod video;

pub use acting::*;
pub use books::*;
pub use changes::*;
pub use libraries::*;
pub use music::*;
pub use quality::*;
pub use video::*;

#[cfg(all(test, feature = "ts"))]
mod typescript {
    use super::*;
    use ts_rs::{Config, TS};

    /// Writes web/src/api/generated/*.ts. Commit the result.
    #[test]
    fn export_typescript() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/api/generated");
        let cfg = Config::new().with_large_int("number").with_out_dir(&dir);
        Library::export_all(&cfg).unwrap();
        Movie::export_all(&cfg).unwrap();
        Series::export_all(&cfg).unwrap();
        ListFacts::export_all(&cfg).unwrap();
        Artist::export_all(&cfg).unwrap();
        Author::export_all(&cfg).unwrap();
        SeriesDetail::export_all(&cfg).unwrap();
        ArtistDetail::export_all(&cfg).unwrap();
        AlbumDetail::export_all(&cfg).unwrap();
        AuthorDetail::export_all(&cfg).unwrap();
        BookEntry::export_all(&cfg).unwrap();
        BookFile::export_all(&cfg).unwrap();
        SyncPage::export_all(&cfg).unwrap();
    }
}

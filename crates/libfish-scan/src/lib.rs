// crates/libfish-scan/src/lib.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// What's in the media folders and what it is, for Blofish's and Playfish's library scans.

//! The parts of a library scan that don't depend on an app's database, so Blofish and Playfish
//! read media folders the same way:
//! - [`disk`]: folders, video files (without samples and extras), and whether a file is gone;
//! - [`names`]: titles, years and episode numbers from names, and their TMDB matches;
//! - [`parser`] and [`quality`]: release names, and the quality ladders;
//! - [`tmdb`]: the TMDB client, and the facts (genres, language, age rating) titles carry;
//! - [`music`]: music folder layouts and audio files' tags;
//! - [`frame`]: a frame from a video, as its picture.

pub mod disk;
pub mod frame;
pub mod music;
pub mod names;
pub mod parser;
pub mod plexmatch;
pub mod quality;
pub mod tmdb;

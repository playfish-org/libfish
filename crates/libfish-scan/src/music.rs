// crates/libfish-scan/src/music.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Music folders on disk: their layout, audio files and what the files' tags say.

//! Music on disk. Folder layouts: a folder per artist ("Radiohead/OK Computer (1997)/…", loose
//! files in the artist folder count as one more album folder) or a folder per album ("Radiohead -
//! OK Computer/…", with or without disc subfolders). Each audio file's tags say its title, numbers,
//! album and artist (and MusicBrainz ids, when tagged by Picard); its name and folder fill in the
//! numbers when the tags don't.

use crate::disk::skip_name;
use crate::quality::{self, Quality};
use once_cell::sync::Lazy;
use regex::Regex;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const AUDIO_EXT: &[&str] = &["flac", "mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "aif", "aiff", "ape", "wv", "dsf"];
/// How deep audio files may sit inside an album folder ("Album/CD1/01.flac").
pub const ALBUM_DEPTH: usize = 3;

pub fn is_audio(p: &Path) -> bool {
    !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.'))
        && p.extension().and_then(|e| e.to_str()).is_some_and(|e| AUDIO_EXT.contains(&e.to_ascii_lowercase().as_str()))
}

/// An audio file on disk: path, size, modification time (unix seconds).
pub type DiskFile = (PathBuf, u64, i64);

/// Audio files that belong together: one album folder (or the loose files of an artist folder).
pub struct Group {
    pub dir: PathBuf,
    pub name: String,
    pub files: Vec<DiskFile>,
}

/// Audio files under `dir`, `depth` levels down at most.
pub fn audio_files(dir: &Path, depth: usize) -> Vec<DiskFile> {
    fn walk(dir: &Path, depth: usize, out: &mut Vec<DiskFile>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if skip_name(&name) {
                continue;
            }
            let p = e.path();
            let Ok(meta) = std::fs::metadata(&p) else { continue };
            if meta.is_dir() {
                if depth > 0 {
                    walk(&p, depth - 1, out);
                }
            } else if is_audio(&p) {
                let mtime = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0);
                out.push((p, meta.len(), mtime));
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, depth, &mut out);
    out.sort();
    out
}

/// How a top-level folder of a music root is laid out.
pub enum Layout {
    /// "Artist/Album/…": its subfolders are albums (loose files: one more group).
    Artist(Vec<Group>),
    /// "Artist - Album/…": audio files right inside, or only disc folders: one album.
    Album(Group),
}

pub fn layout(dir: &Path) -> Layout {
    let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if is_album_folder(dir) {
        return Layout::Album(Group { dir: dir.to_path_buf(), name, files: audio_files(dir, ALBUM_DEPTH) });
    }
    let mut groups = Vec::new();
    album_groups(dir, true, 2, &mut groups);
    groups.sort_by(|a, b| a.dir.cmp(&b.dir));
    Layout::Artist(groups)
}

/// Subfolders that hold audio (a folder of scans or artwork doesn't count).
fn music_subdirs(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .map(|e| e.path())
                .filter(|p| p.is_dir() && !p.file_name().is_some_and(|n| skip_name(&n.to_string_lossy())))
                .filter(|p| !audio_files(p, ALBUM_DEPTH).is_empty())
                .collect()
        })
        .unwrap_or_default()
}

/// One album: audio files with at most disc folders ("CD1", "Disc 2") below them.
fn is_album_folder(dir: &Path) -> bool {
    let subdirs = music_subdirs(dir);
    let all_discs = subdirs.iter().all(|d| d.file_name().is_some_and(|n| is_disc_folder(&n.to_string_lossy())));
    all_discs && (!audio_files(dir, 0).is_empty() || !subdirs.is_empty())
}

/// The album folders under an artist's folder: its subfolders, and the subfolders of category
/// folders ("Bob Dylan/Albums/…", "…/Bootleg Series/…", "…/Singles/…"), `depth` levels deep.
/// Loose files in a folder are one more group (named after nothing at the artist's level).
fn album_groups(dir: &Path, artist_level: bool, depth: usize, out: &mut Vec<Group>) {
    let loose = audio_files(dir, 0);
    if !loose.is_empty() {
        let name = if artist_level { String::new() } else { dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() };
        out.push(Group { dir: dir.to_path_buf(), name, files: loose });
    }
    for d in music_subdirs(dir) {
        if depth > 1 && !is_album_folder(&d) {
            album_groups(&d, false, depth - 1, out);
        } else {
            out.push(Group { name: d.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), files: audio_files(&d, ALBUM_DEPTH), dir: d });
        }
    }
}

pub fn is_disc_folder(name: &str) -> bool {
    let n = name.trim().to_lowercase();
    ["cd", "disc", "disk", "dvd"]
        .iter()
        .any(|p| n.strip_prefix(p).is_some_and(|rest| rest.trim_start_matches([' ', '-', '_', '.']).chars().next().is_some_and(|c| c.is_ascii_digit())))
}

/// The value most of the files agree on.
pub fn most_common(values: impl Iterator<Item = Option<String>>) -> Option<String> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for v in values.flatten() {
        *counts.entry(v).or_default() += 1;
    }
    counts.into_iter().max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(&a.0))).map(|(v, _)| v)
}

/// Lowercase words of a name, for comparing: accents folded, "&" read as "and", apostrophes
/// dropped ("Collector's" → "collectors"), and the little words (the, a, an, and) left out.
pub fn words(s: &str) -> Vec<String> {
    let s = s.to_lowercase().replace('&', " and ").replace(['\'', '’', '`'], "");
    s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(fold).filter(|w| !matches!(w.as_str(), "the" | "a" | "an" | "and")).collect()
}

fn fold(w: &str) -> String {
    use unicode_normalization::UnicodeNormalization;
    w.nfd().filter(|c| !unicode_normalization::char::is_combining_mark(*c)).collect::<String>().replace('ø', "o").replace('æ', "ae").replace('ß', "ss")
}

/// The same name, written differently ("The Beatles" and "Beatles", "AC/DC" and "ACDC").
pub fn same_name(a: &str, b: &str) -> bool {
    let (x, y) = (words(a).concat(), words(b).concat());
    !x.is_empty() && x == y
}

/// Ids for artists and albums found on disk that MusicBrainz hasn't been asked about yet (or
/// doesn't know): "local:" and a key from the name.
pub fn local_id(parts: &[&str]) -> String {
    format!("local:{}", parts.iter().map(|p| words(p).concat()).collect::<Vec<_>>().join("/"))
}

pub fn is_local(mbid: &str) -> bool {
    mbid.starts_with("local:")
}

static YEAR_PREFIX: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*[\(\[]?((?:19|20)\d{2})[\)\]]?\s*(?:-\s*)?").unwrap());
static YEAR_SUFFIX: Lazy<Regex> = Lazy::new(|| Regex::new(r"\s*[\(\[]((?:19|20)\d{2})[\)\]]\s*$").unwrap());
static TRAILING_TAGS: Lazy<Regex> = Lazy::new(|| Regex::new(r"(\s*\[[^\]]*\])+\s*$").unwrap());

/// An album's title and year from its folder's name: "(1974) Aerosmith - Get Your Wings
/// [24Bit-96kHz]" → ("Get Your Wings", 1974).
pub fn album_from_folder(name: &str, artist: &str) -> (String, Option<i64>) {
    let mut rest = name.trim().to_string();
    let mut year = None;
    if let Some(c) = YEAR_PREFIX.captures(&rest) {
        year = c[1].parse().ok();
        rest = rest[c.get(0).map_or(0, |m| m.end())..].to_string();
    }
    rest = TRAILING_TAGS.replace(&rest, "").trim().to_string();
    if let Some((a, b)) = rest.split_once(" - ")
        && same_name(a, artist)
        && !b.trim().is_empty()
    {
        rest = b.trim().to_string();
    }
    if year.is_none()
        && let Some(c) = YEAR_PREFIX.captures(&rest)
    {
        year = c[1].parse().ok();
        rest = rest[c.get(0).map_or(0, |m| m.end())..].trim().to_string();
    }
    if let Some(c) = YEAR_SUFFIX.captures(&rest) {
        year = year.or(c[1].parse().ok());
        rest = rest[..c.get(0).map_or(rest.len(), |m| m.start())].trim().to_string();
    }
    (if rest.is_empty() { name.trim().to_string() } else { rest }, year)
}

// ------------------------------------------------------------------ tags

/// What an audio file says about itself.
#[derive(Debug, Clone, Default)]
pub struct FileInfo {
    pub path: PathBuf,
    pub size: u64,
    pub disc: Option<i64>,
    pub number: Option<i64>,
    pub title: Option<String>,
    /// For the library scan: which album and artist the tags say it's from.
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub release_group_mbid: Option<String>,
    pub artist_mbid: Option<String>,
    pub bit_depth: Option<i64>,
    pub sample_rate: Option<i64>,
    /// From the file itself (codec, bit depth, bitrate); None when it can't be read.
    pub quality: Option<Quality>,
    /// Its length, when the file says.
    pub duration_ms: Option<i64>,
}

/// Tags and audio properties (blocking: run it off the async threads).
pub fn read_file(path: &Path, size: u64) -> FileInfo {
    use lofty::prelude::*;
    let mut info = FileInfo { path: path.to_path_buf(), size, ..Default::default() };
    // Embedded cover art is the biggest thing in a file's header, and isn't needed here.
    let opts = lofty::config::ParseOptions::new().read_cover_art(false);
    match lofty::probe::Probe::open(path).and_then(|p| p.options(opts).read()) {
        Ok(f) => {
            let props = f.properties();
            info.quality = Some(file_quality(f.file_type(), props.bit_depth(), props.audio_bitrate()));
            info.bit_depth = props.bit_depth().map(i64::from);
            info.sample_rate = props.sample_rate().map(i64::from).filter(|r| *r > 0);
            info.duration_ms = Some(props.duration().as_millis() as i64).filter(|d| *d > 0);
            if let Some(tag) = f.primary_tag().or_else(|| f.first_tag()) {
                info.number = tag.track().map(i64::from).filter(|n| *n > 0);
                info.disc = tag.disk().map(i64::from).filter(|n| *n > 0);
                info.title = tag.title().map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
                let text = |k: ItemKey| tag.get_string(k).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
                info.album = text(ItemKey::AlbumTitle);
                info.album_artist = text(ItemKey::AlbumArtist).or_else(|| text(ItemKey::TrackArtist));
                info.release_group_mbid = text(ItemKey::MusicBrainzReleaseGroupId);
                info.artist_mbid = text(ItemKey::MusicBrainzReleaseArtistId)
                    .or_else(|| text(ItemKey::MusicBrainzArtistId))
                    .map(|v| v.split(['/', ';']).next().unwrap_or(&v).trim().to_string());
            }
        }
        Err(e) => tracing::debug!("can't read tags of {}: {e}", path.display()),
    }
    let (disc, number) = numbers_from_name(path);
    info.number = info.number.or(number);
    info.disc = info.disc.or(disc);
    info
}

pub fn file_quality(kind: lofty::file::FileType, bit_depth: Option<u8>, kbps: Option<u32>) -> Quality {
    use lofty::file::FileType;
    let id = match kind {
        FileType::Flac if bit_depth.is_some_and(|b| b >= 24) => "flac-24",
        FileType::Flac | FileType::Ape | FileType::WavPack | FileType::Dsf | FileType::Dff => "flac",
        FileType::Wav | FileType::Aiff => "wav",
        // ALAC carries a bit depth; AAC doesn't.
        FileType::Mp4 if bit_depth.is_some() => "alac",
        FileType::Mp4 | FileType::Aac => "aac",
        FileType::Vorbis | FileType::Opus | FileType::Speex => "ogg",
        FileType::Mpeg => match kbps.unwrap_or(0) {
            300.. => "mp3-320",
            // a V0 averages 220-260 and can't be told from a 256 by its bitrate alone
            220.. => "mp3-256",
            170.. => "mp3-192",
            1.. => "mp3-128",
            0 => "mp3",
        },
        _ => "audio-unknown",
    };
    quality::by_id(id)
}

static DISC_DIR: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)^(?:cd|disc|disk|dvd)\s*[-_.]?\s*(\d{1,2})\b").unwrap());
static LEADING_NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*(?:(\d)[-.](\d{1,2})|(\d{1,3}))(?:[\s._)\]-]|$)").unwrap());
static DASHED_NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"\s-\s(\d{1,2})\s?[-.]\s").unwrap());

/// Disc and track numbers from a file's name and folder: "CD2/03 Title.flac", "2-03 - Title.flac",
/// "Artist - Album - 03 - Title.mp3".
pub fn numbers_from_name(p: &Path) -> (Option<i64>, Option<i64>) {
    let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let disc_dir = p.parent().and_then(|d| d.file_name()).and_then(|d| DISC_DIR.captures(&d.to_string_lossy()).and_then(|c| c[1].parse().ok()));
    if let Some(c) = LEADING_NUMBER.captures(&stem) {
        if let (Some(d), Some(n)) = (c.get(1), c.get(2)) {
            return (disc_dir.or(d.as_str().parse().ok()), n.as_str().parse().ok());
        }
        if let Some(n) = c.get(3).and_then(|n| n.as_str().parse::<i64>().ok()) {
            // "203" is disc 2, track 3 (only from names: tags say it plainly)
            if n >= 100 && disc_dir.is_none() {
                return (Some(n / 100), Some(n % 100));
            }
            return (disc_dir, Some(n));
        }
    }
    let n = DASHED_NUMBER.captures(&stem).and_then(|c| c[1].parse().ok());
    (disc_dir, n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layouts() {
        let dir = std::env::temp_dir().join(format!("libfish-music-scan-{}", std::process::id()));
        let mk = |p: &str| {
            let p = dir.join(p);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, b"x").unwrap();
        };
        mk("Radiohead/OK Computer (1997)/01 - Airbag.flac");
        mk("Radiohead/OK Computer (1997)/cover.jpg");
        mk("Radiohead/Kid A/01.mp3");
        mk("Radiohead/Creep.mp3");
        mk("Björk - Homogenic/01.flac");
        mk("Pink Floyd - The Wall/CD1/01.flac");
        mk("Pink Floyd - The Wall/CD2/01.flac");
        mk("Bob Dylan/Albums/(1963) Bob Dylan - Freewheelin/01.flac");
        mk("Bob Dylan/Albums/(1965) Bob Dylan - Highway 61 Revisited/CD1/01.flac");
        mk("Bob Dylan/Singles/Like a Rolling Stone.flac");
        mk("Bob Dylan/Blonde on Blonde/Scans/front.jpg");
        mk("Bob Dylan/Blonde on Blonde/01.flac");
        match layout(&dir.join("Radiohead")) {
            Layout::Artist(g) => {
                let names: Vec<(&str, usize)> = g.iter().map(|g| (g.name.as_str(), g.files.len())).collect();
                assert_eq!(names, vec![("", 1), ("Kid A", 1), ("OK Computer (1997)", 1)]);
            }
            Layout::Album(_) => panic!("an artist folder"),
        }
        match layout(&dir.join("Bob Dylan")) {
            Layout::Artist(g) => {
                let names: Vec<&str> = g.iter().map(|g| g.name.as_str()).collect();
                assert_eq!(names, vec!["(1963) Bob Dylan - Freewheelin", "(1965) Bob Dylan - Highway 61 Revisited", "Blonde on Blonde", "Singles"]);
            }
            Layout::Album(_) => panic!("an artist folder with category folders"),
        }
        assert!(matches!(layout(&dir.join("Björk - Homogenic")), Layout::Album(g) if g.files.len() == 1));
        assert!(matches!(layout(&dir.join("Pink Floyd - The Wall")), Layout::Album(g) if g.files.len() == 2));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn albums_from_folder_names() {
        assert_eq!(album_from_folder("(1974) Aerosmith - Get Your Wings [24Bit-96kHz]", "Aerosmith"), ("Get Your Wings".into(), Some(1974)));
        assert_eq!(album_from_folder(" (1967) Al Green - Back Up Train [FLAC 16 bit-44100Hz]", "Al Green"), ("Back Up Train".into(), Some(1967)));
        assert_eq!(album_from_folder("(1973) Aerosmith - Aerosmith [24Bit-96kHz]", "Aerosmith"), ("Aerosmith".into(), Some(1973)));
        assert_eq!(album_from_folder("OK Computer (1997)", "Radiohead"), ("OK Computer".into(), Some(1997)));
        assert_eq!(album_from_folder("1997 - OK Computer", "Radiohead"), ("OK Computer".into(), Some(1997)));
        assert_eq!(album_from_folder("[1995] Adrenaline", "Deftones"), ("Adrenaline".into(), Some(1995)));
        assert_eq!(album_from_folder("Kid A", "Radiohead"), ("Kid A".into(), None));
        assert_eq!(local_id(&["Elvis PresleY"]), "local:elvispresley");
        assert!(is_local("local:x") && !is_local("a74b1b7f-71a5-4011-9441-d0b5e4122711"));
    }

    #[test]
    fn helpers() {
        assert!(is_disc_folder("CD1") && is_disc_folder("Disc 2") && is_disc_folder("disk-3") && !is_disc_folder("Discovery"));
        assert_eq!(most_common([Some("a".into()), Some("b".into()), Some("b".into()), None].into_iter()), Some("b".into()));
        assert!(same_name("The Beatles", "Beatles") && same_name("AC/DC", "ACDC") && !same_name("Radiohead", "Radioheads"));
        assert_eq!(words("Collector's Édition & the Rest"), vec!["collectors", "edition", "rest"]);
    }
}

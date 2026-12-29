// crates/libfish-scan/src/quality.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Video and audio quality ladders and their ranking.

//! The quality ladders. Rank decides "better": a higher rank is preferred. Video and audio
//! qualities share one list (audio ranks start at 100) but are only ever compared within a kind:
//! a quality profile holds qualities of one kind.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Quality {
    pub id: &'static str,
    pub name: &'static str,
    pub resolution: u32,
    pub source: &'static str,
    pub rank: u32,
    /// "video" or "audio".
    pub kind: &'static str,
}

impl From<Quality> for libfish_model::Quality {
    fn from(q: Quality) -> Self {
        use libfish_model::QualityKind as K;
        libfish_model::Quality {
            id: q.id.into(),
            name: q.name.into(),
            resolution: q.resolution,
            source: q.source.into(),
            rank: q.rank,
            kind: match q.kind {
                "audio" => K::Audio,
                "ebook" => K::Ebook,
                "audiobook" => K::Audiobook,
                _ => K::Video,
            },
        }
    }
}

macro_rules! q {
    ($id:literal, $name:literal, $res:literal, $src:literal, $rank:literal) => {
        Quality { id: $id, name: $name, resolution: $res, source: $src, rank: $rank, kind: "video" }
    };
}

macro_rules! a {
    ($id:literal, $name:literal, $src:literal, $rank:literal) => {
        Quality { id: $id, name: $name, resolution: 0, source: $src, rank: $rank, kind: "audio" }
    };
}

macro_rules! b {
    ($id:literal, $name:literal, $kind:literal, $rank:literal) => {
        Quality { id: $id, name: $name, resolution: 0, source: $kind, rank: $rank, kind: $kind }
    };
}

pub const ALL: &[Quality] = &[
    q!("unknown", "Unknown", 0, "unknown", 0),
    // Pre-release copies, ranked below everything else as in Radarr. No default profile allows them.
    q!("workprint", "WORKPRINT", 0, "workprint", 1),
    q!("cam", "CAM", 0, "cam", 2),
    q!("telesync", "TELESYNC", 0, "telesync", 3),
    q!("telecine", "TELECINE", 0, "telecine", 4),
    q!("dvdscr", "DVDSCR", 480, "screener", 5),
    q!("sdtv", "SDTV", 480, "tv", 6),
    q!("dvd", "DVD", 480, "dvd", 7),
    q!("webrip-480p", "WEBRip-480p", 480, "webrip", 8),
    q!("webdl-480p", "WEBDL-480p", 480, "webdl", 9),
    q!("hdtv-720p", "HDTV-720p", 720, "tv", 10),
    q!("webrip-720p", "WEBRip-720p", 720, "webrip", 11),
    q!("webdl-720p", "WEBDL-720p", 720, "webdl", 12),
    q!("bluray-720p", "Bluray-720p", 720, "bluray", 13),
    q!("hdtv-1080p", "HDTV-1080p", 1080, "tv", 14),
    q!("webrip-1080p", "WEBRip-1080p", 1080, "webrip", 15),
    q!("webdl-1080p", "WEBDL-1080p", 1080, "webdl", 16),
    q!("bluray-1080p", "Bluray-1080p", 1080, "bluray", 17),
    q!("remux-1080p", "Remux-1080p", 1080, "remux", 18),
    q!("hdtv-2160p", "HDTV-2160p", 2160, "tv", 19),
    q!("webrip-2160p", "WEBRip-2160p", 2160, "webrip", 20),
    q!("webdl-2160p", "WEBDL-2160p", 2160, "webdl", 21),
    q!("bluray-2160p", "Bluray-2160p", 2160, "bluray", 22),
    q!("remux-2160p", "Remux-2160p", 2160, "remux", 23),
    // Music, as Lidarr ranks it. "MP3" is an MP3 release that doesn't say its bitrate (most scene
    // releases: usually V0 or 320). "Unknown audio" names no format at all; once imported, the
    // files' own quality is recorded.
    a!("audio-unknown", "Unknown audio", "unknown", 100),
    a!("mp3-128", "MP3-128", "lossy", 101),
    a!("mp3-192", "MP3-192", "lossy", 102),
    a!("mp3-vbr-v2", "MP3-VBR-V2", "lossy", 103),
    a!("mp3", "MP3", "lossy", 104),
    a!("aac", "AAC", "lossy", 105),
    a!("ogg", "OGG Vorbis/Opus", "lossy", 106),
    a!("mp3-256", "MP3-256", "lossy", 107),
    a!("mp3-vbr-v0", "MP3-VBR-V0", "lossy", 108),
    a!("mp3-320", "MP3-320", "lossy", 109),
    a!("alac", "ALAC", "lossless", 110),
    a!("wav", "WAV", "lossless", 111),
    a!("flac", "FLAC", "lossless", 112),
    a!("flac-24", "FLAC 24bit", "lossless", 113),
    // Ebooks (rank 200+) and audiobooks (250+).
    b!("ebook-unknown", "Unknown ebook", "ebook", 200),
    b!("pdf", "PDF", "ebook", 201),
    b!("mobi", "MOBI", "ebook", 202),
    b!("azw3", "AZW3", "ebook", 203),
    b!("epub", "EPUB", "ebook", 204),
    b!("audiobook-unknown", "Unknown audiobook", "audiobook", 250),
    b!("audiobook-mp3", "MP3", "audiobook", 251),
    b!("audiobook-m4b", "M4B", "audiobook", 252),
    b!("audiobook-flac", "FLAC", "audiobook", 253),
];

pub const UNKNOWN: Quality = ALL[0];

pub fn by_id(id: &str) -> Quality {
    ALL.iter().copied().find(|q| q.id == id).unwrap_or(UNKNOWN)
}

pub fn is_valid_id(id: &str) -> bool {
    ALL.iter().any(|q| q.id == id)
}

/// Pick the ladder entry for a parsed source + resolution.
pub fn from_parts(source: &str, resolution: u32) -> Quality {
    let res = match resolution {
        0 => None,
        r if r >= 2000 => Some(2160),
        r if r >= 1000 => Some(1080),
        r if r >= 700 => Some(720),
        _ => Some(480),
    };
    let id = match (source, res) {
        // Whatever resolution they claim, these stay what they are.
        ("workprint", _) => "workprint",
        ("cam", _) => "cam",
        ("telesync", _) => "telesync",
        ("telecine", _) => "telecine",
        ("screener", _) => "dvdscr",
        ("remux", Some(2160)) => "remux-2160p",
        ("remux", _) => "remux-1080p",
        ("bluray", Some(2160)) => "bluray-2160p",
        ("bluray", Some(1080)) | ("bluray", None) => "bluray-1080p",
        ("bluray", Some(720)) => "bluray-720p",
        ("bluray", Some(_)) => "dvd",
        ("webdl", Some(2160)) => "webdl-2160p",
        ("webdl", Some(1080)) | ("webdl", None) => "webdl-1080p",
        ("webdl", Some(720)) => "webdl-720p",
        ("webdl", Some(_)) => "webdl-480p",
        ("webrip", Some(2160)) => "webrip-2160p",
        ("webrip", Some(1080)) | ("webrip", None) => "webrip-1080p",
        ("webrip", Some(720)) => "webrip-720p",
        ("webrip", Some(_)) => "webrip-480p",
        ("tv", Some(2160)) => "hdtv-2160p",
        ("tv", Some(1080)) => "hdtv-1080p",
        ("tv", Some(720)) => "hdtv-720p",
        ("tv", _) => "sdtv",
        ("dvd", _) => "dvd",
        (_, Some(2160)) => "webdl-2160p",
        (_, Some(1080)) => "webdl-1080p",
        (_, Some(720)) => "webdl-720p",
        (_, Some(_)) => "sdtv",
        _ => "unknown",
    };
    by_id(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranks_are_unique_and_ordered() {
        for w in ALL.windows(2) {
            assert!(w[0].rank < w[1].rank);
        }
    }

    #[test]
    fn mapping() {
        assert_eq!(from_parts("bluray", 1080).id, "bluray-1080p");
        assert_eq!(from_parts("webdl", 2160).id, "webdl-2160p");
        assert_eq!(from_parts("tv", 480).id, "sdtv");
        assert_eq!(from_parts("", 0).id, "unknown");
        assert_eq!(from_parts("", 720).id, "webdl-720p");
        assert_eq!(from_parts("cam", 1080).id, "cam");
    }

    #[test]
    fn kinds() {
        assert!(
            by_id("flac").kind == "audio"
                && by_id("bluray-1080p").kind == "video"
                && by_id("epub").kind == "ebook"
                && by_id("audiobook-m4b").kind == "audiobook"
        );
        assert!(ALL.iter().filter(|q| q.kind == "audio").all(|q| q.rank >= 100));
    }
}

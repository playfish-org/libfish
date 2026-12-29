// crates/libfish-scan/src/parser.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Release and file name parser: title, year, season, episodes, quality and repacks.

//! Release-title parsing: title, year, season/episodes, quality, and proper/repack.

use crate::quality::{self, Quality};
use once_cell::sync::Lazy;
use regex::Regex;

#[derive(Debug, Clone, PartialEq)]
pub struct ParsedRelease {
    pub title: String,
    pub clean_title: String,
    pub year: Option<i32>,
    pub season: Option<i32>,
    pub episodes: Vec<i32>,
    pub full_season: bool,
    /// Multi-season or "complete series" pack.
    pub multi_season: bool,
    pub quality: Quality,
    pub proper: bool,
    /// Anime-style absolute episode numbers ("[Group] Show - 1071"), when there's no season.
    pub absolute: Vec<i32>,
}

static SXXEYY: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bS(\d{1,2})((?:[ ._-]?E\d{1,3})+)(?:[ ._-]?-[ ._-]?E?(\d{1,3}))?\b").unwrap());
static EP_NUM: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)E(\d{1,3})").unwrap());
static NXNN: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(\d{1,2})x(\d{2,3})\b").unwrap());
static SEASON_RANGE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bS(\d{1,2})[ ._-]?-[ ._-]?S?(\d{1,2})\b").unwrap());
static SEASON_ONLY: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bS(\d{1,2})\b").unwrap());
static SEASON_WORD: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bSeason[ ._-]?(\d{1,2})\b").unwrap());
static COMPLETE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bcomplete[ ._-]?(series|collection)\b").unwrap());
static YEAR: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b(19[2-9]\d|20\d{2})\b").unwrap());
static RES: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(2160p|4k|uhd|1080[pi]|720p|576p|480p|360p)\b").unwrap());
static PROPER: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(proper|repack|rerip)\b").unwrap());
// Pre-release sources. "TS"/"TC" need a separator on both sides, so a ".ts" file extension doesn't count.
static CAM: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(cam|camrip|cam-rip|hdcam|hd-cam)\b").unwrap());
static TELESYNC: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(telesync|hdts|hd-ts|pdvd|predvdrip)\b|[ ._\[(-]ts[ ._\])-]").unwrap());
static TELECINE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(telecine|hdtc|hd-tc)\b|[ ._\[(-]tc[ ._\])-]").unwrap());
static SCREENER: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(dvdscr|dvd-scr|bdscr|bd-scr|webscr|scr|screener)\b").unwrap());
static WORKPRINT: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(workprint|wp)\b").unwrap());
static REMUX: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bremux\b").unwrap());
static BLURAY: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(blu-?ray|bdrip|brrip|bd25|bd50|bdremux|uhd[ ._-]?bluray)\b").unwrap());
static WEBDL: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(web-?dl|webdl|amzn|nf|dsnp|hmax|atvp|hulu|itunes|web)\b").unwrap());
static WEBRIP: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(web-?rip|webrip)\b").unwrap());
static HDTV: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(hdtv|pdtv|sdtv|dsr|tvrip)\b").unwrap());
static DVD: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\b(dvdrip|dvd|dvd5|dvd9|dvdr)\b").unwrap());
/// A fansub group in front: "[SubsPlease] One Piece - 1071 (1080p)".
static LEADING_GROUP: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*\[[^\]]*\]\s*").unwrap());
/// "Show - 05", "Show - 01-12", "Show - 1071v2", "Show E05", "Show Ep 05": absolute numbering.
static ABSOLUTE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)(?:\s-\s|\bE(?:p(?:isode)?)?[ .]?)(\d{2,4})(?:v\d)?(?:\s?[-~]\s?(\d{2,4})(?:v\d)?)?(?:[\s\[(.]|$)").unwrap());
/// Tokens that mark the end of the title part when no year/episode marker exists.
static TITLE_END: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)\b(2160p|4k|uhd|1080[pi]|720p|576p|480p|bluray|blu-ray|web-?dl|webrip|web|hdtv|dvdrip|remux|x264|x265|h\.?264|h\.?265|hevc)\b").unwrap()
});

pub fn parse(raw: &str) -> ParsedRelease {
    let name = raw.trim();
    // The title starts after a fansub group tag.
    let start = LEADING_GROUP.find(name).map(|m| m.end()).filter(|&e| e < name.len()).unwrap_or(0);
    let mut cut = name.len();
    let mut season = None;
    let mut episodes = Vec::new();
    let mut full_season = false;
    let mut multi_season = false;

    if let Some(c) = SXXEYY.captures(name) {
        let m = c.get(0).unwrap();
        cut = cut.min(m.start());
        season = c[1].parse().ok();
        let eps: Vec<i32> = EP_NUM.captures_iter(&c[2]).filter_map(|e| e[1].parse().ok()).collect();
        let last = c.get(3).and_then(|e| e.as_str().parse::<i32>().ok());
        episodes = expand_episodes(&eps, last);
    } else if let Some(c) = NXNN.captures(name) {
        cut = cut.min(c.get(0).unwrap().start());
        season = c[1].parse().ok();
        episodes = vec![c[2].parse().unwrap_or(0)];
    } else if let Some(c) = SEASON_RANGE.captures(name) {
        cut = cut.min(c.get(0).unwrap().start());
        season = c[1].parse().ok();
        multi_season = true;
        full_season = true;
    } else if let Some(c) = SEASON_ONLY.captures(name).or_else(|| SEASON_WORD.captures(name)) {
        cut = cut.min(c.get(0).unwrap().start());
        season = c[1].parse().ok();
        full_season = true;
    }
    if let Some(m) = COMPLETE.find(name) {
        cut = cut.min(m.start());
        if season.is_none() {
            multi_season = true;
            full_season = true;
        }
    }

    // Anime: "[Group] Show - 1071 (1080p)". Only without a season, and never a year.
    let mut absolute = Vec::new();
    if season.is_none()
        && !multi_season
        && let Some(c) = ABSOLUTE.captures(&name[start..])
    {
        let first: i32 = c[1].parse().unwrap_or(0);
        let last: Option<i32> = c.get(2).and_then(|m| m.as_str().parse().ok());
        let is_year = |n: i32| c[1].len() == 4 && (1900..2100).contains(&n);
        if first > 0 && !is_year(first) {
            absolute = match last {
                Some(l) if l > first && l - first < 500 => (first..=l).collect(),
                _ => vec![first],
            };
            cut = cut.min(start + c.get(0).unwrap().start());
        }
    }

    // Year: the last year-looking token before the quality tokens (so "Blade Runner 2049 2017" works).
    // A year at position 0 is part of the title ("2001 A Space Odyssey").
    let mut year = None;
    let mut year_start = None;
    let title_end = TITLE_END.find(name).map(|t| t.start());
    for m in YEAR.find_iter(name) {
        if m.start() == 0 {
            continue;
        }
        if season.is_some() && m.start() > cut {
            break;
        }
        if title_end.is_some_and(|t| m.start() > t) {
            break;
        }
        year = m.as_str().parse().ok();
        year_start = Some(m.start());
    }
    if season.is_none()
        && let Some(ys) = year_start
    {
        cut = cut.min(ys);
    }
    if season.is_none()
        && year.is_none()
        && let Some(m) = TITLE_END.find(name)
    {
        cut = cut.min(m.start());
    }

    let title = clean_spacing(&name[start.min(cut)..cut]);
    // Pre-release tags only count after the title, so a film called "Cam" isn't a camcorder copy.
    let quality = detect_quality(name, &name[cut.min(name.len())..]);
    ParsedRelease {
        clean_title: clean_title(&title),
        title,
        year,
        season,
        episodes,
        full_season,
        multi_season,
        quality,
        proper: PROPER.is_match(name),
        absolute,
    }
}

fn expand_episodes(eps: &[i32], range_end: Option<i32>) -> Vec<i32> {
    let mut out: Vec<i32> = eps.to_vec();
    // "S01E01-E03" / "S01E01-03": range end; "S01E01E02E03": explicit list.
    let end = range_end.or_else(|| if eps.len() == 2 { Some(eps[1]) } else { None });
    if let (Some(&first), Some(end)) = (eps.first(), end)
        && end > first
        && end - first < 50
    {
        out = (first..=end).collect();
    }
    out.sort_unstable();
    out.dedup();
    out
}

fn detect_quality(name: &str, after_title: &str) -> Quality {
    let resolution = RES
        .captures(name)
        .map(|c| match c[1].to_ascii_lowercase().as_str() {
            "2160p" | "4k" | "uhd" => 2160,
            "1080p" | "1080i" => 1080,
            "720p" => 720,
            _ => 480,
        })
        .unwrap_or(0);
    // Pre-release sources first: "1080p.HDCAM" or "WEB.TS" is still a camcorder copy.
    let source = if WORKPRINT.is_match(after_title) {
        "workprint"
    } else if CAM.is_match(after_title) {
        "cam"
    } else if TELESYNC.is_match(after_title) {
        "telesync"
    } else if TELECINE.is_match(after_title) {
        "telecine"
    } else if SCREENER.is_match(after_title) {
        "screener"
    } else if REMUX.is_match(name) {
        "remux"
    } else if BLURAY.is_match(name) {
        "bluray"
    } else if WEBRIP.is_match(name) {
        "webrip"
    } else if WEBDL.is_match(name) {
        "webdl"
    } else if HDTV.is_match(name) {
        "tv"
    } else if DVD.is_match(name) {
        "dvd"
    } else {
        ""
    };
    quality::from_parts(source, resolution)
}

fn clean_spacing(s: &str) -> String {
    let replaced: String = s.chars().map(|c| if c == '.' || c == '_' { ' ' } else { c }).collect();
    let trimmed = replaced.trim_matches(|c: char| c.is_whitespace() || c == '-' || c == '(' || c == '[');
    trimmed.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Normalised title for comparisons: lowercase alphanumerics, "&" == "and", no leading "the".
pub fn clean_title(s: &str) -> String {
    let lower = s.to_lowercase().replace('&', " and ");
    let words: Vec<String> = lower.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(deunicode_basic).collect();
    let words: Vec<&str> = words
        .iter()
        .map(|s| s.as_str())
        .enumerate()
        .filter(|(i, w)| !(*i == 0 && *w == "the") && *w != "a" && *w != "an" && *w != "and")
        .map(|(_, w)| w)
        .collect();
    words.join("")
}

fn deunicode_basic(w: &str) -> String {
    w.chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ä' | 'å' | 'ã' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'ø' | 'õ' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            other => other,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pre_release_sources() {
        let q = |n: &str| parse(n).quality.id;
        assert_eq!(q("Dune.Part.Three.2026.1080p.CAM.EN-OnlyFlix"), "cam");
        assert_eq!(q("Dune.Part.Three.2026.camrip.1080p.mp4"), "cam");
        assert_eq!(q("Some.Movie.2026.HDCAM.x264-GRP"), "cam");
        assert_eq!(q("Some Movie 2026 1080p HDTS x264"), "telesync");
        assert_eq!(q("Some.Movie.2026.TS.XviD-GRP"), "telesync");
        assert_eq!(q("Some.Movie.2026.TELECINE.x264"), "telecine");
        assert_eq!(q("Some.Movie.2026.DVDSCR.x264"), "dvdscr");
        assert_eq!(q("Some.Movie.2026.WORKPRINT.XviD"), "workprint");
        // Titles and file extensions are not sources.
        assert_eq!(q("Cam.2018.1080p.WEB-DL.DDP5.1-GRP"), "webdl-1080p");
        assert_eq!(q("Some.Show.S01E01.1080p.WEB-DL.ts"), "webdl-1080p");
        assert_eq!(q("Scream.1996.1080p.BluRay.x264"), "bluray-1080p");
    }

    #[test]
    fn anime_absolute_numbers() {
        let p = parse("[SubsPlease] One Piece - 1071 (1080p) [ABCD1234].mkv");
        assert_eq!((p.title.as_str(), p.season, p.absolute.clone()), ("One Piece", None, vec![1071]));
        assert!(p.quality.id.ends_with("1080p"));
        let p = parse("[Erai-raws] Jujutsu Kaisen - 05v2 [1080p][Multiple Subtitle]");
        assert_eq!((p.title.as_str(), p.absolute.clone()), ("Jujutsu Kaisen", vec![5]));
        let p = parse("[Judas] Mob Psycho 100 - 01-12 (Batch) [1080p]");
        assert_eq!((p.title.as_str(), p.absolute.len()), ("Mob Psycho 100", 12));
        // A season wins, and a group tag no longer sticks to the title.
        let p = parse("[SubsPlease] Frieren S01E05 (1080p)");
        assert_eq!((p.title.as_str(), p.season, p.episodes.clone(), p.absolute.len()), ("Frieren", Some(1), vec![5], 0));
        // Movies keep their years and numbers.
        assert!(parse("Blade.Runner.2049.2017.1080p.BluRay.x264").absolute.is_empty());
        assert!(parse("Ocean's Eleven - 2001 1080p").absolute.is_empty());
        assert_eq!(parse("300 - Rise of an Empire 2014 1080p").absolute, Vec::<i32>::new());
    }

    #[test]
    fn movie() {
        let p = parse("The.Matrix.1999.1080p.BluRay.x264-GROUP");
        assert_eq!(p.title, "The Matrix");
        assert_eq!(p.year, Some(1999));
        assert_eq!(p.quality.id, "bluray-1080p");
        assert_eq!(p.season, None);
        assert_eq!(p.clean_title, "matrix");
    }

    #[test]
    fn movie_with_year_in_title() {
        let p = parse("Blade.Runner.2049.2017.2160p.UHD.BluRay.REMUX.HDR.HEVC-FGT");
        assert_eq!(p.title, "Blade Runner 2049");
        assert_eq!(p.year, Some(2017));
        assert_eq!(p.quality.id, "remux-2160p");
    }

    #[test]
    fn movie_leading_year() {
        let p = parse("2001.A.Space.Odyssey.1968.720p.BluRay");
        assert_eq!(p.title, "2001 A Space Odyssey");
        assert_eq!(p.year, Some(1968));
    }

    #[test]
    fn episode() {
        let p = parse("Severance.S02E03.1080p.ATVP.WEB-DL.DDP5.1.H.264-NTb");
        assert_eq!(p.title, "Severance");
        assert_eq!(p.season, Some(2));
        assert_eq!(p.episodes, vec![3]);
        assert!(!p.full_season);
        assert_eq!(p.quality.id, "webdl-1080p");
    }

    #[test]
    fn multi_episode() {
        assert_eq!(parse("Show.S01E01E02.720p.HDTV").episodes, vec![1, 2]);
        assert_eq!(parse("Show.S01E01-E03.720p.HDTV").episodes, vec![1, 2, 3]);
        assert_eq!(parse("Show S01E05-07 WEBRip").episodes, vec![5, 6, 7]);
        assert_eq!(parse("Show.1x05.HDTV").episodes, vec![5]);
    }

    #[test]
    fn season_pack() {
        let p = parse("The.Office.US.S03.1080p.BluRay.x265-RARBG");
        assert_eq!(p.title, "The Office US");
        assert_eq!(p.season, Some(3));
        assert!(p.full_season);
        assert!(p.episodes.is_empty());
        let p = parse("Firefly Season 1 Complete 720p");
        assert_eq!(p.season, Some(1));
        assert!(p.full_season);
    }

    #[test]
    fn series_with_year() {
        let p = parse("Doctor.Who.2005.S10E01.720p.HDTV");
        assert_eq!(p.title, "Doctor Who 2005");
        assert_eq!(p.season, Some(10));
        assert_eq!(p.quality.id, "hdtv-720p");
    }

    #[test]
    fn webrip_and_proper() {
        let p = parse("Movie.Name.2020.PROPER.720p.WEBRip.x264");
        assert_eq!(p.quality.id, "webrip-720p");
        assert!(p.proper);
    }

    #[test]
    fn clean_titles() {
        assert_eq!(clean_title("Law & Order: SVU"), clean_title("Law and Order SVU"));
        assert_eq!(clean_title("Amélie"), "amelie");
    }
}

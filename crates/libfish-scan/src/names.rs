// crates/libfish-scan/src/names.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Folder and file names to titles, years, episode numbers and TMDB matches.

//! What a folder or file is, from its name: "Title (Year)", maybe with a "{tmdb-123}" tag, or a
//! release name; episode numbers ("S01E02", "1x02", or "E02" in a "Season 1" folder); and the
//! TMDB entry that is clearly that title, if one is.

use crate::disk::file_name;
use crate::parser;
use crate::tmdb::{self, SearchItem, Tmdb};
use once_cell::sync::Lazy;
use regex::Regex;
use std::collections::HashSet;
use std::path::Path;

#[derive(Debug, Clone, PartialEq)]
pub struct Guess {
    pub title: String,
    pub year: Option<i64>,
    pub tmdb_id: Option<i64>,
}

static TMDB_TAG: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)[\[{(]\s*tmdb(?:id)?\s*[-=: ]\s*(\d+)\s*[\]})]").unwrap());
static OTHER_TAG: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)[\[{(]\s*(?:imdb|tvdb)(?:id)?\s*[-=: ][^\]})]*[\]})]").unwrap());
static PLEX_STYLE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^(.+?)\s*\(((?:19|20)\d{2})\)").unwrap());
/// Edition and version words that are not part of the title.
static EDITION: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)\b(?:extended(?: (?:cut|edition))?|unrated|uncut|remastered|imax|theatrical(?: cut)?|director'?s'? ?cut|dc|special edition|super duper cut|upscaled|repack|v\d)\b").unwrap()
});
static BARE_YEAR: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b(?:19|20)\d{2}\b").unwrap());
/// Empty brackets, and country tags that tell remakes apart ("(US)") but aren't in TMDB's title.
static EMPTY_PARENS: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\(\s*(?:us|uk|au|ca|nz)?\s*\)|\[\s*\]").unwrap());

/// A title without edition words and the separators they leave behind.
pub fn tidy(title: &str) -> String {
    let t = EDITION.replace_all(title, " ");
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    t.trim_matches(|c: char| c == '-' || c == '.' || c == '_' || c == ',' || c.is_whitespace()).to_string()
}

/// Read a title, year and maybe a TMDB id out of a folder or file name.
pub fn identify(name: &str) -> Guess {
    let tmdb_id = TMDB_TAG.captures(name).and_then(|c| c[1].parse().ok());
    let without_ids = TMDB_TAG.replace_all(name, "").into_owned();
    let without_ids = OTHER_TAG.replace_all(&without_ids, "").into_owned();
    let rest = EMPTY_PARENS.replace_all(&without_ids, "").trim().to_string();
    if let Some(c) = PLEX_STYLE.captures(&rest) {
        return Guess { title: tidy(&c[1]), year: c[2].parse().ok(), tmdb_id };
    }
    // "Title 2009 (1080p …)", "Title.2009.1080p…": the first plausible year after some title.
    let latest = chrono::Datelike::year(&chrono::Utc::now()) as i64 + 2;
    for m in BARE_YEAR.find_iter(&rest) {
        let year: i64 = m.as_str().parse().unwrap_or(0);
        let title = tidy(&rest[..m.start()].replace(['.', '_'], " "));
        if year <= latest && !title.is_empty() {
            return Guess { title, year: Some(year), tmdb_id };
        }
    }
    let p = parser::parse(&rest);
    let title = if p.title.trim().is_empty() { rest.clone() } else { p.title.clone() };
    Guess { title: tidy(&title), year: p.year.map(i64::from), tmdb_id }
}

/// Titles to try on TMDB, best first: the whole title, then each side of a " - "
/// ("Sinbad the Sailor - Fantasy", "Star Wars Episode VII - The Force Awakens").
pub fn candidates(g: &Guess) -> Vec<Guess> {
    let mut out = vec![Guess { title: g.title.clone(), year: g.year, tmdb_id: None }];
    if g.year.is_some()
        && let Some((left, right)) = g.title.split_once(" - ")
    {
        for part in [left, right] {
            let part = tidy(part);
            if part.len() >= 3 && !out.iter().any(|c| c.title == part) {
                out.push(Guess { title: part, year: g.year, tmdb_id: None });
            }
        }
    }
    out
}

/// The search result that is clearly this title, if one is.
pub fn pick(results: &[SearchItem], g: &Guess, year_slack: i64) -> Option<i64> {
    let want = parser::clean_title(&g.title);
    let year_ok = |r: &SearchItem| match g.year {
        None => true,
        Some(y) => tmdb::year_of(&r.release_date).is_some_and(|ry| (ry - y).abs() <= year_slack),
    };
    let same_title = |r: &SearchItem| [&r.title, &r.original_title].iter().any(|t| t.as_deref().is_some_and(|t| parser::clean_title(t) == want));
    // Of the results with this exact title, the one closest to the year (remakes share titles).
    let distance = |r: &SearchItem| match (g.year, tmdb::year_of(&r.release_date)) {
        (Some(y), Some(ry)) => (ry - y).abs(),
        _ => 0,
    };
    if let Some(r) = results.iter().filter(|r| same_title(r) && year_ok(r)).min_by_key(|r| distance(r)) {
        return Some(r.id);
    }
    // A folder named in another language: trust TMDB's top hit when the year agrees exactly.
    // Not when the hit's title holds every word of ours: then it's a longer title about the same
    // thing ("James Bond Spectre" → "James Bond's Spectre with Jonathan Ross", a TV special).
    match (results.first(), g.year) {
        (Some(r), Some(y)) if tmdb::year_of(&r.release_date) == Some(y) && !extends(r.title.as_deref().unwrap_or(""), &g.title) => Some(r.id),
        _ => None,
    }
}

/// A result of exactly this year whose title is ours but for a slip or two ("Avatar - 1he Way of
/// Water" for "Avatar: The Way of Water"). Long titles only: in a short one a letter or two makes
/// another title ("Rocky II", "Rocky III").
pub fn pick_near(results: &[SearchItem], g: &Guess) -> Option<i64> {
    let year = g.year?;
    let want: Vec<char> = parser::clean_title(&g.title).chars().collect();
    let slips = (want.len() / 12).min(2);
    if slips == 0 {
        return None;
    }
    let near = |t: &Option<String>| t.as_deref().is_some_and(|t| edits(&parser::clean_title(t).chars().collect::<Vec<_>>(), &want) <= slips);
    let mut ids: Vec<i64> =
        results.iter().filter(|r| tmdb::year_of(&r.release_date) == Some(year) && (near(&r.title) || near(&r.original_title))).map(|r| r.id).collect();
    ids.dedup();
    // (Two titles both that close: neither is clearly it.)
    (ids.len() == 1).then(|| ids[0])
}

/// How many letters to change, add or take away to make one word into the other.
fn edits(a: &[char], b: &[char]) -> usize {
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut diag = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let up = row[j + 1];
            row[j + 1] = (diag + usize::from(ca != cb)).min(up + 1).min(row[j] + 1);
            diag = up;
        }
    }
    row[b.len()]
}

/// The title without words that mix letters and digits ("1he", "0f"): typos that keep TMDB's
/// search from finding anything. None when there are none.
fn without_slips(title: &str) -> Option<String> {
    let slip = |w: &str| w.chars().any(|c| c.is_ascii_digit()) && w.chars().any(|c| c.is_alphabetic());
    let words: Vec<&str> = title.split_whitespace().collect();
    let kept: Vec<&str> = words.iter().copied().filter(|w| !slip(w)).collect();
    (kept.len() < words.len() && !kept.is_empty()).then(|| kept.join(" "))
}

/// Our title without its first word, then without its first two ("James Bond Spectre" →
/// "Bond Spectre", "Spectre"), with the words left out: a series' name put before the title.
fn shorter(title: &str) -> Vec<(String, Vec<String>)> {
    let words: Vec<&str> = title.split_whitespace().collect();
    (1..=2.min(words.len().saturating_sub(1))).map(|n| (words[n..].join(" "), words[..n].iter().map(|w| w.to_lowercase()).collect())).collect()
}

/// A result of exactly this year titled just `title`, whose description names what was left out
/// of it (Spectre's mentions Bond): "James Bond Spectre" is Spectre. A word left out that's too
/// short to tell by ("The", "Mr") needn't be in it, but one must be.
pub fn pick_shorter(results: &[SearchItem], title: &str, left_out: &[String], year: i64) -> Option<i64> {
    let want = parser::clean_title(title);
    let telling: Vec<&String> = left_out.iter().filter(|w| w.chars().count() >= 4).collect();
    if want.is_empty() || telling.is_empty() {
        return None;
    }
    let named = |r: &SearchItem| {
        let about: HashSet<String> = r.overview.as_deref().unwrap_or("").to_lowercase().split(|c: char| !c.is_alphanumeric()).map(String::from).collect();
        telling.iter().any(|w| about.contains(w.as_str()))
    };
    let mut ids: Vec<i64> = results
        .iter()
        .filter(|r| {
            tmdb::year_of(&r.release_date) == Some(year)
                && [&r.title, &r.original_title].iter().any(|t| t.as_deref().is_some_and(|t| parser::clean_title(t) == want))
        })
        .filter(|r| named(r))
        .map(|r| r.id)
        .collect();
    ids.dedup();
    (ids.len() == 1).then(|| ids[0])
}

/// Every word of `ours` is in `theirs`.
fn extends(theirs: &str, ours: &str) -> bool {
    let words = |s: &str| s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect::<HashSet<_>>();
    let (theirs, ours) = (words(theirs), words(ours));
    !ours.is_empty() && ours.is_subset(&theirs)
}

/// The TMDB id of a movie ("movie") or series ("tv") by its guessed name. Ok(None): not on TMDB;
/// Err: the search failed (try again later).
pub async fn find_on_tmdb(tmdb: &Tmdb, g: &Guess, media_type: &str) -> anyhow::Result<Option<i64>> {
    if let Some(id) = g.tmdb_id {
        return Ok(Some(id));
    }
    if g.title.is_empty() {
        return Ok(None);
    }
    let search = |title: String, year| {
        let tmdb = tmdb.clone();
        let media_type = media_type.to_string();
        async move { if media_type == "movie" { tmdb.search_movie(&title, year).await } else { tmdb.search_tv(&title, year).await } }
    };
    // (What the searches with the year found: checked last for a title with a slip in it.)
    let mut seen = Vec::new();
    for (i, c) in candidates(g).iter().enumerate() {
        if c.year.is_some() {
            let found = search(c.title.clone(), c.year).await?;
            if let Some(id) = pick(&found, c, 0) {
                return Ok(Some(id));
            }
            seen.extend(found);
        }
        // Years in folder names are often off: festival or home-country premiere vs. TMDB's
        // release date (The Evil Dead: 1981 vs. 1983). Only for the whole title: half a title
        // needs the exact year to be trusted.
        if i == 0
            && let Some(id) = pick(&search(c.title.clone(), None).await?, c, 2)
        {
            return Ok(Some(id));
        }
    }
    // A typo in the name ("Avatar - 1he Way of Water"): a title of the same year that's ours but
    // for a letter or two, among what was found, or found without the garbled words.
    if g.year.is_some() {
        if let Some(id) = pick_near(&seen, g) {
            return Ok(Some(id));
        }
        if let Some(clean) = without_slips(&g.title)
            && let Some(id) = pick_near(&search(clean, g.year).await?, g)
        {
            return Ok(Some(id));
        }
        // A series' name before the title ("James Bond Spectre"): the title alone, when TMDB's
        // description names what was left out.
        for (title, left_out) in shorter(&g.title) {
            if let Some(year) = g.year
                && let Some(id) = pick_shorter(&search(title.clone(), g.year).await?, &title, &left_out, year)
            {
                return Ok(Some(id));
            }
        }
    }
    Ok(None)
}

/// The names to identify a movie by, best first. A video file named "Title (Year)" wins over its
/// folder: folders are often named before release ("Spider-Man 4 ()") or reused for another
/// movie, while the file is what Radarr (or Blofish) last renamed. Plex goes by the file too.
pub fn movie_guesses(folder: &str, video: &Path) -> Vec<Guess> {
    let from_folder = identify(folder);
    let stem = video.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let from_file = identify(&stem);
    let mut out = Vec::new();
    if from_file.year.is_some() || from_file.tmdb_id.is_some() {
        out.push(from_file);
    }
    if !out.iter().any(|g| g.title == from_folder.title && g.year == from_folder.year) {
        out.push(from_folder);
    }
    out
}

/// A movie's TMDB id from its folder's and video's names.
pub async fn match_movie(tmdb: &Tmdb, folder: &str, video: &Path) -> anyhow::Result<Option<i64>> {
    for g in movie_guesses(folder, video) {
        if let Some(id) = find_on_tmdb(tmdb, &g, "movie").await? {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

/// Episode numbers in a file name: "S01E02", "1x02", or "E02" inside a "Season 1" folder.
pub fn episode_of(path: &Path) -> Option<(i64, Vec<i64>)> {
    static SEASON_DIR: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)^(?:season|series|s)[ ._-]*(\d{1,3})$").unwrap());
    static BARE_EP: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)(?:^|[ ._-])e(?:p(?:isode)?)?[ ._-]?(\d{1,3})(?:[ ._-]|$)").unwrap());
    let name = file_name(path);
    let p = parser::parse(&name);
    if let Some(season) = p.season
        && !p.episodes.is_empty()
    {
        return Some((season as i64, p.episodes.iter().map(|&e| e as i64).collect()));
    }
    let dir = path.parent().map(file_name).unwrap_or_default();
    let season = if dir.eq_ignore_ascii_case("specials") { Some(0) } else { SEASON_DIR.captures(&dir).and_then(|c| c[1].parse().ok()) }?;
    let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ep = BARE_EP.captures(&stem).and_then(|c| c[1].parse().ok())?;
    Some((season, vec![ep]))
}

/// The episodes a series' files are, by their names: (season, episode).
pub fn episodes_in(videos: &[crate::disk::Video]) -> HashSet<(i64, i64)> {
    videos.iter().filter_map(|v| episode_of(&v.path)).flat_map(|(season, eps)| eps.into_iter().map(move |e| (season, e))).collect()
}

/// How many of those episodes a series on TMDB has (by its seasons' episode counts).
pub fn fit(seasons: &[tmdb::SeasonSummary], episodes: &HashSet<(i64, i64)>) -> usize {
    episodes.iter().filter(|(s, e)| seasons.iter().any(|x| x.season_number == *s && *e >= 1 && *e <= x.episode_count)).count()
}

/// An episode's title from its file name, when it has one after the episode number:
/// "Show - S01E02 - The Title.mkv", "Show.S01E02.The.Title.1080p.WEB-DL.mkv" → "The Title".
pub fn episode_title(path: &Path) -> Option<String> {
    static NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\bS\d{1,2}(?:[ ._-]?E\d{1,3})+(?:-E?\d{1,3})?\b|\b\d{1,2}x\d{2,3}\b").unwrap());
    let stem = path.file_stem()?.to_string_lossy().into_owned();
    let rest = &stem[NUMBER.find(&stem)?.end()..];
    let title = parser::parse(rest.trim_start_matches([' ', '.', '_', '-'])).title;
    let title = title.trim_matches([' ', '-']).to_string();
    (!title.is_empty()).then_some(title)
}

/// Does this folder of videos look like a series (some file has a season number)?
pub fn looks_like_series(videos: &[crate::disk::Video]) -> bool {
    videos.iter().any(|v| parser::parse(&file_name(&v.path)).season.is_some())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: i64, title: &str, date: &str) -> SearchItem {
        serde_json::from_value(serde_json::json!({ "id": id, "title": title, "release_date": date })).unwrap()
    }

    #[test]
    fn reads_folder_names() {
        assert_eq!(identify("The Matrix (1999)"), Guess { title: "The Matrix".into(), year: Some(1999), tmdb_id: None });
        assert_eq!(identify("1917 (2019)"), Guess { title: "1917".into(), year: Some(2019), tmdb_id: None });
        assert_eq!(identify("Blade Runner 2049 (2017) {tmdb-335984}"), Guess { title: "Blade Runner 2049".into(), year: Some(2017), tmdb_id: Some(335984) });
        assert_eq!(identify("Alien (1979) [imdbid-tt0078748] [tmdbid-348]").tmdb_id, Some(348));
        assert_eq!(identify("Alien (1979) [imdbid-tt0078748]").title, "Alien");
        let g = identify("The.Matrix.1999.1080p.BluRay.x264-GRP");
        assert_eq!((g.title.as_str(), g.year), ("The Matrix", Some(1999)));
        assert_eq!(identify("Breaking Bad"), Guess { title: "Breaking Bad".into(), year: None, tmdb_id: None });
        let t = |n: &str| {
            let g = identify(n);
            (g.title, g.year)
        };
        assert_eq!(t("Alien EXTENDED (1979) 2160p H265 10 bit ita eng AC3 5.1 sub ita eng Licdom"), ("Alien".into(), Some(1979)));
        assert_eq!(t("Inception - Directors Cut (2010)"), ("Inception".into(), Some(2010)));
        assert_eq!(t("Interstellar IMAX (2014) 2160p"), ("Interstellar".into(), Some(2014)));
        assert_eq!(t("Spider-Man Across the Spider-Verse v2 (2023)"), ("Spider-Man Across the Spider-Verse".into(), Some(2023)));
        assert_eq!(t("28 Years Later Part 2- The Bone Temple ()"), ("28 Years Later Part 2- The Bone Temple".into(), None));
        assert_eq!(t("Stargate (1994) DIRECTORS CUT 1080p BluRay"), ("Stargate".into(), Some(1994)));
        assert_eq!(t("Zombieland 2009  (1080p x265 q22 S78 Joy)"), ("Zombieland".into(), Some(2009)));
        assert_eq!(t("Whose Line Is It Anyway! (US)"), ("Whose Line Is It Anyway!".into(), None));
        assert_eq!(t("Blade.Runner.2049.2017.1080p.BluRay"), ("Blade Runner 2049".into(), Some(2017)));
        assert_eq!(t("1917.2019.1080p"), ("1917".into(), Some(2019)));
        assert_eq!(t("Captain America - The Winter Soldier 2014  (2160p x265 10bit S91 Joy)"), ("Captain America - The Winter Soldier".into(), Some(2014)));
        assert_eq!(t("Beverly.Hills.Cop.1984.REMASTERED.1080p.BluRay.H264.AAC-RBG"), ("Beverly Hills Cop".into(), Some(1984)));
        let sinbad = identify("Sinbad The Sailor - Fantasy 1947 Eng Rus Multi Subs [H264-mp4]");
        assert_eq!(sinbad.year, Some(1947));
        assert!(candidates(&sinbad).iter().any(|c| c.title == "Sinbad The Sailor"), "{:?}", candidates(&sinbad));
    }

    #[test]
    fn picks_only_clear_matches() {
        let g = identify("The Matrix (1999)");
        let res = vec![item(1, "The Matrix Reloaded", "2003-05-15"), item(603, "The Matrix", "1999-03-30")];
        assert_eq!(pick(&res, &g, 0), Some(603));
        // Off by a year: only with slack.
        let g = identify("The Matrix (2000)");
        assert_eq!(pick(&res[1..], &g, 0), None);
        assert_eq!(pick(&res[1..], &g, 1), Some(603));
        // No year and a different title: no guess.
        assert_eq!(pick(&[item(5, "Something Else", "2001-01-01")], &identify("Mystery"), 1), None);
        // Same title, several years: the closest one.
        let res = vec![item(10, "Dracula", "2025-07-30"), item(11, "Dracula", "1931-02-12"), item(12, "Dracula", "1992-11-13")];
        assert_eq!(pick(&res, &identify("Dracula (1992)"), 2), Some(12));
        // Top hit of the same year: trusted for another language, not for a longer title on ours.
        let res = vec![item(20, "James Bond's Spectre with Jonathan Ross", "2015-10-25")];
        assert_eq!(pick(&res, &identify("James.Bond.Spectre 2015 1080p BluRay x264 DTS-JYK"), 0), None);
        let res = vec![item(21, "The Intouchables", "2011-11-02")];
        assert_eq!(pick(&res, &identify("Intouchables (2011)"), 0), Some(21));
    }

    #[test]
    fn forgives_a_slip_in_a_long_title() {
        let g = identify("Avatar - 1he Way of Water (2022) REPACK.2160p.MA.WEBRip.7000MB.DDP5.1.x264-GalaxyRG");
        assert_eq!((g.title.as_str(), g.year), ("Avatar - 1he Way of Water", Some(2022)));
        let res = vec![item(19995, "Avatar", "2009-12-15"), item(76600, "Avatar: The Way of Water", "2022-12-14")];
        assert_eq!(pick(&res, &g, 0), None);
        assert_eq!(pick_near(&res, &g), Some(76600));
        // Only of the same year, and not for short titles.
        assert_eq!(pick_near(&res, &identify("Avatar - 1he Way of Water (2023)")), None);
        assert_eq!(pick_near(&[item(1, "Rocky II", "1979-06-15")], &identify("Rocky III (1979)")), None);
        // Nor when two titles are that close.
        let two = vec![item(1, "The Longest Way Home", "2001-01-01"), item(2, "The Longest Way Hone", "2001-01-01")];
        assert_eq!(pick_near(&two, &identify("The Longest Way Hoke (2001)")), None);
        assert_eq!(without_slips("Avatar - 1he Way of Water").as_deref(), Some("Avatar - Way of Water"));
        assert_eq!(without_slips("Blade Runner 2049"), None);
        assert_eq!(edits(&['a', 'b', 'c'], &['a', 'x', 'c', 'd']), 2);
    }

    #[test]
    fn finds_a_title_after_its_series_name() {
        let g = identify("James.Bond.Spectre 2015 1080p BluRay x264 DTS-JYK");
        let s = shorter(&g.title);
        assert_eq!(s[0], ("Bond Spectre".to_string(), vec!["james".to_string()]));
        assert_eq!(s[1], ("Spectre".to_string(), vec!["james".to_string(), "bond".to_string()]));
        let film = |overview: &str| -> SearchItem {
            serde_json::from_value(serde_json::json!({ "id": 206647, "title": "Spectre", "release_date": "2015-10-26", "overview": overview })).unwrap()
        };
        let bond = film("A cryptic message from Bond's past sends him on a trail to uncover a sinister organisation.");
        assert_eq!(pick_shorter(std::slice::from_ref(&bond), "Spectre", &s[1].1, 2015), Some(206647));
        // Not when the description doesn't name it, or the year is off.
        assert_eq!(pick_shorter(&[film("A ghost story.")], "Spectre", &s[1].1, 2015), None);
        assert_eq!(pick_shorter(std::slice::from_ref(&bond), "Spectre", &s[1].1, 2016), None);
        // A short word left out tells nothing.
        assert_eq!(pick_shorter(&[film("The Spectre.")], "Spectre", &["the".to_string()], 2015), None);
        assert!(shorter("Heat").is_empty());
    }

    #[test]
    fn prefers_the_file_name() {
        let g = movie_guesses("Spider-Man 4 ()", Path::new("/m/Spider-Man 4 ()/Spider-Man- Brand New Day (2026) Remux-2160p.mkv"));
        assert_eq!((g[0].title.as_str(), g[0].year), ("Spider-Man- Brand New Day", Some(2026)));
        assert_eq!(g[1].title, "Spider-Man 4");
        // A file with no year in its name falls back to the folder alone.
        let g = movie_guesses("Heat (1995)", Path::new("/m/Heat (1995)/movie.mkv"));
        assert_eq!(g.len(), 1);
        assert_eq!((g[0].title.as_str(), g[0].year), ("Heat", Some(1995)));
        // Same name on both: asked once.
        assert_eq!(movie_guesses("Heat (1995)", Path::new("/m/Heat (1995)/Heat (1995) Bluray-1080p.mkv")).len(), 1);
    }

    #[test]
    fn finds_episode_numbers() {
        assert_eq!(episode_of(Path::new("/tv/Show/Season 01/Show - S01E02 - Pilot.mkv")), Some((1, vec![2])));
        assert_eq!(episode_of(Path::new("/tv/Show/Season 1/show.1x03.mkv")), Some((1, vec![3])));
        assert_eq!(episode_of(Path::new("/tv/Show/Season 2/Episode 04.mkv")), Some((2, vec![4])));
        assert_eq!(episode_of(Path::new("/tv/Show/Specials/E01.mkv")), Some((0, vec![1])));
        assert_eq!(episode_of(Path::new("/tv/Show/S01E01E02.mkv")), Some((1, vec![1, 2])));
        assert_eq!(episode_of(Path::new("/tv/Show/extras/behind the scenes.mkv")), None);
    }

    #[test]
    fn finds_episode_titles() {
        let t = |p: &str| episode_title(Path::new(p));
        assert_eq!(t("/tv/Show/Season 01/Show - S01E02 - The Title.mkv").as_deref(), Some("The Title"));
        assert_eq!(t("/tv/Show/Show.S01E02.The.Title.1080p.WEB-DL.mkv").as_deref(), Some("The Title"));
        assert_eq!(t("/tv/Show/Show - 1x03 - Another.mkv").as_deref(), Some("Another"));
        assert_eq!(t("/tv/Show/Show - S01E02.mkv"), None);
        assert_eq!(t("/tv/Show/Show.S01E02.1080p.WEB-DL.mkv"), None);
        assert_eq!(t("/tv/Show/Season 2/Episode 04.mkv"), None);
    }

    #[test]
    fn files_fit_a_series() {
        let v = |p: &str| crate::disk::Video { path: p.into(), size: 1 };
        let eps = episodes_in(&[
            v("/s/Season 01/Show - S01E01 - A.mkv"),
            v("/s/Season 01/Show - S01E02 - B.mkv"),
            v("/s/Specials/Show - S00E01.mkv"),
            v("/s/Season 04/Show - S04E09.mkv"),
        ]);
        assert_eq!(eps.len(), 4);
        let season = |n: i64, count: i64| tmdb::SeasonSummary { season_number: n, name: String::new(), episode_count: count, air_date: None };
        // (The miniseries: a season of two; the series: specials and four seasons.)
        assert_eq!(fit(&[season(0, 12), season(1, 2)], &eps), 3);
        assert_eq!(fit(&[season(0, 5), season(1, 13), season(4, 20)], &eps), 4);
    }
}

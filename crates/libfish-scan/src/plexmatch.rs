// crates/libfish-scan/src/plexmatch.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A folder's .plexmatch file: which film or series it is, by its ids.

//! Plex's `.plexmatch` hint file, in a film's or series' folder: lines like "TmdbId: 1972",
//! "TvdbId: 73545", "ImdbId: tt0407362" or "Guid: tvdb://73545". When it names the title by an
//! id, that beats a guess from the folder's name (a year can belong to another title of the same
//! name: "Battlestar Galactica (2003)" is the miniseries, the series began in 2004).

use crate::tmdb::Tmdb;
use std::path::Path;

/// The ids a .plexmatch gives.
#[derive(Debug, Default, PartialEq)]
pub struct Ids {
    pub tmdb: Option<i64>,
    pub tvdb: Option<i64>,
    pub imdb: Option<String>,
}

impl Ids {
    pub fn any(&self) -> bool {
        self.tmdb.is_some() || self.tvdb.is_some() || self.imdb.is_some()
    }
}

/// What a .plexmatch's text says.
pub fn parse(text: &str) -> Ids {
    let mut ids = Ids::default();
    for line in text.lines() {
        let Some((key, value)) = line.split_once(':') else { continue };
        let (key, value) = (key.trim().to_ascii_lowercase(), value.trim());
        let (key, value) = match key.as_str() {
            "guid" => match value.split_once("://") {
                Some((scheme, id)) => (format!("{}id", scheme.to_ascii_lowercase()), id.trim()),
                None => continue,
            },
            _ => (key, value),
        };
        match key.as_str() {
            "tmdbid" => ids.tmdb = ids.tmdb.or(value.parse().ok().filter(|n| *n > 0)),
            "tvdbid" => ids.tvdb = ids.tvdb.or(value.parse().ok().filter(|n| *n > 0)),
            "imdbid" if value.starts_with("tt") && value.len() > 2 && value[2..].bytes().all(|b| b.is_ascii_digit()) => {
                ids.imdb = ids.imdb.take().or(Some(value.to_string()))
            }
            _ => {}
        }
    }
    ids
}

/// The ids in a folder's .plexmatch (None: there's none, or it names no id).
pub async fn read(dir: &Path) -> Option<Ids> {
    for name in [".plexmatch", "plexmatch.txt"] {
        if let Ok(text) = tokio::fs::read_to_string(dir.join(name)).await {
            let ids = parse(&text);
            return ids.any().then_some(ids);
        }
    }
    None
}

/// The TMDB id a folder's .plexmatch names, for a film ("movie") or series ("tv"): its TMDB id,
/// else what TMDB has for its TVDB or IMDb id.
pub async fn tmdb_id(tmdb: &Tmdb, dir: &Path, media_type: &str) -> anyhow::Result<Option<i64>> {
    let Some(ids) = read(dir).await else { return Ok(None) };
    if ids.tmdb.is_some() {
        return Ok(ids.tmdb);
    }
    let pick = |(films, series): (Vec<i64>, Vec<i64>)| if media_type == "movie" { films.first().copied() } else { series.first().copied() };
    if let Some(tvdb) = ids.tvdb
        && let Some(id) = pick(tmdb.find(&tvdb.to_string(), "tvdb_id").await?)
    {
        return Ok(Some(id));
    }
    if let Some(imdb) = &ids.imdb
        && let Some(id) = pick(tmdb.find(imdb, "imdb_id").await?)
    {
        return Ok(Some(id));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_in_a_plexmatch() {
        let ids = parse("Title: Battlestar Galactica (2003)\nYear: 2005\nTvdbId: 73545\nImdbId: tt0407362\n");
        assert_eq!(ids, Ids { tmdb: None, tvdb: Some(73545), imdb: Some("tt0407362".into()) });
        assert_eq!(parse("guid: tmdb://1972\nep: 01: x.mkv").tmdb, Some(1972));
        assert_eq!(parse("Guid: plex://show/5d9c\n"), Ids::default());
        assert!(!parse("title: X\nimdbid: none").any());
    }
}

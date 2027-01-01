// crates/libfish-scan/src/tmdb.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// TMDB v3 client for movie and TV metadata.

//! TMDB v3 client (movies and TV metadata), and the facts a library sorts and limits titles by
//! (genres, original language, age rating).

use anyhow::{Context, anyhow, bail};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

pub const BASE: &str = "https://api.themoviedb.org/3";
pub const POSTER: &str = "https://image.tmdb.org/t/p/w500";
pub const BACKDROP: &str = "https://image.tmdb.org/t/p/w1280";
pub const STILL: &str = "https://image.tmdb.org/t/p/w780";

pub fn poster(path: &Option<String>) -> Option<String> {
    path.as_ref().filter(|p| !p.is_empty()).map(|p| format!("{POSTER}{p}"))
}
pub fn backdrop(path: &Option<String>) -> Option<String> {
    path.as_ref().filter(|p| !p.is_empty()).map(|p| format!("{BACKDROP}{p}"))
}
pub fn still(path: &Option<String>) -> Option<String> {
    path.as_ref().filter(|p| !p.is_empty()).map(|p| format!("{STILL}{p}"))
}
pub fn year_of(date: &Option<String>) -> Option<i64> {
    date.as_ref().and_then(|d| d.get(..4)).and_then(|y| y.parse().ok())
}

#[derive(Clone)]
pub struct Tmdb {
    http: reqwest::Client,
    key: String,
    base: String,
    /// What to say when there's no key (where the app takes one).
    no_key: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchItem {
    #[serde(default)]
    pub media_type: Option<String>,
    pub id: i64,
    #[serde(default, alias = "name")]
    pub title: Option<String>,
    #[serde(default, alias = "first_air_date")]
    pub release_date: Option<String>,
    #[serde(default, alias = "original_name")]
    pub original_title: Option<String>,
    #[serde(default)]
    pub overview: Option<String>,
    #[serde(default)]
    pub poster_path: Option<String>,
    #[serde(default)]
    pub backdrop_path: Option<String>,
    #[serde(default)]
    pub vote_average: Option<f64>,
}

/// A YouTube video: watch at https://www.youtube.com/watch?v={key}.
#[derive(Debug, Clone, Serialize)]
pub struct Trailer {
    pub key: String,
    pub name: String,
}

/// One page of TMDB results. TMDB serves 20 per page and at most 500 pages.
#[derive(Debug, Deserialize)]
pub struct Paged<T> {
    pub results: Vec<T>,
    #[serde(default = "first_page")]
    pub page: u32,
    #[serde(default = "first_page")]
    pub total_pages: u32,
}

fn first_page() -> u32 {
    1
}

pub const MAX_PAGE: u32 = 500;

#[derive(Debug, Clone, Deserialize)]
pub struct Genre {
    pub name: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct ExternalIds {
    pub imdb_id: Option<String>,
    pub tvdb_id: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MovieDetail {
    pub id: i64,
    pub title: String,
    pub release_date: Option<String>,
    #[serde(default)]
    pub overview: Option<String>,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub imdb_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SeasonSummary {
    pub season_number: i64,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub episode_count: i64,
    pub air_date: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TvDetail {
    pub id: i64,
    pub name: String,
    pub first_air_date: Option<String>,
    #[serde(default)]
    pub overview: Option<String>,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub seasons: Vec<SeasonSummary>,
    #[serde(default)]
    pub external_ids: ExternalIds,
}

impl TvDetail {
    pub fn series_status(&self) -> &'static str {
        series_status(self.status.as_deref())
    }
}

/// "continuing", "ended" or "unknown", from TMDB's status.
pub fn series_status(status: Option<&str>) -> &'static str {
    match status {
        Some("Ended") | Some("Canceled") => "ended",
        Some(_) => "continuing",
        None => "unknown",
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct EpisodeInfo {
    pub episode_number: i64,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub overview: Option<String>,
    pub air_date: Option<String>,
    #[serde(default)]
    pub still_path: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SeasonDetail {
    #[serde(default)]
    pub episodes: Vec<EpisodeInfo>,
}

// ---------------------------------------------------------------- age ratings and facts

#[derive(Debug, Default, Deserialize)]
pub struct ReleaseDates {
    #[serde(default)]
    pub results: Vec<CountryReleases>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CountryReleases {
    #[serde(default)]
    pub iso_3166_1: String,
    #[serde(default)]
    pub release_dates: Vec<ReleaseDate>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ReleaseDate {
    #[serde(default)]
    pub certification: String,
    #[serde(default)]
    pub release_date: String,
    #[serde(rename = "type", default)]
    pub kind: i64,
}

#[derive(Debug, Default, Deserialize)]
pub struct ContentRatings {
    #[serde(default)]
    pub results: Vec<ContentRating>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ContentRating {
    #[serde(default)]
    pub iso_3166_1: String,
    #[serde(default)]
    pub rating: String,
}

/// The age rating for the region, falling back to the US one; movies prefer the theatrical rating.
pub fn certification(release_dates: &ReleaseDates, content_ratings: &ContentRatings, tv: bool, region: &str) -> Option<String> {
    let region = region.trim().to_ascii_uppercase();
    if tv {
        let pick = |cc: &str| content_ratings.results.iter().find(|r| r.iso_3166_1 == cc && !r.rating.is_empty()).map(|r| r.rating.clone());
        return pick(&region).or_else(|| pick("US"));
    }
    let cert_in = |cc: &str| {
        release_dates.results.iter().find(|r| r.iso_3166_1 == cc).and_then(|r| {
            let mut ds: Vec<&ReleaseDate> = r.release_dates.iter().filter(|d| !d.certification.trim().is_empty()).collect();
            ds.sort_by_key(|d| if d.kind == 3 { 0 } else { 1 });
            ds.first().map(|d| d.certification.trim().to_string())
        })
    };
    cert_in(&region).or_else(|| cert_in("US"))
}

/// What libraries route and limit titles by. Genre and keyword names are TMDB's English ones; the
/// language is the ISO 639-1 code of the original language.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Facts {
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub certification: Option<String>,
}

fn non_empty(s: &Option<String>) -> Option<String> {
    s.as_ref().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

/// A movie or series with what a player's library shows of it (one request).
#[derive(Debug, Deserialize)]
pub struct TitleDetails {
    pub id: i64,
    #[serde(default, alias = "name")]
    pub title: String,
    #[serde(default, alias = "first_air_date")]
    pub release_date: Option<String>,
    #[serde(default)]
    pub overview: Option<String>,
    #[serde(default)]
    pub poster_path: Option<String>,
    #[serde(default)]
    pub backdrop_path: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub imdb_id: Option<String>,
    #[serde(default)]
    pub genres: Vec<Genre>,
    #[serde(default)]
    pub original_language: Option<String>,
    #[serde(default)]
    pub seasons: Vec<SeasonSummary>,
    #[serde(default)]
    pub release_dates: ReleaseDates,
    #[serde(default)]
    pub content_ratings: ContentRatings,
    #[serde(default)]
    pub external_ids: ExternalIds,
}

impl TitleDetails {
    pub fn facts(&self, tv: bool, region: &str) -> Facts {
        Facts {
            genres: self.genres.iter().map(|g| g.name.clone()).collect(),
            language: non_empty(&self.original_language),
            keywords: vec![],
            certification: certification(&self.release_dates, &self.content_ratings, tv, region),
        }
    }

    pub fn imdb(&self) -> Option<String> {
        non_empty(&self.imdb_id).or_else(|| non_empty(&self.external_ids.imdb_id))
    }
}

// ---------------------------------------------------------------- the client

impl Tmdb {
    pub fn new(http: reqwest::Client, key: &str) -> Self {
        Self { http, key: key.trim().to_string(), base: BASE.to_string(), no_key: "no TMDB API key".into() }
    }

    /// Another API address (tests, proxies).
    pub fn with_base(mut self, base: &str) -> Self {
        self.base = base.trim_end_matches('/').to_string();
        self
    }

    /// What the error says when there's no key, e.g. where to enter one.
    pub fn with_no_key_message(mut self, message: &str) -> Self {
        self.no_key = message.to_string();
        self
    }

    pub fn has_key(&self) -> bool {
        !self.key.is_empty()
    }

    pub async fn get_json<T: DeserializeOwned>(&self, path: &str, query: &[(&str, &str)]) -> anyhow::Result<T> {
        self.get(path, query).await
    }

    async fn get<T: DeserializeOwned>(&self, path: &str, query: &[(&str, &str)]) -> anyhow::Result<T> {
        if self.key.is_empty() {
            bail!("{}", self.no_key);
        }
        let mut req = self.http.get(format!("{}{path}", self.base)).query(query);
        // v3 keys are 32 hex chars; anything longer is a v4 read-access token.
        req = if self.key.len() <= 40 { req.query(&[("api_key", &self.key)]) } else { req.bearer_auth(&self.key) };
        let resp = req.send().await.context("TMDB unreachable")?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(anyhow!("TMDB returned {status}: {}", body.chars().take(200).collect::<String>()));
        }
        resp.json().await.context("TMDB response")
    }

    pub async fn search(&self, q: &str, page: u32) -> anyhow::Result<Paged<SearchItem>> {
        let page = page.clamp(1, MAX_PAGE).to_string();
        let mut p: Paged<SearchItem> = self.get("/search/multi", &[("query", q), ("include_adult", "false"), ("page", &page)]).await?;
        p.results.retain(|r| matches!(r.media_type.as_deref(), Some("movie") | Some("tv")));
        p.total_pages = p.total_pages.min(MAX_PAGE);
        Ok(p)
    }

    /// Movie search, for matching a folder name. `year` narrows it to that release year.
    pub async fn search_movie(&self, q: &str, year: Option<i64>) -> anyhow::Result<Vec<SearchItem>> {
        let y = year.map(|y| y.to_string()).unwrap_or_default();
        let mut query = vec![("query", q), ("include_adult", "false")];
        if year.is_some() {
            query.push(("year", &y));
        }
        let p: Paged<SearchItem> = self.get("/search/movie", &query).await?;
        Ok(p.results
            .into_iter()
            .map(|mut r| {
                r.media_type = Some("movie".into());
                r
            })
            .collect())
    }

    /// TV search, for matching a folder name. `year` is the first-air year.
    pub async fn search_tv(&self, q: &str, year: Option<i64>) -> anyhow::Result<Vec<SearchItem>> {
        let y = year.map(|y| y.to_string()).unwrap_or_default();
        let mut query = vec![("query", q), ("include_adult", "false")];
        if year.is_some() {
            query.push(("first_air_date_year", &y));
        }
        let p: Paged<SearchItem> = self.get("/search/tv", &query).await?;
        Ok(p.results
            .into_iter()
            .map(|mut r| {
                r.media_type = Some("tv".into());
                r
            })
            .collect())
    }

    pub async fn trending(&self, media: &str, page: u32) -> anyhow::Result<Paged<SearchItem>> {
        let media = match media {
            "movie" | "tv" => media,
            _ => "all",
        };
        let page = page.clamp(1, MAX_PAGE).to_string();
        let mut p: Paged<SearchItem> = self.get(&format!("/trending/{media}/week"), &[("page", &page)]).await?;
        for r in &mut p.results {
            if r.media_type.is_none() && media != "all" {
                r.media_type = Some(media.to_string());
            }
        }
        p.results.retain(|r| matches!(r.media_type.as_deref(), Some("movie") | Some("tv")));
        p.total_pages = p.total_pages.min(MAX_PAGE);
        Ok(p)
    }

    pub async fn movie(&self, id: i64) -> anyhow::Result<MovieDetail> {
        self.get(&format!("/movie/{id}"), &[]).await
    }

    /// TMDB's ids for an id elsewhere (`source`: "tvdb_id" or "imdb_id"): (films, series).
    pub async fn find(&self, id: &str, source: &str) -> anyhow::Result<(Vec<i64>, Vec<i64>)> {
        #[derive(Deserialize)]
        struct Id {
            id: i64,
        }
        #[derive(Deserialize)]
        struct Found {
            #[serde(default)]
            movie_results: Vec<Id>,
            #[serde(default)]
            tv_results: Vec<Id>,
        }
        let f: Found = self.get(&format!("/find/{id}"), &[("external_source", source)]).await?;
        Ok((f.movie_results.into_iter().map(|x| x.id).collect(), f.tv_results.into_iter().map(|x| x.id).collect()))
    }

    pub async fn tv(&self, id: i64) -> anyhow::Result<TvDetail> {
        self.get(&format!("/tv/{id}"), &[("append_to_response", "external_ids")]).await
    }

    pub async fn season(&self, id: i64, season: i64) -> anyhow::Result<SeasonDetail> {
        self.get(&format!("/tv/{id}/season/{season}"), &[]).await
    }

    /// A movie with its genres and age ratings.
    pub async fn movie_summary(&self, id: i64) -> anyhow::Result<TitleDetails> {
        self.get(&format!("/movie/{id}"), &[("append_to_response", "release_dates")]).await
    }

    /// A series with its seasons, genres and age ratings.
    pub async fn tv_summary(&self, id: i64) -> anyhow::Result<TitleDetails> {
        self.get(&format!("/tv/{id}"), &[("append_to_response", "content_ratings,external_ids")]).await
    }

    /// The best trailer TMDB lists for a movie ("movie") or a series ("tv"): an official YouTube
    /// trailer in English first, then any trailer, then a teaser.
    pub async fn trailer(&self, kind: &str, id: i64) -> anyhow::Result<Option<Trailer>> {
        #[derive(Deserialize)]
        struct Videos {
            results: Vec<Video>,
        }
        #[derive(Deserialize)]
        struct Video {
            key: String,
            name: String,
            site: String,
            #[serde(rename = "type")]
            kind: String,
            #[serde(default)]
            official: bool,
            #[serde(default)]
            iso_639_1: Option<String>,
        }
        let v: Videos = self.get(&format!("/{kind}/{id}/videos"), &[]).await?;
        let score = |x: &Video| {
            let kind = match x.kind.as_str() {
                "Trailer" => 4,
                "Teaser" => 2,
                _ => 0,
            };
            kind + u8::from(x.official) * 2 + u8::from(x.iso_639_1.as_deref() == Some("en"))
        };
        Ok(v.results.into_iter().filter(|x| x.site == "YouTube" && score(x) >= 2).max_by_key(score).map(|x| Trailer { key: x.key, name: x.name }))
    }

    /// TMDB's genre names for movies or TV (English).
    pub async fn genres(&self, kind: &str) -> anyhow::Result<Vec<String>> {
        #[derive(Deserialize)]
        struct List {
            genres: Vec<Genre>,
        }
        let l: List = self.get(&format!("/genre/{}/list", if kind == "tv" { "tv" } else { "movie" }), &[]).await?;
        Ok(l.genres.into_iter().map(|g| g.name).collect())
    }

    pub async fn test(&self) -> anyhow::Result<()> {
        let _: serde_json::Value = self.get("/configuration", &[]).await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn age_ratings() {
        let d: TitleDetails = serde_json::from_value(serde_json::json!({
            "id": 1, "title": "X", "genres": [{"name": "Drama"}], "original_language": "en",
            "release_dates": {"results": [
                {"iso_3166_1": "US", "release_dates": [{"certification": "PG", "type": 4}, {"certification": "R", "type": 3}]},
                {"iso_3166_1": "GB", "release_dates": [{"certification": "15", "type": 3}]}
            ]}
        }))
        .unwrap();
        assert_eq!(d.facts(false, "gb").certification.as_deref(), Some("15"));
        assert_eq!(d.facts(false, "SE").certification.as_deref(), Some("R"), "the US one, theatrical first");
        assert_eq!(d.facts(false, "US").genres, vec!["Drama"]);
        let tv: TitleDetails = serde_json::from_value(serde_json::json!({
            "id": 2, "name": "Y", "first_air_date": "2008-01-20", "external_ids": {"imdb_id": "tt0903747"},
            "content_ratings": {"results": [{"iso_3166_1": "US", "rating": "TV-MA"}]}
        }))
        .unwrap();
        assert_eq!((tv.title.as_str(), tv.facts(true, "SE").certification.as_deref(), tv.imdb().as_deref()), ("Y", Some("TV-MA"), Some("tt0903747")));
        assert_eq!(year_of(&tv.release_date), Some(2008));
    }
}

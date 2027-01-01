// crates/blofish-client/src/lib.rs
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Typed API-key client for reading Blofish's library, pictures and change feed.

//! A typed client for Blofish's API, for apps that read its library with an API key (Playfish).
//! Types come from blofish-model, so both sides agree on them.
//!
//! Staying in step: [`BlofishClient::sync`] says what changed since a change number, and
//! [`BlofishClient::watch`] rings whenever something changes (Blofish's server-sent events), so
//! a client can sync straight away instead of polling.
//!
//! Acting for people: with a service key, [`BlofishClient::forward`] passes any call on to Blofish
//! for a person ([`Acting`]), and Blofish checks what that person may do.

use anyhow::{Context, anyhow, bail};
use futures::StreamExt;
use libfish_model::{
    AlbumDetail, Artist, ArtistDetail, Author, AuthorDetail, BookEntry, BookFile, Episode, KeyInfo, Library, Movie, Series, SeriesDetail, SyncPage,
};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::time::Duration;

/// The person a call is for, with a service key (see libfish_model's `acting`): their account in
/// the app in front of Blofish.
#[derive(Debug, Clone)]
pub struct Acting {
    pub id: i64,
    pub username: String,
    /// "admin" or "user".
    pub role: String,
}

/// A Blofish account, as Blofish's sign-in answers.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlofishUser {
    pub id: i64,
    pub username: String,
    /// "admin" or "user".
    pub role: String,
}

#[derive(Clone)]
pub struct BlofishClient {
    base: String,
    key: String,
    http: reqwest::Client,
}

impl BlofishClient {
    /// `base` is Blofish's address, e.g. "http://blofish:7979"; `key` an API key made in
    /// Blofish (Settings → Users → API keys).
    pub fn new(base: &str, key: &str, user_agent: &str) -> anyhow::Result<Self> {
        let base = base.trim().trim_end_matches('/').to_string();
        if !(base.starts_with("http://") || base.starts_with("https://")) {
            bail!("the address should start with http:// or https://");
        }
        let http = reqwest::Client::builder().user_agent(user_agent).connect_timeout(Duration::from_secs(10)).build()?;
        Ok(BlofishClient { base, key: key.trim().to_string(), http })
    }

    pub fn base(&self) -> &str {
        &self.base
    }

    fn url(&self, path: &str) -> String {
        format!("{}/api{path}", self.base)
    }

    /// A GET with the key, for passing on as it is (pictures, covers).
    pub async fn get_raw(&self, path: &str) -> anyhow::Result<reqwest::Response> {
        let r = self
            .http
            .get(self.url(path))
            .header("X-Api-Key", &self.key)
            .timeout(Duration::from_secs(60))
            .send()
            .await
            .with_context(|| format!("can't reach downloading at {}", self.base))?;
        match r.status().as_u16() {
            401 => bail!("downloading refused Playfish's key (revoked?)"),
            403 => {
                // (Blofish says why: a service key from somewhere other than Playfish's address, say.)
                let why = r.json::<serde_json::Value>().await.ok().and_then(|v| v["error"].as_str().map(str::to_string));
                match why {
                    Some(why) if why != "admin only" => bail!("downloading refused Playfish's key: {why}"),
                    _ => bail!("the API key may not read {path}"),
                }
            }
            _ => Ok(r),
        }
    }

    pub async fn get<T: DeserializeOwned>(&self, path: &str) -> anyhow::Result<T> {
        let r = self.get_raw(path).await?;
        if r.status().as_u16() == 404 {
            bail!(NotFound);
        }
        let r = r.error_for_status()?;
        r.json().await.with_context(|| format!("unexpected answer from downloading for {path}"))
    }

    /// Whether the address and key work.
    pub async fn check(&self) -> anyhow::Result<()> {
        self.libraries().await.map(|_| ())
    }

    /// What the key is: a read key or a service key. (A Blofish from before service keys has no
    /// `/key`: its keys only read.)
    pub async fn key_info(&self) -> anyhow::Result<KeyInfo> {
        let r = self.get_raw("/key").await?;
        if r.status().as_u16() == 404 {
            return Ok(KeyInfo { kind: "read".into(), name: String::new() });
        }
        r.error_for_status()?.json().await.context("unexpected answer from downloading for /key")
    }

    /// Passes a call on to Blofish for a person (needs a service key): `path_and_query` is under
    /// Blofish's /api. The answer comes back as it is, whatever its status, to be passed on in
    /// turn; its body may stream (events), so there's no time limit once it has started.
    pub async fn forward(
        &self,
        method: reqwest::Method,
        path_and_query: &str,
        acting: &Acting,
        mut headers: reqwest::header::HeaderMap,
        body: Vec<u8>,
    ) -> anyhow::Result<reqwest::Response> {
        use libfish_model::{ACTING_ROLE, ACTING_USER, ACTING_USERNAME, encode_name};
        use reqwest::header::HeaderValue;
        headers.insert("x-api-key", HeaderValue::from_str(&self.key)?);
        headers.insert(ACTING_USER, HeaderValue::from(acting.id));
        headers.insert(ACTING_USERNAME, HeaderValue::from_str(&encode_name(&acting.username))?);
        headers.insert(ACTING_ROLE, HeaderValue::from_str(&acting.role)?);
        let mut req = self.http.request(method, self.url(path_and_query)).headers(headers);
        if !body.is_empty() {
            req = req.body(body);
        }
        req.send().await.with_context(|| format!("can't reach downloading at {}", self.base))
    }

    pub async fn libraries(&self) -> anyhow::Result<Vec<Library>> {
        self.get("/libraries").await
    }
    pub async fn movies(&self) -> anyhow::Result<Vec<Movie>> {
        self.get("/movies").await
    }
    pub async fn movie(&self, id: i64) -> anyhow::Result<Movie> {
        self.get(&format!("/movies/{id}")).await
    }
    pub async fn series(&self) -> anyhow::Result<Vec<Series>> {
        self.get("/series").await
    }
    pub async fn series_detail(&self, id: i64) -> anyhow::Result<SeriesDetail> {
        self.get(&format!("/series/{id}")).await
    }
    pub async fn episode(&self, id: i64) -> anyhow::Result<Episode> {
        self.get(&format!("/episodes/{id}")).await
    }
    pub async fn artists(&self) -> anyhow::Result<Vec<Artist>> {
        self.get("/artists").await
    }
    pub async fn artist(&self, id: i64) -> anyhow::Result<ArtistDetail> {
        self.get(&format!("/artists/{id}")).await
    }
    pub async fn album(&self, id: i64) -> anyhow::Result<AlbumDetail> {
        self.get(&format!("/albums/{id}")).await
    }
    pub async fn authors(&self) -> anyhow::Result<Vec<Author>> {
        self.get("/authors").await
    }
    pub async fn author(&self, id: i64) -> anyhow::Result<AuthorDetail> {
        self.get(&format!("/authors/{id}")).await
    }
    /// Every book of a kind ("audiobook" or "book"), with its author.
    pub async fn books(&self, kind: &str) -> anyhow::Result<Vec<BookEntry>> {
        self.get(&format!("/books?kind={kind}")).await
    }
    /// A book's files on disk, in order.
    pub async fn book_files(&self, id: i64) -> anyhow::Result<Vec<BookFile>> {
        #[derive(Deserialize)]
        struct Files {
            files: Vec<BookFile>,
        }
        Ok(self.get::<Files>(&format!("/books/{id}")).await?.files)
    }

    /// What changed since `since` (None: start over).
    pub async fn sync(&self, since: Option<i64>) -> anyhow::Result<SyncPage> {
        match since {
            Some(n) => self.get(&format!("/sync?since={n}")).await,
            None => self.get("/sync").await,
        }
    }

    /// Checks a person's Blofish username and password (no key needed). None: wrong.
    pub async fn login(&self, username: &str, password: &str) -> anyhow::Result<Option<BlofishUser>> {
        let r = self
            .http
            .post(self.url("/auth/login"))
            .json(&serde_json::json!({ "username": username, "password": password }))
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .with_context(|| format!("can't reach downloading at {}", self.base))?;
        match r.status().as_u16() {
            200 => Ok(Some(r.json().await?)),
            400 | 401 | 403 => Ok(None),
            s => Err(anyhow!("downloading answered {s} to the sign-in")),
        }
    }

    /// Listens to Blofish's change events and calls `ring` whenever something changed (or the
    /// client must start over). Returns when the connection ends; call it again to reconnect.
    pub async fn watch(&self, mut ring: impl FnMut()) -> anyhow::Result<()> {
        let r = self.http.get(self.url("/events")).header("X-Api-Key", &self.key).send().await?.error_for_status()?;
        let mut body = r.bytes_stream();
        let mut line = Vec::new();
        while let Some(chunk) = body.next().await {
            for b in chunk? {
                if b == b'\n' {
                    if line.starts_with(b"event: change") || line.starts_with(b"event: reset") {
                        ring();
                    }
                    line.clear();
                } else if line.len() < 64 {
                    line.push(b);
                }
            }
        }
        Ok(())
    }
}

/// Blofish doesn't have the item (it was deleted).
#[derive(Debug)]
pub struct NotFound;

impl std::fmt::Display for NotFound {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("not in the library")
    }
}

impl std::error::Error for NotFound {}

/// Whether an error from this client means "Blofish doesn't have it".
pub fn is_not_found(e: &anyhow::Error) -> bool {
    e.downcast_ref::<NotFound>().is_some()
}

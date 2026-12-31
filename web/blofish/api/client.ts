// web/blofish/api/client.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The API client: typed calls to the Blofish server's endpoints.

import type * as T from "@libfish/web/api/types";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

function qs(query?: Query): string {
  if (!query) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Where Blofish's API is: "/api" in Blofish itself; in Playfish, "/api/blofish" (passed on to
 *  Blofish for the person signed in). */
let apiBase = "/api";

/** Sets where Blofish's API is (once, before anything calls it). */
export function setApiBase(base: string) {
  apiBase = base.replace(/\/+$/, "");
}

/** Called when any request returns 401, so the app can drop back to the login screen. */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function request<R>(method: string, path: string, body?: unknown, query?: Query): Promise<R> {
  let res: Response;
  try {
    res = await fetch(`${apiBase}${path}${qs(query)}`, {
      method,
      credentials: "include",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the Blofish server");
  }
  const text = await res.text();
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      if (typeof parsed.error === "string" && parsed.error) message = parsed.error;
    } catch {
      if (text && text.length < 300) message = text;
    }
    if (res.status === 401 && !path.startsWith("/auth/")) onUnauthorized?.();
    throw new ApiError(res.status, message);
  }
  // 202/204 and other empty bodies
  if (!text) return undefined as R;
  // Pictures Blofish serves itself ("/api/books/3/cover") are under the app's address for it.
  if (apiBase === "/api") return JSON.parse(text) as R;
  return JSON.parse(text, (_k, v: unknown) => (typeof v === "string" && v.startsWith("/api/") ? apiBase + v.slice(4) : v)) as R;
}

const get = <R>(path: string, query?: Query) => request<R>("GET", path, undefined, query);
const post = <R>(path: string, body?: unknown, query?: Query) => request<R>("POST", path, body ?? {}, query);
const put = <R>(path: string, body: unknown) => request<R>("PUT", path, body);
const del = (path: string, query?: Query) => request<void>("DELETE", path, undefined, query);

export const api = {
  auth: {
    status: () => get<T.AuthStatus>("/auth/status"),
    /** Who the calls are for (in Playfish: the Blofish user it acts as). */
    me: () => get<T.User>("/me"),
    setup: (c: T.Credentials) => post<T.User>("/auth/setup", c),
    login: (c: T.Credentials) => post<T.User>("/auth/login", c),
    logout: () => post<void>("/auth/logout"),
  },
  users: {
    list: () => get<T.UserItem[]>("/users"),
    create: (u: T.NewUser) => post<T.UserItem>("/users", u),
    update: (id: number, u: T.UserUpdate) => put<T.UserItem>(`/users/${id}`, u),
    remove: (id: number) => del(`/users/${id}`),
  },
  settings: {
    get: () => get<T.Settings>("/settings"),
    save: (s: T.Settings) => put<T.Settings>("/settings", s),
    test: (target: T.TestTarget) => post<T.TestResult>(`/settings/test/${target}`),
    namingExamples: (s: T.Settings) => post<T.NamingExamples>("/settings/naming/examples", s),
  },
  storage: {
    get: () => get<T.Storage>("/storage"),
    check: () => post<T.Storage>("/storage/check"),
    test: (s: T.ShareInput) => post<T.ShareTest>("/storage/test", s),
    add: (s: T.ShareInput) => post<T.Storage>("/storage/shares", s),
    update: (name: string, s: T.ShareInput) => put<T.Storage>(`/storage/shares/${encodeURIComponent(name)}`, s),
    remove: (name: string) => request<T.Storage>("DELETE", `/storage/shares/${encodeURIComponent(name)}`),
  },
  libraries: {
    list: () => get<T.Library[]>("/libraries"),
    meta: () => get<T.LibraryMeta>("/libraries/meta"),
    create: (l: T.NewLibrary) => post<T.Library>("/libraries", l),
    update: (id: number, l: T.LibraryUpdate) => put<T.Library>(`/libraries/${id}`, l),
    remove: (id: number) => del(`/libraries/${id}`),
    sortPreview: (media_type: T.MediaType) => get<T.SortPreview>("/libraries/sort", { media_type }),
    sort: (media_type: T.MediaType, moves: { id: number; library_id: number }[]) => post<T.MoveOutcome>("/libraries/sort", { media_type, moves }),
    movePreview: (media_type: T.MediaType, id: number, library_id: number) =>
      get<T.LibraryMove>(`/${media_type === "movie" ? "movies" : "series"}/${id}/library`, { library_id }),
    move: (media_type: T.MediaType, id: number, library_id: number) =>
      post<T.MoveOutcome>(`/${media_type === "movie" ? "movies" : "series"}/${id}/library`, { library_id }),
  },
  rootFolders: {
    list: () => get<T.RootFolder[]>("/rootfolders"),
    create: (f: T.NewRootFolder) => post<T.RootFolder>("/rootfolders", f),
    remove: (id: number) => del(`/rootfolders/${id}`),
  },
  qualities: () => get<T.Quality[]>("/qualities"),
  profiles: {
    list: () => get<T.QualityProfile[]>("/profiles"),
    create: (p: T.ProfileInput) => post<T.QualityProfile>("/profiles", p),
    update: (p: T.QualityProfile) => put<T.QualityProfile>(`/profiles/${p.id}`, p),
    remove: (id: number) => del(`/profiles/${id}`),
  },
  indexers: {
    list: () => get<T.Indexer[]>("/indexers"),
    catalog: () => get<T.CatalogEntry[]>("/indexers/catalog"),
    create: (i: T.IndexerInput) => post<T.Indexer>("/indexers", i),
    update: (id: number, i: T.IndexerInput) => put<T.Indexer>(`/indexers/${id}`, { ...i, id }),
    remove: (id: number) => del(`/indexers/${id}`),
    test: (i: T.IndexerInput) =>
      post<T.TestResult>("/indexers/test", { id: 0, last_error: null, disabled_until: null, added_at: null, last_ok_at: null, ...i } satisfies T.Indexer),
    /** Test a saved indexer; the server records the outcome on it. */
    testSaved: (id: number) => post<T.TestResult>(`/indexers/${id}/test`, {}),
  },
  search: (q: string, media_type?: T.MediaType) => get<T.Release[]>("/search", { q, media_type }),
  grab: (g: T.GrabRequest) => post<T.QueueItem>("/releases/grab", g),
  discover: {
    trending: (media_type: T.DiscoverTrendingType = "all", page = 1) =>
      get<T.DiscoverPage>("/discover/trending", { media_type, page: String(page) }),
    search: (q: string, page = 1) => get<T.DiscoverPage>("/discover/search", { q, page: String(page) }),
    detail: (media_type: T.MediaType, tmdbId: number) => get<T.DiscoverDetail>(`/discover/${media_type}/${tmdbId}`),
  },
  requests: {
    list: (status?: T.RequestStatus, user_id?: number) => get<T.MediaRequest[]>("/requests", { status, user_id }),
    create: (r: T.NewRequest) => post<T.MediaRequest>("/requests", r),
    approve: (id: number, a: T.ApproveRequest) => post<T.MediaRequest>(`/requests/${id}/approve`, a),
    decline: (id: number) => post<T.MediaRequest>(`/requests/${id}/decline`),
    remove: (id: number) => del(`/requests/${id}`),
    /** With the titles in the library and their downloads' progress (users: their own). */
    downloads: (user_id?: number) => get<T.RequestProgress[]>("/requests/downloads", { user_id }),
  },
  movies: {
    list: () => get<T.Movie[]>("/movies"),
    get: (id: number) => get<T.Movie>(`/movies/${id}`),
    renamePreview: (id: number) => get<T.RenamePlan>(`/movies/${id}/rename`),
    rename: (id: number) => post<T.RenameOutcome>(`/movies/${id}/rename`),
    add: (m: T.NewMovie) => post<T.Movie>("/movies", m),
    update: (id: number, u: T.MediaUpdate) => put<T.Movie>(`/movies/${id}`, u),
    remove: (id: number, delete_files: boolean) => del(`/movies/${id}`, { delete_files }),
    search: (id: number) => post<T.MovieSearchResult>(`/movies/${id}/search`),
    releases: (id: number) => get<T.Release[]>(`/movies/${id}/releases`),
  },
  series: {
    list: () => get<T.Series[]>("/series"),
    get: (id: number) => get<T.SeriesDetail>(`/series/${id}`),
    renamePreview: (id: number) => get<T.RenamePlan>(`/series/${id}/rename`),
    rename: (id: number) => post<T.RenameOutcome>(`/series/${id}/rename`),
    add: (s: T.NewSeries) => post<T.Series>("/series", s),
    update: (id: number, u: T.MediaUpdate) => put<T.Series>(`/series/${id}`, u),
    remove: (id: number, delete_files: boolean) => del(`/series/${id}`, { delete_files }),
    refresh: (id: number) => post<T.SeriesDetail>(`/series/${id}/refresh`),
    setSeasonMonitored: (id: number, season: number, monitored: boolean) =>
      put<T.SeriesDetail>(`/series/${id}/seasons/${season}`, { monitored }),
    search: (id: number) => post<T.SeriesSearchResult>(`/series/${id}/search`),
    searchSeason: (id: number, season: number) => post<T.SeriesSearchResult>(`/series/${id}/seasons/${season}/search`),
    releases: (id: number, season: number, episode?: number) =>
      get<T.Release[]>(`/series/${id}/releases`, { season, episode }),
  },
  episodes: {
    setMonitored: (id: number, monitored: boolean) => put<T.Episode>(`/episodes/${id}`, { monitored }),
    search: (id: number) => post<T.SeriesSearchResult>(`/episodes/${id}/search`),
  },
  music: {
    lookup: (q: string) => get<T.ArtistLookup[]>("/music/lookup", { q }),
    discover: (q: string) => get<T.ArtistLookup[]>("/music/discover", { q }),
    artist: (mbid: string) => get<T.MusicArtistInfo>(`/music/discover/${mbid}`),
    progress: () => get<T.MusicProgress>("/music/progress"),
    trending: (list: T.TrendingList, range: T.TrendingRange, days: number) => get<T.TrendingAlbum[]>("/music/trending", { list, range, days }),
  },
  artists: {
    list: () => get<T.Artist[]>("/artists"),
    get: (id: number) => get<T.ArtistDetail>(`/artists/${id}`),
    add: (a: T.NewArtist) => post<T.Artist>("/artists", a),
    update: (id: number, u: T.ArtistUpdate) => put<T.Artist>(`/artists/${id}`, u),
    remove: (id: number, delete_files: boolean) => del(`/artists/${id}`, { delete_files }),
    refresh: (id: number) => post<T.ArtistDetail>(`/artists/${id}/refresh`),
    search: (id: number) => post<T.ArtistSearchResult>(`/artists/${id}/search`),
    renamePreview: (id: number) => get<T.RenamePlan>(`/artists/${id}/rename`),
    rename: (id: number) => post<T.RenameOutcome>(`/artists/${id}/rename`),
  },
  authors: {
    list: (kind: "audiobook" | "book") => get<T.Author[]>("/authors", { kind }),
    lookup: (kind: "audiobook" | "book", q: string) => get<T.AuthorLookup[]>("/authors/lookup", { kind, q }),
    add: (a: T.NewAuthor) => post<T.Author>("/authors", a),
    search: (id: number) => post<T.ArtistSearchResult>(`/authors/${id}/search`),
    get: (id: number) => get<T.AuthorDetail>(`/authors/${id}`),
    update: (id: number, u: { monitored?: boolean; quality_profile_id?: number; monitor_new?: "all" | "none" }) => put<T.Author>(`/authors/${id}`, u),
    remove: (id: number) => del(`/authors/${id}`),
    refresh: (id: number) => post<T.AuthorDetail>(`/authors/${id}/refresh`),
    renamePreview: (id: number) => get<T.RenamePlan>(`/authors/${id}/rename`),
    rename: (id: number) => post<T.RenameOutcome>(`/authors/${id}/rename`),
  },
  books: {
    get: (id: number) => get<T.BookDetail>(`/books/${id}`),
    setMonitored: (id: number, monitored: boolean) => put<T.Book>(`/books/${id}`, { monitored }),
    progress: (kind: "audiobook" | "book") => get<T.BookProgress>("/books/progress", { kind }),
    search: (id: number) => post<T.AlbumSearchResult>(`/books/${id}/search`),
    releases: (id: number) => get<T.Release[]>(`/books/${id}/releases`),
  },
  albums: {
    get: (id: number) => get<T.AlbumDetail>(`/albums/${id}`),
    setMonitored: (id: number, monitored: boolean) => put<T.AlbumDetail>(`/albums/${id}`, { monitored }),
    setManyMonitored: (album_ids: number[], monitored: boolean) => put<void>("/albums/monitor", { album_ids, monitored }),
    search: (id: number) => post<T.AlbumSearchResult>(`/albums/${id}/search`),
    releases: (id: number) => get<T.Release[]>(`/albums/${id}/releases`),
  },
  library: {
    unmatched: () => get<T.Unmatched[]>("/library/unmatched"),
    renamePreview: (media_type: T.LibraryKind) => get<T.RenamePlan[]>("/library/rename", { media_type }),
    duplicates: () => get<T.Duplicate[]>("/library/duplicates"),
    deleteDuplicates: (paths: string[]) => post<T.DuplicatesOutcome>("/library/duplicates/delete", { paths }),
    keepDuplicate: (path: string) => post<T.KeepOutcome>("/library/duplicates/keep", { path }),
    rename: (media_type: T.LibraryKind, ids: number[]) => post<T.RenameOutcome>("/library/rename", { media_type, ids }),
  },
  wanted: {
    missing: (page: number, page_size: number) => get<T.Page<T.WantedItem>>("/wanted/missing", { page, page_size }),
    cutoff: (page: number, page_size: number) => get<T.Page<T.WantedItem>>("/wanted/cutoff", { page, page_size }),
  },
  activity: () => get<T.Activity>("/activity"),
  queue: {
    list: () => get<T.QueueItem[]>("/queue"),
    remove: (id: number, blocklist: boolean, delete_files: boolean) => del(`/queue/${id}`, { blocklist, delete_files }),
  },
  history: (page: number, page_size: number, event?: T.HistoryEvent) =>
    get<T.Page<T.HistoryItem>>("/history", { page, page_size, event }),
  blocklist: {
    list: () => get<T.BlocklistItem[]>("/blocklist"),
    remove: (id: number) => del(`/blocklist/${id}`),
  },
  torrents: {
    list: () => get<T.TorrentInfo[]>("/torrents"),
    add: (t: T.AddTorrent) => post<T.TorrentInfo>("/torrents", t),
    pause: (hash: string) => post<void>(`/torrents/${hash}/pause`),
    resume: (hash: string) => post<void>(`/torrents/${hash}/resume`),
    remove: (hash: string, delete_files: boolean) => del(`/torrents/${hash}`, { delete_files }),
  },
  keys: {
    list: () => get<T.ApiKey[]>("/keys"),
    create: (name: string, kind: T.ApiKeyKind) => post<T.CreatedApiKey>("/keys", { name, kind }),
    remove: (id: number) => del(`/keys/${id}`),
  },
  services: {
    get: () => get<T.Services>("/services"),
    pauseAll: () => post<{ count: number }>("/services/torrents/pause-all"),
    resumeAll: () => post<{ count: number }>("/services/torrents/resume-all"),
    plexRefresh: () => post<{ count: number }>("/services/plex/refresh"),
  },
  system: {
    status: () => get<T.SystemStatus>("/system/status"),
    runTask: (name: string) => post<void>(`/system/tasks/${name}/run`),
    imageCache: () => get<T.ImageCacheStats>("/system/image-cache"),
    clearImageCache: () => request<T.ImageCacheStats>("DELETE", "/system/image-cache"),
  },
};

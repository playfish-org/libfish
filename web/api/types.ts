// web/api/types.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// TypeScript types for the Blofish API, mirroring the server's JSON.

// Library types are generated from crates/blofish-model (cargo test -p blofish-model --features ts).
import type { Album } from "./generated/Album";
import type { AlbumDetail } from "./generated/AlbumDetail";
import type { AlbumStatus } from "./generated/AlbumStatus";
import type { Artist } from "./generated/Artist";
import type { ArtistDetail } from "./generated/ArtistDetail";
import type { Author } from "./generated/Author";
import type { AuthorDetail } from "./generated/AuthorDetail";
import type { Book } from "./generated/Book";
import type { BookEntry } from "./generated/BookEntry";
import type { BookFile } from "./generated/BookFile";
import type { BookStatus } from "./generated/BookStatus";
import type { Episode } from "./generated/Episode";
import type { Library } from "./generated/Library";
import type { LibraryKind } from "./generated/LibraryKind";
import type { LibraryRule } from "./generated/LibraryRule";
import type { ListFacts } from "./generated/ListFacts";
import type { MediaFile } from "./generated/MediaFile";
import type { Movie } from "./generated/Movie";
import type { MovieStatus } from "./generated/MovieStatus";
import type { Quality } from "./generated/Quality";
import type { QualityKind } from "./generated/QualityKind";
import type { RootFolder } from "./generated/RootFolder";
import type { SeasonGroup } from "./generated/SeasonGroup";
import type { Series } from "./generated/Series";
import type { SeriesDetail } from "./generated/SeriesDetail";
import type { Track } from "./generated/Track";
export type { Album, AlbumDetail, AlbumStatus, Artist, ArtistDetail, Author, AuthorDetail, Book, BookEntry, BookFile, BookStatus, Episode, Library, LibraryKind, LibraryRule, ListFacts, MediaFile, Movie, MovieStatus, Quality, QualityKind, RootFolder, SeasonGroup, Series, SeriesDetail, Track };

// Types mirrored verbatim from docs/API.md (v1 contract). Keep in sync with that file.

export type Role = "admin" | "user";
export interface User {
  id: number; username: string; role: Role; created_at: string;
}

/** A user as Settings → Users lists them. */
export interface UserItem extends User {
  auto_approve: boolean;             // their requests are approved as soon as they're made
  requests: number; pending_requests: number;
  playfish_id: number | null;        // the Playfish account they are (Playfish acts for them)
}

export type MediaType = "movie" | "tv";

export interface Settings {
  tmdb_api_key: string;              // TMDB v3 API key (or v4 read token); empty = use the built-in key
  readonly tmdb_built_in_key?: boolean; // read-only: this build has a TMDB key compiled in
  readonly built_in?: boolean;         // read-only: built into Playfish, which sets the torrent client and its connection itself
  torrent_url: string;               // e.g. "http://playfish-torrent:9091"
  torrent_api_key: string;
  plex_url: string;                  // "" = disabled
  plex_token: string;
  audiobookshelf_url: string;        // "" = off; rescanned after book imports
  audiobookshelf_token: string;
  playfish_url: string;              // where people open Playfish ("" = not set): Blofish's own page links there
  flaresolverr_url: string;           // FlareSolverr for sites behind Cloudflare/DDoS-Guard; "" = off
  region: string;                    // ISO 3166-1 country for age ratings, release dates and streaming, e.g. "US"
  import_mode: "hardlink" | "copy" | "move";
  rss_interval_minutes: number;      // 0 = disabled
  hunter_enabled: boolean;
  library_scan_interval_minutes: number; // 0 = never; scans the root folders for files added/removed outside Blofish
  library_scan_add_new: boolean;          // add unknown folders to the library (matched on TMDB by name)
  hunter_interval_minutes: number;
  hunter_missing_per_run: number;
  hunter_upgrades_per_run: number;
  hunter_max_searches_per_hour: number;
  auto_approve_admin_requests: boolean;
  min_seeders: number;
  /** Where the torrent client saves downloads (a folder per category inside); "" = its default. */
  download_folder: string;
  // Seeding limits for imported downloads; when one is reached the torrent is removed and its files deleted. null = no limit.
  seed_ratio_limit: number | null;
  seed_time_limit_hours: number | null;
  seed_upload_limit_gb: number | null;
  // Naming: Radarr/Sonarr-style formats, applied to new folders and imported files.
  rename_movies: boolean;            // false = keep the release's file name
  rename_episodes: boolean;
  replace_illegal_characters: boolean; // / → +, ? → !; false = remove them
  colon_replacement: ColonReplacement;
  movie_folder_format: string;       // e.g. "{Movie Title} ({Release Year})"
  movie_file_format: string;         // e.g. "{Movie Title} ({Release Year}) {Quality Full}"
  series_folder_format: string;
  season_folder_format: string;      // e.g. "Season {season:00}"; season 0 is always "Specials"
  episode_file_format: string;
  anime_episode_file_format: string; // series in an anime library; may use {absolute:000}
  multi_episode_style: MultiEpisodeStyle;
  rename_tracks: boolean;            // false = keep the release's file names
  artist_folder_format: string;      // e.g. "{Artist Name}"
  album_folder_format: string;       // e.g. "{Album Title} ({Release Year})"
  track_file_format: string;         // e.g. "{track:00} - {Track Title}"
  multi_disc_track_file_format: string; // albums of more than one disc, e.g. "{medium}-{track:00} - {Track Title}"
  rename_books: boolean;
  author_folder_format: string;      // e.g. "{Author Name}"
  book_folder_format: string;        // e.g. "{Book Title} ({Release Year})"
  book_file_format: string;
  image_cache_kinds: LibraryKind[];  // kinds whose pictures go through the server's image cache          // an ebook, or an audiobook that is one file, e.g. "{Book Title} - {Author Name}"
}

/** GET …/rename: what renaming one movie, series, artist or audiobook author to the naming formats would do. */
export interface RenamePlan {
  media_type: LibraryKind;
  id: number;
  title: string;
  path: string;                      // folder now
  new_path: string;                  // folder after (same when it stays)
  files: { from: string; to: string; folder?: boolean }[]; // absolute paths; files that only move with their folder aren't listed; folder: moves with all in it
  removals?: { path: string; why: string }[]; // audiobooks: extra copies of a book, deleted with the rename
  problems: string[];                // why something won't be renamed (name taken, folder shared)
}
/** GET /api/library/duplicates: another copy of something in the library, found by the last scan. */
export interface Duplicate {
  path: string;
  name: string;
  media_type: MediaType;
  is_dir: boolean;
  size: number;                      // bytes (whole folder for a folder)
  videos: number;
  quality: string | null;            // read from the largest video's name
  better: boolean;                   // higher quality than the copy the library keeps
  identical: boolean;                // the same file as the library's, byte for byte (videos not on TMDB)
  kept: { id: number; title: string; path: string; file_path: string | null; size: number | null; quality: string | null; file_name: string | null };
}
export interface KeepOutcome { title: string; file: string; quality: string }
export interface DuplicatesOutcome { deleted: number; freed: number; failed: { path: string; error: string }[] }
export interface RenameOutcome { renamed: number; failed: { title: string; error: string }[] }

export type ColonReplacement = "delete" | "dash" | "space_dash" | "space_dash_space" | "smart";
export type MultiEpisodeStyle = "extend" | "duplicate" | "repeat" | "scene" | "range" | "prefixed_range";

/** POST /api/settings/naming/examples: the formats applied to sample titles. */
export interface NamingExamples {
  movie_folder: string;
  movie_file: string;
  series_folder: string;
  season_folder: string;
  single_episode: string;
  multi_episode: string;
  anime_episode: string;
  artist_folder: string;
  album_folder: string;
  track_file: string;
  multi_disc_track_file: string;
  author_folder: string;
  book_folder: string;
  book_file: string;
  errors: string[];
}

export interface TestResult { ok: boolean; message: string }

export type ShareKind = "nfs" | "smb";

export interface MountStatus {
  name: string;
  mounted: boolean;
  source: string;
  error: string | null;
  total_bytes: number | null;
  free_bytes: number | null;
}

export interface Share {
  name: string;
  kind: ShareKind;
  server: string;
  /** NFS export (/mnt/user/media) or SMB share[/folder] (media). */
  path: string;
  options: string;
  username: string;
  domain: string;
  has_password: boolean;
  /** Where it's mounted in Blofish and the torrent client, e.g. /shares/media. */
  mount_path: string;
  /** null when playfish-mount couldn't be asked. */
  status: MountStatus | null;
  /** Root folders and the download folder on this share. */
  used_by: string[];
}

export interface Storage {
  /** playfish-mount is part of this install. */
  available: boolean;
  error: string | null;
  shares_dir: string;
  shares: Share[];
}

export interface ShareInput {
  name: string;
  kind: ShareKind;
  server: string;
  path: string;
  options: string;
  username: string;
  /** Empty when editing keeps the saved password. */
  password: string;
  domain: string;
}

export interface ShareTest {
  ok: boolean;
  message: string;
  entries: string[];
  total_bytes: number | null;
  free_bytes: number | null;
}


export interface NewLibrary { name: string; kind: LibraryKind; icon?: string; anime?: boolean; quality_profile_id?: number | null; rules?: LibraryRule[]; position?: number }
export type LibraryUpdate = Partial<Omit<NewLibrary, "kind">> & { is_default?: boolean };
export interface LibraryMeta { kinds: LibraryKind[]; icons: string[]; genres: Record<LibraryKind, string[]> }
/** Moving a title to another library (its folder moves to that library's root folder). */
export interface LibraryMove {
  media_type: MediaType; id: number; title: string;
  from_library: string | null; library_id: number; to_library: string;
  path: string; new_path: string;
  file: string | null;               // a loose movie file that gets a folder of its own
}
export interface MoveOutcome { moved: number; failed: { title: string; error: string }[] }
export interface SortPreview { moves: LibraryMove[]; pending: number }

// id examples: "webdl-1080p", "bluray-2160p", "remux-1080p", "hdtv-720p", "unknown"; music: "flac", "mp3-320", "audio-unknown"

export interface QualityProfile {
  id: number; name: string;
  qualities: string[];        // allowed Quality ids
  cutoff: string;             // Quality id; upgrades stop once reached
  upgrade_allowed: boolean;
  readonly kind: QualityKind;  // from its qualities: a profile holds one kind
}

export type IndexerKind = "torznab" | "definition";
export type SettingValue = string | boolean | string[];

export interface Indexer {
  id: number; name: string;
  kind: IndexerKind;          // Torznab feed, or a built-in site definition (Cardigann YAML)
  definition: string | null;  // kind "definition": catalog id, e.g. "1337x"
  url: string;                // torznab: endpoint, e.g. "http://jackett:9117/api/v2.0/indexers/x/results/torznab/"
                              // definition: the site address to use, one of CatalogEntry.links
  api_key: string;            // torznab only
  settings: Record<string, SettingValue>; // definition only: values for CatalogEntry.settings, by name
  categories: number[];       // Torznab cats, e.g. [2000, 5000]; empty = movies and TV
  enabled: boolean;
  priority: number;           // lower = preferred on ties
  // read-only status
  last_error: string | null;
  disabled_until: string | null;
  added_at: string | null;
  last_ok_at: string | null;           // last successful search or test (null = never)
}

/** A site Blofish can search itself, from the definition catalog (Prowlarr's Cardigann definitions). */
export interface CatalogEntry {
  id: string; name: string; description: string;
  language: string;           // e.g. "en-US"
  type: "public" | "semi-private" | "private";
  links: string[];            // site addresses; the first is the default
  settings: DefinitionSetting[];
  supported: boolean;         // false = Blofish can't use it yet (sites that need a login come later)
}

export interface DefinitionSetting {
  name: string;
  // text/password: free text · checkbox: boolean · select: one of options · multi-select: several of options
  // info*: read-only help shown in the form (label = heading, default = HTML text; info_flaresolverr/info_cookie/
  // info_useragent/info_category_8000 have no text of their own, the UI shows a standard sentence)
  type: "text" | "password" | "checkbox" | "select" | "multi-select" | "info" | (string & {});
  label: string | null;
  default: SettingValue | null;
  options: { value: string; label: string }[] | null;  // select / multi-select
}

export interface Release {
  guid: string;
  title: string;
  indexer_id: number; indexer: string;
  download_url: string;       // magnet or http(s) .torrent url
  info_url: string | null;
  size: number; seeders: number; leechers: number;
  published: string | null;
  quality: Quality;
  // parse results
  parsed_title: string; year: number | null;
  season: number | null; episodes: number[]; full_season: boolean;
  // decision for the item it was searched for (absent for plain manual search)
  approved?: boolean;
  rejections?: string[];
}



/** One page of TMDB-backed Discover results (20 per page, at most 500 pages). */
export interface DiscoverPage {
  results: DiscoverItem[];
  page: number;
  total_pages: number;
}

export interface DiscoverItem {
  media_type: MediaType; tmdb_id: number; title: string; year: number | null;
  overview: string; poster_url: string | null; backdrop_url: string | null;
  vote_average: number | null;
  library_id: number | null;                 // Movie.id / Series.id if in library
  available: boolean;                        // in library with file(s)
  monitored: boolean;                        // in library and monitored: Blofish is already looking for it
  request: Request | null;                   // latest request for this item, if any
}
export interface DiscoverDetail extends DiscoverItem {
  genres: string[]; runtime: number | null;
  // tv only. available: every aired episode is in the library; requested: a pending/approved request covers it
  seasons: { season: number; name: string; episode_count: number; air_date: string | null; available: boolean; requested: boolean }[];
  // --- extended details (TMDB); every field may be empty/null when TMDB doesn't know it ---
  tagline: string | null;
  status: string | null;            // TMDB's words: "Released", "In Production", "Returning Series", "Ended"…
  certification: string | null;     // age rating for Settings.region, e.g. "PG-13", "TV-MA"
  vote_count: number;               // TMDB votes behind vote_average
  imdb_id: string | null;
  original_language: string | null; // English name, e.g. "Japanese"
  production_countries: { code: string; name: string }[];   // ISO 3166-1 code, e.g. "US"
  studios: string[];                // production companies
  networks: string[];               // tv only
  budget: number | null;            // movie only, USD
  revenue: number | null;           // movie only, USD
  release_dates: { kind: ReleaseKind; date: string }[]; // movie, Settings.region, sorted
  first_air_date: string | null; last_air_date: string | null;         // tv only
  number_of_seasons: number | null; number_of_episodes: number | null; // tv only
  crew: { job: string; names: string[] }[];  // key jobs in display order
  cast: Person[];                   // billing order, at most 30
  keywords: string[];
  recommendations: DiscoverItem[];  // at most 20, with library/request status like other DiscoverItems
  similar: DiscoverItem[];          // at most 20
  watch_providers: WatchProvider[]; // Settings.region
  watch_link: string | null;        // TMDB's "where to watch" page for the region (JustWatch data)
  tmdb_url: string;                 // https://www.themoviedb.org/movie/603
  library: { id: number; name: string; current: boolean } | null; // the library it's in (current) or would go to
}
export type ReleaseKind = "premiere" | "limited" | "theatrical" | "digital" | "physical" | "tv";
export interface WatchProvider { name: string; logo_url: string | null; kind: "stream" | "free" | "ads" | "rent" | "buy" }
export interface Person { name: string; character: string | null; profile_url: string | null }

export type RequestStatus = "pending" | "approved" | "declined" | "available";
export interface Request {
  id: number; user: { id: number; username: string };
  media_type: LibraryKind; tmdb_id: number; title: string; year: number | null; poster_url: string | null;
  seasons: number[] | null;    // tv: requested seasons; null = all
  status: RequestStatus; created_at: string; updated_at: string;
  library_id: number | null;   // where it goes when approved; null = routed by library rules
  mbid: string | null;          // music: the artist (MusicBrainz); tmdb_id is 0
  albums: { mbid: string; title: string }[] | null; // music: the albums asked for; null = its studio albums
}

export type DownloadStatus = "queued" | "downloading" | "importing" | "imported" | "failed" | "removed";
export interface QueueItem {
  id: number; info_hash: string; title: string;
  media_type: LibraryKind; movie_id: number | null; series_id: number | null; episode_ids: number[];
  artist_id: number | null; album_ids: number[];
  author_id: number | null; book_id: number | null;
  media_title: string;               // "The Matrix (1999)", "Severance S02E03" or "Radiohead - OK Computer (1997)"
  quality: Quality; size: number; indexer: string | null;
  status: DownloadStatus;
  progress: number;                  // 0..1, live from torrent daemon
  download_rate: number; eta: number | null; torrent_state: string | null;
  error: string | null; added_at: string;
}

export interface SearchItem {
  id: number;
  title: string;                     // "The Matrix (1999)", "Severance"
  scope: string | null;              // series: "Season 2", "S02E03", "4 missing episodes"; music: the album
  media_type: LibraryKind; movie_id: number | null; series_id: number | null; artist_id: number | null;
  source: "manual" | "auto" | "hunter";
  started_at: string; finished_at: string | null;
  outcome: string | null;            // "grabbed …", "no acceptable release among 12 results", an error
  result: "good" | "none" | "error" | null;
}

export interface SeedItem {
  info_hash: string; name: string;
  media_title: string | null; movie_id: number | null; series_id: number | null;
  size: number; uploaded: number; ratio: number; upload_rate: number; peers: number;
  seeding_since: number;             // unix seconds
  goal_progress: number | null;      // 0..1 towards the nearest seeding limit (torrents Blofish removes when done)
  goal: string | null;               // "ratio 0.84 of 2", "3 days of 7 days"
}

export interface Activity {
  searches: SearchItem[];            // running now
  recent_searches: SearchItem[];     // the last few that finished, newest first
  downloads: QueueItem[];
  seeding: SeedItem[];
  tasks: Task[];                     // running tasks only
  torrent_error: string | null;
}

export interface TorrentInfo {             // straight from the torrent daemon
  info_hash: string; name: string;
  state: "metadata" | "checking" | "downloading" | "seeding" | "paused" | "completed" | "error";
  category: string | null; save_path: string; content_path: string;
  total_size: number; downloaded: number; uploaded: number; progress: number;
  download_rate: number; upload_rate: number; peers: number; seeds: number; ratio: number;
  eta: number | null; added_at: number; completed_at: number | null; error: string | null;
  files: { path: string; size: number; downloaded: number }[];
}

export type HistoryEvent = "grabbed" | "imported" | "download_failed" | "deleted" | "requested" | "approved" | "declined" | "found" | "missing" | "renamed" | "moved" | "seeded";
export interface HistoryItem {
  id: number; event: HistoryEvent; media_type: LibraryKind | null;
  movie_id: number | null; series_id: number | null; episode_id: number | null;
  artist_id: number | null; album_id: number | null;
  title: string; message: string; created_at: string;
}

export interface WantedItem {                     // used by /wanted/*
  media_type: LibraryKind; movie_id: number | null; episode_id: number | null; series_id: number | null;
  artist_id: number | null; album_id: number | null; author_id: number | null; book_id: number | null;
  title: string;                           // display title
  air_date: string | null; current_quality: Quality | null; cutoff: string;
}

/** A folder or file in a root folder that the last library scan could not add. */
export interface Unmatched { path: string; name: string; media_type: LibraryKind; reason: string }
export interface Task { name: string; label: string; interval_minutes: number; last_run: string | null; next_run: string | null; running: boolean; last_result: string | null }
export interface SystemStatus {
  version: string; torrent: TestResult; plex: TestResult | null; tmdb: TestResult;
  tasks: Task[];
  hunter: { searches_last_hour: number; last_run: string | null };
}

export interface Page<T> { items: T[]; total: number; page: number; page_size: number }

// ---- Request / response shapes from the endpoint tables ----

export interface AuthStatus {
  setup_required: boolean; user: User | null; uncached_image_kinds?: LibraryKind[];
  playfish_url?: string | null;      // signed in: where people open Playfish, if it's set
}
export interface Credentials { username: string; password: string }
export interface NewUser { username: string; password: string; role: Role; auto_approve?: boolean }
export interface UserUpdate { password?: string; role?: Role; auto_approve?: boolean }

export type TestTarget = "torrent" | "plex" | "tmdb" | "flaresolverr" | "audiobookshelf";
/** The torrent client's totals. */
export interface SessionStats { torrents: number; downloading: number; seeding: number; download_rate: number; upload_rate: number; downloaded_total: number; uploaded_total: number }
/** GET /services: Blofish and its helpers at a glance. */
export interface Services {
  version: string;
  started_at: string | null;
  torrent: { result: TestResult; stats: SessionStats | null; paused: number; download_folder: string; free_space: number | null };
  shares: { available: boolean; error: string | null; shares: MountStatus[] };
  flaresolverr: TestResult | null;   // null: not set up
  plex: TestResult | null;           // null: not set up
  tmdb: TestResult;
}
export type NewRootFolder = { path: string; library_id: number };
export type ProfileInput = Omit<QualityProfile, "id" | "kind">;
export type IndexerInput = Omit<Indexer, "id" | "last_error" | "disabled_until" | "added_at" | "last_ok_at">;

export interface GrabRequest { release: Release; movie_id?: number; series_id?: number; episode_ids?: number[]; album_id?: number; book_id?: number }

export type NewRequest =
  | { media_type: MediaType; tmdb_id: number; seasons?: number[] }
  | { media_type: "music"; mbid: string; albums?: string[] };  // albums: release-group ids; none = studio albums
export interface ApproveRequest { quality_profile_id?: number; root_folder_id?: number }

export interface NewMovie { tmdb_id: number; quality_profile_id: number; root_folder_id: number; monitored: boolean; search_now: boolean }
export interface MediaUpdate { monitored?: boolean; quality_profile_id?: number }
export type MonitorOption = "all" | "future" | "none" | "seasons";
export interface NewSeries {
  tmdb_id: number; quality_profile_id: number; root_folder_id: number; monitored: boolean;
  monitor: MonitorOption; seasons?: number[]; search_now: boolean;
}
export interface MovieSearchResult { grabbed: Release | null; message: string }
export interface SeriesSearchResult { grabbed: Release[]; message: string }

export interface BlocklistItem { id: number; title: string; indexer: string; created_at: string }
export interface AddTorrent { magnet?: string; url?: string; category?: string }

// ---- Music ----

/** GET /api/music/lookup: an artist on MusicBrainz. */
export interface ArtistLookup {
  mbid: string; name: string; disambiguation: string;
  artist_type: string | null; country: string | null; begin: string | null; end: string | null;
  score: number;
  artist_id: number | null;          // in the library already
}
export type AlbumMonitor = "all" | "latest" | "future" | "none";
export interface NewArtist { mbid: string; quality_profile_id: number; root_folder_id: number; monitored: boolean; monitor: AlbumMonitor; search_now: boolean }
export interface ArtistUpdate { monitored?: boolean; quality_profile_id?: number; monitor_new?: "all" | "none" }
export interface AlbumSearchResult { grabbed: Release | null; message: string }
export interface ArtistSearchResult { grabbed: number; message: string }

/** GET /api/music/discover/{mbid}: an artist for users, with each album's state. */
export interface MusicArtistInfo {
  mbid: string; name: string; disambiguation: string; artist_type: string | null; country: string | null;
  overview: string; image_url: string | null; backdrop_url: string | null; genres: string[];
  albums: MusicAlbumInfo[];           // newest first
  artist_id: number | null;           // in the library
}
export interface MusicAlbumInfo {
  mbid: string; title: string; album_type: string; secondary_types: string[]; year: number | null; cover_url: string;
  status: "available" | "partial" | "wanted" | "requested" | null;
}

/** GET /api/music/trending: popular or new albums (ListenBrainz). */
export interface TrendingAlbum {
  release_group_mbid: string; title: string; artist_name: string; artist_mbid: string;
  cover_url: string | null; release_date: string | null;
  album_type: string | null;          // new releases: "Album" or "EP"
  tags: string[]; listen_count: number;
  status: "available" | "partial" | "wanted" | "requested" | null;
}
export type TrendingList = "popular" | "new";
export type TrendingRange = "week" | "month" | "year" | "all_time";

/** GET /api/music/progress: the music catalog (files found on disk) and how far matching is. */
export interface MusicProgress {
  files: number; albums: number;      // album folders found on disk
  matched_albums: number;
  waiting_albums: number;             // still to be matched with MusicBrainz
  unmatched_albums: number;           // listed under Settings → Media management
  artists_to_link: number;            // not looked up on MusicBrainz yet (shown from their files meanwhile)
  track_lists_to_fetch: number;       // albums still on their files' own track list
  matching: boolean;                  // the music task is running now
}

// ---- Books and audiobooks ----

export interface BookDetail extends Book { author_name: string; kind: "audiobook" | "book"; files: { path: string; size: number; quality: string | null }[] }
export interface AuthorLookup { key: string; name: string; known_for: string | null; author_id: number | null }
export type BookMonitor = "all" | "future" | "none";
export interface NewAuthor { kind: "audiobook" | "book"; key: string; name: string; quality_profile_id: number; root_folder_id: number; monitored: boolean; monitor: BookMonitor; search_now: boolean }
export interface BookProgress { files: number; books_on_disk: number; books_to_link: number; unmatched_files: number; matching: boolean }

export type TaskName = "rss" | "downloads" | "hunter" | "refresh_series" | "plex_sync";
export type DiscoverTrendingType = MediaType | "all";
export type MediaRequest = Request;
/** A request's download, while it runs (GET /requests/downloads). */
export interface RequestDownload {
  media_title: string;                // "The Matrix (1999)", "Severance S02E03"
  status: "queued" | "downloading" | "importing" | "failed";
  progress: number;                   // 0..1
  download_rate: number;              // bytes a second
  eta: number | null;                 // seconds left
  size: number; quality: string; error: string | null;
}
/** A request with how it's getting on: its title in the library once there, and its downloads. */
export interface RequestProgress extends Request {
  movie_id: number | null; series_id: number | null; artist_id: number | null;
  downloads: RequestDownload[];
}

export interface ImageCacheStats { files: number; bytes: number }

// ---- API keys (other apps, e.g. Playfish, reading the library) ----
export type ApiKeyKind = "read" | "service";  // read: reads the library; service: also acts for the people of an app in front (Playfish)
export interface ApiKey { id: number; name: string; prefix: string; username: string; kind: ApiKeyKind; created_at: string; last_used_at: string | null }
export interface CreatedApiKey extends ApiKey { key: string }  // the key itself, shown this once

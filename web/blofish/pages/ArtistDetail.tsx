// web/blofish/pages/ArtistDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The artist page: albums grouped by type, with monitoring and actions.

import { useState } from "react";
import { useParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Album, ArtistDetail, ArtistUpdate } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import RenameDialog from "../components/RenameDialog";
import MediaHero from "@libfish/web/components/MediaHero";
import { AlbumStatusBadge, QualityTag } from "../components/status";
import { Badge, Button, ConfirmDialog, EmptyState, MonitorButton, Poster, Progress, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { libraryOf, libraryPath, useLibraries } from "../lib/libraries";
import { useApiMutation } from "../lib/mutation";
import { artistCompletion } from "./Artists";

/** The groups an artist's albums are shown in, in order. */
const GROUPS: { key: string; title: string; test: (a: Album) => boolean }[] = [
  { key: "albums", title: "Albums", test: (a) => a.album_type === "Album" && a.secondary_types.length === 0 },
  { key: "eps", title: "EPs", test: (a) => a.album_type === "EP" && a.secondary_types.length === 0 },
  { key: "live", title: "Live", test: (a) => a.secondary_types.includes("Live") },
  { key: "compilations", title: "Compilations", test: (a) => a.secondary_types.includes("Compilation") },
  { key: "other", title: "Other", test: () => true },
];

function groupAlbums(albums: Album[]) {
  const seen = new Set<number>();
  return GROUPS.map((g) => {
    const list = albums.filter((a) => !seen.has(a.id) && g.test(a));
    for (const a of list) seen.add(a.id);
    return { ...g, albums: list };
  }).filter((g) => g.albums.length > 0);
}

function AlbumRow({ artistId, album, onInteractive }: { artistId: number; album: Album; onInteractive: () => void }) {
  const monitor = useApiMutation((v: boolean) => api.albums.setMonitored(album.id, v), { invalidate: [["artists", artistId], ["artists"]] });
  const search = useApiMutation(() => api.albums.search(album.id), {
    invalidate: [["queue"], ["artists", artistId]],
    success: (r) => (r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "Nothing suitable found"),
  });
  const frac = album.track_count ? album.track_file_count / album.track_count : 0;
  return (
    <div className={album.monitored ? "album-row" : "album-row dim"}>
      <MonitorButton monitored={album.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
      <Link to={`/music/album/${album.id}`} tabIndex={-1}>
        <Poster url={album.cover_url} title={album.title} className="album-cover poster-square" width={100} kind="music" />
      </Link>
      <div className="min-w-0">
        <Link to={`/music/album/${album.id}`} className="album-title">
          {album.title}
        </Link>{" "}
        {album.disambiguation && <span className="muted small">({album.disambiguation})</span>}
        <div className="album-meta muted small">
          <span>{album.year ?? "—"}</span>
          {album.secondary_types.map((t) => (
            <Badge key={t}>{t}</Badge>
          ))}
          {album.mbid.startsWith("local:") && <Badge>on disk only</Badge>}
          <AlbumStatusBadge status={album.status} monitored={album.monitored} />
          {album.quality && <QualityTag quality={album.quality} />}
        </div>
      </div>
      <div className="album-progress">
        {album.track_count > 0 && (
          <>
            <Progress value={frac} tone={frac >= 1 ? "good" : album.track_file_count ? "warn" : "accent"} />
            <span className="small muted nowrap">
              {album.track_file_count} / {album.track_count}
            </span>
          </>
        )}
      </div>
      <div className="row-actions nowrap">
        <button className="icon-btn" title={`Search for ${album.title}`} disabled={search.isPending} onClick={() => search.mutate()}>
          {search.isPending ? <span className="spinner spinner-sm" /> : Icons.bolt}
        </button>
        <button className="icon-btn" title={`Interactive search for ${album.title}`} onClick={onInteractive}>
          {Icons.search}
        </button>
      </div>
    </div>
  );
}

function AlbumGroup({ artist, title, albums, defaultOpen, onInteractive }: { artist: ArtistDetail; title: string; albums: Album[]; defaultOpen: boolean; onInteractive: (a: Album) => void }) {
  const [open, setOpen] = useState(defaultOpen);
  const qc = useQueryClient();
  const monitored = albums.filter((a) => a.monitored).length;
  const complete = albums.filter((a) => a.status === "downloaded").length;
  const all = monitored === albums.length;
  const monitorAll = useApiMutation(() => api.albums.setManyMonitored(albums.map((a) => a.id), !all), {
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["artists", artist.id] });
      void qc.invalidateQueries({ queryKey: ["artists"], exact: true });
    },
    success: `${title}: ${all ? "none" : "all"} monitored`,
  });
  return (
    <section className={open ? "season open" : "season"}>
      <div className="season-head">
        <MonitorButton monitored={monitored > 0} disabled={monitorAll.isPending} onChange={() => monitorAll.mutate()} />
        <button className="season-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="chev">{Icons.chevron}</span>
          <span className="season-name">{title}</span>
          <span className="season-count">
            <Badge tone={monitored === 0 ? "neutral" : complete >= monitored ? "good" : "warn"}>{albums.length}</Badge>
          </span>
          <span className="season-progress hide-sm muted small">
            {monitored} monitored · {complete} complete
          </span>
        </button>
      </div>
      {open && (
        <div className="album-list-group">
          {albums.map((a) => (
            <AlbumRow key={a.id} artistId={artist.id} album={a} onInteractive={() => onInteractive(a)} />
          ))}
        </div>
      )}
    </section>
  );
}

function ArtistView({ a }: { a: ArtistDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const libs = useLibraries();
  const library = libraryOf(libs.data, a.root_folder_id);
  const [interactive, setInteractive] = useState<Album | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const update = useApiMutation((u: ArtistUpdate) => api.artists.update(a.id, u), {
    invalidate: [["artists"]],
    success: (_r, u) =>
      u.monitored !== undefined ? (u.monitored ? "Monitored" : "Unmonitored") : u.monitor_new ? "New albums setting saved" : "Profile updated",
  });
  const refresh = useApiMutation(() => api.artists.refresh(a.id), {
    onSuccess: (d) => {
      qc.setQueryData(["artists", a.id], d);
      void qc.invalidateQueries({ queryKey: ["artists"], exact: true });
    },
    success: "Refreshed from MusicBrainz; track lists follow in the background",
  });
  const search = useApiMutation(() => api.artists.search(a.id), {
    invalidate: [["queue"], ["artists", a.id]],
    success: (r) => r.message || "Nothing suitable found",
  });
  const remove = useApiMutation((files: boolean) => api.artists.remove(a.id, files), {
    invalidate: [["artists"]],
    success: `Deleted ${a.name}`,
    onSuccess: () => navigate(library ? libraryPath(library) : "/discover"),
  });

  const c = artistCompletion(a);
  const groups = groupAlbums(a.albums);
  const music = profiles.data?.filter((p) => p.kind === "audio") ?? [];

  return (
    <div className="detail">
      <MediaHero
        kind="music"
        square
        title={a.name}
        year={null}
        posterUrl={a.image_url}
        backdropUrl={a.backdrop_url}
        badges={
          <>
            {a.artist_type && <Badge tone="info">{a.artist_type}</Badge>}
            <Badge tone={c.tone}>
              {a.album_file_count} / {a.album_count} albums
            </Badge>
            {a.track_file_count > 0 && <Badge>{formatBytes(a.size_on_disk)}</Badge>}
          </>
        }
        facts={
          <>
            {a.disambiguation && <span>{a.disambiguation}</span>}
            {a.country && <span>{a.country}</span>}
            {a.mbid.startsWith("local:") ? (
              <span title="Found on disk; Blofish hasn't found it on MusicBrainz (yet)">on disk only</span>
            ) : (
              <a href={`https://musicbrainz.org/artist/${a.mbid}`} target="_blank" rel="noreferrer">
                MusicBrainz
              </a>
            )}
            <span>Added {formatDate(a.added_at)}</span>
          </>
        }
        actions={
          <>
            <Button variant="primary" icon={Icons.bolt} loading={search.isPending} onClick={() => search.mutate()}>
              Search monitored
            </Button>
            <Button icon={Icons.refresh} loading={refresh.isPending} onClick={() => refresh.mutate()}>
              Refresh
            </Button>
            <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename the folders and files to the naming formats">
              Rename
            </Button>
            <Button variant="ghost" icon={Icons.trash} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </>
        }
      >
        {a.genres.length > 0 && (
          <div className="genre-chips">
            {a.genres.map((g) => (
              <span key={g} className="chip">
                {g}
              </span>
            ))}
          </div>
        )}
        <p className="overview">{a.overview || <span className="muted">No biography.</span>}</p>
        <section className="panel">
          <div className="kv kv-inline">
            <span>Monitored</span>
            <Toggle checked={a.monitored} disabled={update.isPending} onChange={(v) => update.mutate({ monitored: v })} />
            <span>New albums</span>
            <Toggle
              checked={a.monitor_new === "all"}
              disabled={update.isPending}
              onChange={(v) => update.mutate({ monitor_new: v ? "all" : "none" })}
              label="Monitor new studio albums as they appear"
            />
            <span>Quality profile</span>
            <select value={a.quality_profile_id} disabled={update.isPending} onChange={(e) => update.mutate({ quality_profile_id: Number(e.target.value) })}>
              {!music.some((p) => p.id === a.quality_profile_id) && <option value={a.quality_profile_id}>#{a.quality_profile_id}</option>}
              {music.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span>Library</span>
            <span>{library ? <Link to={libraryPath(library)}>{library.name}</Link> : "—"}</span>
            <span>Path</span>
            <code className="break">{a.path}</code>
          </div>
        </section>
      </MediaHero>

      <div className="seasons">
        {groups.length === 0 ? (
          <EmptyState title="No albums" hint="MusicBrainz lists no official albums or EPs for this artist. Try Refresh later." />
        ) : (
          groups.map((g) => (
            <AlbumGroup
              key={g.key}
              artist={a}
              title={g.title}
              albums={g.albums}
              defaultOpen={g.key === "albums" || g.albums.some((x) => x.monitored || x.track_file_count > 0)}
              onInteractive={setInteractive}
            />
          ))
        )}
      </div>

      {interactive && (
        <InteractiveSearch
          title={`${a.name} - ${interactive.title}`}
          queryKey={["album", interactive.id]}
          load={() => api.albums.releases(interactive.id)}
          target={{ album_id: interactive.id }}
          onClose={() => setInteractive(null)}
        />
      )}
      {renaming && <RenameDialog mediaType="music" id={a.id} onClose={() => setRenaming(false)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${a.name}?`}
          message="The artist and its albums are removed from Blofish's library."
          options={[{ key: "files", label: "Also delete the artist's folder from disk", hint: a.path }]}
          loading={remove.isPending}
          onConfirm={(o) => remove.mutate(o.files ?? false)}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export default function ArtistDetailPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["artists", id], queryFn: () => api.artists.get(id), enabled: Number.isFinite(id) });
  if (!Number.isFinite(id)) return <EmptyState title="Unknown artist" />;
  return <QueryView query={q}>{(a) => <ArtistView a={a} />}</QueryView>;
}

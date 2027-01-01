// web/blofish/pages/Artists.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A music library's artists page: grid or table with filters and sorting.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Artist, Library } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import RenameDialog from "../components/RenameDialog";
import ScanFoldersButton from "../components/ScanFoldersButton";
import { Button, EmptyState, PageHeader, Poster, Progress, QueryView, SearchInput, Segmented, type Tone } from "@libfish/web/components/ui";
import { formatBytes } from "@libfish/web/lib/format";
import { libraryPath } from "../lib/libraries";
import { useViewMode } from "../lib/useViewMode";
import { formatDate } from "@libfish/web/lib/format";
import { ListControls, SortTh, useListView, type ListConfig } from "@libfish/web/lib/listView";


export function artistCompletion(a: Artist): { tone: Tone; label: string; frac: number } {
  const frac = a.album_count ? a.album_file_count / a.album_count : 0;
  if (a.album_count === 0) return { tone: "neutral", label: "nothing wanted", frac: 0 };
  if (a.album_file_count >= a.album_count) return { tone: "good", label: "complete", frac: 1 };
  if (!a.monitored) return { tone: "neutral", label: "unmonitored", frac };
  return { tone: a.album_file_count === 0 ? "bad" : "warn", label: "missing", frac };
}

const sortName = (a: Artist) => (a.sort_name || a.name).toLowerCase();

/** One music library's artists. */
export default function Artists({ library }: { library: Library }) {
  const navigate = useNavigate();
  const progress = useQuery({
    queryKey: ["music", "progress"],
    queryFn: api.music.progress,
    refetchInterval: (q) => (q.state.data && (q.state.data.waiting_albums > 0 || q.state.data.matching) ? 10_000 : 60_000),
  });
  const busy = !!progress.data && (progress.data.waiting_albums > 0 || progress.data.artists_to_link > 0 || progress.data.matching);
  // While matching runs, artists appear as they're matched.
  const all = useQuery({ queryKey: ["artists"], queryFn: api.artists.list, refetchInterval: busy ? 15_000 : false });
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const inLibrary = (a: Artist) => library.root_folders.some((r) => r.id === a.root_folder_id);
  const artists = { ...all, data: all.data?.filter(inLibrary) } as typeof all;
  const [mode, setMode] = useViewMode("artists");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState(false);
  const profileName = useMemo(() => new Map(profiles.data?.map((p) => [p.id, p.name])), [profiles.data]);
  const addPath = `${libraryPath(library)}/add`;

  const config = useMemo<ListConfig<Artist>>(() => {
    const complete = (a: Artist) => a.album_count > 0 && a.album_file_count >= a.album_count;
    return {
      storageKey: `artists.${library.slug}`,
      id: (a) => a.id,
      text: (a) => `${a.name} ${a.sort_name}`,
      quick: [
        { key: "missing", label: "Missing albums", test: (a) => a.monitored && !complete(a) && a.album_count > 0 },
        { key: "complete", label: "Complete", test: complete },
        { key: "monitored", label: "Monitored", test: (a) => a.monitored },
        { key: "unmonitored", label: "Unmonitored", test: (a) => !a.monitored },
        { key: "unlinked", label: "Not on MusicBrainz", test: (a) => a.mbid.startsWith("local:") },
        { key: "nophoto", label: "No photo", test: (a) => !a.image_url },
      ],
      fields: [
        { key: "genre", label: "Genre", values: (a) => a.genres, order: "count" },
        { key: "country", label: "Country", values: (a) => a.country, order: "count" },
        { key: "type", label: "Type", values: (a) => a.artist_type },
        { key: "profile", label: "Quality profile", values: (a) => profileName.get(a.quality_profile_id) },
      ],
      sorts: [
        { key: "name", label: "Name", value: (a) => sortName(a) },
        { key: "added", label: "Date Added", value: (a) => a.added_at, desc: true },
        { key: "albums", label: "Albums on Disk", value: (a) => a.album_file_count, desc: true },
        { key: "progress", label: "Progress", value: (a) => (a.album_count ? a.album_file_count / a.album_count : null), desc: true },
        { key: "tracks", label: "Tracks", value: (a) => a.track_file_count, desc: true },
        { key: "size", label: "Size", value: (a) => a.size_on_disk, desc: true },
        { key: "profile", label: "Quality Profile", value: (a) => profileName.get(a.quality_profile_id) },
      ],
      defaultSort: "name",
    };
  }, [library.slug, profileName]);
  const view = useListView(config, artists.data, q);

  return (
    <div className="page">
      <PageHeader
        title={library.name}
        subtitle={
          artists.data &&
          `${artists.data.length} ${artists.data.length === 1 ? "artist" : "artists"} · ${artists.data.reduce((n, a) => n + a.album_file_count, 0)} / ${artists.data.reduce((n, a) => n + a.album_count, 0)} albums · ${formatBytes(artists.data.reduce((n, a) => n + a.size_on_disk, 0))}`
        }
        actions={
          <>
            <ScanFoldersButton />
            <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename folders and files to the naming formats">
              Rename files
            </Button>
            <Link className="btn btn-primary" to={addPath}>
              <span className="btn-icon">{Icons.plus}</span>
              <span>Add artist</span>
            </Link>
          </>
        }
      />
      {progress.data && progress.data.files > 0 && (busy || progress.data.unmatched_albums > 0) && (
        <div className="notice notice-info music-progress">
          {busy && <span className="spinner spinner-sm" />}
          <span>
            {progress.data.matched_albums.toLocaleString()} of {progress.data.albums.toLocaleString()} album folders in the library (
            {progress.data.files.toLocaleString()} files)
            {progress.data.waiting_albums > 0 && <>, {progress.data.waiting_albums.toLocaleString()} being added</>}
            {progress.data.unmatched_albums > 0 && (
              <>
                , <Link to="/settings/media">{progress.data.unmatched_albums.toLocaleString()} couldn't be placed</Link>
              </>
            )}
            .
            {progress.data.artists_to_link > 0 && (
              <> Looking up {progress.data.artists_to_link.toLocaleString()} artists on MusicBrainz for photos, bios and missing albums (about one a minute when it's busy).</>
            )}
            {progress.data.artists_to_link === 0 && progress.data.track_lists_to_fetch > 0 && (
              <> Fetching official track lists for {progress.data.track_lists_to_fetch.toLocaleString()} albums.</>
            )}
          </span>
        </div>
      )}
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Filter artists…" />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { key: "grid", label: Icons.grid, title: "Grid" },
            { key: "table", label: Icons.list, title: "Table" },
          ]}
        />
      </div>
      {!!artists.data?.length && <ListControls view={view} noun={["artist", "artists"]} />}
      <QueryView query={artists}>
        {(list) => {
          if (!list.length)
            return (
              <EmptyState
                icon="🎵"
                title="No artists yet"
                hint="Add an artist and Playfish looks for their albums. Music already in the root folder is added by the next scan."
                action={
                  <Link className="btn btn-primary" to={addPath}>
                    Add artist
                  </Link>
                }
              />
            );
          const shown = view.shown;
          if (!shown.length) return <EmptyState title="Nothing matches" hint="Try another filter." />;
          if (mode === "grid")
            return (
              <div className="poster-grid">
                {shown.map((a) => {
                  const c = artistCompletion(a);
                  return (
                    <Link key={a.id} to={`/music/artist/${a.id}`} className={a.monitored ? "media-card" : "media-card unmonitored"}>
                      <div className="media-card-poster">
                        <Poster url={a.image_url} title={a.name} className="poster-square" kind="music" />
                      </div>
                      <Progress value={c.frac} tone={c.tone} />
                      <div className="media-card-meta">
                        <div className="media-card-title" title={a.name}>
                          {a.name}
                        </div>
                        <div className="media-card-sub">
                          <span className="muted small">{a.genres[0] ?? a.artist_type ?? "—"}</span>
                          <span className="muted small">
                            {a.album_file_count}/{a.album_count}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            );
          return (
            <div className="table-wrap">
              <table className="table hover">
                <thead>
                  <tr>
                    <SortTh view={view} sort="name">Artist</SortTh>
                    <SortTh view={view} sort="progress">Albums</SortTh>
                    <SortTh view={view} sort="tracks" className="hide-sm">Tracks</SortTh>
                    <SortTh view={view} sort="size" className="hide-sm">Size</SortTh>
                    <SortTh view={view} sort="profile" className="hide-sm">Profile</SortTh>
                    <SortTh view={view} sort="added" className="hide-sm">Added</SortTh>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => {
                    const c = artistCompletion(a);
                    return (
                      <tr key={a.id} tabIndex={0} onClick={() => navigate(`/music/artist/${a.id}`)} className={a.monitored ? "" : "dim"}>
                        <td>
                          <Link to={`/music/artist/${a.id}`} className="strong-link">
                            {a.name}
                          </Link>{" "}
                          {a.disambiguation && <span className="muted small">{a.disambiguation}</span>}
                        </td>
                        <td className="episodes-cell">
                          <Progress value={c.frac} tone={c.tone} />
                          <span className="small muted nowrap">
                            {a.album_file_count} / {a.album_count}
                          </span>
                        </td>
                        <td className="hide-sm">{a.track_file_count}</td>
                        <td className="hide-sm nowrap">{formatBytes(a.size_on_disk)}</td>
                        <td className="hide-sm">{profileName.get(a.quality_profile_id) ?? "—"}</td>
                        <td className="hide-sm nowrap">{formatDate(a.added_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }}
      </QueryView>
      {renaming && <RenameDialog mediaType="music" onClose={() => setRenaming(false)} />}
    </div>
  );
}

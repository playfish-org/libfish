// web/blofish/pages/MovieDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The movie page: details, files, history and release search for one movie.

import { useState } from "react";
import RenameDialog from "../components/RenameDialog";
import { LibraryPicker } from "./Libraries";
import { useParams } from "react-router";
import { useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Movie } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import MediaHero from "@libfish/web/components/MediaHero";
import { MediaStatusBadge, QualityTag } from "../components/status";
import { Button, ConfirmDialog, EmptyState, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes, formatDate, titleYear } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

function MovieView({ m }: { m: Movie }) {
  const navigate = useNavigate();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const folders = useQuery({ queryKey: ["rootfolders"], queryFn: api.rootFolders.list });
  const queue = useQuery({ queryKey: ["queue"], queryFn: api.queue.list, refetchInterval: m.status === "downloading" ? 5000 : false });
  const [interactive, setInteractive] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const inv = [["movies"], ["discover"]];
  const update = useApiMutation((u: { monitored?: boolean; quality_profile_id?: number }) => api.movies.update(m.id, u), {
    invalidate: inv,
    success: (_r, u) => (u.monitored !== undefined ? (u.monitored ? "Monitored" : "Unmonitored") : "Profile updated"),
  });
  const search = useApiMutation(() => api.movies.search(m.id), {
    invalidate: [["queue"], ["movies"]],
    success: (r) => (r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "No suitable release found"),
  });
  const remove = useApiMutation((deleteFiles: boolean) => api.movies.remove(m.id, deleteFiles), {
    invalidate: inv,
    success: `Deleted ${m.title}`,
    onSuccess: () => navigate("/movies"),
  });

  const download = queue.data?.find((q) => q.movie_id === m.id && (q.status === "downloading" || q.status === "queued" || q.status === "importing"));
  const folder = folders.data?.find((f) => f.id === m.root_folder_id);

  return (
    <div className="detail">
      <MediaHero
        kind="movie"
        title={m.title}
        year={m.year}
        posterUrl={m.poster_url}
        backdropUrl={m.backdrop_url}
        badges={
          <>
            <MediaStatusBadge status={m.status} monitored={m.monitored} />
            {m.file && <QualityTag quality={m.file.quality} />}
          </>
        }
        facts={
          <>
            {m.imdb_id && (
              <a href={`https://www.imdb.com/title/${m.imdb_id}/`} target="_blank" rel="noreferrer">
                IMDb
              </a>
            )}
            {m.tmdb_id != null ? (
              <a href={`https://www.themoviedb.org/movie/${m.tmdb_id}`} target="_blank" rel="noreferrer">
                TMDB
              </a>
            ) : (
              <span title="Added from disk as it is: the picture is a frame from the video">Not on TMDB</span>
            )}
            <span>Added {formatDate(m.added_at)}</span>
          </>
        }
        actions={
          <>
            {/* (A video that isn't on TMDB: nothing to search for, and it keeps its name.) */}
            {m.tmdb_id != null && (
              <>
                <Button variant="primary" icon={Icons.bolt} loading={search.isPending} onClick={() => search.mutate()}>
                  Automatic search
                </Button>
                <Button icon={Icons.search} onClick={() => setInteractive(true)}>
                  Interactive search
                </Button>
                <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename the folder and files to the naming formats">
                  Rename
                </Button>
              </>
            )}
            <Button variant="ghost" icon={Icons.trash} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </>
        }
      >
        <p className="overview">{m.overview || <span className="muted">No overview.</span>}</p>

        <div className="panel-grid">
          <section className="panel">
            <h3>Settings</h3>
            <div className="kv">
              <span>Monitored</span>
              <Toggle checked={m.monitored} disabled={update.isPending} onChange={(v) => update.mutate({ monitored: v })} />
              <span>Quality profile</span>
              <select
                value={m.quality_profile_id}
                disabled={update.isPending}
                onChange={(e) => update.mutate({ quality_profile_id: Number(e.target.value) })}
              >
                {!profiles.data?.some((p) => p.id === m.quality_profile_id) && <option value={m.quality_profile_id}>#{m.quality_profile_id}</option>}
                {profiles.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span>Library</span>
              {m.tmdb_id != null ? (
                <LibraryPicker mediaType="movie" id={m.id} rootFolderId={m.root_folder_id} />
              ) : (
                <span className="muted">Its root folder's</span>
              )}
              <span>Root folder</span>
              <code>{folder?.path ?? `#${m.root_folder_id}`}</code>
              <span>Path</span>
              <code className="break">{m.path}</code>
            </div>
          </section>

          <section className="panel">
            <h3>File</h3>
            {m.file ? (
              <div className="kv">
                <span>Path</span>
                <code className="break">{m.file.path}</code>
                <span>Size</span>
                <span>{formatBytes(m.file.size)}</span>
                <span>Quality</span>
                <span>
                  <QualityTag quality={m.file.quality} />
                </span>
                <span>Imported</span>
                <span>{formatDate(m.file.imported_at)}</span>
              </div>
            ) : download ? (
              <div className="kv">
                <span>Downloading</span>
                <span>{download.title}</span>
                <span>Progress</span>
                <span>{Math.round(download.progress * 100)}%</span>
              </div>
            ) : (
              <p className="muted">No file on disk yet.</p>
            )}
          </section>
        </div>
      </MediaHero>

      {interactive && (
        <InteractiveSearch
          title={titleYear(m.title, m.year)}
          queryKey={["movie", m.id]}
          load={() => api.movies.releases(m.id)}
          target={{ movie_id: m.id }}
          onClose={() => setInteractive(false)}
        />
      )}
      {renaming && <RenameDialog mediaType="movie" id={m.id} onClose={() => setRenaming(false)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${m.title}?`}
          message="The movie is removed from Blofish's library."
          options={[{ key: "files", label: "Also delete the movie files from disk", hint: m.file?.path }]}
          loading={remove.isPending}
          onConfirm={(o) => remove.mutate(o.files ?? false)}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export default function MovieDetail() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["movies", id], queryFn: () => api.movies.get(id), enabled: Number.isFinite(id) });
  if (!Number.isFinite(id)) return <EmptyState title="Unknown movie" />;
  return <QueryView query={q}>{(m) => <MovieView m={m} />}</QueryView>;
}

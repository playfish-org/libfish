// web/blofish/pages/Movies.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Movies page: the library grid or table with filters, sorting and bulk actions.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Movie, Library } from "@libfish/web/api/types";
import DuplicatesDialog, { useDuplicates } from "../components/DuplicatesDialog";
import RenameDialog from "../components/RenameDialog";
import ScanFoldersButton from "../components/ScanFoldersButton";
import { Icons } from "@libfish/web/components/icons";
import { MediaStatusBadge, QualityTag } from "../components/status";
import { Button, EmptyState, PageHeader, Poster, QueryView, SearchInput, Segmented } from "@libfish/web/components/ui";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { decade, languageName, ListControls, resolutionLabel, SortTh, titleSort, useListView, type ListConfig } from "@libfish/web/lib/listView";
import { libraryPath } from "../lib/libraries";
import { useViewMode } from "../lib/useViewMode";

/** HDR and Dolby Vision as the file or folder name says (Blofish doesn't read the video). */
const HDR = /\b(hdr|hdr10|hdr10\+|uhd hdr)\b/i;
const DOVI = /\b(dv|dovi|dolby[ .]?vision)\b/i;
const videoName = (m: Movie) => m.file?.path ?? "";

/** All movies, or one library's when `library` is given. */
export default function Movies({ library }: { library?: Library } = {}) {
  const navigate = useNavigate();
  const moviesAll = useQuery({ queryKey: ["movies"], queryFn: api.movies.list });
  // Only this library's titles: those in its root folders.
  const inLibrary = (x: Movie) => !library || library.root_folders.some((r) => r.id === x.root_folder_id);
  const movies = { ...moviesAll, data: moviesAll.data?.filter(inLibrary) } as typeof moviesAll;
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const [mode, setMode] = useViewMode("movies");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const dups = useDuplicates("movie", library);
  const dupCount = dups.data?.length ?? 0;

  const profileName = useMemo(() => new Map(profiles.data?.map((p) => [p.id, p.name])), [profiles.data]);

  const config = useMemo<ListConfig<Movie>>(
    () => ({
      storageKey: `movies.${library?.slug ?? "all"}`,
      id: (m) => m.id,
      text: (m) => `${m.title} ${m.year ?? ""}`,
      quick: [
        { key: "missing", label: "Missing", test: (m) => m.status === "missing" },
        { key: "downloading", label: "Downloading", test: (m) => m.status === "downloading" },
        { key: "downloaded", label: "On disk", test: (m) => m.status === "downloaded" },
        { key: "unmonitored", label: "Unmonitored", test: (m) => !m.monitored },
        { key: "4k", label: "4K", test: (m) => (m.file?.quality.resolution ?? 0) >= 2160 },
        { key: "hdr", label: "HDR", test: (m) => HDR.test(videoName(m)) },
        { key: "dovi", label: "Dolby Vision", test: (m) => DOVI.test(videoName(m)) },
        { key: "nofacts", label: "No TMDB details", test: (m) => m.genres.length === 0 && !m.certification },
      ],
      fields: [
        { key: "genre", label: "Genre", values: (m) => m.genres },
        { key: "year", label: "Year", values: (m) => m.year, order: "desc" },
        { key: "decade", label: "Decade", values: (m) => decade(m.year), order: "desc" },
        { key: "rating", label: "Content rating", values: (m) => m.certification },
        { key: "language", label: "Language", values: (m) => m.language, order: "count", format: languageName },
        { key: "resolution", label: "Resolution", values: (m) => resolutionLabel(m.file?.quality.resolution), order: "count" },
        { key: "quality", label: "Quality", values: (m) => m.file?.quality.name, order: "count" },
        { key: "profile", label: "Quality profile", values: (m) => profileName.get(m.quality_profile_id) },
      ],
      sorts: [
        { key: "title", label: "Title", value: (m) => titleSort(m.title) },
        { key: "year", label: "Year", value: (m) => m.year, desc: true },
        { key: "added", label: "Date Added", value: (m) => m.added_at, desc: true },
        { key: "imported", label: "Date Downloaded", value: (m) => m.file?.imported_at, desc: true },
        { key: "rating", label: "Content Rating", value: (m) => m.certification },
        { key: "resolution", label: "Resolution", value: (m) => (m.file ? m.file.quality.resolution * 100 + m.file.quality.rank : null), desc: true },
        { key: "size", label: "Size", value: (m) => m.file?.size, desc: true },
        { key: "status", label: "Status", value: (m) => m.status },
        { key: "profile", label: "Quality Profile", value: (m) => profileName.get(m.quality_profile_id) },
      ],
      defaultSort: "title",
    }),
    [library?.slug, profileName],
  );
  const view = useListView(config, movies.data, q);

  const counts = (list: Movie[]) => ({
    missing: list.filter((m) => m.status === "missing").length,
    downloading: list.filter((m) => m.status === "downloading").length,
    downloaded: list.filter((m) => m.status === "downloaded").length,
  });

  return (
    <div className="page">
      <PageHeader
        title={library?.name ?? "Movies"}
        subtitle={
          movies.data &&
          (() => {
            const c = counts(movies.data);
            return `${movies.data.length} movies · ${c.downloaded} on disk · ${c.downloading} downloading · ${c.missing} missing`;
          })()
        }
        actions={
          <>
            <ScanFoldersButton />
            {dupCount > 0 && (
              <Button icon={Icons.alert} onClick={() => setDupOpen(true)} title="Copies of titles already in the library">
                {dupCount} {dupCount === 1 ? "duplicate" : "duplicates"}
              </Button>
            )}
            <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename folders and files to the naming formats">
              Rename files
            </Button>
            <Link className="btn btn-primary" to={library ? `${libraryPath(library)}/add` : "/movies/add"}>
              <span className="btn-icon">{Icons.plus}</span>
              <span>Add movie</span>
            </Link>
          </>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Filter movies…" />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { key: "grid", label: Icons.grid, title: "Poster grid" },
            { key: "table", label: Icons.list, title: "Table" },
          ]}
        />
      </div>
      {!!movies.data?.length && <ListControls view={view} noun={["movie", "movies"]} />}
      <QueryView query={movies}>
        {(all) => {
          if (!all.length)
            return (
              <EmptyState
                icon="🎬"
                title="No movies yet"
                hint="Add one, or approve a request."
                action={
                  <Link className="btn btn-primary" to={library ? `${libraryPath(library)}/add` : "/movies/add"}>
                    Add movie
                  </Link>
                }
              />
            );
          const list = view.shown;
          if (!list.length) return <EmptyState title="Nothing matches" hint="Try another filter." />;
          if (mode === "grid")
            return (
              <div className="poster-grid">
                {list.map((m) => (
                  <Link key={m.id} to={`/movies/${m.id}`} className={m.monitored ? "media-card" : "media-card unmonitored"}>
                    <div className="media-card-poster">
                      <Poster url={m.poster_url} title={m.title} kind="movie" />
                      <div className={`status-strip status-${m.status}`} />
                    </div>
                    <div className="media-card-meta">
                      <div className="media-card-title" title={m.title}>
                        {m.title}
                      </div>
                      <div className="media-card-sub">
                        <span className="muted small">{m.year ?? "—"}</span>
                        <MediaStatusBadge status={m.status} monitored={m.monitored} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            );
          return (
            <div className="table-wrap">
              <table className="table hover">
                <thead>
                  <tr>
                    <SortTh view={view} sort="title">Title</SortTh>
                    <SortTh view={view} sort="year" className="num">Year</SortTh>
                    <SortTh view={view} sort="status">Status</SortTh>
                    <SortTh view={view} sort="resolution" className="hide-sm">Quality</SortTh>
                    <SortTh view={view} sort="profile" className="hide-sm">Profile</SortTh>
                    <SortTh view={view} sort="rating" className="hide-sm">Rating</SortTh>
                    <SortTh view={view} sort="added" className="hide-sm">Added</SortTh>
                    <SortTh view={view} sort="size" className="num hide-sm">Size</SortTh>
                  </tr>
                </thead>
                <tbody>
                  {list.map((m) => (
                    <tr key={m.id} tabIndex={0} onClick={() => navigate(`/movies/${m.id}`)} className={m.monitored ? "" : "dim"}>
                      <td>
                        <Link to={`/movies/${m.id}`} className="strong-link">
                          {m.title}
                        </Link>
                        {!m.monitored && <span className="muted small"> · unmonitored</span>}
                      </td>
                      <td className="num">{m.year ?? "—"}</td>
                      <td>
                        <MediaStatusBadge status={m.status} monitored={m.monitored} />
                      </td>
                      <td className="hide-sm">
                        <QualityTag quality={m.file?.quality} />
                      </td>
                      <td className="hide-sm">{profileName.get(m.quality_profile_id) ?? "—"}</td>
                      <td className="hide-sm">{m.certification ?? "—"}</td>
                      <td className="hide-sm nowrap">{formatDate(m.added_at)}</td>
                      <td className="num hide-sm">{m.file ? formatBytes(m.file.size) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </QueryView>
      {dupOpen && <DuplicatesDialog mediaType="movie" library={library} onClose={() => setDupOpen(false)} />}
      {renaming && <RenameDialog mediaType="movie" onClose={() => setRenaming(false)} />}
    </div>
  );
}

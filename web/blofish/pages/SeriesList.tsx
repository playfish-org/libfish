// web/blofish/pages/SeriesList.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The TV page: the library grid or table with filters, sorting and bulk actions.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Series, Library } from "@libfish/web/api/types";
import DuplicatesDialog, { useDuplicates } from "../components/DuplicatesDialog";
import RenameDialog from "../components/RenameDialog";
import ScanFoldersButton from "../components/ScanFoldersButton";
import { Icons } from "@libfish/web/components/icons";
import { Badge, Button, EmptyState, PageHeader, Poster, Progress, QueryView, SearchInput, Segmented, type Tone } from "@libfish/web/components/ui";
import { libraryPath } from "../lib/libraries";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { decade, languageName, ListControls, SortTh, titleSort, useListView, type ListConfig } from "@libfish/web/lib/listView";
import { useViewMode } from "../lib/useViewMode";

export function seriesCompletion(s: Series): { tone: Tone; label: string; frac: number } {
  const frac = s.episode_count ? s.episode_file_count / s.episode_count : 0;
  // Counts only cover aired episodes, so a series that hasn't started has nothing missing yet.
  if (s.episode_count === 0) return { tone: "neutral", label: "upcoming", frac: 0 };
  if (s.episode_count > 0 && s.episode_file_count >= s.episode_count) return { tone: "good", label: "complete", frac: 1 };
  if (!s.monitored) return { tone: "neutral", label: "unmonitored", frac };
  return { tone: s.episode_file_count === 0 ? "bad" : "warn", label: "missing", frac };
}

/** All series, or one library's when `library` is given. */
export default function SeriesList({ library }: { library?: Library } = {}) {
  const navigate = useNavigate();
  const seriesAll = useQuery({ queryKey: ["series"], queryFn: api.series.list });
  // Only this library's titles: those in its root folders.
  const inLibrary = (x: Series) => !library || library.root_folders.some((r) => r.id === x.root_folder_id);
  const series = { ...seriesAll, data: seriesAll.data?.filter(inLibrary) } as typeof seriesAll;
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const [mode, setMode] = useViewMode("series");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const dups = useDuplicates("tv", library);
  const dupCount = dups.data?.length ?? 0;
  const profileName = useMemo(() => new Map(profiles.data?.map((p) => [p.id, p.name])), [profiles.data]);

  const config = useMemo<ListConfig<Series>>(() => {
    const complete = (s: Series) => s.episode_count > 0 && s.episode_file_count >= s.episode_count;
    return {
      storageKey: `series.${library?.slug ?? "all"}`,
      id: (s) => s.id,
      text: (s) => `${s.title} ${s.year ?? ""}`,
      quick: [
        { key: "missing", label: "Missing episodes", test: (s) => !complete(s) && s.monitored && s.episode_count > 0 },
        { key: "complete", label: "Complete", test: complete },
        { key: "continuing", label: "Continuing", test: (s) => s.status === "continuing" },
        { key: "ended", label: "Ended", test: (s) => s.status === "ended" },
        { key: "upcoming", label: "Not started yet", test: (s) => s.episode_count === 0 },
        { key: "unmonitored", label: "Unmonitored", test: (s) => !s.monitored },
        { key: "empty", label: "Nothing on disk", test: (s) => s.episode_file_count === 0 },
        { key: "nofacts", label: "No TMDB details", test: (s) => s.genres.length === 0 && !s.certification },
      ],
      fields: [
        { key: "genre", label: "Genre", values: (s) => s.genres },
        { key: "year", label: "Year", values: (s) => s.year, order: "desc" },
        { key: "decade", label: "Decade", values: (s) => decade(s.year), order: "desc" },
        { key: "rating", label: "Content rating", values: (s) => s.certification },
        { key: "language", label: "Language", values: (s) => s.language, order: "count", format: languageName },
        { key: "status", label: "Status", values: (s) => s.status },
        { key: "profile", label: "Quality profile", values: (s) => profileName.get(s.quality_profile_id) },
      ],
      sorts: [
        { key: "title", label: "Title", value: (s) => titleSort(s.title) },
        { key: "year", label: "Year", value: (s) => s.year, desc: true },
        { key: "added", label: "Date Added", value: (s) => s.added_at, desc: true },
        { key: "episodes", label: "Episodes on Disk", value: (s) => s.episode_file_count, desc: true },
        { key: "progress", label: "Progress", value: (s) => (s.episode_count ? s.episode_file_count / s.episode_count : null), desc: true },
        { key: "missing", label: "Missing Episodes", value: (s) => s.episode_count - s.episode_file_count, desc: true },
        { key: "size", label: "Size", value: (s) => s.size_on_disk, desc: true },
        { key: "rating", label: "Content Rating", value: (s) => s.certification },
        { key: "status", label: "Status", value: (s) => s.status },
        { key: "profile", label: "Quality Profile", value: (s) => profileName.get(s.quality_profile_id) },
      ],
      defaultSort: "title",
    };
  }, [library?.slug, profileName]);
  const view = useListView(config, series.data, q);

  return (
    <div className="page">
      <PageHeader
        title={library?.name ?? "Series"}
        subtitle={
          series.data &&
          `${series.data.length} series · ${series.data.reduce((n, s) => n + s.episode_file_count, 0)} / ${series.data.reduce((n, s) => n + s.episode_count, 0)} episodes on disk`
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
            <Link className="btn btn-primary" to={library ? `${libraryPath(library)}/add` : "/tv/add"}>
              <span className="btn-icon">{Icons.plus}</span>
              <span>Add series</span>
            </Link>
          </>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Filter series…" />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { key: "grid", label: Icons.grid, title: "Poster grid" },
            { key: "table", label: Icons.list, title: "Table" },
          ]}
        />
      </div>
      {!!series.data?.length && <ListControls view={view} noun={["series", "series"]} />}
      <QueryView query={series}>
        {(all) => {
          if (!all.length)
            return (
              <EmptyState
                icon="📺"
                title="No series yet"
                hint="Add one, or approve a request."
                action={
                  <Link className="btn btn-primary" to={library ? `${libraryPath(library)}/add` : "/tv/add"}>
                    Add series
                  </Link>
                }
              />
            );
          const list = view.shown;
          if (!list.length) return <EmptyState title="Nothing matches" hint="Try another filter." />;
          if (mode === "grid")
            return (
              <div className="poster-grid">
                {list.map((s) => {
                  const c = seriesCompletion(s);
                  return (
                    <Link key={s.id} to={`/tv/${s.id}`} className={s.monitored ? "media-card" : "media-card unmonitored"}>
                      <div className="media-card-poster">
                        <Poster url={s.poster_url} title={s.title} kind="tv" />
                      </div>
                      <Progress value={c.frac} tone={c.tone} />
                      <div className="media-card-meta">
                        <div className="media-card-title" title={s.title}>
                          {s.title}
                        </div>
                        <div className="media-card-sub">
                          <span className="muted small">{s.year ?? "—"}</span>
                          <span className="muted small">
                            {s.episode_file_count}/{s.episode_count}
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
                    <SortTh view={view} sort="title">Title</SortTh>
                    <SortTh view={view} sort="year" className="num">Year</SortTh>
                    <SortTh view={view} sort="status" className="hide-sm">Status</SortTh>
                    <SortTh view={view} sort="progress">Episodes</SortTh>
                    <SortTh view={view} sort="profile" className="hide-sm">Profile</SortTh>
                    <SortTh view={view} sort="added" className="hide-sm">Added</SortTh>
                    <SortTh view={view} sort="size" className="num hide-sm">Size</SortTh>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => {
                    const c = seriesCompletion(s);
                    return (
                      <tr key={s.id} tabIndex={0} onClick={() => navigate(`/tv/${s.id}`)} className={s.monitored ? "" : "dim"}>
                        <td>
                          <Link to={`/tv/${s.id}`} className="strong-link">
                            {s.title}
                          </Link>
                        </td>
                        <td className="num">{s.year ?? "—"}</td>
                        <td className="hide-sm">
                          <Badge tone={s.status === "continuing" ? "info" : "neutral"}>{s.status}</Badge>
                        </td>
                        <td className="episodes-cell">
                          <Progress value={c.frac} tone={c.tone} />
                          <span className="small muted nowrap">
                            {s.episode_file_count} / {s.episode_count}
                          </span>
                        </td>
                        <td className="hide-sm">{profileName.get(s.quality_profile_id) ?? "—"}</td>
                        <td className="hide-sm nowrap">{formatDate(s.added_at)}</td>
                        <td className="num hide-sm nowrap">{s.size_on_disk ? formatBytes(s.size_on_disk) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }}
      </QueryView>
      {dupOpen && <DuplicatesDialog mediaType="tv" library={library} onClose={() => setDupOpen(false)} />}
      {renaming && <RenameDialog mediaType="tv" onClose={() => setRenaming(false)} />}
    </div>
  );
}

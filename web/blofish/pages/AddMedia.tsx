// web/blofish/pages/AddMedia.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Add page for movies and series: search TMDB and add a title to a library.

import { useState } from "react";
import { useSearchParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { DiscoverItem, Library, MediaType, MonitorOption } from "@libfish/web/api/types";
import { Button, Checkbox, EmptyState, Field, Loading, Modal, PageHeader, Poster, QueryView, SearchInput, Toggle, useDebounced } from "@libfish/web/components/ui";
import { formatBytes, titleYear } from "@libfish/web/lib/format";
import { useLibraries } from "../lib/libraries";
import { useApiMutation } from "../lib/mutation";

function AddDialog({ item, library, onClose }: { item: DiscoverItem; library?: Library; onClose: () => void }) {
  const kind = item.media_type;
  const navigate = useNavigate();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const folders = useQuery({ queryKey: ["rootfolders"], queryFn: api.rootFolders.list });
  const libs = useLibraries();
  // Also tells which library the title's rules route it to.
  const detail = useQuery({
    queryKey: ["discover", "detail", kind, item.tmdb_id],
    queryFn: () => api.discover.detail(kind, item.tmdb_id),
  });

  const [profile, setProfile] = useState<number | null>(null);
  const [folder, setFolder] = useState<number | null>(null);
  const [monitored, setMonitored] = useState(true);
  const [searchNow, setSearchNow] = useState(true);
  const [monitor, setMonitor] = useState<MonitorOption>("all");
  const [seasons, setSeasons] = useState<Set<number>>(new Set());

  // Root folders of this library, or of every library of this kind (labelled by library).
  const kindFolders = (folders.data?.filter((f) => f.media_type === kind) ?? []).filter((f) => !library || f.library_id === library.id);
  const libName = (id: number | null) => libs.data?.find((l) => l.id === id)?.name;
  const routed = library ?? libs.data?.find((l) => l.id === detail.data?.library?.id);
  const profileId = profile ?? routed?.quality_profile_id ?? profiles.data?.[0]?.id ?? null;
  const folderId = folder ?? routed?.root_folders[0]?.id ?? kindFolders[0]?.id ?? null;

  const add = useApiMutation(
    async () => {
      if (profileId === null || folderId === null) throw new Error("Pick a quality profile and root folder first");
      const base = { tmdb_id: item.tmdb_id, quality_profile_id: profileId, root_folder_id: folderId, monitored, search_now: searchNow };
      if (kind === "movie") return { kind, id: (await api.movies.add(base)).id };
      const s = await api.series.add({
        ...base,
        monitor,
        ...(monitor === "seasons" ? { seasons: [...seasons].sort((a, b) => a - b) } : {}),
      });
      return { kind, id: s.id };
    },
    {
      invalidate: [["movies"], ["series"], ["discover"]],
      success: `Added ${item.title}${searchNow ? " and started searching" : ""}`,
      onSuccess: (r) => navigate(r.kind === "movie" ? `/movies/${r.id}` : `/tv/${r.id}`),
    },
  );

  const missingSetup = profiles.data?.length === 0 || (folders.data && kindFolders.length === 0);

  return (
    <Modal
      title={`Add ${titleYear(item.title, item.year)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={add.isPending}
            disabled={profileId === null || folderId === null || (monitor === "seasons" && kind === "tv" && seasons.size === 0)}
            onClick={() => add.mutate()}
          >
            Add {kind === "movie" ? "movie" : "series"}
          </Button>
        </>
      }
    >
      {profiles.isPending || folders.isPending ? (
        <Loading />
      ) : missingSetup ? (
        <div className="notice notice-warn">
          You need at least one quality profile and a {kind === "movie" ? "movie" : "series"} root folder.{" "}
          <Link to="/settings/libraries">Set them up in Settings → Libraries</Link>.
        </div>
      ) : (
        <div className="form-grid">
          <Field label="Quality profile">
            <select value={profileId ?? ""} onChange={(e) => setProfile(Number(e.target.value))}>
              {profiles.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Root folder" hint={!library && detail.data?.library && !detail.data.library.current ? `Its library by the rules: ${detail.data.library.name}` : undefined}>
            <select value={folderId ?? ""} onChange={(e) => setFolder(Number(e.target.value))}>
              {kindFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {!library && libName(f.library_id) ? `${libName(f.library_id)}: ` : ""}
                  {f.path}
                  {f.free_space !== null ? ` (${formatBytes(f.free_space)} free)` : ""}
                </option>
              ))}
            </select>
          </Field>
          {kind === "tv" && (
            <Field label="Monitor" wide hint="Which episodes Playfish should look for">
              <select value={monitor} onChange={(e) => setMonitor(e.target.value as MonitorOption)}>
                <option value="all">All episodes</option>
                <option value="future">Future episodes only</option>
                <option value="none">None</option>
                <option value="seasons">Selected seasons</option>
              </select>
            </Field>
          )}
          {kind === "tv" && monitor === "seasons" && (
            <div className="field-wide">
              {detail.isPending ? (
                <Loading label="Loading seasons…" />
              ) : (
                <div className="season-pick-list">
                  {detail.data?.seasons.map((s) => (
                    <Checkbox
                      key={s.season}
                      label={s.name || `Season ${s.season}`}
                      hint={`${s.episode_count} episodes`}
                      checked={seasons.has(s.season)}
                      onChange={(v) =>
                        setSeasons((cur) => {
                          const n = new Set(cur);
                          if (v) n.add(s.season);
                          else n.delete(s.season);
                          return n;
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="field-wide stack-sm">
            <Toggle checked={monitored} onChange={setMonitored} label="Monitored" />
            <Toggle checked={searchNow} onChange={setSearchNow} label="Start searching right away" />
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function AddMedia({ kind, library }: { kind: MediaType; library?: Library }) {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const term = useDebounced(q.trim());
  const [selected, setSelected] = useState<DiscoverItem | null>(null);
  const results = useQuery({
    queryKey: ["discover", "search", term],
    queryFn: async () => (await api.discover.search(term)).results,
    enabled: !!term,
  });
  const noun = kind === "movie" ? "movie" : "series";
  const base = kind === "movie" ? "/movies" : "/tv";

  return (
    <div className="page">
      <PageHeader title={library ? `Add to ${library.name}` : `Add ${noun}`} subtitle={`Search TMDB for a ${noun} to add to ${library?.name ?? "the library"}`} />
      <div className="toolbar">
        <SearchInput autoFocus value={q} onChange={(v) => setParams(v ? { q: v } : {}, { replace: true })} placeholder={`Search for a ${noun}…`} />
      </div>
      {!term ? (
        <EmptyState icon="🔎" title={`Find a ${noun}`} hint="Type a title above. Results come from TMDB." />
      ) : (
        <QueryView query={results}>
          {(items) => {
            const list = items.filter((i) => i.media_type === kind);
            if (!list.length) return <EmptyState title="No matches" hint="Try another spelling or the original title." />;
            return (
              <div className="add-list">
                {list.map((i) => (
                  <div className="add-row" key={i.tmdb_id}>
                    <Poster url={i.poster_url} title={i.title} className="add-poster" width={100} kind={i.media_type} />
                    <div className="add-info">
                      <div className="add-title">{titleYear(i.title, i.year)}</div>
                      <p className="muted clamp-3">{i.overview || "No overview."}</p>
                    </div>
                    <div className="add-side">
                      {i.library_id !== null ? (
                        <Link className="btn btn-ghost btn-sm" to={`${base}/${i.library_id}`}>
                          In library ›
                        </Link>
                      ) : (
                        <Button variant="primary" size="sm" onClick={() => setSelected(i)}>
                          Add
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          }}
        </QueryView>
      )}
      {selected && <AddDialog item={selected} library={library} onClose={() => setSelected(null)} />}
    </div>
  );
}

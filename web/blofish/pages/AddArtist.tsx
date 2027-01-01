// web/blofish/pages/AddArtist.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Add Artist page: search MusicBrainz and add an artist to a music library.

import { useState } from "react";
import { useSearchParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { AlbumMonitor, ArtistLookup, Library } from "@libfish/web/api/types";
import { Badge, Button, EmptyState, Field, Loading, Modal, PageHeader, QueryView, SearchInput, Toggle, useDebounced } from "@libfish/web/components/ui";
import { formatBytes } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

/** "1991–", "1985–1991", "" */
function years(a: ArtistLookup) {
  const y = (d: string | null) => d?.slice(0, 4) ?? "";
  if (!a.begin && !a.end) return "";
  return `${y(a.begin)}–${y(a.end)}`;
}

function AddArtistDialog({ artist, library, onClose }: { artist: ArtistLookup; library: Library; onClose: () => void }) {
  const navigate = useNavigate();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const music = profiles.data?.filter((p) => p.kind === "audio") ?? [];
  const [profile, setProfile] = useState<number | null>(null);
  const [folder, setFolder] = useState<number | null>(null);
  const [monitor, setMonitor] = useState<AlbumMonitor>("all");
  const [monitored, setMonitored] = useState(true);
  const [searchNow, setSearchNow] = useState(true);
  const profileId = profile ?? library.quality_profile_id ?? music[0]?.id ?? null;
  const folderId = folder ?? library.root_folders[0]?.id ?? null;

  const add = useApiMutation(
    () => {
      if (profileId === null || folderId === null) throw new Error("Pick a quality profile and root folder first");
      return api.artists.add({ mbid: artist.mbid, quality_profile_id: profileId, root_folder_id: folderId, monitored, monitor, search_now: searchNow });
    },
    {
      invalidate: [["artists"]],
      success: `Added ${artist.name}${searchNow ? " and started searching" : ""}`,
      onSuccess: (a) => navigate(`/music/artist/${a.id}`),
    },
  );

  return (
    <Modal
      title={`Add ${artist.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={add.isPending} disabled={profileId === null || folderId === null} onClick={() => add.mutate()}>
            Add artist
          </Button>
        </>
      }
    >
      {profiles.isPending ? (
        <Loading />
      ) : music.length === 0 || library.root_folders.length === 0 ? (
        <div className="notice notice-warn">
          You need a music quality profile and a root folder for {library.name}.{" "}
          <Link to="/settings/libraries">Set them up in Settings → Libraries</Link>.
        </div>
      ) : (
        <div className="form-grid">
          <Field label="Quality profile">
            <select value={profileId ?? ""} onChange={(e) => setProfile(Number(e.target.value))}>
              {music.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Root folder">
            <select value={folderId ?? ""} onChange={(e) => setFolder(Number(e.target.value))}>
              {library.root_folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                  {f.free_space !== null ? ` (${formatBytes(f.free_space)} free)` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Monitor" wide hint="Which albums Playfish should look for. EPs, live albums and compilations can be picked on the artist's page.">
            <select value={monitor} onChange={(e) => setMonitor(e.target.value as AlbumMonitor)}>
              <option value="all">All studio albums</option>
              <option value="latest">The latest album</option>
              <option value="future">Future albums only</option>
              <option value="none">None</option>
            </select>
          </Field>
          <div className="field-wide stack-sm">
            <Toggle checked={monitored} onChange={setMonitored} label="Monitored (new albums are wanted as they come out)" />
            <Toggle checked={searchNow} onChange={setSearchNow} label="Start searching right away" />
          </div>
        </div>
      )}
    </Modal>
  );
}

/** /library/:slug/add for a music library: find an artist on MusicBrainz. */
export default function AddArtist({ library }: { library: Library }) {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const term = useDebounced(q.trim(), 500);
  const [selected, setSelected] = useState<ArtistLookup | null>(null);
  const results = useQuery({ queryKey: ["music", "lookup", term], queryFn: () => api.music.lookup(term), enabled: !!term, staleTime: 5 * 60_000 });

  return (
    <div className="page">
      <PageHeader title={`Add to ${library.name}`} subtitle="Search MusicBrainz for an artist" />
      <div className="toolbar">
        <SearchInput autoFocus value={q} onChange={(v) => setParams(v ? { q: v } : {}, { replace: true })} placeholder="Search for an artist…" />
      </div>
      {!term ? (
        <EmptyState icon="🔎" title="Find an artist" hint="Type a name above. Results come from MusicBrainz." />
      ) : (
        <QueryView query={results}>
          {(list) => {
            if (!list.length) return <EmptyState title="No matches" hint="Try another spelling." />;
            return (
              <div className="add-list">
                {list.map((a) => (
                  <div className="add-row add-row-text" key={a.mbid}>
                    <div className="add-info">
                      <div className="add-title">
                        {a.name} {a.disambiguation && <span className="muted">({a.disambiguation})</span>}
                      </div>
                      <div className="lookup-meta muted small">
                        {a.artist_type && <span>{a.artist_type}</span>}
                        {a.country && <span>{a.country}</span>}
                        {years(a) && <span>{years(a)}</span>}
                        {a.score >= 100 && <Badge tone="info">best match</Badge>}
                      </div>
                    </div>
                    <div className="add-side">
                      {a.artist_id !== null ? (
                        <Link className="btn btn-ghost btn-sm" to={`/music/artist/${a.artist_id}`}>
                          In library ›
                        </Link>
                      ) : (
                        <Button variant="primary" size="sm" onClick={() => setSelected(a)}>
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
      {selected && <AddArtistDialog artist={selected} library={library} onClose={() => setSelected(null)} />}
    </div>
  );
}

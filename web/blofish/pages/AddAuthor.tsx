// web/blofish/pages/AddAuthor.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Add Author page: search for an author and add them to a book library.

import { useState } from "react";
import { useSearchParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { AuthorLookup, BookMonitor, Library } from "@libfish/web/api/types";
import { Button, EmptyState, Field, Loading, Modal, PageHeader, QueryView, SearchInput, Toggle, useDebounced } from "@libfish/web/components/ui";
import { formatBytes } from "@libfish/web/lib/format";
import { profileKind } from "../lib/libraries";
import { useApiMutation } from "../lib/mutation";

function AddAuthorDialog({ found, library, onClose }: { found: AuthorLookup; library: Library; onClose: () => void }) {
  const navigate = useNavigate();
  const kind = library.kind as "audiobook" | "book";
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const mine = profiles.data?.filter((p) => p.kind === profileKind(kind)) ?? [];
  const [profile, setProfile] = useState<number | null>(null);
  const [folder, setFolder] = useState<number | null>(null);
  const [monitor, setMonitor] = useState<BookMonitor>("future");
  const [searchNow, setSearchNow] = useState(true);
  const profileId = profile ?? library.quality_profile_id ?? mine[0]?.id ?? null;
  const folderId = folder ?? library.root_folders[0]?.id ?? null;
  const add = useApiMutation(
    () => {
      if (profileId === null || folderId === null) throw new Error("Pick a quality profile and root folder first");
      return api.authors.add({ kind, key: found.key, name: found.name, quality_profile_id: profileId, root_folder_id: folderId, monitored: true, monitor, search_now: searchNow });
    },
    { invalidate: [["authors"]], success: `Added ${found.name}`, onSuccess: (a) => navigate(`/books/author/${a.id}`) },
  );
  return (
    <Modal
      title={`Add ${found.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={add.isPending} disabled={profileId === null || folderId === null} onClick={() => add.mutate()}>
            Add author
          </Button>
        </>
      }
    >
      {profiles.isPending ? (
        <Loading />
      ) : mine.length === 0 || library.root_folders.length === 0 ? (
        <div className="notice notice-warn">
          You need a quality profile and a root folder for {library.name}. <Link to="/settings/libraries">Set them up in Settings → Libraries</Link>.
        </div>
      ) : (
        <div className="form-grid">
          <Field label="Quality profile">
            <select value={profileId ?? ""} onChange={(e) => setProfile(Number(e.target.value))}>
              {mine.map((p) => (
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
          <Field label="Monitor" wide hint="Which of their books Playfish should look for">
            <select value={monitor} onChange={(e) => setMonitor(e.target.value as BookMonitor)}>
              <option value="future">New books only</option>
              <option value="all">All their books</option>
              <option value="none">None (pick books on the author's page)</option>
            </select>
          </Field>
          <div className="field-wide">
            <Toggle checked={searchNow} onChange={setSearchNow} label="Start searching right away" />
          </div>
        </div>
      )}
    </Modal>
  );
}

/** /library/:slug/add for a book or audiobook library. */
export default function AddAuthor({ library }: { library: Library }) {
  const kind = library.kind as "audiobook" | "book";
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const term = useDebounced(q.trim(), 500);
  const [selected, setSelected] = useState<AuthorLookup | null>(null);
  const results = useQuery({ queryKey: ["authors", "lookup", kind, term], queryFn: () => api.authors.lookup(kind, term), enabled: !!term, staleTime: 5 * 60_000 });
  const source = kind === "audiobook" ? "Audible" : "OpenLibrary";
  return (
    <div className="page">
      <PageHeader title={`Add to ${library.name}`} subtitle={`Search ${source} for an author`} />
      <div className="toolbar">
        <SearchInput autoFocus value={q} onChange={(v) => setParams(v ? { q: v } : {}, { replace: true })} placeholder="Search for an author…" />
      </div>
      {!term ? (
        <EmptyState icon="🔎" title="Find an author" hint={`Type a name above. Results come from ${source}.`} />
      ) : (
        <QueryView query={results}>
          {(list) =>
            !list.length ? (
              <EmptyState title="No matches" hint="Try another spelling." />
            ) : (
              <div className="add-list">
                {list.map((a) => (
                  <div className="add-row add-row-text" key={a.key}>
                    <div className="add-info">
                      <div className="add-title">{a.name}</div>
                      {a.known_for && <div className="muted small">{a.known_for}</div>}
                    </div>
                    <div className="add-side">
                      {a.author_id !== null ? (
                        <Link className="btn btn-ghost btn-sm" to={`/books/author/${a.author_id}`}>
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
            )
          }
        </QueryView>
      )}
      {selected && <AddAuthorDialog found={selected} library={library} onClose={() => setSelected(null)} />}
    </div>
  );
}

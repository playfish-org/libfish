// web/blofish/pages/AuthorDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The author page: their books, with monitoring and actions.

import { useState } from "react";
import { useParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { AuthorDetail, Book, LibraryKind } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import MediaHero from "@libfish/web/components/MediaHero";
import { QualityTag } from "../components/status";
import { Badge, Button, ConfirmDialog, EmptyState, MonitorButton, Poster, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { libraryOf, libraryPath, useLibraries } from "../lib/libraries";
import { useApiMutation } from "../lib/mutation";

export function bookLabel(b: Book) {
  return b.series ? `${b.series}${b.series_position ? ` ${b.series_position}` : ""}` : null;
}

function BookRow({ authorId, kind, b, onInteractive }: { authorId: number; kind: LibraryKind; b: Book; onInteractive: (b: Book) => void }) {
  const monitor = useApiMutation((v: boolean) => api.books.setMonitored(b.id, v), { invalidate: [["authors", authorId]] });
  const search = useApiMutation(() => api.books.search(b.id), {
    invalidate: [["queue"], ["authors", authorId]],
    success: (r) => (r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "Nothing suitable found"),
  });
  const series = bookLabel(b);
  return (
    <div className={b.monitored || b.file_path ? "album-row" : "album-row dim"}>
      <MonitorButton monitored={b.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
      <Link to={`/books/${b.id}`} tabIndex={-1}>
        <Poster url={b.cover_url} title={b.title} className="album-cover poster-square" width={100} kind={kind} />
      </Link>
      <div className="min-w-0">
        <Link to={`/books/${b.id}`} className="album-title">
          {b.title}
        </Link>
        <div className="album-meta muted small">
          <span>{b.year ?? "—"}</span>
          {series && <Badge>{series}</Badge>}
          {b.narrators.length > 0 && <span>read by {b.narrators.slice(0, 2).join(", ")}</span>}
          {b.key.startsWith("local:") && <Badge>on disk only</Badge>}
        </div>
      </div>
      <div className="album-progress">
        {b.file_path ? (
          <>
            {b.quality && <QualityTag quality={b.quality} />}
            <span className="small muted nowrap">{formatBytes(b.file_size)}</span>
          </>
        ) : (
          <Badge tone={b.status === "unreleased" ? "neutral" : b.monitored ? "bad" : "neutral"}>{b.status}</Badge>
        )}
      </div>
      <div className="row-actions nowrap">
        <button className="icon-btn" title={`Search for ${b.title}`} disabled={search.isPending} onClick={() => search.mutate()}>
          {search.isPending ? <span className="spinner spinner-sm" /> : Icons.bolt}
        </button>
        <button className="icon-btn" title={`Interactive search for ${b.title}`} onClick={() => onInteractive(b)}>
          {Icons.search}
        </button>
      </div>
    </div>
  );
}

function Section({ authorId, kind, title, books, open: initial, onInteractive }: { authorId: number; kind: LibraryKind; title: string; books: Book[]; open: boolean; onInteractive: (b: Book) => void }) {
  const [open, setOpen] = useState(initial);
  if (!books.length) return null;
  return (
    <section className={open ? "season open" : "season"}>
      <div className="season-head">
        <button className="season-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="chev">{Icons.chevron}</span>
          <span className="season-name">{title}</span>
          <span className="season-count">
            <Badge>{books.length}</Badge>
          </span>
        </button>
      </div>
      {open && (
        <div className="album-list-group">
          {books.map((b) => (
            <BookRow key={b.id} authorId={authorId} kind={kind} b={b} onInteractive={onInteractive} />
          ))}
        </div>
      )}
    </section>
  );
}

function AuthorView({ a }: { a: AuthorDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const libs = useLibraries();
  const library = libraryOf(libs.data, a.root_folder_id);
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const [deleting, setDeleting] = useState(false);
  const [interactive, setInteractive] = useState<Book | null>(null);
  const searchAll = useApiMutation(() => api.authors.search(a.id), { invalidate: [["queue"], ["authors", a.id]], success: (r) => r.message || "Nothing suitable found" });
  const update = useApiMutation((u: { monitored?: boolean; quality_profile_id?: number; monitor_new?: "all" | "none" }) => api.authors.update(a.id, u), {
    invalidate: [["authors"]],
  });
  const refresh = useApiMutation(() => api.authors.refresh(a.id), {
    onSuccess: (d) => qc.setQueryData(["authors", a.id], d),
    success: `Looking ${a.name} up again`,
  });
  const remove = useApiMutation(() => api.authors.remove(a.id), {
    invalidate: [["authors"]],
    success: `Removed ${a.name}`,
    onSuccess: () => navigate(library ? libraryPath(library) : "/discover"),
  });
  const onDisk = a.books.filter((b) => b.file_path);
  const wanted = a.books.filter((b) => !b.file_path && b.monitored);
  const others = a.books.filter((b) => !b.file_path && !b.monitored);
  const kindProfiles = profiles.data?.filter((p) => p.kind === (a.kind === "book" ? "ebook" : "audiobook")) ?? [];
  const source = a.kind === "audiobook" ? "Audible" : "OpenLibrary";

  return (
    <div className="detail">
      <MediaHero
        kind={a.kind}
        square
        title={a.name}
        year={null}
        posterUrl={a.image_url}
        backdropUrl={null}
        badges={
          <>
            <Badge tone="info">{a.kind === "audiobook" ? "Audiobooks" : "Books"}</Badge>
            <Badge tone={onDisk.length ? "good" : "neutral"}>{onDisk.length} on disk</Badge>
            {!a.linked && <Badge>not found on {source} (yet)</Badge>}
          </>
        }
        facts={
          <>
            {a.linked && a.kind === "audiobook" && (
              <a href={`https://www.audible.com/author/${a.key}`} target="_blank" rel="noreferrer">
                Audible
              </a>
            )}
            {a.linked && a.kind === "book" && (
              <a href={`https://openlibrary.org/authors/${a.key}`} target="_blank" rel="noreferrer">
                OpenLibrary
              </a>
            )}
            <span>Added {formatDate(a.added_at)}</span>
          </>
        }
        actions={
          <>
            <Button variant="primary" icon={Icons.bolt} loading={searchAll.isPending} onClick={() => searchAll.mutate()}>
              Search monitored
            </Button>
            <Button icon={Icons.refresh} loading={refresh.isPending} onClick={() => refresh.mutate()}>
              Refresh
            </Button>
            <Button variant="ghost" icon={Icons.trash} onClick={() => setDeleting(true)}>
              Remove
            </Button>
          </>
        }
      >
        <p className="overview">{a.overview || <span className="muted">No biography.</span>}</p>
        <section className="panel">
          <div className="kv kv-inline">
            <span>Monitored</span>
            <Toggle checked={a.monitored} disabled={update.isPending} onChange={(v) => update.mutate({ monitored: v })} />
            <span>New books</span>
            <Toggle checked={a.monitor_new === "all"} disabled={update.isPending} onChange={(v) => update.mutate({ monitor_new: v ? "all" : "none" })} label="Want new books as they come out" />
            <span>Quality profile</span>
            <select value={a.quality_profile_id} disabled={update.isPending} onChange={(e) => update.mutate({ quality_profile_id: Number(e.target.value) })}>
              {!kindProfiles.some((p) => p.id === a.quality_profile_id) && <option value={a.quality_profile_id}>#{a.quality_profile_id}</option>}
              {kindProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span>Library</span>
            <span>{library ? <Link to={libraryPath(library)}>{library.name}</Link> : "—"}</span>
          </div>
        </section>
      </MediaHero>
      <div className="seasons">
        {a.books.length === 0 && <EmptyState title="No books" />}
        <Section authorId={a.id} kind={a.kind} title="On disk" books={onDisk} open onInteractive={setInteractive} />
        <Section authorId={a.id} kind={a.kind} title="Wanted" books={wanted} open onInteractive={setInteractive} />
        <Section authorId={a.id} kind={a.kind} title={`More from ${source}`} books={others} open={false} onInteractive={setInteractive} />
      </div>
      {interactive && (
        <InteractiveSearch
          title={`${a.name} - ${interactive.title}`}
          queryKey={["book", interactive.id]}
          load={() => api.books.releases(interactive.id)}
          target={{ book_id: interactive.id }}
          onClose={() => setInteractive(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Remove ${a.name}?`}
          message="The author and their books leave Blofish's library. Files on disk aren't touched."
          confirmLabel="Remove"
          loading={remove.isPending}
          onConfirm={() => remove.mutate()}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export default function AuthorDetailPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["authors", id], queryFn: () => api.authors.get(id), enabled: Number.isFinite(id) });
  return <QueryView query={q}>{(a) => <AuthorView a={a} />}</QueryView>;
}

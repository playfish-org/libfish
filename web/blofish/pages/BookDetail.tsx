// web/blofish/pages/BookDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The book page: details, files and releases for one audiobook or ebook.

import { useState } from "react";
import { useParams } from "react-router";
import { Link } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { BookDetail } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import MediaHero from "@libfish/web/components/MediaHero";
import { QualityTag } from "../components/status";
import { Badge, Button, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { bookLabel } from "./AuthorDetail";

function BookView({ b }: { b: BookDetail }) {
  const monitor = useApiMutation((v: boolean) => api.books.setMonitored(b.id, v), { invalidate: [["books", b.id], ["authors", b.author_id]] });
  const series = bookLabel(b);
  const [interactive, setInteractive] = useState(false);
  const search = useApiMutation(() => api.books.search(b.id), {
    invalidate: [["queue"], ["books", b.id]],
    success: (r) => (r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "Nothing suitable found"),
  });
  const hours = b.runtime_min ? `${Math.floor(b.runtime_min / 60)} h ${b.runtime_min % 60} min` : null;
  return (
    <div className="detail">
      <MediaHero
        kind={b.kind}
        square
        title={b.title}
        year={b.year}
        posterUrl={b.cover_url}
        backdropUrl={null}
        badges={
          <>
            <Badge tone="info">{b.kind === "audiobook" ? "Audiobook" : "Book"}</Badge>
            <Badge tone={b.file_path ? "good" : "neutral"}>{b.file_path ? "on disk" : b.status}</Badge>
            {b.quality && <QualityTag quality={b.quality} />}
            {series && <Badge>{series}</Badge>}
          </>
        }
        facts={
          <>
            <Link to={`/books/author/${b.author_id}`}>{b.author_name}</Link>
            {b.narrators.length > 0 && <span>Read by {b.narrators.join(", ")}</span>}
            {hours && <span>{hours}</span>}
            {b.file_size ? <span>{formatBytes(b.file_size)}</span> : null}
            {b.kind === "audiobook" && !b.key.startsWith("local:") && (
              <a href={`https://www.audible.com/pd/${b.key}`} target="_blank" rel="noreferrer">
                Audible
              </a>
            )}
          </>
        }
        actions={
          <>
            <Button variant="primary" icon={Icons.bolt} loading={search.isPending} onClick={() => search.mutate()}>
              Search
            </Button>
            <Button icon={Icons.search} onClick={() => setInteractive(true)}>
              Interactive search
            </Button>
          </>
        }
      >
        {b.subtitle && <p className="muted">{b.subtitle}</p>}
        <p className="overview" style={{ whiteSpace: "pre-line" }}>
          {b.overview || <span className="muted">No description.</span>}
        </p>
        <section className="panel">
          <div className="kv kv-inline">
            <span>Monitored</span>
            <Toggle checked={b.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
            {b.file_path && (
              <>
                <span>On disk</span>
                <code className="break">{b.file_path}</code>
              </>
            )}
          </div>
        </section>
        {b.files.length > 1 && (
          <p className="muted small">
            {b.files.length} files
          </p>
        )}
      </MediaHero>
      {interactive && (
        <InteractiveSearch
          title={`${b.author_name} - ${b.title}`}
          queryKey={["book", b.id]}
          load={() => api.books.releases(b.id)}
          target={{ book_id: b.id }}
          onClose={() => setInteractive(false)}
        />
      )}
    </div>
  );
}

export default function BookDetailPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["books", id], queryFn: () => api.books.get(id), enabled: Number.isFinite(id) });
  return <QueryView query={q}>{(b) => <BookView b={b} />}</QueryView>;
}

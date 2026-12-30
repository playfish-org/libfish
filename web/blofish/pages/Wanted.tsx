// web/blofish/pages/Wanted.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Wanted page: monitored items still waiting for a release, with search.

import { useState } from "react";
import { useSearchParams } from "react-router";
import { Link } from "../lib/router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { WantedItem } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { QualityTag } from "../components/status";
import { EmptyState, PageHeader, Pagination, QueryView, Tabs } from "@libfish/web/components/ui";
import { formatDate } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

type Tab = "missing" | "cutoff";
const PAGE_SIZE = 25;

function linkFor(w: WantedItem): string | null {
  if (w.book_id !== null) return `/books/${w.book_id}`;
  if (w.album_id !== null) return `/music/album/${w.album_id}`;
  if (w.media_type === "movie" && w.movie_id !== null) return `/movies/${w.movie_id}`;
  if (w.series_id !== null) return `/tv/${w.series_id}`;
  return null;
}

function WantedRow({ w, tab }: { w: WantedItem; tab: Tab }) {
  const search = useApiMutation(
    async () => {
      if (w.media_type === "movie" && w.movie_id !== null) {
        const r = await api.movies.search(w.movie_id);
        return r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "No suitable release";
      }
      if (w.book_id !== null) {
        const r = await api.books.search(w.book_id);
        return r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "No suitable release";
      }
      if (w.album_id !== null) {
        const r = await api.albums.search(w.album_id);
        return r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "No suitable release";
      }
      if (w.episode_id !== null) {
        const r = await api.episodes.search(w.episode_id);
        return r.grabbed.length ? `Grabbed ${r.grabbed.map((g) => g.title).join(", ")}` : r.message || "No suitable release";
      }
      throw new Error("Nothing to search for");
    },
    { invalidate: [["wanted"], ["queue"]], success: (m) => m },
  );
  const href = linkFor(w);
  return (
    <tr>
      <td>
        <span className={`type-chip type-${w.media_type}`}>{({ movie: "Movie", tv: "Series", music: "Album", audiobook: "Audiobook", book: "Book" } as const)[w.media_type]}</span>
      </td>
      <td>{href ? <Link to={href} className="strong-link">{w.title}</Link> : w.title}</td>
      <td className="nowrap hide-sm">{formatDate(w.air_date)}</td>
      {tab === "cutoff" && (
        <td className="nowrap">
          <QualityTag quality={w.current_quality} /> <span className="muted">→ {w.cutoff}</span>
        </td>
      )}
      <td className="col-actions">
        <button className="icon-btn" title="Search" disabled={search.isPending} onClick={() => search.mutate()}>
          {search.isPending ? <span className="spinner spinner-sm" /> : Icons.search}
        </button>
      </td>
    </tr>
  );
}

export default function Wanted() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab | null) ?? "missing";
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["wanted", tab, page],
    queryFn: () => (tab === "missing" ? api.wanted.missing(page, PAGE_SIZE) : api.wanted.cutoff(page, PAGE_SIZE)),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="page">
      <PageHeader title="Wanted" subtitle="Monitored items still waiting for a (better) release. The hunter works through these on its own too." />
      <Tabs<Tab>
        tabs={[
          { key: "missing", label: "Missing" },
          { key: "cutoff", label: "Cutoff unmet" },
        ]}
        active={tab}
        onChange={(t) => {
          setPage(1);
          setParams(t === "missing" ? {} : { tab: t }, { replace: true });
        }}
      />
      <QueryView query={q}>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState icon="🎯" title={tab === "missing" ? "Nothing missing" : "Everything meets its cutoff"} hint="All hundred eyes are content. For now." />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 70 }}>Type</th>
                      <th>Title</th>
                      <th className="hide-sm">Released</th>
                      {tab === "cutoff" && <th>Quality</th>}
                      <th className="col-actions" aria-label="Search" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((w) => (
                      <WantedRow key={`${w.media_type}-${w.movie_id ?? w.episode_id ?? w.album_id ?? w.book_id}`} w={w} tab={tab} />
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={data.page} pageSize={data.page_size} total={data.total} onChange={setPage} />
            </>
          )
        }
      </QueryView>
    </div>
  );
}

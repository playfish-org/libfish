// web/blofish/pages/MusicTrending.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Discover for music without a search: popular and new albums from ListenBrainz.

import { useState, type MouseEvent } from "react";
import { useSearchParams } from "react-router";
import { Link } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { TrendingAlbum, TrendingList, TrendingRange } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { AlbumStatusIcon } from "../components/status";
import { Button, EmptyState, Poster, QueryView, Segmented } from "@libfish/web/components/ui";
import { useApiMutation } from "../lib/mutation";

function AlbumCard({ a }: { a: TrendingAlbum }) {
  const [asked, setAsked] = useState(false);
  const request = useApiMutation(() => api.requests.create({ media_type: "music", mbid: a.artist_mbid, albums: [a.release_group_mbid] }), {
    invalidate: [["requests"], ["music"]],
    success: (r) => (r.status === "approved" ? `Requested ${a.title}: searching now` : `Requested ${a.title}`),
    onSuccess: () => setAsked(true),
  });
  const onRequest = (e: MouseEvent) => {
    // The button sits inside the card's link.
    e.preventDefault();
    e.stopPropagation();
    request.mutate();
  };
  const status = asked ? "requested" : a.status;
  return (
    <Link to={`/discover/music/${a.artist_mbid}`} className="media-card" title={`${a.artist_name} – ${a.title}`}>
      <div className="media-card-poster">
        <Poster url={a.cover_url} title={a.title} className="poster-square" kind="music" />
        <div className="media-card-badges">
          <span className="type-chip type-music">{a.album_type ?? "Album"}</span>
          <AlbumStatusIcon status={status} />
        </div>
        <div className="card-hover">
          {a.release_date && <div className="card-hover-year">{a.release_date}</div>}
          <div className="card-hover-title">{a.title}</div>
          <p className="card-hover-overview">
            {a.artist_name}
            {a.tags.length > 0 && <> · {a.tags.join(", ")}</>}
          </p>
          {status === null && (
            <Button variant="primary" size="sm" icon={Icons.download} loading={request.isPending} onClick={onRequest}>
              Request
            </Button>
          )}
        </div>
      </div>
      <div className="media-card-meta">
        <div className="media-card-title">{a.title}</div>
        <div className="muted small media-card-title">{a.artist_name}</div>
      </div>
    </Link>
  );
}

const RANGES: { key: TrendingRange; label: string }[] = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "year", label: "This year" },
  { key: "all_time", label: "All time" },
];

/** Discover → Music without a search: popular and new albums from ListenBrainz. */
export default function MusicTrending() {
  const [params, setParams] = useSearchParams();
  const list = (params.get("list") as TrendingList | null) ?? "popular";
  const range = (params.get("range") as TrendingRange | null) ?? "week";
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };
  const q = useQuery({ queryKey: ["music", "trending", list, range], queryFn: () => api.music.trending(list, range, 30), staleTime: 10 * 60_000 });
  return (
    <>
      <div className="toolbar">
        <Segmented<TrendingList>
          value={list}
          onChange={(v) => set("list", v)}
          options={[
            { key: "popular", label: "Popular" },
            { key: "new", label: "New releases" },
          ]}
        />
        {list === "popular" && (
          <select value={range} onChange={(e) => set("range", e.target.value)} aria-label="Period">
            {RANGES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        )}
        <span className="muted small">
          {list === "popular" ? "Most played on ListenBrainz" : "New albums and EPs from artists people listen to (last 30 days)"}
        </span>
      </div>
      <QueryView query={q}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing here" hint="ListenBrainz had nothing for this list. Try another." />
          ) : (
            <div className="poster-grid">
              {items.map((a) => (
                <AlbumCard key={a.release_group_mbid} a={a} />
              ))}
            </div>
          )
        }
      </QueryView>
    </>
  );
}

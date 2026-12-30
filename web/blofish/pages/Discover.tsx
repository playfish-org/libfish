// web/blofish/pages/Discover.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Discover page: trending and searchable movies and TV from TMDB, with Request.

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useSearchParams } from "react-router";
import { Link } from "../lib/router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { DiscoverDetail, DiscoverItem, DiscoverPage, DiscoverTrendingType } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { MusicSearchResults } from "./DiscoverMusic";
import MusicTrending from "./MusicTrending";
import { requestable, SeasonPicker, useRequest } from "../components/RequestDialog";
import { CardStatusIcon } from "../components/status";
import { errorMessage } from "@libfish/web/lib/format";
import { useToast } from "../lib/toast";
import { Button, EmptyState, ErrorState, Loading, PageHeader, Poster, SearchInput, Segmented, Spinner, useDebounced } from "@libfish/web/components/ui";

/** Whether the card's hover panel offers Request. A movie: not on disk, not wanted already and not
 *  requested. A series: unless all of it is already requested or in the library; which seasons are
 *  left is only known from the detail, fetched when the button is pressed. */
function cardCanRequest(item: DiscoverItem): boolean {
  const open = !item.request || item.request.status === "declined";
  if (item.media_type === "movie") return !item.available && !item.monitored && open;
  if (item.available && item.monitored) return false;
  return open || item.request?.seasons != null;
}

export function DiscoverCard({ item }: { item: DiscoverItem }) {
  const qc = useQueryClient();
  const toast = useToast();
  const request = useRequest(item);
  const [picker, setPicker] = useState<DiscoverDetail | null>(null);
  const [loadingSeasons, setLoadingSeasons] = useState(false);

  const onRequest = async (e: MouseEvent) => {
    // The button sits inside the card's link.
    e.preventDefault();
    e.stopPropagation();
    if (item.media_type === "movie") return request.mutate(undefined);
    setLoadingSeasons(true);
    try {
      const d = await qc.fetchQuery({
        queryKey: ["discover", "detail", item.media_type, String(item.tmdb_id)],
        queryFn: () => api.discover.detail(item.media_type, item.tmdb_id),
      });
      if (d.seasons.length === 0) request.mutate(undefined);
      else if (!d.seasons.some((s) => s.season > 0 && requestable(s))) toast.error(`Every season of ${item.title} is already in the library or requested`);
      else setPicker(d);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoadingSeasons(false);
    }
  };

  return (
    <>
      <Link to={`/discover/${item.media_type}/${item.tmdb_id}`} className="media-card">
        <div className="media-card-poster">
          <Poster url={item.poster_url} title={item.title} kind={item.media_type} />
          <div className="media-card-badges">
            <span className={`type-chip type-${item.media_type}`}>{item.media_type === "movie" ? "Movie" : "Series"}</span>
            <CardStatusIcon item={item} />
          </div>
          {item.vote_average !== null && item.vote_average > 0 && (
            <span className="rating-chip" title="TMDB rating">
              ★ {item.vote_average.toFixed(1)}
            </span>
          )}
          <div className="card-hover">
            {item.year && <div className="card-hover-year">{item.year}</div>}
            <div className="card-hover-title">{item.title}</div>
            {item.overview && <p className="card-hover-overview">{item.overview}</p>}
            {cardCanRequest(item) && (
              <Button variant="primary" size="sm" icon={Icons.download} loading={request.isPending || loadingSeasons} onClick={onRequest}>
                Request
              </Button>
            )}
          </div>
        </div>
        <div className="media-card-meta">
          <div className="media-card-title" title={item.title}>
            {item.title}
          </div>
          <div className="muted small">{item.year ?? "—"}</div>
        </div>
      </Link>
      {picker && <SeasonPicker detail={picker} onClose={() => setPicker(null)} />}
    </>
  );
}

export default function Discover() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const rawType = params.get("type");
  const music = rawType === "music";
  const type = (music ? "all" : (rawType as DiscoverTrendingType | null)) ?? "all";
  const debounced = useDebounced(q.trim());

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v && !(k === "type" && v === "all")) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  // Pages load as the bottom of the grid scrolls into view (TMDB serves 20 per page).
  const results = useInfiniteQuery({
    queryKey: debounced ? ["discover", "search-pages", debounced] : ["discover", "trending-pages", type],
    queryFn: ({ pageParam }): Promise<DiscoverPage> =>
      debounced ? api.discover.search(debounced, pageParam) : api.discover.trending(type, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.total_pages ? last.page + 1 : undefined),
    enabled: !music,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = results;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Rankings shift between page requests, so the same title can show up twice; keep the first.
  const seen = new Set<string>();
  const list = (results.data?.pages ?? [])
    .flatMap((p) => p.results)
    .filter((i) => type === "all" || i.media_type === type)
    .filter((i) => {
      const k = `${i.media_type}-${i.tmdb_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  return (
    <div className="page">
      <PageHeader
        title="Discover"
        subtitle={debounced ? `Results for “${debounced}”` : music ? "What people are listening to, or search for an artist" : "What's trending this week"}
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={(v) => update({ q: v })} placeholder={music ? "Search artists…" : "Search movies and series…"} />
        <Segmented
          value={music ? "music" : type}
          onChange={(v) => update({ type: v })}
          options={[
            { key: "all", label: "All" },
            { key: "movie", label: "Movies" },
            { key: "tv", label: "Series" },
            { key: "music", label: "Music" },
          ]}
        />
      </div>
      {music ? (
        debounced ? <MusicSearchResults q={debounced} /> : <MusicTrending />
      ) : results.isPending ? (
        <Loading />
      ) : results.isError && !results.data ? (
        <ErrorState error={results.error} retry={() => void results.refetch()} />
      ) : !list.length && !hasNextPage ? (
        <EmptyState
          title={debounced ? "No matches" : "Nothing trending"}
          hint={debounced ? "Try a different title, or check the TMDB key in Settings." : "Is the TMDB API key set in Settings?"}
        />
      ) : (
        <>
          <div className="poster-grid">
            {list.map((i) => (
              <DiscoverCard key={`${i.media_type}-${i.tmdb_id}`} item={i} />
            ))}
          </div>
          <div ref={sentinel} className="load-more">
            {isFetchingNextPage ? (
              <Spinner />
            ) : results.isFetchNextPageError ? (
              <button className="btn" onClick={() => void fetchNextPage()}>
                Couldn't load more. Try again
              </button>
            ) : hasNextPage ? (
              <button className="btn" onClick={() => void fetchNextPage()}>
                Load more
              </button>
            ) : (
              <span className="muted small">That's everything.</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

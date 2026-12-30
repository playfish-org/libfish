// web/blofish/pages/DiscoverDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Discover detail page for a movie or series: overview, cast, providers and Request.

import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Link as AppLink } from "react-router";
import { host, Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { DiscoverDetail, MediaType } from "@libfish/web/api/types";
import { CastCard, Crew, Facts } from "@libfish/web/components/TmdbFacts";
import { Icons } from "@libfish/web/components/icons";
import Shelf from "@libfish/web/components/Shelf";
import { DiscoverBadge, RequestStatusBadge } from "../components/status";
import { Badge, Button, EmptyState, Poster, QueryView } from "@libfish/web/components/ui";
import { useAuth } from "../lib/auth";
import { formatDate } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { DiscoverCard } from "./Discover";
import { requestable, SeasonPicker, useRequest } from "../components/RequestDialog";
import { img } from "@libfish/web/lib/images";

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// ---------- page ----------

function DetailView({ d }: { d: DiscoverDetail }) {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const request = useRequest(d);
  const cancel = useApiMutation((id: number) => api.requests.remove(id), {
    invalidate: [["discover"], ["requests"]],
    success: "Request cancelled",
  });

  const req = d.request;
  // Movies: not on disk and not already requested. TV: some season is neither in the library
  // nor requested (more seasons can be requested later).
  const canRequest =
    d.media_type === "movie"
      ? !d.available && !d.monitored && (!req || req.status === "declined")
      : d.seasons.length > 0
        ? d.seasons.some((s) => s.season > 0 && requestable(s))
        : !d.available && (!req || req.status === "declined");
  const ownPending = req && req.status === "pending" && (req.user.id === user.id || isAdmin);
  const libPath = host.libraryPages && d.library_id !== null ? `/${d.media_type === "movie" ? "movies" : "tv"}/${d.library_id}` : null;
  // (In a player: Play, once it's there to watch.)
  const watchPath = host.watch && d.available && d.library_id !== null ? host.watch(d.media_type, d.library_id) : null;
  const regularSeasons = d.seasons.filter((s) => s.season > 0).length;

  const meta: string[] = [];
  if (d.runtime) meta.push(`${d.runtime} minutes`);
  if (d.media_type === "tv" && regularSeasons > 0) meta.push(plural(regularSeasons, "season"));

  return (
    <div className="detail dd">
      <div className="hero dd-hero" style={d.backdrop_url ? { backgroundImage: `url("${img(d.backdrop_url, 1280, d.media_type)}")` } : undefined}>
        <div className="hero-shade" />
        <button className="hero-back icon-btn" onClick={() => navigate(-1)} aria-label="Back">
          {Icons.back}
        </button>
      </div>
      <div className="dd-wrap">
        <header className="dd-head">
          <Poster url={d.poster_url} title={d.title} width={500} kind={d.media_type} className="detail-poster dd-poster" />
          <div className="dd-info">
            <div className="detail-badges">
              <span className={`type-chip type-${d.media_type}`}>{d.media_type === "movie" ? "Movie" : "Series"}</span>
              <DiscoverBadge item={d} />
            </div>
            <h1 className="detail-title">
              {d.title} {d.year && <span className="muted">({d.year})</span>}
            </h1>
            {(d.certification || meta.length > 0 || d.genres.length > 0) && (
              <div className="dd-meta">
                {d.certification && <span className="dd-cert">{d.certification}</span>}
                {meta.map((m) => (
                  <span key={m}>{m}</span>
                ))}
                {d.genres.length > 0 && <span className="dd-genres">{d.genres.join(", ")}</span>}
              </div>
            )}
            {isAdmin && d.library && (
              <p className="dd-library muted small">{d.library.current ? `In ${d.library.name}` : `Goes to ${d.library.name} when requested`}</p>
            )}
          </div>
          <div className="dd-actions">
            {watchPath && (
              <AppLink className="btn btn-primary" to={watchPath}>
                {Icons.play} Play
              </AppLink>
            )}
            {canRequest && (
              <Button
                variant="primary"
                icon={Icons.plus}
                loading={request.isPending}
                onClick={() => (d.media_type === "tv" && d.seasons.length > 0 ? setPicking(true) : request.mutate(undefined))}
              >
                Request
              </Button>
            )}
            {req && req.status !== "declined" && (
              <span className="request-note">
                <RequestStatusBadge status={req.status} />
                <span className="muted small">
                  by {req.user.username} · {formatDate(req.created_at)}
                  {req.seasons && ` · seasons ${req.seasons.join(", ")}`}
                </span>
              </span>
            )}
            {ownPending && (
              <Button variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate(req.id)}>
                Cancel request
              </Button>
            )}
            {isAdmin && libPath && (
              <Link className="btn btn-subtle" to={libPath}>
                Open in library
              </Link>
            )}
          </div>
        </header>

        <div className="dd-grid">
          <div className="dd-main">
            {d.tagline && <p className="dd-tagline">{d.tagline}</p>}
            <h2>Overview</h2>
            <p className="overview">{d.overview || <span className="muted">No overview available.</span>}</p>

            <Crew crew={d.crew} />

            {d.keywords.length > 0 && (
              <div className="chips dd-keywords">
                {d.keywords.map((k) => (
                  <span className="chip" key={k}>
                    {Icons.tag}
                    {k}
                  </span>
                ))}
              </div>
            )}

            {d.media_type === "tv" && d.seasons.length > 0 && (
              <section className="section">
                <h2>Seasons</h2>
                <div className="season-cards">
                  {d.seasons.map((s) => {
                    const requested = req && req.status !== "declined" && (req.seasons === null || req.seasons.includes(s.season));
                    return (
                      <div className="season-card" key={s.season}>
                        <div>
                          <strong>{s.name || `Season ${s.season}`}</strong>
                          <div className="muted small">
                            {s.episode_count} episodes{s.air_date ? ` · ${formatDate(s.air_date)}` : ""}
                          </div>
                        </div>
                        {s.available ? <Badge tone="good">in library</Badge> : s.requested || requested ? <Badge tone="info">requested</Badge> : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
          <Facts d={d} />
        </div>

        {d.cast.length > 0 && (
          <Shelf title="Cast">
            {d.cast.map((p, i) => (
              <CastCard key={`${p.name}-${i}`} p={p} kind={d.media_type} />
            ))}
          </Shelf>
        )}
        {d.recommendations.length > 0 && (
          <Shelf title="Recommendations">
            {d.recommendations.map((i) => (
              <DiscoverCard key={`${i.media_type}-${i.tmdb_id}`} item={i} />
            ))}
          </Shelf>
        )}
        {d.similar.length > 0 && (
          <Shelf title="Similar titles">
            {d.similar.map((i) => (
              <DiscoverCard key={`${i.media_type}-${i.tmdb_id}`} item={i} />
            ))}
          </Shelf>
        )}
      </div>
      {picking && <SeasonPicker detail={d} onClose={() => setPicking(false)} />}
    </div>
  );
}

export default function DiscoverDetailPage() {
  const { mediaType, tmdbId } = useParams();
  const type: MediaType | null = mediaType === "movie" || mediaType === "tv" ? mediaType : null;
  const id = Number(tmdbId);
  const q = useQuery({
    queryKey: ["discover", "detail", type, id],
    queryFn: () => api.discover.detail(type!, id),
    enabled: !!type && Number.isFinite(id),
  });
  // Following a recommendation reuses this page; start the new title at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [type, id]);
  if (!type || !Number.isFinite(id)) return <EmptyState title="Unknown title" />;
  return <QueryView query={q}>{(d) => <DetailView key={`${d.media_type}-${d.tmdb_id}`} d={d} />}</QueryView>;
}

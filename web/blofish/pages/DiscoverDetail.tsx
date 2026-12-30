// web/blofish/pages/DiscoverDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Discover detail page for a movie or series: overview, cast, providers and Request.

import { useEffect, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Link as AppLink } from "react-router";
import { host, Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { DiscoverDetail, MediaType, Person, ReleaseKind, WatchProvider } from "@libfish/web/api/types";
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

// ---------- formatting helpers ----------

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** "US" → 🇺🇸 (regional indicator symbols); empty for anything that isn't a two-letter code. */
function flag(code: string): string {
  const c = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "";
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

const RELEASE_KINDS: Record<ReleaseKind, { label: string; icon: ReactNode }> = {
  premiere: { label: "Premiere", icon: Icons.star },
  limited: { label: "Limited", icon: Icons.ticket },
  theatrical: { label: "Theatrical", icon: Icons.ticket },
  digital: { label: "Digital", icon: Icons.cloud },
  physical: { label: "Physical", icon: Icons.disc },
  tv: { label: "Series", icon: Icons.tv },
};

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// ---------- pieces ----------

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dd-fact">
      <span className="dd-fact-label">{label}</span>
      <span className="dd-fact-value">{children}</span>
    </div>
  );
}

function ProviderLogos({ providers, link, small }: { providers: WatchProvider[]; link: string | null; small?: boolean }) {
  // One provider can be listed for several kinds (rent and buy); show it once.
  const list = providers.filter((p, i) => providers.findIndex((q) => q.name === p.name) === i);
  return (
    <div className={`dd-providers${small ? " small" : ""}`}>
      {list.map((p) => {
        const body = p.logo_url ? (
          <img src={img(p.logo_url, 100) ?? undefined} alt={p.name} loading="lazy" />
        ) : (
          <span className="dd-provider-name">{p.name}</span>
        );
        return link ? (
          <a key={p.name} className="dd-provider" href={link} target="_blank" rel="noreferrer noopener" title={p.name}>
            {body}
          </a>
        ) : (
          <span key={p.name} className="dd-provider" title={p.name}>
            {body}
          </span>
        );
      })}
    </div>
  );
}

function Facts({ d }: { d: DiscoverDetail }) {
  const streaming = d.watch_providers.filter((p) => p.kind === "stream" || p.kind === "free" || p.kind === "ads");
  const paid = d.watch_providers.filter((p) => p.kind === "rent" || p.kind === "buy");
  const tv = d.media_type === "tv";
  return (
    <aside className="dd-facts">
      <div className="dd-facts-card">
        {d.vote_average !== null && d.vote_average > 0 && (
          <FactRow label="TMDB rating">
            <span>
              <span className="dd-rating">★ {d.vote_average.toFixed(1)}</span>
              {d.vote_count > 0 && <span className="muted small"> ({plural(d.vote_count, "vote")})</span>}
            </span>
          </FactRow>
        )}
        {d.status && <FactRow label="Status">{d.status}</FactRow>}
        {d.release_dates.length > 0 && (
          <FactRow label={d.release_dates.length === 1 ? "Release date" : "Release dates"}>
            {d.release_dates.map((r, i) => (
              <span className="dd-release" key={`${r.kind}-${r.date}-${i}`} title={RELEASE_KINDS[r.kind]?.label}>
                <span className="dd-release-kind">
                  {RELEASE_KINDS[r.kind]?.icon}
                  {RELEASE_KINDS[r.kind]?.label ?? r.kind}
                </span>
                {formatDate(r.date)}
              </span>
            ))}
          </FactRow>
        )}
        {tv && d.first_air_date && <FactRow label="First aired">{formatDate(d.first_air_date)}</FactRow>}
        {tv && d.last_air_date && <FactRow label="Last aired">{formatDate(d.last_air_date)}</FactRow>}
        {tv && d.number_of_seasons !== null && d.number_of_seasons > 0 && (
          <FactRow label="Seasons">
            <span>
              {d.number_of_seasons.toLocaleString()}
              {d.number_of_episodes !== null && d.number_of_episodes > 0 && (
                <span className="muted"> · {plural(d.number_of_episodes, "episode")}</span>
              )}
            </span>
          </FactRow>
        )}
        {d.revenue !== null && d.revenue > 0 && <FactRow label="Revenue">{usd.format(d.revenue)}</FactRow>}
        {d.budget !== null && d.budget > 0 && <FactRow label="Budget">{usd.format(d.budget)}</FactRow>}
        {d.original_language && <FactRow label="Original language">{d.original_language}</FactRow>}
        {d.production_countries.length > 0 && (
          <FactRow label={d.production_countries.length === 1 ? "Production country" : "Production countries"}>
            {d.production_countries.map((c) => (
              <span key={c.code} className="dd-line">
                {flag(c.code) && (
                  <span className="dd-flag" aria-hidden>
                    {flag(c.code)}
                  </span>
                )}
                {c.name}
              </span>
            ))}
          </FactRow>
        )}
        {d.networks.length > 0 && (
          <FactRow label={d.networks.length === 1 ? "Network" : "Networks"}>
            {d.networks.map((n) => (
              <span key={n} className="dd-line">
                {n}
              </span>
            ))}
          </FactRow>
        )}
        {d.studios.length > 0 && (
          <FactRow label={d.studios.length === 1 ? "Studio" : "Studios"}>
            {d.studios.map((n) => (
              <span key={n} className="dd-line">
                {n}
              </span>
            ))}
          </FactRow>
        )}
        {streaming.length > 0 && (
          <div className="dd-fact-block">
            <span className="dd-fact-label">Currently streaming on</span>
            <ProviderLogos providers={streaming} link={d.watch_link} />
          </div>
        )}
        {paid.length > 0 && (
          <div className="dd-fact-block">
            <span className="dd-fact-label">Rent or buy</span>
            <ProviderLogos providers={paid} link={d.watch_link} small />
          </div>
        )}
        <div className="dd-links">
          <a className="btn btn-sm btn-subtle" href={d.tmdb_url} target="_blank" rel="noreferrer noopener">
            TMDB {Icons.external}
          </a>
          {d.imdb_id && (
            <a className="btn btn-sm btn-subtle" href={`https://www.imdb.com/title/${d.imdb_id}/`} target="_blank" rel="noreferrer noopener">
              IMDb {Icons.external}
            </a>
          )}
          {d.watch_link && (streaming.length > 0 || paid.length > 0) && (
            <a className="btn btn-sm btn-subtle" href={d.watch_link} target="_blank" rel="noreferrer noopener">
              Where to watch {Icons.external}
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}

function CastCard({ p, kind }: { p: Person; kind: MediaType }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="cast-card" title={p.character ? `${p.name} as ${p.character}` : p.name}>
      <div className="cast-photo">
        {p.profile_url && !failed ? (
          <img src={img(p.profile_url, 200, kind) ?? undefined} alt="" loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="9" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
          </svg>
        )}
      </div>
      <div className="cast-name">{p.name}</div>
      {p.character && <div className="cast-role muted small">{p.character}</div>}
    </div>
  );
}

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

            {d.crew.length > 0 && (
              <dl className="dd-crew">
                {d.crew.map((c) => (
                  <div key={c.job}>
                    <dt>{c.job}</dt>
                    {c.names.map((n) => (
                      <dd key={n}>{n}</dd>
                    ))}
                  </div>
                ))}
              </dl>
            )}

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

// web/components/TmdbFacts.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// What TMDB says about a title: its facts card, crew and cast (Discover's page, and Playfish's).

import { useState, type ReactNode } from "react";
import type { DiscoverDetail, MediaType, Person, ReleaseKind, WatchProvider } from "../api/types";
import { Icons } from "./icons";
import { formatDate } from "../lib/format";
import { img } from "../lib/images";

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

export function Facts({ d }: { d: DiscoverDetail }) {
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

export function CastCard({ p, kind }: { p: Person; kind: MediaType }) {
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

/** Who made it: director, screenplay, editor and so on, each with their names. */
export function Crew({ crew }: { crew: DiscoverDetail["crew"] }) {
  if (crew.length === 0) return null;
  return (
    <dl className="dd-crew">
      {crew.map((c) => (
        <div key={c.job}>
          <dt>{c.job}</dt>
          {c.names.map((n) => (
            <dd key={n}>{n}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

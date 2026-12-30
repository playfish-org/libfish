// web/blofish/pages/DiscoverMusic.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Discover for music: MusicBrainz artists matching a search.

import { useState } from "react";
import { useParams } from "react-router";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { MusicAlbumInfo, MusicArtistInfo } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import MediaHero from "@libfish/web/components/MediaHero";
import { Badge, Button, EmptyState, Poster, QueryView, type Tone } from "@libfish/web/components/ui";
import { useAuth } from "../lib/auth";
import { useApiMutation } from "../lib/mutation";

/** Discover → Music: artists on MusicBrainz matching the search. */
export function MusicSearchResults({ q }: { q: string }) {
  const results = useQuery({ queryKey: ["music", "discover", q], queryFn: () => api.music.discover(q), enabled: !!q, staleTime: 5 * 60_000 });
  if (!q) return <EmptyState icon="🎵" title="Find an artist" hint="Type a name above. Results come from MusicBrainz." />;
  return (
    <QueryView query={results}>
      {(list) =>
        !list.length ? (
          <EmptyState title="No matches" hint="Try another spelling." />
        ) : (
          <div className="add-list">
            {list.map((a) => (
              <Link key={a.mbid} to={`/discover/music/${a.mbid}`} className="add-row add-row-text">
                <div className="add-info">
                  <div className="add-title">
                    {a.name} {a.disambiguation && <span className="muted">({a.disambiguation})</span>}
                  </div>
                  <div className="lookup-meta muted small">
                    {a.artist_type && <span>{a.artist_type}</span>}
                    {a.country && <span>{a.country}</span>}
                    {(a.begin || a.end) && (
                      <span>
                        {a.begin?.slice(0, 4) ?? ""}–{a.end?.slice(0, 4) ?? ""}
                      </span>
                    )}
                  </div>
                </div>
                <div className="add-side">{a.artist_id !== null ? <Badge tone="good">in library</Badge> : <span className="muted">›</span>}</div>
              </Link>
            ))}
          </div>
        )
      }
    </QueryView>
  );
}

const STATUS: Record<NonNullable<MusicAlbumInfo["status"]>, { label: string; tone: Tone }> = {
  available: { label: "Available", tone: "good" },
  partial: { label: "Partly here", tone: "warn" },
  wanted: { label: "Wanted", tone: "accent" },
  requested: { label: "Requested", tone: "info" },
};

const GROUPS: { title: string; test: (a: MusicAlbumInfo) => boolean }[] = [
  { title: "Albums", test: (a) => a.album_type === "Album" && a.secondary_types.length === 0 },
  { title: "EPs", test: (a) => a.album_type === "EP" && a.secondary_types.length === 0 },
  { title: "Live, compilations and more", test: () => true },
];

function ArtistInfoView({ a }: { a: MusicArtistInfo }) {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const open = (x: MusicAlbumInfo) => x.status === null || x.status === "partial";
  const studio = a.albums.filter(GROUPS[0].test);
  const studioOpen = studio.filter(open).length;
  const request = useApiMutation((albums: string[] | undefined) => api.requests.create({ media_type: "music", mbid: a.mbid, ...(albums ? { albums } : {}) }), {
    invalidate: [["requests"], ["music"], ["artists"]],
    success: (r) => (r.status === "approved" ? `Requested ${a.name}: searching now` : `Requested ${a.name}`),
    onSuccess: () => setChosen(new Set()),
  });
  const toggle = (mbid: string) =>
    setChosen((cur) => {
      const n = new Set(cur);
      if (n.has(mbid)) n.delete(mbid);
      else n.add(mbid);
      return n;
    });
  const seen = new Set<string>();
  const groups = GROUPS.map((g) => {
    const albums = a.albums.filter((x) => !seen.has(x.mbid) && g.test(x));
    for (const x of albums) seen.add(x.mbid);
    return { ...g, albums };
  }).filter((g) => g.albums.length);

  return (
    <div className="detail">
      <MediaHero
        kind="music"
        square
        title={a.name}
        year={null}
        posterUrl={a.image_url}
        backdropUrl={a.backdrop_url}
        badges={
          <>
            <span className="type-chip type-music">Music</span>
            {a.artist_type && <Badge tone="info">{a.artist_type}</Badge>}
          </>
        }
        facts={
          <>
            {a.disambiguation && <span>{a.disambiguation}</span>}
            {a.country && <span>{a.country}</span>}
            <a href={`https://musicbrainz.org/artist/${a.mbid}`} target="_blank" rel="noreferrer">
              MusicBrainz
            </a>
          </>
        }
        actions={
          <>
            {chosen.size > 0 ? (
              <Button variant="primary" icon={Icons.download} loading={request.isPending} onClick={() => request.mutate([...chosen])}>
                Request {chosen.size} {chosen.size === 1 ? "album" : "albums"}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={Icons.download}
                loading={request.isPending}
                disabled={studioOpen === 0}
                title={studioOpen === 0 ? "Every studio album is already here or asked for" : undefined}
                onClick={() => request.mutate(undefined)}
              >
                Request all studio albums
              </Button>
            )}
            {isAdmin && a.artist_id !== null && (
              <Button icon={Icons.music} onClick={() => navigate(`/music/artist/${a.artist_id}`)}>
                Open in library
              </Button>
            )}
          </>
        }
      >
        {a.genres.length > 0 && (
          <div className="genre-chips">
            {a.genres.map((g) => (
              <span key={g} className="chip">
                {g}
              </span>
            ))}
          </div>
        )}
        <p className="overview">{a.overview || <span className="muted">No biography.</span>}</p>
        <p className="muted small">Tick albums to ask for just those, or request every studio album.</p>
      </MediaHero>
      <div className="seasons">
        {groups.length === 0 && <EmptyState title="No albums" hint="MusicBrainz lists no official albums or EPs for this artist." />}
        {groups.map((g) => (
          <section key={g.title} className="season open">
            <div className="season-head">
              <span className="season-name pad-x">{g.title}</span>
            </div>
            <div className="album-list-group">
              {g.albums.map((x) => {
                const st = x.status ? STATUS[x.status] : null;
                return (
                  <label key={x.mbid} className={open(x) ? "album-row album-pick" : "album-row album-pick dim"}>
                    <input type="checkbox" checked={chosen.has(x.mbid)} disabled={!open(x)} onChange={() => toggle(x.mbid)} />
                    <Poster url={x.cover_url} title={x.title} className="album-cover poster-square" width={100} kind="music" />
                    <div className="min-w-0">
                      <div className="album-title">{x.title}</div>
                      <div className="album-meta muted small">
                        <span>{x.year ?? "—"}</span>
                        {x.album_type !== "Album" && <Badge>{x.album_type}</Badge>}
                        {x.secondary_types.map((t) => (
                          <Badge key={t}>{t}</Badge>
                        ))}
                      </div>
                    </div>
                    <div>{st && <Badge tone={st.tone}>{st.label}</Badge>}</div>
                    <div />
                  </label>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** /discover/music/:mbid */
export default function DiscoverArtistPage() {
  const mbid = useParams().mbid ?? "";
  const q = useQuery({ queryKey: ["music", "artist", mbid], queryFn: () => api.music.artist(mbid), enabled: !!mbid });
  return <QueryView query={q}>{(a) => <ArtistInfoView a={a} />}</QueryView>;
}

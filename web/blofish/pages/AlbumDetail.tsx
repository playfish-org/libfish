// web/blofish/pages/AlbumDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The album page: cover, tracks, files and releases for one album.

import { useState } from "react";
import { useParams } from "react-router";
import { Link } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { AlbumDetail, Track } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import MediaHero from "@libfish/web/components/MediaHero";
import { AlbumStatusBadge, QualityTag } from "../components/status";
import { Badge, Button, EmptyState, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

/** 287000 → "4:47" */
export function formatDuration(ms: number | null): string {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function TrackRows({ tracks }: { tracks: Track[] }) {
  return (
    <>
      {tracks.map((t) => (
        <tr key={t.id} className={t.file ? "" : "dim"}>
          <td className="num nowrap muted">{t.number}</td>
          <td>
            <div className="ep-title">{t.title}</div>
            {t.file && <div className="muted small break">{t.file.path.split("/").pop()}</div>}
          </td>
          <td className="num nowrap muted hide-sm">{formatDuration(t.duration_ms)}</td>
          <td className="nowrap">
            {t.file ? (
              <>
                <QualityTag quality={t.file.quality} /> <span className="muted small">{formatBytes(t.file.size)}</span>
              </>
            ) : (
              <Badge tone="neutral">missing</Badge>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}

function AlbumView({ a }: { a: AlbumDetail }) {
  const qc = useQueryClient();
  const [interactive, setInteractive] = useState(false);
  const setDetail = (d: AlbumDetail) => {
    qc.setQueryData(["albums", a.id], d);
    void qc.invalidateQueries({ queryKey: ["artists", a.artist_id] });
    void qc.invalidateQueries({ queryKey: ["artists"], exact: true });
  };
  const monitor = useApiMutation((v: boolean) => api.albums.setMonitored(a.id, v), {
    onSuccess: setDetail,
    success: (_d, v) => (v ? "Monitored" : "Unmonitored"),
  });
  const search = useApiMutation(() => api.albums.search(a.id), {
    invalidate: [["queue"], ["albums", a.id]],
    success: (r) => (r.grabbed ? `Grabbed ${r.grabbed.title}` : r.message || "Nothing suitable found"),
  });
  const discs = [...new Set(a.tracks.map((t) => t.disc))].sort((x, y) => x - y);
  const totalMs = a.tracks.reduce((n, t) => n + (t.duration_ms ?? 0), 0);

  return (
    <div className="detail">
      <MediaHero
        kind="music"
        square
        title={a.title}
        year={a.year}
        posterUrl={a.cover_url}
        backdropUrl={null}
        badges={
          <>
            <Badge tone="info">{a.album_type}</Badge>
            {a.secondary_types.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
            <AlbumStatusBadge status={a.status} monitored={a.monitored} />
            {a.quality && <QualityTag quality={a.quality} />}
          </>
        }
        facts={
          <>
            <Link to={`/music/artist/${a.artist_id}`}>{a.artist_name}</Link>
            {a.release_date && <span>Released {a.release_date.length > 4 ? formatDate(a.release_date) : a.release_date}</span>}
            {a.track_count > 0 && (
              <span>
                {a.track_count} tracks{totalMs ? ` · ${formatDuration(totalMs)}` : ""}
              </span>
            )}
            {a.size_on_disk > 0 && <span>{formatBytes(a.size_on_disk)}</span>}
            {a.mbid.startsWith("local:") ? (
              <span title="Found on disk; not matched with a MusicBrainz album">on disk only</span>
            ) : (
              <a href={`https://musicbrainz.org/release-group/${a.mbid}`} target="_blank" rel="noreferrer">
                MusicBrainz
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
        {a.disambiguation && <p className="muted">{a.disambiguation}</p>}
        <section className="panel">
          <div className="kv kv-inline">
            <span>Monitored</span>
            <Toggle checked={a.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
          </div>
        </section>
      </MediaHero>

      <div className="seasons">
        {a.tracks.length === 0 ? (
          <EmptyState title="No track list yet" hint="MusicBrainz hasn't answered with this album's tracks; Playfish tries again on the nightly refresh." />
        ) : (
          <section className="season open">
            <div className="table-wrap flush">
              <table className="table episodes">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Title</th>
                    <th className="num hide-sm">Length</th>
                    <th>File</th>
                  </tr>
                </thead>
                {discs.map((d) => (
                  <tbody key={d}>
                    {discs.length > 1 && (
                      <tr className="group-row">
                        <td colSpan={4}>Disc {d}</td>
                      </tr>
                    )}
                    <TrackRows tracks={a.tracks.filter((t) => t.disc === d)} />
                  </tbody>
                ))}
              </table>
            </div>
          </section>
        )}
      </div>

      {interactive && (
        <InteractiveSearch
          title={`${a.artist_name} - ${a.title}`}
          queryKey={["album", a.id]}
          load={() => api.albums.releases(a.id)}
          target={{ album_id: a.id }}
          onClose={() => setInteractive(false)}
        />
      )}
    </div>
  );
}

export default function AlbumDetailPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["albums", id], queryFn: () => api.albums.get(id), enabled: Number.isFinite(id) });
  if (!Number.isFinite(id)) return <EmptyState title="Unknown album" />;
  return <QueryView query={q}>{(a) => <AlbumView a={a} />}</QueryView>;
}

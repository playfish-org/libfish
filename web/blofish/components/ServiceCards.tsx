// web/blofish/components/ServiceCards.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Services: Blofish and its helpers, how each is doing, and the controls for them.

import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { TestResult, TestTarget } from "@libfish/web/api/types";
import { Button, ErrorState, Loading } from "@libfish/web/components/ui";
import { formatBytes, formatRelative, formatSpeed } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { Link } from "../lib/router";
import { useToast } from "../lib/toast";

const SERVICES = ["services"];

/** A service: a dot for how it's doing, its name and what it says, details, then its buttons. */
function Card({ name, result, children, actions }: { name: string; result: TestResult | null | "unused"; children?: ReactNode; actions?: ReactNode }) {
  const tone = result === "unused" || result === null ? "neutral" : result.ok ? "good" : "bad";
  return (
    <section className={`health-card health-${tone} service-card`} aria-label={name}>
      <span className="health-dot" />
      <div className="service-body">
        <div className="health-name">{name}</div>
        <div className="muted small">{result === null ? "Not set up" : result === "unused" ? "" : result.message}</div>
        {children && <div className="service-lines small">{children}</div>}
        {actions && <div className="row-actions service-actions">{actions}</div>}
      </div>
    </section>
  );
}

/** Tests a service again, saying how it went. */
function TestButton({ target }: { target: TestTarget }) {
  const qc = useQueryClient();
  const toast = useToast();
  const test = useApiMutation(() => api.settings.test(target), {
    onSuccess: (r) => {
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      void qc.invalidateQueries({ queryKey: SERVICES });
    },
  });
  return (
    <Button size="sm" loading={test.isPending} onClick={() => test.mutate()}>
      Test
    </Button>
  );
}

/** Blofish, the torrent client, the network shares, FlareSolverr, Plex and TMDB. */
export default function ServiceCards() {
  const q = useQuery({ queryKey: SERVICES, queryFn: api.services.get, refetchInterval: 15_000 });
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const pause = useApiMutation(api.services.pauseAll, { invalidate: [SERVICES, ["torrents"]], success: (r) => `Paused ${plural(r.count, "torrent")}` });
  const resume = useApiMutation(api.services.resumeAll, { invalidate: [SERVICES, ["torrents"]], success: (r) => `Resumed ${plural(r.count, "torrent")}` });
  const refresh = useApiMutation(api.services.plexRefresh, { success: (r) => `Plex is looking through its ${plural(r.count, "library")}` });
  const remount = useApiMutation(api.storage.check, {
    invalidate: [SERVICES, ["storage"]],
    success: (s) => {
      const down = s.shares.filter((x) => x.status && !x.status.mounted).length;
      return down ? `${plural(down, "share")} still not mounted` : "Every share is mounted";
    },
  });
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const s = q.data;
  const t = s.torrent;
  return (
    <div className="health-grid service-grid">
      <Card name="Downloads" result={{ ok: true, message: `Version ${s.version}` }}>
        {s.started_at && <div>Started {formatRelative(s.started_at)}</div>}
        <div className="muted">Its scheduled tasks are below.</div>
      </Card>
      <Card
        name="Torrent client"
        result={t.result}
        actions={
          <>
            <Button size="sm" loading={pause.isPending} disabled={!t.stats || t.stats.downloading + t.stats.seeding === 0} onClick={() => pause.mutate()}>
              Pause all
            </Button>
            <Button size="sm" loading={resume.isPending} disabled={t.paused === 0} onClick={() => resume.mutate()}>
              Resume all
            </Button>
            <TestButton target="torrent" />
          </>
        }
      >
        {t.stats && (
          <>
            <div>
              ↓ {formatSpeed(t.stats.download_rate)} · ↑ {formatSpeed(t.stats.upload_rate)}
            </div>
            <div>
              {plural(t.stats.torrents, "torrent")}: {t.stats.downloading} downloading, {t.stats.seeding} seeding, {t.paused} paused
            </div>
          </>
        )}
        {t.free_space !== null && (
          <div>
            {formatBytes(t.free_space)} free in <span className="mono">{t.download_folder}</span>
          </div>
        )}
      </Card>
      <Card
        name="Network shares"
        result={!s.shares.available ? null : s.shares.error ? { ok: false, message: s.shares.error } : s.shares.shares.length === 0 ? "unused" : { ok: s.shares.shares.every((x) => x.mounted), message: s.shares.shares.every((x) => x.mounted) ? "All mounted" : "Not all mounted" }}
        actions={
          s.shares.available && (
            <>
              <Button size="sm" loading={remount.isPending} onClick={() => remount.mutate()} title="Check every share now, mounting again what isn't">
                Check and remount
              </Button>
              <Link className="btn btn-sm btn-ghost" to="/settings/storage">
                Shares…
              </Link>
            </>
          )
        }
      >
        {s.shares.available && s.shares.shares.length === 0 && <div className="muted">No shares yet.</div>}
        {s.shares.shares.map((m) => (
          <div key={m.name} className={m.mounted ? "" : "service-bad"}>
            <strong>{m.name}</strong>
            {m.mounted
              ? m.free_bytes !== null && ` · ${formatBytes(m.free_bytes)} free${m.total_bytes ? ` of ${formatBytes(m.total_bytes)}` : ""}`
              : ` · not mounted${m.error ? `: ${m.error}` : ""}`}
          </div>
        ))}
      </Card>
      <Card
        name="FlareSolverr"
        result={s.flaresolverr}
        actions={
          s.flaresolverr ? (
            <TestButton target="flaresolverr" />
          ) : (
            <Link className="btn btn-sm btn-ghost" to="/settings/general">
              Set up…
            </Link>
          )
        }
      >
        <div className="muted">Gets past Cloudflare's bot checks for the indexers that need it.</div>
      </Card>
      <Card
        name="Plex"
        result={s.plex}
        actions={
          s.plex ? (
            <>
              <Button size="sm" loading={refresh.isPending} onClick={() => refresh.mutate()}>
                Refresh libraries
              </Button>
              <TestButton target="plex" />
            </>
          ) : (
            <Link className="btn btn-sm btn-ghost" to="/settings/plex">
              Set up…
            </Link>
          )
        }
      />
      <Card name="TMDB" result={s.tmdb} actions={<TestButton target="tmdb" />}>
        <div className="muted">Titles' details, posters and age ratings.</div>
      </Card>
    </div>
  );
}

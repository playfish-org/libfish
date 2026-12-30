// web/blofish/pages/System.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The System page: server version, status, disk use and the image cache.

import { Link } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { TestResult } from "@libfish/web/api/types";
import { Badge, Button, PageHeader, Progress, QueryView, Spinner } from "@libfish/web/components/ui";
import { formatBytes, formatDateTime, formatInterval, formatRelative } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

function Health({ name, result, to }: { name: string; result: TestResult | null; to: string }) {
  const tone = result === null ? "neutral" : result.ok ? "good" : "bad";
  return (
    <Link to={to} className={`health-card health-${tone}`}>
      <span className="health-dot" />
      <div>
        <div className="health-name">{name}</div>
        <div className="muted small">{result === null ? "Not configured" : result.message}</div>
      </div>
    </Link>
  );
}

function RunButton({ name, label, running }: { name: string; label: string; running: boolean }) {
  const run = useApiMutation(() => api.system.runTask(name), { invalidate: [["system"]], success: `${label} started` });
  return (
    <Button size="sm" loading={run.isPending} disabled={running} onClick={() => run.mutate()}>
      Run now
    </Button>
  );
}

function ImageCache() {
  const q = useQuery({ queryKey: ["system", "image-cache"], queryFn: api.system.imageCache, staleTime: 60_000 });
  const clear = useApiMutation(api.system.clearImageCache, { invalidate: [["system", "image-cache"]], success: "Image cache cleared" });
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>Image cache</h3>
        <div className="row-actions">
          <RunButton name="image_cache" label="Cache library pictures" running={false} />
          <Button size="sm" variant="ghost" loading={clear.isPending} onClick={() => clear.mutate()}>
            Clear
          </Button>
        </div>
      </div>
      <p className="muted small">
        Posters, covers and photos are fetched once from TMDB, the Cover Art Archive, Audible and the like, and kept on the server; grids get smaller copies.
        Pictures for your library are fetched ahead of time, and ones nothing uses are removed after two months.
      </p>
      <div className="stat-row">
        <div className="stat">
          <div className="stat-value">{q.data ? q.data.files.toLocaleString() : "—"}</div>
          <div className="muted small">files</div>
        </div>
        <div className="stat">
          <div className="stat-value">{q.data ? formatBytes(q.data.bytes) : "—"}</div>
          <div className="muted small">on disk</div>
        </div>
      </div>
    </section>
  );
}

export default function SystemPage() {
  const q = useQuery({ queryKey: ["system", "status"], queryFn: api.system.status, refetchInterval: 5000 });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });

  return (
    <div className="page">
      <PageHeader title="System" subtitle={q.data ? `Blofish ${q.data.version}` : undefined} />
      <QueryView query={q}>
        {(s) => {
          const max = settings.data?.hunter_max_searches_per_hour ?? 0;
          return (
            <>
              <div className="health-grid">
                <Health name="Torrent client" result={s.torrent} to="/settings/torrent" />
                <Health name="TMDB" result={s.tmdb} to="/settings/general" />
                <Health name="Plex" result={s.plex} to="/settings/plex" />
              </div>

              <section className="panel">
                <h3>Scheduled tasks</h3>
                <div className="table-wrap flush">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Task</th>
                        <th className="hide-sm">Interval</th>
                        <th>Last run</th>
                        <th className="hide-sm">Next run</th>
                        <th className="hide-sm">Last result</th>
                        <th className="col-actions" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {s.tasks.map((t) => (
                        <tr key={t.name}>
                          <td>
                            <div className="task-name">
                              {t.running && <Spinner small />}
                              <strong>{t.label}</strong>
                            </div>
                            <div className="muted small">
                              <code>{t.name}</code>
                            </div>
                          </td>
                          <td className="hide-sm nowrap">{t.interval_minutes > 0 ? `every ${formatInterval(t.interval_minutes)}` : <span className="muted">manual</span>}</td>
                          <td className="nowrap" title={formatDateTime(t.last_run)}>
                            {t.running ? <Badge tone="info">running</Badge> : formatRelative(t.last_run)}
                          </td>
                          <td className="nowrap hide-sm" title={formatDateTime(t.next_run)}>
                            {t.next_run ? formatRelative(t.next_run) : "—"}
                          </td>
                          <td className="hide-sm muted small break">{t.last_result ?? "—"}</td>
                          <td className="col-actions">
                            <RunButton name={t.name} label={t.label} running={t.running} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h3>Hunter</h3>
                  <Link to="/settings/hunter" className="small">
                    Configure ›
                  </Link>
                </div>
                <div className="stat-row">
                  <div className="stat">
                    <div className="stat-value">
                      {s.hunter.searches_last_hour}
                      {max > 0 && <span className="muted"> / {max}</span>}
                    </div>
                    <div className="muted small">searches in the last hour</div>
                    {max > 0 && <Progress value={s.hunter.searches_last_hour / max} tone={s.hunter.searches_last_hour >= max ? "warn" : "accent"} />}
                  </div>
                  <div className="stat">
                    <div className="stat-value">{formatRelative(s.hunter.last_run)}</div>
                    <div className="muted small">last hunt</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{settings.data ? (settings.data.hunter_enabled ? "On" : "Off") : "—"}</div>
                    <div className="muted small">{settings.data?.hunter_enabled ? `every ${settings.data.hunter_interval_minutes} min` : "hunter disabled"}</div>
                  </div>
                </div>
              </section>
              <ImageCache />
            </>
          );
        }}
      </QueryView>
    </div>
  );
}

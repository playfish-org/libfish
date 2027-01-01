// web/blofish/pages/Activity.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Activity page: downloads in progress, the queue and recent history.

import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Link } from "../lib/router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { HistoryEvent, QueueItem, SearchItem, SeedItem } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { DownloadStatusBadge, QualityTag } from "../components/status";
import { Badge, ConfirmDialog, EmptyState, PageHeader, Pagination, Progress, QueryView, Spinner, Tabs, type Tone } from "@libfish/web/components/ui";
import { formatBytes, formatDateTime, formatEta, formatPercent, formatRelative, formatSpeed } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

type Tab = "queue" | "history" | "blocklist";

function mediaLink(i: { movie_id: number | null; series_id: number | null; artist_id?: number | null; album_id?: number | null; album_ids?: number[]; book_id?: number | null }): string | null {
  if (i.book_id !== undefined && i.book_id !== null) return `/books/${i.book_id}`;
  if (i.movie_id !== null) return `/movies/${i.movie_id}`;
  if (i.series_id !== null) return `/tv/${i.series_id}`;
  const album = i.album_id ?? i.album_ids?.[0];
  if (album !== undefined && album !== null) return `/music/album/${album}`;
  if (i.artist_id !== undefined && i.artist_id !== null) return `/music/artist/${i.artist_id}`;
  return null;
}

function DownloadCard({ i, onRemove }: { i: QueueItem; onRemove: () => void }) {
  const href = mediaLink(i);
  const tone: Tone = i.status === "failed" ? "bad" : i.status === "importing" ? "accent" : i.progress >= 1 ? "good" : "info";
  return (
    <div className={`queue-item ${i.status === "failed" ? "failed" : ""}`}>
      <div className="queue-top">
        <div className="queue-titles">
          {href ? (
            <Link to={href} className="strong-link">
              {i.media_title}
            </Link>
          ) : (
            <strong>{i.media_title}</strong>
          )}
          <div className="muted small release-name" title={i.title}>
            {i.title}
          </div>
        </div>
        <button className="icon-btn" title="Remove" onClick={onRemove}>
          {Icons.trash}
        </button>
      </div>
      <Progress value={i.progress} tone={tone} />
      <div className="queue-meta">
        <DownloadStatusBadge status={i.status} />
        <QualityTag quality={i.quality} />
        <span>{formatPercent(i.progress)}</span>
        <span>
          {formatBytes(i.size * i.progress)} / {formatBytes(i.size)}
        </span>
        {i.status === "downloading" && (
          <>
            <span>↓ {formatSpeed(i.download_rate)}</span>
            <span>ETA {formatEta(i.eta)}</span>
          </>
        )}
        {i.torrent_state && <span className="muted hide-sm">{i.torrent_state}</span>}
        {i.indexer && <span className="muted hide-sm">{i.indexer}</span>}
      </div>
      {i.error && <div className="queue-error">{i.error}</div>}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="act-section">
      <h3 className="act-head">
        {title}
        {count !== undefined && <span className="act-count">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

const sourceLabel: Record<SearchItem["source"], string> = { manual: "manual", auto: "new title", hunter: "missing / upgrade" };
const resultBadge: Record<NonNullable<SearchItem["result"]>, [Tone, string]> = {
  good: ["good", "Grabbed"],
  none: ["warn", "Nothing suitable"],
  error: ["bad", "Failed"],
};

function SearchRow({ s }: { s: SearchItem }) {
  const href = mediaLink(s);
  const running = s.finished_at === null;
  return (
    <div className={`search-row ${running ? "running" : ""}`}>
      <span className="search-state">
        {running ? <Spinner small /> : s.result && <Badge tone={resultBadge[s.result][0]}>{resultBadge[s.result][1]}</Badge>}
      </span>
      <span className="search-title">
        {href ? (
          <Link to={href} className="strong-link">
            {s.title}
          </Link>
        ) : (
          <strong>{s.title}</strong>
        )}
        {s.scope && <span className="muted"> · {s.scope}</span>}
        {s.outcome && (
          <span className="search-outcome muted small" title={s.outcome}>
            {s.outcome}
          </span>
        )}
      </span>
      <span className="muted small hide-sm nowrap">{sourceLabel[s.source]}</span>
      <span className="muted small nowrap" title={formatDateTime(s.finished_at ?? s.started_at)}>
        {running ? `started ${formatRelative(s.started_at)}` : formatRelative(s.finished_at)}
      </span>
    </div>
  );
}

function SearchesSection({ active, recent }: { active: SearchItem[]; recent: SearchItem[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? recent : recent.slice(0, 5);
  return (
    <Section title="Searching" count={active.length}>
      <div className="search-list">
        {active.length === 0 && <div className="muted small search-none">No searches running.</div>}
        {active.map((s) => (
          <SearchRow key={s.id} s={s} />
        ))}
        {recent.length > 0 && <div className="search-sub muted small">Recently finished</div>}
        {shown.map((s) => (
          <SearchRow key={s.id} s={s} />
        ))}
        {recent.length > 5 && (
          <button className="link-btn small search-more" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${recent.length}`}
          </button>
        )}
      </div>
    </Section>
  );
}

/** `now`: when the data was fetched (unix seconds). */
function SeedingSection({ items, now }: { items: SeedItem[]; now: number }) {
  return (
    <Section title="Seeding" count={items.length}>
      {items.length === 0 ? (
        <div className="muted small">Nothing seeding.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th className="num">Uploaded</th>
                <th className="num">Ratio</th>
                <th className="num hide-sm">Up</th>
                <th className="num hide-sm">Seeding for</th>
                <th className="hide-sm" title="Removed (with its downloaded files) once a seeding limit in Settings is reached">
                  Until done
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => {
                const href = mediaLink(t);
                return (
                  <tr key={t.info_hash}>
                    <td className="seed-title">
                      {t.media_title ? (
                        href ? (
                          <Link to={href} className="strong-link">
                            {t.media_title}
                          </Link>
                        ) : (
                          <strong>{t.media_title}</strong>
                        )
                      ) : null}
                      <div className={t.media_title ? "muted small release-name" : "release-name"} title={t.name}>
                        {t.name}
                      </div>
                    </td>
                    <td className="num nowrap" title={`${t.uploaded.toLocaleString()} bytes of ${formatBytes(t.size)}`}>
                      {formatBytes(t.uploaded)}
                    </td>
                    <td className="num">{t.ratio.toFixed(2)}</td>
                    <td className="num nowrap hide-sm">{t.upload_rate > 0 ? formatSpeed(t.upload_rate) : <span className="muted">—</span>}</td>
                    <td className="num nowrap hide-sm" title={formatDateTime(t.seeding_since)}>
                      {formatEta(Math.max(0, now - t.seeding_since))}
                    </td>
                    <td className="hide-sm seed-goal">
                      {t.goal_progress !== null ? (
                        <>
                          <Progress value={t.goal_progress} tone="good" />
                          <span className="muted small">{t.goal}</span>
                        </>
                      ) : (
                        <span className="muted small" title="Not grabbed by Playfish (or not imported), so it seeds until you remove it">
                          kept
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function QueueTab() {
  const q = useQuery({ queryKey: ["activity"], queryFn: api.activity, refetchInterval: 3000 });
  const [removing, setRemoving] = useState<QueueItem | null>(null);
  const remove = useApiMutation(
    (v: { id: number; blocklist: boolean; files: boolean }) => api.queue.remove(v.id, v.blocklist, v.files),
    { invalidate: [["activity"], ["queue"], ["blocklist"]], success: "Removed from queue", onSuccess: () => setRemoving(null) },
  );
  return (
    <QueryView query={q}>
      {(a) => (
        <div className="activity">
          {a.tasks.length > 0 && (
            <div className="act-tasks">
              {a.tasks.map((t) => (
                <span key={t.name} className="act-task">
                  <Spinner small /> {t.label}
                </span>
              ))}
            </div>
          )}
          {a.torrent_error && <div className="queue-error">Couldn't reach the torrent client: {a.torrent_error}</div>}
          <SearchesSection active={a.searches} recent={a.recent_searches} />
          <Section title="Downloading" count={a.downloads.length}>
            {a.downloads.length === 0 ? (
              <div className="muted small">Nothing downloading.</div>
            ) : (
              <div className="queue-list">
                {a.downloads.map((i) => (
                  <DownloadCard key={i.id} i={i} onRemove={() => setRemoving(i)} />
                ))}
              </div>
            )}
          </Section>
          <SeedingSection items={a.seeding} now={q.dataUpdatedAt / 1000} />
          {removing && (
            <ConfirmDialog
              title="Remove from queue?"
              message={
                <>
                  Remove <strong>{removing.title}</strong> from the torrent client.
                </>
              }
              confirmLabel="Remove"
              options={[
                { key: "blocklist", label: "Blocklist this release", hint: "Never grab it again and search for another one", default: removing.status === "failed" },
                { key: "files", label: "Delete downloaded files", default: true },
              ]}
              loading={remove.isPending}
              onConfirm={(o) => remove.mutate({ id: removing.id, blocklist: o.blocklist ?? false, files: o.files ?? false })}
              onClose={() => setRemoving(null)}
            />
          )}
        </div>
      )}
    </QueryView>
  );
}

const eventTone: Record<HistoryEvent, Tone> = {
  grabbed: "info",
  imported: "good",
  download_failed: "bad",
  deleted: "neutral",
  requested: "accent",
  approved: "good",
  declined: "warn",
  found: "accent",
  missing: "bad",
  renamed: "neutral",
  moved: "neutral",
  seeded: "neutral",
};
const EVENTS = Object.keys(eventTone) as HistoryEvent[];

function HistoryTab() {
  const [page, setPage] = useState(1);
  const [event, setEvent] = useState<HistoryEvent | "">("");
  const q = useQuery({
    queryKey: ["history", page, event],
    queryFn: () => api.history(page, 50, event || undefined),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <div className="toolbar">
        <select
          value={event}
          onChange={(e) => {
            setEvent(e.target.value as HistoryEvent | "");
            setPage(1);
          }}
          aria-label="Event filter"
        >
          <option value="">All events</option>
          {EVENTS.map((e) => (
            <option key={e} value={e}>
              {e.replace("_", " ")}
            </option>
          ))}
        </select>
      </div>
      <QueryView query={q}>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState icon="📜" title="No history yet" />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Title</th>
                      <th className="hide-sm">Details</th>
                      <th className="num">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((h) => {
                      const href = mediaLink(h);
                      return (
                        <tr key={h.id}>
                          <td>
                            <Badge tone={eventTone[h.event]}>{h.event.replace("_", " ")}</Badge>
                          </td>
                          <td>{href ? <Link to={href} className="strong-link">{h.title}</Link> : h.title}</td>
                          <td className="hide-sm muted small break">{h.message}</td>
                          <td className="num nowrap" title={formatDateTime(h.created_at)}>
                            {formatRelative(h.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination page={data.page} pageSize={data.page_size} total={data.total} onChange={setPage} />
            </>
          )
        }
      </QueryView>
    </>
  );
}

function BlocklistTab() {
  const q = useQuery({ queryKey: ["blocklist"], queryFn: api.blocklist.list });
  const remove = useApiMutation((id: number) => api.blocklist.remove(id), { invalidate: [["blocklist"]], success: "Removed from blocklist" });
  return (
    <QueryView query={q}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState icon="🚫" title="Blocklist is empty" hint="Releases you remove with “blocklist” end up here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Release</th>
                  <th className="hide-sm">Indexer</th>
                  <th className="num">Added</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id}>
                    <td className="break">{b.title}</td>
                    <td className="hide-sm">{b.indexer}</td>
                    <td className="num nowrap">{formatRelative(b.created_at)}</td>
                    <td className="col-actions">
                      <button className="icon-btn" title="Remove from blocklist" onClick={() => remove.mutate(b.id)}>
                        {Icons.trash}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    </QueryView>
  );
}

export default function Activity() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab | null) ?? "queue";
  return (
    <div className="page">
      <PageHeader title="Activity" />
      <Tabs<Tab>
        tabs={[
          { key: "queue", label: "Queue" },
          { key: "history", label: "History" },
          { key: "blocklist", label: "Blocklist" },
        ]}
        active={tab}
        onChange={(t) => setParams(t === "queue" ? {} : { tab: t }, { replace: true })}
      />
      {tab === "queue" ? <QueueTab /> : tab === "history" ? <HistoryTab /> : <BlocklistTab />}
    </div>
  );
}

// web/blofish/pages/Torrents.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Torrents page: everything in the torrent client, with add and delete.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { TorrentInfo } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { TorrentStateBadge } from "../components/status";
import { Button, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Progress, QueryView, SearchInput, Segmented } from "@libfish/web/components/ui";
import { formatBytes, formatEta, formatPercent, formatSpeed } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

type Filter = "all" | "active" | "downloading" | "seeding" | "paused" | "error";

function AddTorrentDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = useState("");
  const [category, setCategory] = useState("");
  const add = useApiMutation(
    () => {
      const v = link.trim();
      return api.torrents.add({ ...(v.startsWith("magnet:") ? { magnet: v } : { url: v }), ...(category.trim() ? { category: category.trim() } : {}) });
    },
    { invalidate: [["torrents"]], success: (t) => `Added ${t.name || "torrent"}`, onSuccess: onClose },
  );
  return (
    <Modal
      title="Add torrent"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!link.trim()} loading={add.isPending} onClick={() => add.mutate()}>
            Add
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Magnet link or .torrent URL" wide>
          <textarea rows={4} value={link} onChange={(e) => setLink(e.target.value)} placeholder="magnet:?xt=urn:btih:… or https://…/file.torrent" autoFocus />
        </Field>
        <Field label="Category" hint="Optional. Playfish uses “movies”, “tv” and “manual”.">
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="manual" />
        </Field>
      </div>
    </Modal>
  );
}

function TorrentRow({ t, onDelete }: { t: TorrentInfo; onDelete: () => void }) {
  const paused = t.state === "paused";
  const toggle = useApiMutation(() => (paused ? api.torrents.resume(t.info_hash) : api.torrents.pause(t.info_hash)), {
    invalidate: [["torrents"]],
    success: paused ? `Resumed ${t.name}` : `Paused ${t.name}`,
  });
  return (
    <tr className={paused ? "dim" : undefined}>
      <td className="torrent-name stack-full">
        <div title={t.name}>{t.name || <span className="muted">{t.info_hash}</span>}</div>
        {t.error ? <div className="text-bad small">{t.error}</div> : <div className="muted small hide-sm">{t.save_path}</div>}
      </td>
      <td>
        <TorrentStateBadge state={t.state} />
      </td>
      <td className="progress-cell stack-full">
        <Progress value={t.progress} tone={t.state === "error" ? "bad" : t.progress >= 1 ? "good" : "info"} />
        <span className="small">{formatPercent(t.progress)}</span>
      </td>
      <td className="num nowrap">{formatBytes(t.total_size)}</td>
      <td className="num nowrap">
        <span className="muted">↓</span> {formatSpeed(t.download_rate)}
      </td>
      <td className="num nowrap hide-sm">
        <span className="muted">↑</span> {formatSpeed(t.upload_rate)}
      </td>
      <td className="num nowrap hide-sm">{t.progress < 1 && t.state === "downloading" ? formatEta(t.eta) : "—"}</td>
      <td className="num nowrap hide-sm" title={`${t.uploaded.toLocaleString()} bytes`}>{formatBytes(t.uploaded)}</td>
      <td className="num nowrap hide-sm hide-md">{t.ratio.toFixed(2)}</td>
      <td className="num nowrap hide-sm">
        {t.seeds} / {t.peers}
      </td>
      <td className="hide-sm hide-md">{t.category ? <span className="chip">{t.category}</span> : <span className="muted">—</span>}</td>
      <td className="col-actions nowrap">
        <button className="icon-btn" title={paused ? "Resume" : "Pause"} disabled={toggle.isPending} onClick={() => toggle.mutate()}>
          {paused ? Icons.play : Icons.pause}
        </button>
        <button className="icon-btn" title="Delete" onClick={onDelete}>
          {Icons.trash}
        </button>
      </td>
    </tr>
  );
}

export default function Torrents() {
  const q = useQuery({ queryKey: ["torrents"], queryFn: api.torrents.list, refetchInterval: 2000 });
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<TorrentInfo | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const remove = useApiMutation((v: { hash: string; files: boolean }) => api.torrents.remove(v.hash, v.files), {
    invalidate: [["torrents"]],
    success: "Torrent deleted",
    onSuccess: () => setDeleting(null),
  });

  const totals = q.data?.reduce((a, t) => ({ down: a.down + t.download_rate, up: a.up + t.upload_rate }), { down: 0, up: 0 });

  const matches = (t: TorrentInfo) => {
    const s = search.trim().toLowerCase();
    if (s && !t.name.toLowerCase().includes(s) && !(t.category ?? "").toLowerCase().includes(s)) return false;
    switch (filter) {
      case "active":
        return t.download_rate > 0 || t.upload_rate > 0;
      case "downloading":
        return t.state === "downloading" || t.state === "metadata" || t.state === "checking";
      case "seeding":
        return t.state === "seeding" || t.state === "completed";
      case "paused":
        return t.state === "paused";
      case "error":
        return t.state === "error";
      default:
        return true;
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Torrents"
        subtitle={
          totals && (
            <span className="speed-summary">
              <span className="text-info">↓ {formatSpeed(totals.down)}</span>
              <span className="text-good">↑ {formatSpeed(totals.up)}</span>
              <span>{q.data?.length} torrents</span>
            </span>
          )
        }
        actions={
          <Button variant="primary" icon={Icons.plus} onClick={() => setAdding(true)}>
            Add torrent
          </Button>
        }
      />
      <div className="toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder="Filter by name or category…" />
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { key: "all", label: "All" },
            { key: "active", label: "Active" },
            { key: "downloading", label: "Downloading" },
            { key: "seeding", label: "Seeding" },
            { key: "paused", label: "Paused" },
            { key: "error", label: "Errored" },
          ]}
        />
      </div>
      <QueryView query={q} loadingLabel="Talking to the torrent daemon…">
        {(all) => {
          const list = all.filter(matches).sort((a, b) => b.added_at - a.added_at);
          if (!all.length) return <EmptyState icon="🧲" title="No torrents" hint="Add a magnet link, or let Playfish grab something." />;
          if (!list.length) return <EmptyState title="Nothing matches" />;
          return (
            <div className="table-wrap">
              <table className="table torrents stack">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>State</th>
                    <th>Progress</th>
                    <th className="num">Size</th>
                    <th className="num">Down</th>
                    <th className="num hide-sm">Up</th>
                    <th className="num hide-sm">ETA</th>
                    <th className="num hide-sm" title="Uploaded in total, across restarts">Uploaded</th>
                    <th className="num hide-sm hide-md">Ratio</th>
                    <th className="num hide-sm" title="Seeds / peers">Peers</th>
                    <th className="hide-sm hide-md">Category</th>
                    <th className="col-actions" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <TorrentRow key={t.info_hash} t={t} onDelete={() => setDeleting(t)} />
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </QueryView>
      {adding && <AddTorrentDialog onClose={() => setAdding(false)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete torrent?"
          message={
            <>
              Remove <strong>{deleting.name}</strong> from the torrent client.
            </>
          }
          options={[{ key: "files", label: "Also delete downloaded files", hint: deleting.content_path }]}
          loading={remove.isPending}
          onConfirm={(o) => remove.mutate({ hash: deleting.info_hash, files: o.files ?? false })}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

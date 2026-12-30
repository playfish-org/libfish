// web/blofish/components/DuplicatesDialog.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Dialog listing duplicate copies of titles found in a library, for review.

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Duplicate, Library, MediaType } from "@libfish/web/api/types";
import { errorMessage, formatBytes } from "@libfish/web/lib/format";
import { useToast } from "../lib/toast";
import { Icons } from "@libfish/web/components/icons";
import { Badge, Button, Modal } from "@libfish/web/components/ui";

/** The duplicate copies of one media type (in one library's root folders, when given), as the
 *  last library scan found them. */
export function useDuplicates(mediaType: MediaType, library?: Library) {
  const q = useQuery({ queryKey: ["library", "duplicates"], queryFn: api.library.duplicates, staleTime: 60_000 });
  const inLibrary = (d: Duplicate) => !library || library.root_folders.some((r) => d.path.startsWith(`${r.path}/`));
  return { ...q, data: q.data?.filter((d) => d.media_type === mediaType && inLibrary(d)) };
}

/** One title: the copy the library uses and the extra copies the scan found. */
interface Group {
  key: string;
  title: string;
  movie: boolean;
  kept: Duplicate["kept"];
  extras: Duplicate[];
  /** Why this title deserves a look before deleting anything. */
  note: { text: string; tone: "good" | "warn" } | null;
}

const resolution = (q: string | null) => Number(/(\d{3,4})p/i.exec(q ?? "")?.[1] ?? 0);

function groupsOf(list: Duplicate[]): Group[] {
  const map = new Map<string, Group>();
  for (const d of list) {
    const key = `${d.media_type}:${d.kept.id}`;
    let g = map.get(key);
    if (!g) {
      g = { key, title: d.kept.title, movie: d.media_type === "movie", kept: d.kept, extras: [], note: null };
      map.set(key, g);
    }
    g.extras.push(d);
  }
  for (const g of map.values()) {
    const keptRes = resolution(g.kept.quality);
    // The sharper copy being the smaller file usually means a heavily compressed encode.
    const odd = g.extras.find((e) => {
      const r = resolution(e.quality);
      if (!r || !keptRes || r === keptRes || g.kept.size == null) return false;
      return r > keptRes ? e.size < g.kept.size : g.kept.size < e.size;
    });
    if (g.extras.every((e) => e.identical)) g.note = { text: g.extras.length > 1 ? "Identical files" : "The same file twice", tone: "good" };
    else if (g.extras.some((e) => e.better)) g.note = { text: `${g.extras.length > 1 ? "An extra" : "Extra"} copy is higher quality`, tone: "good" };
    else if (odd) {
      const sharper = Math.max(resolution(odd.quality), keptRes);
      g.note = { text: `Check: the ${sharper}p copy is the smaller file`, tone: "warn" };
    }
  }
  return [...map.values()];
}

const LIB = "library";
/** Copies start as Keep when they might be the one worth keeping; otherwise extras start as Delete
 *  (identical ones always: there's nothing to choose between). */
const defaultKeep = (g: Group, id: string) => {
  const extra = g.extras.find((e) => e.path === id);
  return id === LIB || (!extra?.identical && g.note !== null && (g.note.tone === "warn" || !!extra?.better));
};

/**
 * Duplicate copies per title, as cards that switch between Keep and Delete. At least one copy of
 * each title always stays. Deleting a movie's library copy swaps the kept extra copy in (the
 * largest one when several are kept); series always keep their library copy.
 */
export default function DuplicatesDialog({ mediaType, library, onClose }: { mediaType: MediaType; library?: Library; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const dups = useDuplicates(mediaType, library);
  const groups = groupsOf(dups.data ?? []);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [shaking, setShaking] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);

  const markKey = (g: Group, id: string) => `${g.key}|${id}`;
  const keeps = (g: Group, id: string) => marks[markKey(g, id)] ?? defaultKeep(g, id);
  const ids = (g: Group) => [LIB, ...g.extras.map((e) => e.path)];

  const shakeTimer = useRef<number | undefined>(undefined);
  // The ignored click shakes the card and says why for a moment.
  const refuse = (key: string) => {
    setShaking(null);
    window.clearTimeout(shakeTimer.current);
    requestAnimationFrame(() => setShaking(key));
    shakeTimer.current = window.setTimeout(() => setShaking(null), 2200);
  };
  const toggle = (g: Group, id: string) => {
    const key = markKey(g, id);
    if (keeps(g, id)) {
      if (id === LIB && !g.movie) return refuse(key);
      if (ids(g).filter((x) => keeps(g, x)).length === 1) return refuse(key);
    }
    setMarks((m) => ({ ...m, [key]: !keeps(g, id) }));
  };
  const setAll = (pick: (g: Group) => string[]) =>
    setMarks(Object.fromEntries(groups.flatMap((g) => {
      const keep = pick(g);
      return ids(g).map((id) => [markKey(g, id), keep.includes(id)]);
    })));
  const keepBest = () =>
    setAll((g) => {
      const better = g.extras.filter((e) => e.better).sort((a, b) => b.size - a.size);
      if (!better.length) return [LIB];
      // Series can't swap their library copy, so they keep it alongside the better one.
      return g.movie ? [better[0].path] : [LIB, better[0].path];
    });

  // The plan: extra copies to delete, and movies whose library copy is replaced by a kept extra.
  const deletes = groups.flatMap((g) => g.extras.filter((e) => !keeps(g, e.path)));
  const swaps = groups
    .filter((g) => g.movie && !keeps(g, LIB))
    .map((g) => ({ g, extra: g.extras.filter((e) => keeps(g, e.path)).sort((a, b) => b.size - a.size)[0] }));
  // (Identical copies stay where they are: the other one just goes.)
  const moved = swaps.filter((s) => !s.extra.identical);
  const files = deletes.length + swaps.length;
  const bytes = deletes.reduce((n, d) => n + d.size, 0) + swaps.reduce((n, s) => n + (s.g.kept.size ?? 0), 0);
  const unknownSize = swaps.some((s) => s.g.kept.size == null);
  const keepingBoth = groups.filter((g) => ids(g).every((id) => keeps(g, id))).length;
  const sizeText = `${formatBytes(bytes)}${unknownSize ? "+" : ""}`;

  const apply = async () => {
    setRunning(true);
    let ok = 0;
    let freed = 0;
    let failed = 0;
    try {
      // Deletes first: a swap changes the list the server checks paths against.
      if (deletes.length) {
        const r = await api.library.deleteDuplicates(deletes.map((d) => d.path));
        ok += r.deleted;
        freed += r.freed;
        failed += r.failed.length;
        for (const f of r.failed) toast.error(`${f.path}: ${f.error}`);
      }
      for (const s of swaps) {
        try {
          await api.library.keepDuplicate(s.extra.path);
          ok += 1;
          freed += s.g.kept.size ?? 0;
        } catch (e) {
          failed += 1;
          toast.error(`${s.g.title}: ${errorMessage(e)}`);
        }
      }
    } catch (e) {
      failed += 1;
      toast.error(errorMessage(e));
    } finally {
      setRunning(false);
      for (const key of [["library"], ["movies"], ["series"], ["history"]]) void qc.invalidateQueries({ queryKey: key });
    }
    if (ok) toast.success(`Deleted ${ok} ${ok === 1 ? "file" : "files"}, freed ${formatBytes(freed)}`);
    setConfirming(false);
    if (!failed) onClose();
  };

  return (
    <Modal
      wide
      title={`Duplicate ${mediaType === "movie" ? "movies" : "series"}`}
      onClose={onClose}
      footer={
        <>
          <span className="dup-summary muted small">
            {files ? `Deleting ${files} ${files === 1 ? "file" : "files"}, freeing ${sizeText}` : "Nothing will be deleted"}
          </span>
          <Button variant="ghost" onClick={confirming ? () => setConfirming(false) : onClose}>
            {confirming ? "Back" : "Cancel"}
          </Button>
          {confirming ? (
            <Button variant="danger" icon={Icons.trash} loading={running} onClick={() => void apply()}>
              Delete permanently
            </Button>
          ) : (
            <Button variant="danger" icon={Icons.trash} disabled={!files} onClick={() => setConfirming(true)}>
              Delete {files} {files === 1 ? "file" : "files"} ({sizeText})
            </Button>
          )}
        </>
      }
    >
      {confirming ? (
        <div className="dup-confirm-text">
          <p>
            {files} {files === 1 ? "file" : "files"} ({sizeText}) will be deleted from disk. This can't be undone.
          </p>
          {moved.length > 0 && (
            <p className="muted small">
              {moved.length === 1 ? "One movie switches" : `${moved.length} movies switch`} to the extra copy: it moves into the movie's folder
              and the copy the library had is deleted ({moved.map((s) => s.g.title).join(", ")}).
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="muted small">
            Click a copy to switch it between Keep and Delete. Copies marked Delete are removed from disk; at least one copy of each title is
            always kept.{!groups.every((g) => g.movie) && " Series always keep the copy in the library."}
          </p>
          {dups.isLoading && <p className="muted">Loading…</p>}
          {dups.data && !groups.length && <p>No duplicates. (The list comes from the last library scan.)</p>}
          {groups.length > 0 && (
            <div className="dup-bar">
              <Button size="sm" onClick={keepBest} title="Keep only the highest quality copy of each title">
                Keep best quality for all
              </Button>
              <Button size="sm" onClick={() => setAll(() => [LIB])} title="Keep the copy each title has in the library, delete the extras">
                Keep library copy for all
              </Button>
              <span className="muted small dup-count">
                {keepingBoth} {keepingBoth === 1 ? "title" : "titles"} keeping {groups.some((g) => g.extras.length > 1) ? "every copy" : "both"}
              </span>
            </div>
          )}
          <div className="dup-list">
            {groups.map((g) => (
              <div key={g.key} className="dup-group">
                <div className="dup-group-title">
                  <div className="dup-title-text">{g.title}</div>
                  {g.note && <div className={`small dup-note dup-note-${g.note.tone}`}>{g.note.text}</div>}
                </div>
                <div className="dup-cards">
                  <CopyCard
                    label="In library"
                    keep={keeps(g, LIB)}
                    shake={shaking === markKey(g, LIB)}
                    onClick={() => toggle(g, LIB)}
                    refuseHint={!g.movie ? "Series always keep the copy in the library" : "At least one copy is always kept"}
                    quality={g.kept.quality}
                    size={g.kept.size}
                    name={g.kept.file_name ?? g.kept.path.slice(g.kept.path.lastIndexOf("/") + 1)}
                    path={g.kept.file_path ?? g.kept.path}
                  />
                  {g.extras.map((e) => (
                    <CopyCard
                      key={e.path}
                      label={e.identical ? "Identical copy" : "Extra copy"}
                      keep={keeps(g, e.path)}
                      shake={shaking === markKey(g, e.path)}
                      onClick={() => toggle(g, e.path)}
                      refuseHint="At least one copy is always kept"
                      quality={e.quality}
                      size={e.size}
                      name={e.name + (e.is_dir ? "/" : "")}
                      path={e.path}
                      extra={e.is_dir && e.videos !== 1 ? `${e.videos} videos` : undefined}
                      better={e.better}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

function CopyCard({
  label,
  keep,
  shake,
  onClick,
  refuseHint,
  quality,
  size,
  name,
  path,
  extra,
  better,
}: {
  label: string;
  keep: boolean;
  shake: boolean;
  onClick: () => void;
  refuseHint: string;
  quality: string | null;
  size: number | null;
  name: string;
  path: string;
  extra?: string;
  better?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={keep}
      className={`dup-card ${keep ? "keep" : "delete"}${shake ? " shake" : ""}`}
      onClick={onClick}
      title={shake ? refuseHint : path}
    >
      <span className="dup-card-head">
        <span className="dup-check" aria-hidden>
          {keep && Icons.check}
        </span>
        <span className="dup-card-label">{label}</span>
        <span className={`dup-state ${keep ? "keep" : "delete"}`}>{keep ? "Keep" : "Delete"}</span>
      </span>
      <span className="dup-copy-facts">
        <Badge tone={better ? "good" : "neutral"}>{quality ?? "Unknown"}</Badge>
        <span className="dup-size">{size != null ? formatBytes(size) : "size unknown"}</span>
        {extra && <span className="muted small">{extra}</span>}
      </span>
      <span className="dup-copy-name">{name}</span>
      {shake && <span className="dup-refused small">{refuseHint}</span>}
    </button>
  );
}

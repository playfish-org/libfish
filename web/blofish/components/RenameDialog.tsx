// web/blofish/components/RenameDialog.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Dialog that previews and applies file and folder renames to the naming formats.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { LibraryKind, RenameOutcome, RenamePlan } from "@libfish/web/api/types";
import { useApiMutation } from "../lib/mutation";
import { useToast } from "../lib/toast";
import { Icons } from "@libfish/web/components/icons";
import { Button, Checkbox, Modal } from "@libfish/web/components/ui";

const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);
/** What one item of the list is, and many. */
const NOUNS: Partial<Record<LibraryKind, [string, string]>> = { movie: ["movie", "movies"], tv: ["series", "series"], music: ["artist", "artists"], audiobook: ["author", "authors"] };
/** Whether renaming it changes anything (deleting extra copies counts). */
const changes = (p: RenamePlan) => p.path !== p.new_path || p.files.length > 0 || (p.removals?.length ?? 0) > 0;
/** `p` relative to `dir` when inside it ("Season 01/Show - S01E01.mkv"), else its file name. */
const within = (p: string, dir: string) => (p.startsWith(dir + "/") ? p.slice(dir.length + 1) : base(p));

/**
 * Preview, then rename files and folders to the naming formats (Settings → Media management).
 * With `id`: one movie or series. Without: every one in the library whose names would change.
 */
export default function RenameDialog({ mediaType, id, onClose }: { mediaType: LibraryKind; id?: number; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [noun, nouns] = NOUNS[mediaType] ?? NOUNS.tv!;
  const kindApi = mediaType === "movie" ? api.movies : mediaType === "music" ? api.artists : mediaType === "audiobook" ? api.authors : api.series;
  const one = (i: number) => kindApi.renamePreview(i);
  const renameOne = (i: number) => kindApi.rename(i);
  const preview = useQuery({
    queryKey: ["rename", mediaType, id ?? "all"],
    queryFn: async (): Promise<RenamePlan[]> =>
      id === undefined ? api.library.renamePreview(mediaType) : [await one(id)],
    gcTime: 0,
  });
  const plans = preview.data ?? [];
  const changing = plans.filter(changes);
  // Unticked items are left alone; all are ticked to begin with.
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const chosen = changing.filter((p) => !skipped.has(p.id));

  const run = useApiMutation(
    (): Promise<RenameOutcome> =>
      id !== undefined ? renameOne(id) : api.library.rename(mediaType, chosen.map((p) => p.id)),
    {
      onSuccess: (r) => {
        for (const key of [["movies"], ["series"], ["artists"], ["albums"], ["authors"], ["author"], ["books"], ["audiobooks"], ["wanted"], ["history"], ["rename"]])
          void qc.invalidateQueries({ queryKey: key });
        if (r.renamed) toast.success(`Renamed ${r.renamed} ${r.renamed === 1 ? noun : nouns}`);
        for (const f of r.failed) toast.error(`${f.title}: ${f.error}`);
        if (!r.failed.length) onClose();
      },
    },
  );

  const toggle = (pid: number, on: boolean) =>
    setSkipped((s) => {
      const n = new Set(s);
      if (on) n.delete(pid);
      else n.add(pid);
      return n;
    });

  const library = id === undefined;
  return (
    <Modal
      wide
      title={library ? `Rename ${nouns}` : `Rename ${plans[0]?.title ?? noun}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={Icons.edit} disabled={!chosen.length} loading={run.isPending} onClick={() => run.mutate()}>
            {library ? `Rename ${chosen.length}` : "Rename"}
          </Button>
        </>
      }
    >
      {mediaType === "audiobook" ? (
        <p className="muted small">
          Each book's folder moves into its author's folder, named to the formats in Settings → Media management from the book's details (Audible's, for
          books found there), with its cover and anything else in it. A book that is one file gets the book file format. Extra copies of a book are deleted.
          Nothing is overwritten.
        </p>
      ) : (
        <p className="muted small">
          Folders and files are renamed to the formats in Settings → Media management, with subtitles and .nfo files that share a video's name.
          Nothing is overwritten.
        </p>
      )}
      {preview.isLoading && <p className="muted">Checking the library…</p>}
      {preview.error && <p className="form-error">{String(preview.error)}</p>}
      {preview.data && !changing.length && !plans.some((p) => p.problems.length) && (
        <p>Everything already matches the naming formats.</p>
      )}
      {library && changing.length > 1 && (
        <div className="rename-bar">
          <Checkbox
            label={`All ${changing.length}`}
            checked={skipped.size === 0}
            onChange={(v) => setSkipped(v ? new Set() : new Set(changing.map((p) => p.id)))}
          />
        </div>
      )}
      <ul className="rename-list">
        {plans.map((p) => {
          const changing = changes(p);
          return (
            <li key={p.id} className={changing && skipped.has(p.id) ? "skipped" : undefined}>
              {library && changing ? (
                <Checkbox label={<strong>{p.title}</strong>} checked={!skipped.has(p.id)} onChange={(v) => toggle(p.id, v)} />
              ) : (
                library && <strong>{p.title}</strong>
              )}
              <div className="rename-changes">
                {p.path !== p.new_path && (
                  <div className="rename-change">
                    <span className="rename-kind">Folder</span>
                    <span className="rename-from">{base(p.path)}</span>
                    <span className="rename-arrow">→</span>
                    <span className="rename-to">{base(p.new_path)}</span>
                  </div>
                )}
                {p.removals?.map((r) => (
                  <div key={r.path} className="rename-change rename-removal">
                    <span className="rename-kind">Delete</span>
                    <span className="rename-from">{base(r.path)}</span>
                    <span className="rename-why">{r.why}</span>
                  </div>
                ))}
                {p.files.map((f) => (
                  <div key={f.from} className="rename-change">
                    <span className="rename-kind">{f.folder ? "Folder" : "File"}</span>
                    <span className="rename-from">{within(f.from, p.path)}</span>
                    <span className="rename-arrow">→</span>
                    <span className="rename-to">{within(f.to, p.new_path)}</span>
                  </div>
                ))}
                {p.problems.map((x) => (
                  <div key={x} className="rename-problem">
                    {x}
                  </div>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

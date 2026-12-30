// web/blofish/components/RequestDialog.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Dialog for requesting a movie, series or music title, with seasons, profile and folder.

import { useState } from "react";
import { api } from "../api/client";
import type { DiscoverDetail } from "@libfish/web/api/types";
import { formatDate } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { Badge, Button, Checkbox, Modal } from "@libfish/web/components/ui";

/** A season that is neither in the library nor already requested. */
export const requestable = (s: DiscoverDetail["seasons"][number]) => !s.available && !s.requested;

export function SeasonPicker({ detail, onClose }: { detail: DiscoverDetail; onClose: () => void }) {
  const regular = detail.seasons.filter((s) => s.season > 0);
  const open = regular.filter(requestable);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(open.map((s) => s.season)));
  const allOpen = open.length > 0 && open.every((s) => picked.has(s.season));
  // "All seasons" (which also takes future seasons) only when nothing was left out.
  const allRegular = open.length === regular.length && allOpen && !picked.has(0);
  const request = useRequest(detail, onClose);

  const toggle = (n: number, v: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      if (v) next.add(n);
      else next.delete(n);
      return next;
    });

  return (
    <Modal
      title={`Request ${detail.title}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={picked.size === 0}
            loading={request.isPending}
            onClick={() => request.mutate(allRegular ? undefined : [...picked].sort((a, b) => a - b))}
          >
            Request {picked.size} season{picked.size === 1 ? "" : "s"}
          </Button>
        </>
      }
    >
      <Checkbox
        label={<strong>{open.length === regular.length ? "All seasons" : "All missing seasons"}</strong>}
        hint={open.length === regular.length ? "Includes future seasons when every regular season is selected" : "Seasons you already have or have requested are left out"}
        checked={allOpen}
        onChange={(v) => setPicked(new Set(v ? open.map((s) => s.season) : []))}
      />
      <div className="season-pick-list">
        {detail.seasons.map((s) => {
          const done = s.available ? "in library" : s.requested ? "requested" : null;
          return (
            <Checkbox
              key={s.season}
              checked={!done && picked.has(s.season)}
              disabled={!!done}
              onChange={(v) => toggle(s.season, v)}
              label={
                <>
                  {s.name || (s.season === 0 ? "Specials" : `Season ${s.season}`)}{" "}
                  {done && <Badge tone={s.available ? "good" : "info"}>{done}</Badge>}
                </>
              }
              hint={`${s.episode_count} episodes${s.air_date ? ` · ${formatDate(s.air_date)}` : ""}`}
            />
          );
        })}
      </div>
    </Modal>
  );
}

export function useRequest(detail: Pick<DiscoverDetail, "media_type" | "tmdb_id">, onDone?: () => void) {
  return useApiMutation(
    (seasons: number[] | undefined) =>
      api.requests.create({ media_type: detail.media_type, tmdb_id: detail.tmdb_id, ...(seasons ? { seasons } : {}) }),
    {
      invalidate: [["discover"], ["requests"]],
      success: (r) => (r.status === "pending" ? `Requested ${r.title}. Waiting for approval.` : `Requested ${r.title}`),
      onSuccess: () => onDone?.(),
    },
  );
}


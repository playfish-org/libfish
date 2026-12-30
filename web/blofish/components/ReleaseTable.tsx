// web/blofish/components/ReleaseTable.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Table of search results with a grab button for each release.

import { useMemo, useState } from "react";
import type { Release } from "@libfish/web/api/types";
import { formatBytes, formatRelative } from "@libfish/web/lib/format";
import { Icons } from "@libfish/web/components/icons";
import { QualityTag } from "./status";
import { Button, EmptyState } from "@libfish/web/components/ui";

type SortKey = "default" | "seeders" | "size" | "age";

export default function ReleaseTable({
  releases,
  onGrab,
  grabbing,
  grabbed,
  showDecision = true,
}: {
  releases: Release[];
  onGrab: (r: Release) => void;
  grabbing?: string | null;
  grabbed?: Set<string>;
  showDecision?: boolean;
}) {
  const [sort, setSort] = useState<SortKey>("default");
  const [desc, setDesc] = useState(true);

  const sorted = useMemo(() => {
    if (sort === "default") return releases;
    const val = (r: Release) =>
      sort === "seeders" ? r.seeders : sort === "size" ? r.size : r.published ? new Date(r.published).getTime() : 0;
    return [...releases].sort((a, b) => (desc ? val(b) - val(a) : val(a) - val(b)));
  }, [releases, sort, desc]);

  if (!releases.length) return <EmptyState icon="🔍" title="No releases found" hint="The indexers came back empty-handed." />;

  const th = (key: SortKey, label: string, className?: string) => (
    <th className={`sortable ${className ?? ""}`}>
      <button
        onClick={() => {
          if (sort === key) setDesc((d) => !d);
          else {
            setSort(key);
            setDesc(true);
          }
        }}
      >
        {label}
        {sort === key ? (desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <div className="table-wrap">
      <table className="table releases stack">
        <thead>
          <tr>
            {showDecision && <th className="col-icon" aria-label="Decision" />}
            <th>Release</th>
            <th>Indexer</th>
            <th>Quality</th>
            {th("size", "Size", "num")}
            {th("age", "Age", "num hide-sm")}
            {th("seeders", "Peers", "num")}
            <th className="col-actions" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const rejected = showDecision && r.approved === false;
            const isGrabbed = grabbed?.has(r.guid);
            return (
              <tr key={`${r.indexer_id}-${r.guid}`} className={rejected ? "row-rejected" : undefined}>
                {showDecision && (
                  <td className="col-icon">
                    {r.approved === undefined ? null : r.approved ? (
                      <span className="decision ok" title="Approved">
                        ✓
                      </span>
                    ) : (
                      <span className="decision no" title={(r.rejections ?? []).join("\n")}>
                        ✕
                      </span>
                    )}
                  </td>
                )}
                <td className="release-title stack-grow">
                  {r.info_url ? (
                    <a href={r.info_url} target="_blank" rel="noreferrer">
                      {r.title}
                    </a>
                  ) : (
                    r.title
                  )}
                  {(r.season !== null || r.full_season) && (
                    <span className="muted small">
                      {" "}
                      {r.full_season ? `· Season ${r.season ?? "?"} pack` : r.episodes.length ? `· S${r.season} E${r.episodes.join(", E")}` : ""}
                    </span>
                  )}
                  {rejected && r.rejections && r.rejections.length > 0 && (
                    <ul className="rejections">
                      {r.rejections.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="nowrap">{r.indexer}</td>
                <td>
                  <QualityTag quality={r.quality} />
                </td>
                <td className="num nowrap">{formatBytes(r.size)}</td>
                <td className="num nowrap hide-sm">{r.published ? formatRelative(r.published).replace(" ago", "") : "—"}</td>
                <td className="num nowrap" title="Seeders / leechers">
                  <span className={r.seeders === 0 ? "text-bad" : r.seeders < 5 ? "text-warn" : "text-good"}>{r.seeders}</span>
                  <span className="muted"> / {r.leechers}</span>
                </td>
                <td className="col-actions">
                  <Button
                    size="sm"
                    variant={isGrabbed ? "ghost" : rejected ? "subtle" : "primary"}
                    icon={isGrabbed ? "✓" : Icons.download}
                    loading={grabbing === r.guid}
                    disabled={isGrabbed}
                    title={rejected ? "Rejected — grab anyway" : "Grab"}
                    onClick={() => onGrab(r)}
                  >
                    {isGrabbed ? "Grabbed" : "Grab"}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Shared state for a release table's grab button. */
export function useGrabState() {
  const [grabbing, setGrabbing] = useState<string | null>(null);
  const [grabbed, setGrabbed] = useState<Set<string>>(() => new Set());
  return {
    grabbing,
    grabbed,
    start: (guid: string) => setGrabbing(guid),
    done: (guid: string, ok: boolean) => {
      setGrabbing(null);
      if (ok) setGrabbed((s) => new Set(s).add(guid));
    },
  };
}

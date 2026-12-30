// web/blofish/components/status.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Availability states of a title (available, requested, in library) and their poster icons.

import type { AlbumStatus, DiscoverItem, DownloadStatus, Episode, MovieStatus, Quality, RequestStatus, TorrentInfo } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { Badge, type Tone } from "@libfish/web/components/ui";

const movieTone: Record<MovieStatus, Tone> = { missing: "bad", downloading: "info", downloaded: "good" };

export function MediaStatusBadge({ status, monitored = true }: { status: MovieStatus | Episode["status"]; monitored?: boolean }) {
  if (status === "unaired") return <Badge tone="neutral">unaired</Badge>;
  const tone = status === "missing" && !monitored ? "neutral" : movieTone[status];
  return <Badge tone={tone}>{status}</Badge>;
}

const albumTone: Record<AlbumStatus, Tone> = { downloaded: "good", partial: "warn", downloading: "info", missing: "bad", unreleased: "neutral" };

export function AlbumStatusBadge({ status, monitored = true }: { status: AlbumStatus; monitored?: boolean }) {
  const tone = (status === "missing" || status === "partial") && !monitored ? "neutral" : albumTone[status];
  return <Badge tone={tone}>{status === "downloaded" ? "complete" : status}</Badge>;
}

const reqTone: Record<RequestStatus, Tone> = { pending: "warn", approved: "info", declined: "bad", available: "good" };
export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return <Badge tone={reqTone[status]}>{status === "approved" ? "requested" : status}</Badge>;
}

/** The Seerr-style state of a title: available / requested / pending / in library. */
export function discoverState(item: DiscoverItem): { label: string; tone: Tone } | null {
  if (item.available) return { label: "Available", tone: "good" };
  if (item.request?.status === "pending") return { label: "Pending", tone: "warn" };
  if (item.request?.status === "approved") return { label: "Requested", tone: "info" };
  if (item.monitored) return { label: "Wanted", tone: "accent" };
  if (item.request?.status === "declined") return { label: "Declined", tone: "bad" };
  return null;
}

type CardState = "available" | "pending" | "requested" | "declined";

/** What the round icon in a poster's corner shows (Seerr style); null shows nothing. */
export function cardState(item: DiscoverItem): { kind: CardState; label: string } | null {
  if (item.available) return { kind: "available", label: item.media_type === "movie" ? "Available: in your library" : "Available: episodes in your library" };
  if (item.request?.status === "pending") return { kind: "pending", label: "Requested: waiting for approval" };
  if (item.request?.status === "approved" || item.monitored) return { kind: "requested", label: "Requested: being searched for or downloaded" };
  if (item.request?.status === "declined") return { kind: "declined", label: "Request declined" };
  return null;
}

/** A small round status icon for the corner of a poster. */
export function CardStatusIcon({ item }: { item: DiscoverItem }) {
  return <StatusDot s={cardState(item)} />;
}

/** The same icon for an album on a Discover list. */
export function AlbumStatusIcon({ status }: { status: "available" | "partial" | "wanted" | "requested" | null }) {
  const s: { kind: CardState; label: string } | null =
    status === "available"
      ? { kind: "available", label: "Available: in your library" }
      : status === "requested" || status === "wanted" || status === "partial"
        ? { kind: "requested", label: status === "partial" ? "Partly in your library, the rest is wanted" : "Requested: being searched for or downloaded" }
        : null;
  return <StatusDot s={s} />;
}

function StatusDot({ s }: { s: { kind: CardState; label: string } | null }) {
  if (!s) return null;
  const icon = s.kind === "available" ? Icons.check : s.kind === "declined" ? Icons.close : Icons.clock;
  return (
    <span className={`card-status card-status-${s.kind}`} title={s.label} aria-label={s.label} role="img">
      {icon}
    </span>
  );
}

export function DiscoverBadge({ item }: { item: DiscoverItem }) {
  const s = discoverState(item);
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : null;
}

const dlTone: Record<DownloadStatus, Tone> = {
  queued: "neutral",
  downloading: "info",
  importing: "accent",
  imported: "good",
  failed: "bad",
  removed: "neutral",
};
export function DownloadStatusBadge({ status }: { status: DownloadStatus }) {
  return <Badge tone={dlTone[status]}>{status}</Badge>;
}

const tsTone: Record<TorrentInfo["state"], Tone> = {
  metadata: "neutral",
  checking: "warn",
  downloading: "info",
  seeding: "good",
  paused: "neutral",
  completed: "good",
  error: "bad",
};
export function TorrentStateBadge({ state }: { state: TorrentInfo["state"] }) {
  return <Badge tone={tsTone[state]}>{state}</Badge>;
}

export function QualityTag({ quality }: { quality: Quality | null | undefined }) {
  if (!quality) return <span className="muted">—</span>;
  return (
    <span className="quality-tag" title={`${quality.source} · ${quality.resolution || "?"}p`}>
      {quality.name}
    </span>
  );
}

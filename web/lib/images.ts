// web/lib/images.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Builds picture URLs that go through Blofish's image cache at a given width.

import type { LibraryKind } from "../api/types";

/** Hosts the server's image cache fetches from (kept in step with `images::allowed`). */
const CACHED_HOST = /^https?:\/\/([^/]+\.)?(image\.tmdb\.org|coverartarchive\.org|archive\.org|covers\.openlibrary\.org|thumb\.wikimedia\.org|upload\.wikimedia\.org|media-amazon\.com|ssl-images-amazon\.com|fanart\.tv|audnex\.us|images\.pluto\.tv|provider-static\.plex\.tv|canvas-lb\.tubitv\.com|pluto\.tv|www\.plex\.tv|mcdn\.tubitv\.com)\//;

/** Library kinds whose pictures skip the cache (Settings → Media → Pictures), from /auth/status. */
let uncached = new Set<string>();
export function setUncachedKinds(kinds: readonly string[] | undefined) {
  uncached = new Set(kinds ?? []);
}

/**
 * A picture through Blofish's image cache, at about `width` pixels wide: pictures from image
 * hosts go through /api/img, covers from the library's folders get a resized copy. Pictures of
 * a `kind` that doesn't use the cache load as they are.
 */
export function img(url: string | null | undefined, width: number, kind?: LibraryKind): string | null {
  if (!url) return null;
  if (kind && uncached.has(kind)) return url;
  if (CACHED_HOST.test(url)) return `/api/img?u=${encodeURIComponent(url)}&w=${width}${kind ? `&k=${kind}` : ""}`;
  if (url.startsWith("/api/")) return `${url}${url.includes("?") ? "&" : "?"}w=${width}`;
  return url;
}

// web/blofish/lib/libraries.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Helpers for listing libraries in sidebar order and picking each kind's default.

import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Library, LibraryKind } from "@libfish/web/api/types";

/** Every library, in sidebar order. */
export function useLibraries(enabled = true) {
  return useQuery({ queryKey: ["libraries"], queryFn: api.libraries.list, staleTime: 60_000, enabled });
}

/** Libraries shown in the sidebar: those with a root folder, and each kind's default (so a new
 *  install still has somewhere to start). */
export const visibleLibraries = (libs: Library[]) =>
  libs
    .filter((l) => l.root_folders.length > 0 || l.is_default)
    // Movies first, then TV, then music; each kind's default library leads its group.
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || Number(b.is_default) - Number(a.is_default) || a.position - b.position || a.name.localeCompare(b.name));

const KIND_ORDER: LibraryKind[] = ["movie", "tv", "music", "audiobook", "book"];

/** The library a title's root folder belongs to. */
export const libraryOf = (libs: Library[] | undefined, rootFolderId: number) => libs?.find((l) => l.root_folders.some((r) => r.id === rootFolderId));

export const libraryPath = (l: Library) => `/library/${l.slug}`;

export const kindLabel = (k: LibraryKind) => ({ movie: "Movies", tv: "Series", music: "Music", audiobook: "Audiobooks", book: "Books" })[k];

/** The kind of quality profile a library kind uses. */
export const profileKind = (k: LibraryKind) => ({ movie: "video", tv: "video", music: "audio", audiobook: "audiobook", book: "ebook" })[k];

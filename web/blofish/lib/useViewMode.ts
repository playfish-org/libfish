// web/blofish/lib/useViewMode.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Hook that remembers a page's grid or table view choice in local storage.

import { useState } from "react";

export type ViewMode = "grid" | "table";

/** Grid/table toggle remembered per page in localStorage (best effort). */
export function useViewMode(key: string, fallback: ViewMode = "grid") {
  const storageKey = `blofish.view.${key}`;
  const [mode, setMode] = useState<ViewMode>(() => {
    try {
      // argus.view.* from before the rename
      const v = localStorage.getItem(storageKey) ?? localStorage.getItem(`argus.view.${key}`);
      return v === "grid" || v === "table" ? v : fallback;
    } catch {
      return fallback;
    }
  });
  const set = (m: ViewMode) => {
    setMode(m);
    try {
      localStorage.setItem(storageKey, m);
    } catch {
      /* ignore */
    }
  };
  return [mode, set] as const;
}

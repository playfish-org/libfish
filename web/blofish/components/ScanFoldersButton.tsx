// web/blofish/components/ScanFoldersButton.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Button that scans a library's root folders and refreshes the lists when done.

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { errorMessage } from "@libfish/web/lib/format";
import { useToast } from "../lib/toast";
import { Icons } from "@libfish/web/components/icons";
import { Button } from "@libfish/web/components/ui";

const POLL_BUSY_MS = 1500;
const POLL_IDLE_MS = 30_000;
/** While a scan runs, reload the library lists this often so new items appear as they are found. */
const LIVE_REFRESH_MS = 3000;
const LIBRARY_KEYS = [["movies"], ["series"], ["artists"], ["albums"], ["discover"], ["wanted"], ["library", "unmatched"], ["library", "duplicates"]];

/**
 * Runs the library scan (root folders against the database) and refreshes the library lists
 * when it finishes. Its state comes from the server's task status, so it still shows
 * "Scanning…" after leaving the page and coming back, and for timed scans too.
 */
export default function ScanFoldersButton() {
  const qc = useQueryClient();
  const toast = useToast();
  // The scan's last_run when we pressed the button: until it changes, our scan is pending.
  const [startedFrom, setStartedFrom] = useState<string | null | undefined>(undefined);
  const [starting, setStarting] = useState(false);

  const status = useQuery({
    queryKey: ["system", "status"],
    queryFn: api.system.status,
    refetchInterval: (q) => {
      const t = q.state.data?.tasks.find((x) => x.name === "library_scan");
      return t?.running || startedFrom !== undefined ? POLL_BUSY_MS : POLL_IDLE_MS;
    },
  });
  const task = status.data?.tasks.find((t) => t.name === "library_scan");
  const lastRun = task?.last_run ?? null;
  // Pressed but the server hasn't picked it up yet (it may still be finishing the trigger).
  const pending = startedFrom !== undefined && lastRun === startedFrom;
  const busy = starting || !!task?.running || pending;

  // Show items as the scan adds them.
  const running = !!task?.running;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      for (const key of LIBRARY_KEYS.slice(0, 2)) void qc.invalidateQueries({ queryKey: key });
    }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [running, qc]);

  // A scan finished while this page was open: refresh the lists, and say what it did.
  const seen = useRef<{ lastRun: string | null; running: boolean } | null>(null);
  useEffect(() => {
    if (!task) return;
    const prev = seen.current;
    seen.current = { lastRun: task.last_run, running: task.running };
    if (!prev || task.running || task.last_run === prev.lastRun) return;
    for (const key of LIBRARY_KEYS) void qc.invalidateQueries({ queryKey: key });
    if (prev.running || startedFrom !== undefined) {
      const result = task.last_result ?? "done";
      if (result.startsWith("error")) toast.error(`Scan failed: ${result}`);
      else toast.success(`Scan finished: ${result}`);
    }
  }, [task, qc, toast, startedFrom]);

  const scan = async () => {
    setStarting(true);
    try {
      const before = (await api.system.status()).tasks.find((t) => t.name === "library_scan")?.last_run ?? null;
      await api.system.runTask("library_scan");
      setStartedFrom(before);
      await qc.invalidateQueries({ queryKey: ["system", "status"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Button
      icon={Icons.refresh}
      loading={busy}
      disabled={busy}
      onClick={() => void scan()}
      title="Find files added or deleted in your media folders outside Playfish"
    >
      {busy ? "Scanning…" : "Scan folders"}
    </Button>
  );
}

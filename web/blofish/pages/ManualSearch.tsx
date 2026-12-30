// web/blofish/pages/ManualSearch.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Manual search page: search every enabled indexer and grab a release.

import { useState, type FormEvent } from "react";
import { Link } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { MediaType, Release } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import ReleaseTable, { useGrabState } from "../components/ReleaseTable";
import { Button, EmptyState, PageHeader, QueryView } from "@libfish/web/components/ui";
import { useApiMutation } from "../lib/mutation";

export default function ManualSearch() {
  const [input, setInput] = useState("");
  const [type, setType] = useState<MediaType | "">("");
  const [submitted, setSubmitted] = useState<{ q: string; type: MediaType | "" } | null>(null);
  const q = useQuery({
    queryKey: ["releases", "manual", submitted?.q, submitted?.type],
    queryFn: () => api.search(submitted!.q, submitted!.type || undefined),
    enabled: !!submitted,
    staleTime: 60_000,
    retry: false,
  });
  const state = useGrabState();
  const grab = useApiMutation((r: Release) => api.grab({ release: r }), {
    invalidate: [["torrents"], ["queue"]],
    success: (i) => `Sent ${i.title} to the torrent client (category “manual”)`,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = input.trim();
    if (v) setSubmitted({ q: v, type });
  };

  return (
    <div className="page">
      <PageHeader
        title="Manual search"
        subtitle="Search every enabled indexer. Grabs go straight to the torrent client and are not imported."
        actions={
          <Link className="btn btn-ghost" to="/indexers">
            <span className="btn-icon">{Icons.back}</span>
            <span>Indexers</span>
          </Link>
        }
      />
      <form className="toolbar" onSubmit={submit}>
        <div className="search-input">
          {Icons.search}
          <input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. Severance S02 2160p" autoFocus />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value as MediaType | "")} aria-label="Media type">
          <option value="">Any type</option>
          <option value="movie">Movies</option>
          <option value="tv">Series</option>
        </select>
        <Button type="submit" variant="primary" loading={q.isFetching} disabled={!input.trim()}>
          Search
        </Button>
      </form>
      {!submitted ? (
        <EmptyState icon="🔦" title="Search the indexers" hint="Type a release name and press Enter." />
      ) : (
        <QueryView query={q} loadingLabel="Rummaging through the indexers…">
          {(list) => (
            <>
              <p className="muted small">{list.length} results</p>
              <ReleaseTable releases={list} showDecision={false} onGrab={(r) => {
                state.start(r.guid);
                grab.mutate(r, { onSettled: (_d, err) => state.done(r.guid, !err) });
              }} grabbing={state.grabbing} grabbed={state.grabbed} />
            </>
          )}
        </QueryView>
      )}
    </div>
  );
}

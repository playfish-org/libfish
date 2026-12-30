// web/blofish/components/InteractiveSearch.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Modal that searches indexers interactively and lets the admin grab a chosen release.

import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { GrabRequest, Release } from "@libfish/web/api/types";
import { useApiMutation } from "../lib/mutation";
import ReleaseTable, { useGrabState } from "./ReleaseTable";
import { Button, ErrorState, Loading, Modal } from "@libfish/web/components/ui";

/** Modal that runs an interactive search and lets the admin grab a specific release. */
export default function InteractiveSearch({
  title,
  queryKey,
  load,
  target,
  onClose,
}: {
  title: string;
  queryKey: unknown[];
  load: () => Promise<Release[]>;
  /** The movie/series/episodes the grab is for. */
  target: Omit<GrabRequest, "release"> | ((r: Release) => Omit<GrabRequest, "release">);
  onClose: () => void;
}) {
  const q = useQuery({ queryKey: ["releases", ...queryKey], queryFn: load, staleTime: 0, gcTime: 60_000, retry: false });
  const state = useGrabState();
  const grab = useApiMutation((r: Release) => api.grab({ release: r, ...(typeof target === "function" ? target(r) : target) }), {
    invalidate: [["queue"], ["movies"], ["series"], ["artists"], ["albums"]],
    success: (item) => `Grabbed ${item.title}`,
  });

  const onGrab = (r: Release) => {
    state.start(r.guid);
    grab.mutate(r, { onSettled: (_d, err) => state.done(r.guid, !err) });
  };

  return (
    <Modal
      wide
      title={
        <>
          Interactive search <span className="muted">· {title}</span>
        </>
      }
      onClose={onClose}
      footer={
        <>
          <span className="muted small grow">{q.data ? `${q.data.length} releases` : ""}</span>
          <Button variant="ghost" loading={q.isFetching} onClick={() => void q.refetch()}>
            Search again
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {q.isPending ? (
        <Loading label="Asking the indexers…" />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : (
        <ReleaseTable releases={q.data} onGrab={onGrab} grabbing={state.grabbing} grabbed={state.grabbed} />
      )}
    </Modal>
  );
}

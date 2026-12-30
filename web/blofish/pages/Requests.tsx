// web/blofish/pages/Requests.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Requests page: titles users have asked for, with approve and decline.

import { useState } from "react";
import { useSearchParams } from "react-router";
import { Link } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { MediaRequest, RequestStatus } from "@libfish/web/api/types";
import { RequestStatusBadge } from "../components/status";
import { Button, ConfirmDialog, EmptyState, Field, Modal, PageHeader, Poster, QueryView, Segmented } from "@libfish/web/components/ui";
import { useAuth } from "../lib/auth";
import { formatDate, formatRelative, titleYear } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

type Filter = RequestStatus | "all";

function ApproveDialog({ req, onClose }: { req: MediaRequest; onClose: () => void }) {
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const folders = useQuery({ queryKey: ["rootfolders"], queryFn: api.rootFolders.list });
  const [profile, setProfile] = useState("");
  const [folder, setFolder] = useState("");
  // Music requests use music profiles; the others video ones.
  const kindProfiles = profiles.data?.filter((p) => (p.kind === "audio") === (req.media_type === "music"));
  const approve = useApiMutation(
    () =>
      api.requests.approve(req.id, {
        ...(profile ? { quality_profile_id: Number(profile) } : {}),
        ...(folder ? { root_folder_id: Number(folder) } : {}),
      }),
    { invalidate: [["requests"], ["discover"], ["movies"], ["series"], ["artists"], ["music"]], success: `Approved ${req.title}`, onSuccess: onClose },
  );
  return (
    <Modal
      title={`Approve ${titleYear(req.title, req.year)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={approve.isPending} onClick={() => approve.mutate()}>
            Approve &amp; search
          </Button>
        </>
      }
    >
      <p className="muted">Adds the title to the library and starts searching. Leave the fields on default to use the server defaults.</p>
      <div className="form-grid">
        <Field label="Quality profile">
          <select value={profile} onChange={(e) => setProfile(e.target.value)}>
            <option value="">Default</option>
            {kindProfiles?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Root folder">
          <select value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">Default</option>
            {folders.data
              ?.filter((f) => f.media_type === req.media_type)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

function RequestRow({ r }: { r: MediaRequest }) {
  const { user, isAdmin } = useAuth();
  const [approving, setApproving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inv = [["requests"], ["discover"]];
  const decline = useApiMutation(() => api.requests.decline(r.id), { invalidate: inv, success: `Declined ${r.title}` });
  const remove = useApiMutation(() => api.requests.remove(r.id), {
    invalidate: inv,
    success: r.status === "pending" ? "Request cancelled" : "Request removed",
    onSuccess: () => setDeleting(false),
  });
  const mine = r.user.id === user.id;
  const href = r.media_type === "music" ? `/discover/music/${r.mbid}` : `/discover/${r.media_type}/${r.tmdb_id}`;
  const canDelete = isAdmin || (mine && r.status === "pending");

  return (
    <div className="request-row">
      <Link to={href} className="request-poster">
        <Poster url={r.poster_url} title={r.title} kind={r.media_type} className={r.media_type === "music" ? "poster-square" : undefined} />
      </Link>
      <div className="request-info">
        <Link to={href} className="request-title">
          {titleYear(r.title, r.year)}
        </Link>
        <div className="request-meta">
          <span className={`type-chip type-${r.media_type}`}>{r.media_type === "movie" ? "Movie" : r.media_type === "music" ? "Music" : "Series"}</span>
          {r.media_type === "music" && (
            <span className="muted small">{r.albums ? r.albums.map((a) => a.title).join(", ") : "Studio albums"}</span>
          )}
          {r.media_type === "tv" && (
            <span className="muted small">{r.seasons ? `Season${r.seasons.length > 1 ? "s" : ""} ${r.seasons.join(", ")}` : "All seasons"}</span>
          )}
        </div>
        <div className="muted small">
          {isAdmin && !mine ? <>Requested by <strong>{r.user.username}</strong> · </> : null}
          <span title={formatDate(r.created_at)}>{formatRelative(r.created_at)}</span>
        </div>
      </div>
      <div className="request-side">
        <RequestStatusBadge status={r.status} />
        <div className="row-actions">
          {isAdmin && r.status === "pending" && (
            <>
              <Button size="sm" variant="primary" onClick={() => setApproving(true)}>
                Approve
              </Button>
              <Button size="sm" variant="ghost" loading={decline.isPending} onClick={() => decline.mutate()}>
                Decline
              </Button>
            </>
          )}
          {canDelete && (
            <Button size="sm" variant="ghost" onClick={() => setDeleting(true)}>
              {r.status === "pending" && mine ? "Cancel" : "Delete"}
            </Button>
          )}
        </div>
      </div>
      {approving && <ApproveDialog req={r} onClose={() => setApproving(false)} />}
      {deleting && (
        <ConfirmDialog
          title={r.status === "pending" && mine ? "Cancel request?" : "Delete request?"}
          message={<>Remove the request for <strong>{r.title}</strong>? The library is not changed.</>}
          confirmLabel={r.status === "pending" && mine ? "Cancel request" : "Delete"}
          loading={remove.isPending}
          onConfirm={() => remove.mutate()}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export default function Requests() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const filter = (params.get("status") as Filter | null) ?? "all";
  const userId = isAdmin ? Number(params.get("user")) || undefined : undefined;
  const q = useQuery({
    queryKey: ["requests", filter === "all" ? "all" : filter, userId ?? "everyone"],
    queryFn: () => api.requests.list(filter === "all" ? undefined : filter, userId),
  });
  const users = useQuery({ queryKey: ["users"], queryFn: api.users.list, enabled: !!userId });
  const who = users.data?.find((u) => u.id === userId);
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <PageHeader title={isAdmin ? "Requests" : "My Requests"} subtitle={isAdmin ? "Approve or decline what people asked for" : "What you asked Blofish to find"} />
      <div className="toolbar">
        <Segmented<Filter>
          value={filter}
          onChange={(v) => setParam("status", v === "all" ? null : v)}
          options={[
            { key: "all", label: "All" },
            { key: "pending", label: "Pending" },
            { key: "approved", label: "Requested" },
            { key: "available", label: "Available" },
            { key: "declined", label: "Declined" },
          ]}
        />
        {userId && (
          <span className="filter-chip">
            Requested by <strong>{who?.username ?? `user ${userId}`}</strong>
            {who && (
              <span className="muted">
                {" "}
                · {who.auto_approve ? "approved automatically" : "needs approval"}
              </span>
            )}
            <button className="icon-btn sm" title="Show everyone's requests" aria-label="Show everyone's requests" onClick={() => setParam("user", null)}>
              ×
            </button>
          </span>
        )}
      </div>
      <QueryView query={q}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState
              icon="📭"
              title="No requests here"
              hint={who ? `${who.username} hasn't requested anything${filter === "all" ? "" : " like that"}.` : "Find something on Discover and hit Request."}
              action={
                <Link className="btn btn-primary" to="/discover">
                  Go to Discover
                </Link>
              }
            />
          ) : (
            <div className="request-list">
              {[...list]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((r) => (
                    <RequestRow key={r.id} r={r} />
                ))}
            </div>
          )
        }
      </QueryView>
    </div>
  );
}

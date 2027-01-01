// web/blofish/pages/Storage.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Storage settings page: network shares and the folders mounted from them.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Share, ShareInput, ShareKind, ShareTest, Storage } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { Badge, Button, ConfirmDialog, EmptyState, Field, Modal, QueryView } from "@libfish/web/components/ui";
import { errorMessage, formatBytes } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

/** nfs://server/export or smb://[domain;]user[:password]@server/share/folder → the dialog's fields. */
export function parseShareUrl(text: string): Partial<ShareInput> | null {
  const m = /^(nfs|smb|cifs):\/\/(?:([^@/]*)@)?([^/:]+)(?::\d+)?(\/.*)?$/i.exec(text.trim());
  if (!m) return null;
  const kind: ShareKind = m[1].toLowerCase() === "nfs" ? "nfs" : "smb";
  const dec = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  let path = dec(m[4] ?? "/");
  const out: Partial<ShareInput> = { kind, server: m[3] };
  if (kind === "smb") {
    path = path.replace(/^\/+|\/+$/g, "");
    let user = m[2] ? dec(m[2]) : "";
    const semi = user.indexOf(";");
    if (semi >= 0) {
      out.domain = user.slice(0, semi);
      user = user.slice(semi + 1);
    }
    const colon = user.indexOf(":");
    if (colon >= 0) {
      out.password = user.slice(colon + 1);
      user = user.slice(0, colon);
    }
    out.username = user;
  } else if (path.length > 1) {
    path = path.replace(/\/+$/, "");
  }
  out.path = path;
  return out;
}

export function shareUrl(s: Pick<ShareInput, "kind" | "server" | "path" | "username">): string {
  if (s.kind === "nfs") return `nfs://${s.server}${s.path.startsWith("/") ? "" : "/"}${s.path}`;
  return `smb://${s.username ? `${s.username}@` : ""}${s.server}/${s.path.replace(/^\/+/, "")}`;
}

/** A folder name from the share's path: /mnt/user/media → media. */
function suggestName(path: string): string {
  const last = path.split("/").filter(Boolean).pop() ?? "";
  return last
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|-+$/g, "")
    .slice(0, 32);
}

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

function StatusBadge({ share }: { share: Share }) {
  const st = share.status;
  if (!st) return <Badge tone="neutral">Unknown</Badge>;
  if (st.mounted && !st.error) return <Badge tone="good">Connected</Badge>;
  return (
    <Badge tone="bad" title={st.error ?? undefined}>
      {st.mounted ? "Not responding" : "Not connected"}
    </Badge>
  );
}

function ShareDialog({ existing, sharesDir, onClose }: { existing: Share | null; sharesDir: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState<ShareInput>(
    existing
      ? { name: existing.name, kind: existing.kind, server: existing.server, path: existing.path, options: existing.options, username: existing.username, password: "", domain: existing.domain }
      : { name: "", kind: "nfs", server: "", path: "", options: "", username: "", password: "", domain: "" },
  );
  const [nameTouched, setNameTouched] = useState(!!existing);
  const [address, setAddress] = useState(existing ? shareUrl(existing) : "");
  const [test, setTest] = useState<ShareTest | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const set = (patch: Partial<ShareInput>) => {
    setTest(null);
    setTestError(null);
    setV((cur) => {
      const next = { ...cur, ...patch };
      if (!nameTouched && patch.path !== undefined) next.name = suggestName(next.path);
      return next;
    });
  };
  const onAddress = (text: string) => {
    setAddress(text);
    const parsed = parseShareUrl(text);
    if (parsed) set({ username: "", password: "", domain: "", ...parsed });
  };

  const done = (s: Storage) => {
    qc.setQueryData(["storage"], s);
    const mine = s.shares.find((x) => x.name === v.name);
    if (mine?.status?.error) setTestError(`Saved, but it isn't mounted: ${mine.status.error}`);
    else onClose();
  };
  const save = useApiMutation(() => (existing ? api.storage.update(existing.name, v) : api.storage.add(v)), {
    success: existing ? "Share saved" : `Share added at ${sharesDir}/${v.name}`,
    onSuccess: done,
  });
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    setTestError(null);
    try {
      setTest(await api.storage.test(v));
    } catch (e) {
      setTestError(errorMessage(e));
    } finally {
      setTesting(false);
    }
  };

  const nfs = v.kind === "nfs";
  const valid = NAME_RE.test(v.name) && v.server.trim() !== "" && (nfs ? v.path.trim().startsWith("/") : v.path.replace(/\//g, "").trim() !== "");
  return (
    <Modal
      title={existing ? `Edit ${existing.name}` : "Add network share"}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid} loading={testing} onClick={() => void runTest()}>
            Test
          </Button>
          <Button variant="primary" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
            {existing ? "Save" : "Add & mount"}
          </Button>
        </>
      }
    >
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <Field label="Address" wide hint="Paste one to fill in the fields below, e.g. nfs://10.0.0.5/mnt/user/media or smb://me@nas/media">
          <input value={address} onChange={(e) => onAddress(e.target.value)} placeholder="nfs://server/export" spellCheck={false} autoComplete="off" autoFocus={!existing} />
        </Field>
        <Field label="Type">
          <select value={v.kind} onChange={(e) => set({ kind: e.target.value as ShareKind })}>
            <option value="nfs">NFS</option>
            <option value="smb">SMB (Windows share)</option>
          </select>
        </Field>
        <Field label="Server" hint="Name or IP address; an IP is the safest">
          <input value={v.server} onChange={(e) => set({ server: e.target.value.trim() })} placeholder="10.0.0.5" spellCheck={false} autoComplete="off" />
        </Field>
        <Field label={nfs ? "Export" : "Share"} wide hint={nfs ? "The folder the server exports, as `showmount -e server` lists it" : "The share's name, optionally followed by a folder in it (media/tv)"}>
          <input value={v.path} onChange={(e) => set({ path: e.target.value })} placeholder={nfs ? "/mnt/user/media" : "media"} spellCheck={false} autoComplete="off" />
        </Field>
        {!nfs && (
          <>
            <Field label="User name" hint="Empty: connect as guest">
              <input value={v.username} onChange={(e) => set({ username: e.target.value })} spellCheck={false} autoComplete="off" />
            </Field>
            <Field label="Password" hint={existing?.has_password ? "Leave empty to keep the saved password" : undefined}>
              <input type="password" value={v.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" disabled={!v.username} />
            </Field>
            <Field label="Domain" hint="Usually empty">
              <input value={v.domain} onChange={(e) => set({ domain: e.target.value })} spellCheck={false} autoComplete="off" disabled={!v.username} />
            </Field>
          </>
        )}
        <Field label="Folder name" hint={<>Mounted at <code>{sharesDir}/{v.name || "…"}</code> in Playfish and the torrent client{existing ? "; can't be changed" : ""}</>}>
          <input
            value={v.name}
            disabled={!!existing}
            onChange={(e) => {
              setNameTouched(true);
              set({ name: e.target.value.toLowerCase() });
            }}
            placeholder="media"
            spellCheck={false}
            autoComplete="off"
          />
        </Field>
        <Field
          label="Mount options"
          wide
          hint={nfs ? "Optional, e.g. nfsvers=4.1 or nfsvers=3,nolock. Default: hard" : "Optional, e.g. vers=3.0. Files are owned by the user Playfish runs as."}
        >
          <input value={v.options} onChange={(e) => set({ options: e.target.value.trim() })} placeholder={nfs ? "hard" : ""} spellCheck={false} autoComplete="off" />
        </Field>
        <button type="submit" hidden />
      </form>
      {testError && <div className="notice notice-bad">✕ {testError}</div>}
      {test && (
        <div className={test.ok ? "notice notice-good" : "notice notice-bad"}>
          {test.ok ? "✓ " : "✕ "}
          {test.message}
          {test.ok && test.free_bytes != null && test.total_bytes != null && (
            <>
              {" "}
              {formatBytes(test.free_bytes)} free of {formatBytes(test.total_bytes)}.
            </>
          )}
          {test.entries.length > 0 && <div className="share-peek">{test.entries.join(" · ")}</div>}
        </div>
      )}
    </Modal>
  );
}

export function StorageTab() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["storage"], queryFn: api.storage.get, refetchInterval: 30_000 });
  const [editing, setEditing] = useState<Share | "new" | null>(null);
  const [deleting, setDeleting] = useState<Share | null>(null);
  const check = useApiMutation(() => api.storage.check(), { onSuccess: (s) => qc.setQueryData(["storage"], s) });
  const remove = useApiMutation((name: string) => api.storage.remove(name), {
    success: "Share removed",
    onSuccess: (s) => {
      qc.setQueryData(["storage"], s);
      setDeleting(null);
    },
  });
  return (
    <section className="panel">
      <QueryView query={q}>
        {(st) => (
          <>
            <div className="panel-head">
              <h3>Network shares</h3>
              {st.available && (
                <div className="inline-actions">
                  {st.shares.length > 0 && (
                    <Button size="sm" loading={check.isPending} onClick={() => check.mutate()} title="Check every share now and reconnect any that dropped">
                      Check now
                    </Button>
                  )}
                  <Button variant="primary" size="sm" icon={Icons.plus} onClick={() => setEditing("new")}>
                    Add share
                  </Button>
                </div>
              )}
            </div>
            <p className="muted small">
              NFS and SMB shares are mounted at <code>{st.shares_dir}/&lt;name&gt;</code> in Playfish and the torrent client, and mounted again by
              themselves if they drop. Then pick folders on them as root folders (Libraries) and as the download folder (Torrent client). Keep
              downloads on the same share as the library so imports can hardlink.
            </p>
            {!st.available && (
              <div className="notice notice-warn">
                Network shares need the optional network-share container, which this install doesn't run (with Docker Compose: its{" "}
                <code>shares</code> profile). On Unraid, mount shares on the server instead (e.g. with Unassigned Devices) and give Playfish their
                folder in its template.
              </div>
            )}
            {st.error && <div className="notice notice-bad">✕ {st.error}</div>}
            {st.available && st.shares.length === 0 && <EmptyState icon="🗄️" title="No shares yet" hint="Add an NFS export or an SMB share from your NAS." />}
            {st.shares.length > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Share</th>
                      <th>Status</th>
                      <th className="hide-sm">Used by</th>
                      <th className="col-actions" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {st.shares.map((s) => (
                      <tr key={s.name}>
                        <td>
                          <div className="share-name">
                            <code>{s.mount_path}</code>
                            <Badge tone="neutral">{s.kind.toUpperCase()}</Badge>
                          </div>
                          <div className="muted small share-source">{shareUrl(s)}</div>
                        </td>
                        <td>
                          <StatusBadge share={s} />
                          {s.status?.mounted && s.status.free_bytes != null && s.status.total_bytes != null && !s.status.error && (
                            <div className="muted small">
                              {formatBytes(s.status.free_bytes)} free of {formatBytes(s.status.total_bytes)}
                            </div>
                          )}
                          {s.status?.error && <div className="small share-error">{s.status.error}</div>}
                        </td>
                        <td className="hide-sm small">
                          {s.used_by.length === 0 ? (
                            <span className="muted">Nothing yet</span>
                          ) : (
                            s.used_by.map((u) => (
                              <div key={u} className="share-used">
                                {u}
                              </div>
                            ))
                          )}
                        </td>
                        <td className="col-actions nowrap">
                          <button className="icon-btn" title="Edit" onClick={() => setEditing(s)}>
                            {Icons.edit}
                          </button>
                          <button
                            className="icon-btn"
                            title={s.used_by.length ? "Still in use: remove its root folders (and download folder) first" : "Remove"}
                            disabled={s.used_by.length > 0}
                            onClick={() => setDeleting(s)}
                          >
                            {Icons.trash}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {editing && <ShareDialog existing={editing === "new" ? null : editing} sharesDir={st.shares_dir} onClose={() => setEditing(null)} />}
            {deleting && (
              <ConfirmDialog
                title={`Remove ${deleting.name}?`}
                message={`${deleting.mount_path} is unmounted. Nothing on the server is touched.`}
                confirmLabel="Remove"
                loading={remove.isPending}
                onConfirm={() => remove.mutate(deleting.name)}
                onClose={() => setDeleting(null)}
              />
            )}
          </>
        )}
      </QueryView>
    </section>
  );
}

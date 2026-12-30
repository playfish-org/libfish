// web/blofish/components/ApiKeys.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Blofish's API keys: the list, making a key (Playfish's service key) and revoking one.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { ApiKey, ApiKeyKind, CreatedApiKey } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { Badge, Button, ConfirmDialog, Field, Modal, QueryView } from "@libfish/web/components/ui";
import { formatDate, formatRelative } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";

/** Keys for other apps (Playfish): to read the library with, or to act for their people. */
export function ApiKeysPanel() {
  const q = useQuery({ queryKey: ["api-keys"], queryFn: api.keys.list });
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const remove = useApiMutation((id: number) => api.keys.remove(id), {
    invalidate: [["api-keys"]],
    success: "Key revoked",
    onSuccess: () => setRevoking(null),
  });
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>API keys</h3>
        <Button variant="primary" size="sm" icon={Icons.plus} onClick={() => setCreating(true)}>
          New key
        </Button>
      </div>
      <p className="muted small">
        For other apps, such as a media player. A read key can only read the library: titles, episodes, music, books, pictures and the change feed. It
        can't change anything, search indexers or see settings. A service key also lets Playfish act for the people signed in to it: each Playfish account
        gets a Blofish user (the one with the same username, or a new one), and may do what its role in Playfish allows. Blofish takes a service key
        only from Playfish's address.
      </p>
      <QueryView query={q}>
        {(keys) =>
          keys.length === 0 ? (
            <p className="muted small">No keys yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Key</th>
                    <th>Kind</th>
                    <th className="hide-sm">Made by</th>
                    <th className="hide-sm">Created</th>
                    <th>Last used</th>
                    <th className="col-actions" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td className="strong">{k.name}</td>
                      <td>
                        <code>{k.prefix}…</code>
                      </td>
                      <td>{k.kind === "service" ? <Badge tone="accent">service</Badge> : <Badge>read</Badge>}</td>
                      <td className="hide-sm">{k.username}</td>
                      <td className="hide-sm">{formatDate(k.created_at)}</td>
                      <td>{k.last_used_at ? formatRelative(k.last_used_at) : <span className="muted">never</span>}</td>
                      <td className="col-actions">
                        <button className="icon-btn" title="Revoke" onClick={() => setRevoking(k)}>
                          {Icons.trash}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </QueryView>
      {creating && <NewKeyDialog onClose={() => setCreating(false)} />}
      {revoking && (
        <ConfirmDialog
          title={`Revoke “${revoking.name}”?`}
          message="Apps using this key stop getting in at once."
          confirmLabel="Revoke"
          loading={remove.isPending}
          onConfirm={() => remove.mutate(revoking.id)}
          onClose={() => setRevoking(null)}
        />
      )}
    </section>
  );
}

function NewKeyDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("Playfish");
  const [kind, setKind] = useState<ApiKeyKind>("service");
  const [made, setMade] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const create = useApiMutation((n: string) => api.keys.create(n, kind), { invalidate: [["api-keys"]], onSuccess: setMade });
  const copy = () => {
    if (!made) return;
    void navigator.clipboard?.writeText(made.key).then(() => setCopied(true));
  };
  if (made) {
    return (
      <Modal title={`Key for ${made.name}`} onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
        <p>Copy it now: it isn't shown again. If it's lost, revoke it and make another.</p>
        <div className="input-row">
          <input readOnly value={made.key} onFocus={(e) => e.target.select()} spellCheck={false} className="mono" />
          <Button onClick={copy} icon={copied ? Icons.check : undefined}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="muted small">
          Apps send it in an <code>X-Api-Key</code> header (or <code>Authorization: Bearer …</code>).
        </p>
      </Modal>
    );
  }
  return (
    <Modal
      title="New API key"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!name.trim()} onClick={() => create.mutate(name.trim())}>
            Create key
          </Button>
        </>
      }
    >
      <Field label="Name" hint="Which app will use it">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && create.mutate(name.trim())} />
      </Field>
      <Field
        label="Kind"
        hint={
          kind === "service"
            ? "For Playfish: reads the library, and acts for Playfish's people (requests, downloads, admin pages). Works only from Playfish's address; keep it as safe as an admin password."
            : "Only reads the library and its pictures."
        }
      >
        <select value={kind} onChange={(e) => setKind(e.target.value as ApiKeyKind)}>
          <option value="service">Service key (Playfish)</option>
          <option value="read">Read key</option>
        </select>
      </Field>
    </Modal>
  );
}

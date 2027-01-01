// web/blofish/pages/Indexers.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Indexers settings page: add, edit and test indexers from the site catalog.

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Link } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { CatalogEntry, Indexer, IndexerInput, TestResult } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { displayValue, initialSettings, SettingControl, type SettingValues } from "../components/IndexerSettings";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  PageHeader,
  QueryView,
  SearchInput,
  Segmented,
  Spinner,
  Toggle,
} from "@libfish/web/components/ui";
import { errorMessage, formatDate, formatRelative, isFuture } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { useToast } from "../lib/toast";

const CATEGORY_PRESETS: { id: number; label: string }[] = [
  { id: 2000, label: "Movies" },
  { id: 2040, label: "Movies/HD" },
  { id: 2045, label: "Movies/UHD" },
  { id: 5000, label: "TV" },
  { id: 5040, label: "TV/HD" },
  { id: 5045, label: "TV/UHD" },
];

const catLabel = (c: number) => CATEGORY_PRESETS.find((p) => p.id === c)?.label ?? String(c);

const DEFAULT_CATS = [2000, 5000];

const EMPTY: IndexerInput = {
  name: "",
  kind: "torznab",
  definition: null,
  url: "",
  api_key: "",
  settings: {},
  categories: DEFAULT_CATS,
  enabled: true,
  priority: 25,
};

/** The definition catalog; refreshed daily on the server, so it can be cached for a while here. */
const catalogQuery = { queryKey: ["indexer-catalog"], queryFn: api.indexers.catalog, staleTime: 10 * 60_000 };

const isDefinition = (i: Pick<Indexer, "kind">) => i.kind === "definition";

function parseCats(s: string): number[] {
  return [...new Set(s.split(/[\s,]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

export function TestResultNote({ result }: { result: TestResult | null }) {
  if (!result) return null;
  return <div className={result.ok ? "notice notice-good" : "notice notice-bad"}>{result.ok ? "✓ " : "✕ "}{result.message}</div>;
}

/** Category IDs as text plus quick toggles for the common movie/TV ones. */
function CategoryPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const toggle = (id: number) => {
    const cur = parseCats(value);
    onChange((cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id]).sort((a, b) => a - b).join(", "));
  };
  return (
    <>
      <Field label="Categories" wide hint="Comma-separated Torznab category IDs; empty = movies and TV">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="2000, 5000" />
      </Field>
      <div className="field-wide chips">
        {CATEGORY_PRESETS.map((p) => (
          <button
            type="button"
            key={p.id}
            className={parseCats(value).includes(p.id) ? "chip chip-btn active" : "chip chip-btn"}
            onClick={() => toggle(p.id)}
          >
            {p.id} {p.label}
          </button>
        ))}
      </div>
    </>
  );
}

/** Runs POST /api/indexers/test and keeps the last result. */
function useIndexerTest(body: () => IndexerInput) {
  const toast = useToast();
  const [result, setResult] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const run = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult(await api.indexers.test(body()));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTesting(false);
    }
  };
  return { result, testing, run, clear: () => setResult(null) };
}

// ---------- Torznab ----------

function TorznabDialog({
  existing,
  onClose,
  top,
  noFade,
}: {
  existing: Indexer | null;
  onClose: () => void;
  top?: ReactNode;
  noFade?: boolean;
}) {
  const [form, setForm] = useState<IndexerInput>(() =>
    existing
      ? {
          ...EMPTY,
          name: existing.name,
          url: existing.url,
          api_key: existing.api_key,
          categories: existing.categories,
          enabled: existing.enabled,
          priority: existing.priority,
        }
      : EMPTY,
  );
  const [cats, setCats] = useState(form.categories.join(", "));
  const set = <K extends keyof IndexerInput>(k: K, v: IndexerInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const body = (): IndexerInput => ({ ...form, name: form.name.trim(), url: form.url.trim(), categories: parseCats(cats) });
  const test = useIndexerTest(body);

  const save = useApiMutation(() => (existing ? api.indexers.update(existing.id, body()) : api.indexers.create(body())), {
    invalidate: [["indexers"]],
    success: (i) => `${existing ? "Saved" : "Added"} ${i.name}`,
    onSuccess: onClose,
  });

  const valid = form.name.trim() && /^https?:\/\//.test(form.url.trim());

  return (
    <Modal
      title={existing ? `Edit ${existing.name}` : "Add indexer"}
      onClose={onClose}
      noFade={noFade}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" loading={test.testing} disabled={!valid} onClick={() => void test.run()}>
            Test
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      {top}
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <Field label="Name">
          <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="My tracker" autoFocus />
        </Field>
        <Field label="Priority" hint="Lower wins on ties (1–50)">
          <input type="number" min={1} max={50} value={form.priority} onChange={(e) => set("priority", Number(e.target.value))} />
        </Field>
        <Field label="Torznab URL" wide hint="e.g. http://jackett:9117/api/v2.0/indexers/x/results/torznab/">
          <input value={form.url} onChange={(e) => set("url", e.target.value)} placeholder="http://…/torznab/" inputMode="url" />
        </Field>
        <Field label="API key" wide>
          <input value={form.api_key} onChange={(e) => set("api_key", e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <CategoryPicker value={cats} onChange={setCats} />
        <div className="field-wide">
          <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Enabled" />
        </div>
        <div className="field-wide">
          <TestResultNote result={test.result} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

// ---------- built-in sites ----------

/**
 * Add or edit a built-in site. `entry` is the site's catalog entry; null means the definition has left the
 * catalog, so its settings are shown read-only and only name, priority, categories and enabled can change.
 */
function DefinitionDialog({
  entry,
  existing,
  onClose,
  onBack,
  noFade,
}: {
  entry: CatalogEntry | null;
  existing: Indexer | null;
  onClose: () => void;
  onBack?: () => void;
  noFade?: boolean;
}) {
  const definition = entry?.id ?? existing?.definition ?? "";
  const [name, setName] = useState(existing?.name ?? entry?.name ?? "");
  const [url, setUrl] = useState(existing?.url ?? entry?.links[0] ?? "");
  const [settings, setSettings] = useState<SettingValues>(() =>
    entry ? initialSettings(entry, existing?.settings) : { ...(existing?.settings ?? {}) },
  );
  const [priority, setPriority] = useState(existing?.priority ?? EMPTY.priority);
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [cats, setCats] = useState((existing?.categories ?? DEFAULT_CATS).join(", "));

  const body = (): IndexerInput => ({
    name: name.trim(),
    kind: "definition",
    definition,
    url,
    api_key: "",
    settings,
    categories: parseCats(cats),
    enabled,
    priority,
  });
  const test = useIndexerTest(body);
  const save = useApiMutation(() => (existing ? api.indexers.update(existing.id, body()) : api.indexers.create(body())), {
    invalidate: [["indexers"]],
    success: (i) => `${existing ? "Saved" : "Added"} ${i.name}`,
    onSuccess: onClose,
  });

  const links = entry ? (entry.links.includes(url) || !url ? entry.links : [url, ...entry.links]) : [];
  const missing = entry === null;
  const usable = !missing && entry.supported;
  const valid = Boolean(name.trim() && url && definition);
  const canSave = valid && (usable || existing !== null);
  const setSetting = (k: string, v: SettingValues[string]) => {
    setSettings((s) => ({ ...s, [k]: v }));
    test.clear();
  };
  const storedSettings = Object.entries(settings);

  return (
    <Modal
      title={existing ? `Edit ${existing.name}` : `Add ${entry?.name ?? definition}`}
      onClose={onClose}
      noFade={noFade}
      footer={
        <>
          <Button
            variant="ghost"
            className="mr-auto"
            loading={test.testing}
            disabled={!valid || !usable}
            onClick={() => void test.run()}
          >
            Test
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canSave} loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      {onBack && (
        <button type="button" className="back-link" onClick={onBack}>
          <span aria-hidden>{Icons.back}</span> All sites
        </button>
      )}
      <div className="site-summary">
        <div className="site-summary-head">
          <span className="catalog-name">{entry?.name ?? definition}</span>
          <Badge tone="info">built-in site</Badge>
          {entry && <span className="chip">{entry.language}</span>}
          {entry && <span className="chip">{entry.type}</span>}
        </div>
        {entry?.description && <div className="muted small">{entry.description}</div>}
      </div>
      {missing && (
        <div className="notice notice-warn site-warning">
          The site definition “{definition}” is no longer in the catalog, so Playfish can't search this site. Its settings are
          shown read-only; you can still rename, enable or disable, or delete it.
        </div>
      )}
      {entry && !entry.supported && (
        <div className="notice notice-warn site-warning">{entry.name} needs a login, which Playfish doesn't support yet.</div>
      )}
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) save.mutate();
        }}
      >
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Priority" hint="Lower wins on ties (1–50)">
          <input type="number" min={1} max={50} value={priority} onChange={(e) => setPriority(Number(e.target.value))} />
        </Field>
        <Field label="Site address" wide hint={missing ? undefined : "Try another address if the site is blocked or down"}>
          {missing ? (
            <input value={url} readOnly />
          ) : (
            <select
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                test.clear();
              }}
            >
              {links.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
        {entry && entry.settings.length > 0 && <div className="form-section">Site settings</div>}
        {entry?.settings.map((s) => (
          <SettingControl key={s.name} setting={s} value={settings[s.name]} onChange={(v) => setSetting(s.name, v)} />
        ))}
        {missing && storedSettings.length > 0 && (
          <>
            <div className="form-section">Stored settings</div>
            <div className="field-wide kv">
              {storedSettings.map(([k, v]) => (
                <Fragment key={k}>
                  <span>{k}</span>
                  <span className="break">{displayValue(v)}</span>
                </Fragment>
              ))}
            </div>
          </>
        )}
        <div className="form-section">Searching</div>
        <CategoryPicker value={cats} onChange={setCats} />
        <div className="field-wide">
          <Toggle checked={enabled} onChange={setEnabled} label="Enabled" />
        </div>
        <div className="field-wide">
          <TestResultNote result={test.result} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Editing a built-in site: needs the catalog to know the site's settings. */
function EditDefinitionDialog({ existing, onClose }: { existing: Indexer; onClose: () => void }) {
  const q = useQuery(catalogQuery);
  if (q.isPending || q.isError)
    return (
      <Modal title={`Edit ${existing.name}`} onClose={onClose}>
        {q.isPending ? <Loading label="Loading site…" /> : <ErrorState error={q.error} retry={() => void q.refetch()} />}
      </Modal>
    );
  const entry = q.data.find((e) => e.id === existing.definition) ?? null;
  return <DefinitionDialog entry={entry} existing={existing} onClose={onClose} noFade={q.isFetchedAfterMount} />;
}

// ---------- list ----------

/**
 * A row of the indexer table: a saved indexer (Torznab feed or built-in site), or a built-in site from the
 * catalog that hasn't been set up yet. Turning such a site on saves it with its default settings.
 */
type Row = { key: string; saved: Indexer | null; entry: CatalogEntry | undefined };

type SortKey = "status" | "name" | "type" | "privacy" | "priority" | "added";
type Health = "testing" | "ok" | "error" | "backoff" | "untested";
type View = "all" | "enabled" | "failing";
type SiteTest = { ok: boolean; message: string; at: string };

const SITE_TESTS_KEY = "blofish.indexers.siteTests";

/** Test results for sites that aren't set up yet live in the browser (saved indexers keep theirs on the server). */
function useSiteTests() {
  const [tests, setTests] = useState<Record<string, SiteTest>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SITE_TESTS_KEY) ?? localStorage.getItem("argus.indexers.siteTests") ?? "{}") as Record<string, SiteTest>;
    } catch {
      return {};
    }
  });
  const record = (id: string, r: SiteTest) =>
    setTests((prev) => {
      const next = { ...prev, [id]: r };
      localStorage.setItem(SITE_TESTS_KEY, JSON.stringify(next));
      return next;
    });
  return { tests, record };
}

function rowHealth(r: Row, testing: boolean, siteTest: SiteTest | undefined): Health {
  if (testing) return "testing";
  if (r.saved) {
    if (isFuture(r.saved.disabled_until)) return "backoff";
    if (r.saved.last_error) return "error";
    return r.saved.last_ok_at ? "ok" : "untested";
  }
  if (!siteTest) return "untested";
  return siteTest.ok ? "ok" : "error";
}

const HEALTH_ORDER: Record<Health, number> = { error: 0, backoff: 1, untested: 2, testing: 3, ok: 4 };

function StatusIcon({ h, ok, error }: { h: Health; ok: string; error: string }) {
  switch (h) {
    case "testing":
      return <Spinner small />;
    case "ok":
      return (
        <span className="ix-status ok" title={ok}>
          {Icons.check}
        </span>
      );
    case "error":
    case "backoff":
      return (
        <span className="ix-status bad" title={error}>
          {Icons.alert}
        </span>
      );
    default:
      return (
        <span className="ix-status muted" title="Not tested yet">
          –
        </span>
      );
  }
}

function SortHeader({
  k,
  sort,
  onSort,
  children,
  className,
}: {
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  onSort: (k: SortKey) => void;
  children: ReactNode;
  className?: string;
}) {
  const active = sort.key === k;
  return (
    <th className={className} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button className={active ? "th-sort active" : "th-sort"} onClick={() => onSort(k)}>
        {children}
        <span className="th-arrow">{active ? (sort.dir === 1 ? "▲" : "▼") : ""}</span>
      </button>
    </th>
  );
}

const privacyLabel = (t: string) => (t === "semi-private" ? "Semi-private" : t[0].toUpperCase() + t.slice(1));

/** A new built-in indexer for a catalog site, with the site's default settings. */
function fromEntry(entry: CatalogEntry, enabled: boolean): IndexerInput {
  return {
    name: entry.name,
    kind: "definition",
    definition: entry.id,
    url: entry.links[0] ?? "",
    api_key: "",
    settings: initialSettings(entry),
    categories: [],
    enabled,
    priority: EMPTY.priority,
  };
}

function IndexerRow({
  row,
  catalogLoaded,
  testing,
  siteTest,
  onTest,
  onEdit,
  onDelete,
}: {
  row: Row;
  catalogLoaded: boolean;
  testing: boolean;
  siteTest: SiteTest | undefined;
  onTest: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { saved, entry } = row;
  const toggle = useApiMutation(
    (enabled: boolean) => (saved ? api.indexers.update(saved.id, { ...saved, enabled }) : api.indexers.create(fromEntry(entry!, enabled))),
    {
      invalidate: [["indexers"]],
      success: (r) => `${r.name} ${r.enabled ? "enabled" : "disabled"}`,
    },
  );
  const builtIn = saved ? isDefinition(saved) : true;
  const gone = Boolean(saved && builtIn && catalogLoaded && !entry);
  const needsLogin = entry !== undefined && !entry.supported;
  const enabled = saved?.enabled ?? false;
  const h = rowHealth(row, testing, siteTest);
  const name = saved?.name ?? entry?.name ?? "";
  const url = saved?.url ?? entry?.links[0] ?? "";
  const error = saved ? `${saved.last_error ?? "Failing"}${h === "backoff" ? ` · paused, retry ${formatRelative(saved.disabled_until)}` : ""}` : (siteTest?.message ?? "");
  const ok = saved ? `Working — last answered ${formatRelative(saved.last_ok_at)}` : `${siteTest?.message ?? "Working"} (${formatRelative(siteTest?.at)})`;
  const errorText = saved ? saved.last_error : siteTest && !siteTest.ok ? siteTest.message : null;
  return (
    <tr className={[enabled ? "" : "row-disabled", saved ? "" : "row-available"].join(" ").trim() || undefined}>
      <td className="ix-toggle">
        <button
          className={enabled ? "icon-btn ix-power on" : "icon-btn ix-power"}
          title={
            needsLogin
              ? "Needs a login — coming later"
              : gone
                ? "This site is no longer in the catalog"
                : enabled
                  ? "Enabled — click to disable"
                  : saved
                    ? "Disabled — click to enable"
                    : "Click to enable with default settings"
          }
          aria-pressed={enabled}
          disabled={toggle.isPending || needsLogin || (gone && !enabled)}
          onClick={() => toggle.mutate(!enabled)}
        >
          {toggle.isPending ? <Spinner small /> : Icons.power}
        </button>
      </td>
      <td className="ix-health">
        <StatusIcon h={h} ok={ok} error={error} />
      </td>
      <td className="ix-name stack-grow">
        <button className="link-btn" onClick={onEdit} title={saved ? "Edit" : "Settings"} disabled={needsLogin}>
          {name}
        </button>
        {saved && builtIn && entry && entry.name !== saved.name && <span className="muted small"> · {entry.name}</span>}
        {gone && (
          <div>
            <Badge tone="warn" title="This site's definition is no longer in the catalog">
              definition removed
            </Badge>
          </div>
        )}
        {needsLogin && <div className="muted small">Needs a login — coming later</div>}
        {errorText && (h === "error" || h === "backoff") ? <div className="small ix-error">{errorText}</div> : null}
      </td>
      <td className="hide-sm">
        <span className={builtIn ? "chip chip-accent" : "chip"}>{builtIn ? "Built-in" : "Torznab"}</span>
      </td>
      <td className="hide-sm">
        {entry ? (
          <Badge tone={entry.type === "public" ? "bad" : entry.type === "private" ? "good" : "warn"}>{privacyLabel(entry.type)}</Badge>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="num hide-sm">{saved ? saved.priority : <span className="muted">—</span>}</td>
      <td className="hide-sm ix-wide nowrap">{saved ? formatDate(saved.added_at) : <span className="muted">—</span>}</td>
      <td className="hide-sm ix-wide">
        {saved ? (
          <div className="chips ix-cats">
            {(saved.categories.length ? saved.categories : DEFAULT_CATS).map((c) => (
              <span className="chip" key={c}>
                {catLabel(c)}
              </span>
            ))}
          </div>
        ) : (
          <span className="muted small ix-lang">{entry?.language}</span>
        )}
      </td>
      <td className="col-actions">
        <div className="row-actions">
          <button className="icon-btn" title="Test" disabled={testing || gone || needsLogin} onClick={onTest}>
            {Icons.pulse}
          </button>
          {builtIn && url ? (
            <a className="icon-btn" href={url} target="_blank" rel="noreferrer noopener" title={`Open ${url}`}>
              {Icons.external}
            </a>
          ) : (
            <span className="icon-btn" aria-hidden />
          )}
          <button className="icon-btn" title={saved ? "Edit" : "Settings"} disabled={needsLogin} onClick={onEdit}>
            {Icons.edit}
          </button>
          {saved ? (
            <button className="icon-btn" title="Delete" onClick={onDelete}>
              {Icons.trash}
            </button>
          ) : (
            <span className="icon-btn" aria-hidden />
          )}
        </div>
      </td>
    </tr>
  );
}

export default function Indexers() {
  const q = useQuery({ queryKey: ["indexers"], queryFn: api.indexers.list });
  const catalog = useQuery(catalogQuery);
  const qc = useQueryClient();
  const toast = useToast();
  const siteTests = useSiteTests();
  const [editing, setEditing] = useState<{ saved: Indexer | null; entry: CatalogEntry | undefined } | "torznab" | null>(null);
  const [deleting, setDeleting] = useState<Indexer | null>(null);
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<View>("all");
  const [showLogin, setShowLogin] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [testing, setTesting] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const remove = useApiMutation((id: number) => api.indexers.remove(id), {
    invalidate: [["indexers"]],
    success: "Indexer deleted",
    onSuccess: () => setDeleting(null),
  });

  const allRows = useMemo<Row[]>(() => {
    const saved = q.data ?? [];
    const entries = catalog.data ?? [];
    const byId = new Map(entries.map((e) => [e.id, e]));
    const used = new Set(saved.filter(isDefinition).flatMap((i) => (i.definition ? [i.definition] : [])));
    return [
      ...saved.map((i) => ({ key: `i${i.id}`, saved: i, entry: i.definition ? byId.get(i.definition) : undefined })),
      ...entries.filter((e) => !used.has(e.id)).map((e) => ({ key: `c${e.id}`, saved: null, entry: e })),
    ];
  }, [q.data, catalog.data]);

  const mark = (key: string, on: boolean) =>
    setTesting((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const runTest = async (r: Row): Promise<boolean> => {
    mark(r.key, true);
    try {
      if (r.saved) return (await api.indexers.testSaved(r.saved.id)).ok;
      const res = await api.indexers.test(fromEntry(r.entry!, true));
      siteTests.record(r.entry!.id, { ...res, at: new Date().toISOString() });
      return res.ok;
    } catch (e) {
      if (!r.saved) siteTests.record(r.entry!.id, { ok: false, message: errorMessage(e), at: new Date().toISOString() });
      return false;
    } finally {
      mark(r.key, false);
      if (r.saved) void qc.invalidateQueries({ queryKey: ["indexers"] });
    }
  };

  const nameOf = (r: Row) => r.saved?.name ?? r.entry?.name ?? "";
  const testOne = async (r: Row) => {
    if (await runTest(r)) toast.success(`${nameOf(r)} is working`);
    else toast.error(`${nameOf(r)} failed — hover the warning icon for details`);
  };

  /** Test a set of rows, a few at a time. */
  const testMany = async (targets: Row[]) => {
    let ok = 0;
    let done = 0;
    setBulk({ done: 0, total: targets.length });
    const queue = [...targets];
    const worker = async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        if (await runTest(r)) ok++;
        done++;
        setBulk({ done, total: targets.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, targets.length) }, worker));
    setBulk(null);
    const failed = targets.length - ok;
    if (failed) toast.error(`${ok} working, ${failed} failing`);
    else toast.success(`All ${ok} working`);
  };

  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  const usable = (r: Row) => (r.entry ? r.entry.supported : true);
  const f = filter.trim().toLowerCase();
  const visible = allRows
    .filter((r) => showLogin || usable(r) || r.saved)
    .filter((r) => {
      const h = rowHealth(r, false, r.entry && !r.saved ? siteTests.tests[r.entry.id] : undefined);
      if (view === "enabled") return r.saved?.enabled ?? false;
      if (view === "failing") return h === "error" || h === "backoff";
      return true;
    })
    .filter(
      (r) =>
        !f ||
        nameOf(r).toLowerCase().includes(f) ||
        (r.entry?.id ?? "").includes(f) ||
        (r.entry?.description ?? "").toLowerCase().includes(f) ||
        (r.saved?.url ?? "").toLowerCase().includes(f),
    )
    .sort((a, b) => {
      const value = (r: Row): string | number => {
        switch (sort.key) {
          case "status":
            return (r.saved?.enabled ? 0 : 10) + HEALTH_ORDER[rowHealth(r, false, r.entry && !r.saved ? siteTests.tests[r.entry.id] : undefined)];
          case "type":
            return r.saved && !isDefinition(r.saved) ? "torznab" : "built-in";
          case "privacy":
            return r.entry?.type ?? "~";
          case "priority":
            return r.saved?.priority ?? 999;
          case "added":
            return r.saved?.added_at ?? "";
          default:
            return nameOf(r).toLowerCase();
        }
      };
      const va = value(a);
      const vb = value(b);
      const c = va < vb ? -1 : va > vb ? 1 : nameOf(a).localeCompare(nameOf(b));
      return c * sort.dir;
    });
  const testable = visible.filter((r) => usable(r) && !(r.saved && isDefinition(r.saved) && catalog.data && !r.entry));
  const enabledCount = allRows.filter((r) => r.saved?.enabled).length;
  const loginCount = allRows.filter((r) => !usable(r) && !r.saved).length;

  const dialog = (() => {
    if (!editing) return null;
    const close = () => setEditing(null);
    if (editing === "torznab") return <TorznabDialog existing={null} onClose={close} />;
    const { saved, entry } = editing;
    if (saved && !isDefinition(saved)) return <TorznabDialog existing={saved} onClose={close} />;
    if (saved && catalog.isPending) return <EditDefinitionDialog existing={saved} onClose={close} />;
    return <DefinitionDialog entry={entry ?? null} existing={saved} onClose={close} />;
  })();

  return (
    <div className="page">
      <PageHeader
        title="Indexers"
        subtitle="Built-in sites Playfish searches itself, and Torznab feeds (Jackett, Prowlarr…)"
        actions={
          <>
            <Link className="btn btn-subtle" to="/indexers/search">
              <span className="btn-icon">{Icons.search}</span>
              <span>Manual search</span>
            </Link>
            <Button icon={Icons.plus} onClick={() => setEditing("torznab")}>
              Add Torznab feed
            </Button>
          </>
        }
      />
      <QueryView query={q}>
        {() => (
          <>
            <div className="toolbar ix-toolbar">
              <SearchInput value={filter} onChange={setFilter} placeholder="Filter sites and feeds…" />
              <Segmented
                value={view}
                onChange={setView}
                options={[
                  { key: "all", label: "All" },
                  { key: "enabled", label: `Enabled (${enabledCount})` },
                  { key: "failing", label: "Failing" },
                ]}
              />
              <label className="ix-login-toggle small">
                <input type="checkbox" checked={showLogin} onChange={(e) => setShowLogin(e.target.checked)} />
                Show sites that need a login{loginCount ? ` (${loginCount})` : ""}
              </label>
              <Button
                icon={Icons.pulse}
                loading={bulk !== null}
                disabled={bulk !== null || testable.length === 0}
                title="Test every usable row shown below"
                onClick={() => void testMany(testable)}
              >
                {bulk ? `Testing ${bulk.done}/${bulk.total}…` : `Test ${f || view !== "all" ? `${testable.length} shown` : `all (${testable.length})`}`}
              </Button>
            </div>
            {catalog.isError && (
              <div className="notice notice-warn">
                The list of built-in sites could not be loaded: {errorMessage(catalog.error)}{" "}
                <button className="link-btn" onClick={() => void catalog.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {catalog.isPending && <Loading label="Loading built-in sites…" />}
            {visible.length === 0 && !catalog.isPending ? (
              <EmptyState title="Nothing matches" hint={view === "enabled" ? "Click a power icon to enable a site." : undefined} />
            ) : (
              <div className="table-wrap">
                <table className="table indexers stack">
                  <thead>
                    <tr>
                      <th className="ix-toggle" aria-label="Enabled" />
                      <SortHeader k="status" sort={sort} onSort={onSort} className="ix-health">
                        <span className="sr-only">Status</span>
                      </SortHeader>
                      <SortHeader k="name" sort={sort} onSort={onSort}>
                        Name
                      </SortHeader>
                      <SortHeader k="type" sort={sort} onSort={onSort} className="hide-sm">
                        Type
                      </SortHeader>
                      <SortHeader k="privacy" sort={sort} onSort={onSort} className="hide-sm">
                        Privacy
                      </SortHeader>
                      <SortHeader k="priority" sort={sort} onSort={onSort} className="num hide-sm">
                        Priority
                      </SortHeader>
                      <SortHeader k="added" sort={sort} onSort={onSort} className="hide-sm ix-wide">
                        Added
                      </SortHeader>
                      <th className="hide-sm ix-wide">Categories</th>
                      <th className="col-actions" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <IndexerRow
                        key={r.key}
                        row={r}
                        catalogLoaded={catalog.data !== undefined}
                        testing={testing.has(r.key)}
                        siteTest={r.entry && !r.saved ? siteTests.tests[r.entry.id] : undefined}
                        onTest={() => void testOne(r)}
                        onEdit={() => setEditing({ saved: r.saved, entry: r.entry })}
                        onDelete={() => r.saved && setDeleting(r.saved)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </QueryView>
      {dialog}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          message={isDefinition(deleting) ? "Its settings are removed; the site stays in the list, turned off." : "Searches will no longer use this feed."}
          loading={remove.isPending}
          onConfirm={() => remove.mutate(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

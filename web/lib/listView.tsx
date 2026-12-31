// web/lib/listView.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Plex-style filtering and sorting for the library pages, remembered per library.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * Plex-style filtering and sorting for the library pages: one menu of quick filters ("Missing",
 * "4K") and fields to filter by ("Genre" → "Drama"), one menu of sort orders, and sortable table
 * headers. Choices are remembered per library in localStorage.
 */

export type Val = string | number;

export interface QuickFilter<T> {
  key: string;
  label: string;
  test: (t: T) => boolean;
}

export interface FieldFilter<T> {
  key: string;
  label: string;
  /** The item's value(s) for this field; nothing = not listed. */
  values: (t: T) => Val | Val[] | null | undefined;
  /** How the values are listed: by name (default), largest first (years), or most common first. */
  order?: "name" | "desc" | "count";
  format?: (v: string) => string;
}

export interface SortOption<T> {
  key: string;
  label: string;
  value: (t: T) => Val | null | undefined;
  /** Start descending (newest, biggest first) when picked. */
  desc?: boolean;
}

export interface ListConfig<T> {
  storageKey: string;
  id: (t: T) => number;
  /** Text the search box matches. */
  text: (t: T) => string;
  quick: QuickFilter<T>[];
  fields: FieldFilter<T>[];
  sorts: SortOption<T>[];
  defaultSort: string;
}

interface State {
  quick: string;
  filters: Record<string, string>;
  sort: string;
  desc: boolean;
  seed: number;
}

const RANDOM = "random";

/** "The Matrix" sorts as "Matrix", like Plex. */
export const titleSort = (s: string) => s.replace(/^(the|a|an)\s+/i, "").toLowerCase();

const asList = (v: Val | Val[] | null | undefined): Val[] => (v === null || v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]);

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function load<T>(c: ListConfig<T>): State {
  const fallback: State = { quick: "all", filters: {}, sort: c.defaultSort, desc: !!c.sorts.find((s) => s.key === c.defaultSort)?.desc, seed: 1 };
  try {
    const raw = localStorage.getItem(`blofish.list.${c.storageKey}`);
    if (!raw) return fallback;
    const s = { ...fallback, ...(JSON.parse(raw) as Partial<State>) };
    // Drop what this page no longer offers.
    if (s.quick !== "all" && !c.quick.some((q) => q.key === s.quick)) s.quick = "all";
    if (s.sort !== RANDOM && !c.sorts.some((x) => x.key === s.sort)) s.sort = fallback.sort;
    s.filters = Object.fromEntries(Object.entries(s.filters ?? {}).filter(([k]) => c.fields.some((f) => f.key === k)));
    return s;
  } catch {
    return fallback;
  }
}

/** A number from an id and a seed, the same each render: a stable random order. */
function shuffleKey(id: number, seed: number) {
  let h = (id * 2654435761) ^ (seed * 40503);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function useListView<T>(config: ListConfig<T>, items: T[] | undefined, search: string) {
  const [state, setState] = useState<State>(() => load(config));
  useEffect(() => {
    try {
      localStorage.setItem(`blofish.list.${config.storageKey}`, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [config.storageKey, state]);

  const shown = useMemo(() => {
    if (!items) return [];
    const needle = search.trim().toLowerCase();
    const quick = config.quick.find((q) => q.key === state.quick);
    const fields = Object.entries(state.filters).flatMap(([k, v]) => {
      const f = config.fields.find((x) => x.key === k);
      return f ? [{ f, v }] : [];
    });
    const list = items.filter(
      (t) =>
        (!quick || quick.test(t)) &&
        fields.every(({ f, v }) => asList(f.values(t)).some((x) => String(x) === v)) &&
        (!needle || config.text(t).toLowerCase().includes(needle)),
    );
    if (state.sort === RANDOM) return list.sort((a, b) => shuffleKey(config.id(a), state.seed) - shuffleKey(config.id(b), state.seed));
    const opt = config.sorts.find((s) => s.key === state.sort) ?? config.sorts[0];
    const dir = state.desc ? -1 : 1;
    const keyed = list.map((t) => ({ t, k: opt.value(t) }));
    keyed.sort((a, b) => {
      // Items without a value go last either way.
      const an = a.k === null || a.k === undefined || a.k === "";
      const bn = b.k === null || b.k === undefined || b.k === "";
      if (an || bn) return an === bn ? 0 : an ? 1 : -1;
      const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : collator.compare(String(a.k), String(b.k));
      return c * dir;
    });
    return keyed.map((x) => x.t);
  }, [items, search, state, config]);

  const setSort = (key: string) =>
    setState((s) => {
      if (key === RANDOM) return { ...s, sort: RANDOM, seed: s.sort === RANDOM ? s.seed + 1 : Date.now() % 100000 };
      if (s.sort === key) return { ...s, desc: !s.desc };
      return { ...s, sort: key, desc: !!config.sorts.find((x) => x.key === key)?.desc };
    });
  const setQuick = (quick: string) => setState((s) => ({ ...s, quick }));
  const setFilter = (field: string, value: string | null) =>
    setState((s) => {
      const filters = { ...s.filters };
      if (value === null) delete filters[field];
      else filters[field] = value;
      return { ...s, filters };
    });
  const clear = () => setState((s) => ({ ...s, quick: "all", filters: {} }));
  const filtered = state.quick !== "all" || Object.keys(state.filters).length > 0;

  return { config, items: items ?? [], shown, state, setSort, setQuick, setFilter, clear, filtered };
}

export type ListView<T> = ReturnType<typeof useListView<T>>;

// ------------------------------------------------------------------ menus

function Dropdown({ label, title, children, active }: { label: ReactNode; title: string; children: (close: () => void) => ReactNode; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="lv-dropdown" ref={ref}>
      <button type="button" className={`lv-trigger${active ? " active" : ""}`} title={title} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
        <svg className={`lv-caret${open ? " up" : ""}`} viewBox="0 0 10 6" width="10" height="6" aria-hidden>
          <path d="M0 0h10L5 6z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="lv-menu" role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function FilterMenu<T>({ view, close }: { view: ListView<T>; close: () => void }) {
  const { config, state } = view;
  const [field, setField] = useState<string | null>(null);
  const f = config.fields.find((x) => x.key === field);

  const values = useMemo(() => {
    if (!f) return [];
    const counts = new Map<string, number>();
    for (const t of view.items) for (const v of asList(f.values(t))) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
    const list = [...counts.entries()];
    if (f.order === "desc") list.sort((a, b) => collator.compare(b[0], a[0]));
    else if (f.order === "count") list.sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0]));
    else list.sort((a, b) => collator.compare(f.format?.(a[0]) ?? a[0], f.format?.(b[0]) ?? b[0]));
    return list;
  }, [f, view.items]);

  if (f) {
    const current = state.filters[f.key];
    return (
      <>
        <button type="button" className="lv-item lv-back" onClick={() => setField(null)}>
          ‹ {f.label}
        </button>
        <div className="lv-sep" />
        <div className="lv-scroll">
          <button type="button" className={`lv-item${current === undefined ? " on" : ""}`} onClick={() => (view.setFilter(f.key, null), close())}>
            Any {f.label.toLowerCase()}
          </button>
          {values.map(([v, n]) => (
            <button type="button" key={v} className={`lv-item${current === v ? " on" : ""}`} onClick={() => (view.setFilter(f.key, v), close())}>
              <span>{f.format?.(v) ?? v}</span>
              <span className="lv-count">{n}</span>
            </button>
          ))}
          {!values.length && <div className="lv-item muted">Nothing to filter by yet</div>}
        </div>
      </>
    );
  }
  const quick = [{ key: "all", label: "All" }, ...config.quick];
  return (
    <>
      {quick.map((q) => (
        <button type="button" key={q.key} className={`lv-item${state.quick === q.key ? " on" : ""}`} onClick={() => (view.setQuick(q.key), close())}>
          {q.label}
        </button>
      ))}
      {config.fields.length > 0 && <div className="lv-sep" />}
      {config.fields.map((x) => (
        <button type="button" key={x.key} className={`lv-item${state.filters[x.key] !== undefined ? " on" : ""}`} onClick={() => setField(x.key)}>
          <span>{x.label}</span>
          <span className="lv-count">›</span>
        </button>
      ))}
    </>
  );
}

const arrow = (desc: boolean) => (desc ? "↓" : "↑");

/** The filter menu, the sort menu, the count, the page's own options (`children`), and a chip per active field filter. */
export function ListControls<T>({ view, noun, children }: { view: ListView<T>; noun: [string, string]; children?: ReactNode }) {
  const { config, state } = view;
  const quickLabel = config.quick.find((q) => q.key === state.quick)?.label ?? "All";
  const sortLabel = state.sort === RANDOM ? "Randomly" : (config.sorts.find((s) => s.key === state.sort)?.label ?? "");
  const n = view.shown.length;
  return (
    <div className="lv-controls">
      <Dropdown label={quickLabel} title="Filter" active={state.quick !== "all"}>
        {(close) => <FilterMenu view={view} close={close} />}
      </Dropdown>
      <Dropdown
        label={
          <>
            By {sortLabel} {state.sort !== RANDOM && <span className="lv-dir">{arrow(state.desc)}</span>}
          </>
        }
        title="Sort"
      >
        {(close) => (
          <>
            {config.sorts.map((s) => (
              <button
                type="button"
                key={s.key}
                className={`lv-item${state.sort === s.key ? " on" : ""}`}
                // Picking the current order again flips it; the menu stays open to show that.
                onClick={() => (view.setSort(s.key), state.sort !== s.key && close())}
              >
                <span>{s.label}</span>
                {state.sort === s.key && <span className="lv-dir">{arrow(state.desc)}</span>}
              </button>
            ))}
            <button type="button" className={`lv-item${state.sort === RANDOM ? " on" : ""}`} onClick={() => view.setSort(RANDOM)} title="Pick again to shuffle">
              Randomly
            </button>
          </>
        )}
      </Dropdown>
      <span className="lv-total" title={view.filtered ? `${n} of ${view.items.length}` : undefined}>
        {n.toLocaleString()} {n === 1 ? noun[0] : noun[1]}
      </span>
      {children}
      {Object.entries(state.filters).map(([k, v]) => {
        const f = config.fields.find((x) => x.key === k);
        if (!f) return null;
        return (
          <button type="button" key={k} className="lv-chip" onClick={() => view.setFilter(k, null)} title="Remove this filter">
            {f.label}: {f.format?.(v) ?? v} <span aria-hidden>✕</span>
          </button>
        );
      })}
      {view.filtered && (
        <button type="button" className="lv-clear" onClick={view.clear}>
          Clear filters
        </button>
      )}
    </div>
  );
}

/** A table header that sorts by `sort`; clicking it again flips the order. */
export function SortTh<T>({ view, sort, children, className }: { view: ListView<T>; sort: string; children: ReactNode; className?: string }) {
  const on = view.state.sort === sort;
  return (
    <th
      className={`sortable${on ? " sorted" : ""}${className ? ` ${className}` : ""}`}
      aria-sort={on ? (view.state.desc ? "descending" : "ascending") : "none"}
      onClick={() => view.setSort(sort)}
    >
      {children}
      <span className="sort-arrow" aria-hidden>
        {on ? arrow(view.state.desc) : ""}
      </span>
    </th>
  );
}

// ------------------------------------------------------------------ shared field helpers

const languageNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" });
  } catch {
    return null;
  }
})();
export const languageName = (code: string) => {
  try {
    return languageNames?.of(code) ?? code;
  } catch {
    return code;
  }
};
export const decade = (year: number | null | undefined) => (year ? `${Math.floor(year / 10) * 10}s` : null);
export const resolutionLabel = (r: number | undefined) => (!r ? null : r >= 2160 ? "4K" : r >= 1080 ? "1080p" : r >= 720 ? "720p" : "SD");

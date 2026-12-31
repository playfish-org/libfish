// web/components/ui.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Shared UI pieces: buttons, badges, posters, dialogs, tabs and form fields.

import type { LibraryKind } from "../api/types";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { errorMessage } from "../lib/format";
import { img } from "../lib/images";

type Variant = "primary" | "ghost" | "danger" | "subtle";

export function Button({
  variant = "subtle",
  size,
  loading,
  icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm";
  loading?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", className ?? ""].join(" ")}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner small /> : icon ? <span className="btn-icon">{icon}</span> : null}
      {children && <span>{children}</span>}
    </button>
  );
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "accent";

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span className={small ? "spinner spinner-sm" : "spinner"} aria-label="Loading" />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="state">
      <Spinner />
      <p className="muted">{label}</p>
    </div>
  );
}

export function EmptyState({ title, hint, action, icon = "🔍" }: { title: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="state empty">
      <div className="state-icon" aria-hidden>
        {icon}
      </div>
      <h3>{title}</h3>
      {hint && <p className="muted">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="state error-state">
      <div className="state-icon" aria-hidden>
        ⚠
      </div>
      <h3>Something went wrong</h3>
      <p className="muted">{errorMessage(error)}</p>
      {retry && <Button onClick={retry}>Try again</Button>}
    </div>
  );
}

/** Renders loading / error states for a query, then children with the data. */
export function QueryView<T>({
  query,
  children,
  loadingLabel,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  loadingLabel?: string;
}) {
  if (query.isPending) return <Loading label={loadingLabel} />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  noFade,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Skip the fade-in, for a dialog that replaces another one (a step in a multi-step flow). */
  noFade?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // (Drawn at the end of the page, not where it's used: a layer it's opened from, such as a TV detail
  // page's info, would otherwise put whatever comes after that layer on top of it.)
  return createPortal(
    <div className={noFade ? "modal-backdrop no-fade" : "modal-backdrop"} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? "modal modal-wide" : "modal"} role="dialog" aria-modal tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export interface ConfirmOption { key: string; label: string; hint?: string; default?: boolean }

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  options = [],
  danger = true,
  loading,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  options?: ConfirmOption[];
  danger?: boolean;
  loading?: boolean;
  onConfirm: (opts: Record<string, boolean>) => void;
  onClose: () => void;
}) {
  const [vals, setVals] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(options.map((o) => [o.key, o.default ?? false])),
  );
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={() => onConfirm(vals)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p>{message}</p>
      {options.map((o) => (
        <Checkbox
          key={o.key}
          label={o.label}
          hint={o.hint}
          checked={vals[o.key] ?? false}
          onChange={(v) => setVals((s) => ({ ...s, [o.key]: v }))}
        />
      ))}
    </Modal>
  );
}

export function Checkbox({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={disabled ? "check disabled" : "check"}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small className="muted">{hint}</small>}
      </span>
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <label className={disabled ? "toggle disabled" : "toggle"} title={title}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden>
        <span className="toggle-thumb" />
      </span>
      {label && <span className="toggle-label">{label}</span>}
    </label>
  );
}

/** A small bookmark-style monitored toggle used in tables. */
export function MonitorButton({ monitored, onChange, disabled }: { monitored: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      className={monitored ? "monitor-btn on" : "monitor-btn"}
      onClick={() => onChange(!monitored)}
      disabled={disabled}
      title={monitored ? "Monitored (click to unmonitor)" : "Unmonitored (click to monitor)"}
      aria-pressed={monitored}
    >
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
        <path d="M4 1.5h8a.5.5 0 0 1 .5.5v12.3a.3.3 0 0 1-.48.24L8 11.6l-4.02 2.94a.3.3 0 0 1-.48-.24V2a.5.5 0 0 1 .5-.5z" />
      </svg>
    </button>
  );
}

export function Field({ label, hint, children, wide }: { label: ReactNode; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={wide ? "field field-wide" : "field"}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

export function Progress({ value, tone }: { value: number; tone?: Tone }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={`progress progress-${tone ?? "accent"}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Tabs<K extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: K; label: ReactNode }[];
  active: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={t.key === active}
          className={t.key === active ? "tab active" : "tab"}
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: ReactNode; title?: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.key} className={o.key === value ? "active" : ""} onClick={() => onChange(o.key)} title={o.title}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <div className="pagination">
      <span className="muted">
        {(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total}
      </span>
      <div className="pagination-btns">
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          ‹ Prev
        </Button>
        <span className="muted">
          {page} / {pages}
        </span>
        <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next ›
        </Button>
      </div>
    </div>
  );
}

/** A poster or cover, through the image cache; `width` is about how wide it shows (grids: 300). */
export function Poster({ url, title, className, width = 300, kind }: { url: string | null; title: string; className?: string; width?: number; kind?: LibraryKind }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    const initials = title
      .split(/\s+/)
      .filter((w) => /^[\p{L}\p{N}]/u.test(w))
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("");
    return (
      <div className={`poster poster-empty ${className ?? ""}`} aria-label={title}>
        <span>{initials || "?"}</span>
      </div>
    );
  }
  return (
    <img
      className={`poster ${className ?? ""}`}
      src={img(url, width, kind) ?? undefined}
      alt={title}
      loading="lazy"
      decoding="async"
      // (Playfish on a TV fades posters in once they're there.)
      onLoad={(e) => e.currentTarget.classList.add("loaded")}
      onError={() => setFailed(true)}
    />
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="search-input">
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button className="icon-btn" onClick={() => onChange("")} aria-label="Clear search">
          ✕
        </button>
      )}
    </div>
  );
}

/** Debounces a value; used for search boxes that hit the API. */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

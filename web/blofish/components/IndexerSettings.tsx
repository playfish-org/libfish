// web/blofish/components/IndexerSettings.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Form controls for the per-site settings of a built-in indexer definition.

import type { ReactNode } from "react";
import type { CatalogEntry, DefinitionSetting, SettingValue } from "@libfish/web/api/types";
import { Checkbox, Field } from "@libfish/web/components/ui";

// Controls for the settings of a built-in site (a Cardigann definition from the catalog).

export type SettingValues = Record<string, SettingValue>;

/** info* settings are help text only; they never carry a value. */
export const isInfoSetting = (s: DefinitionSetting) => s.type.startsWith("info");

/** Info settings with no text of their own: the UI shows a standard sentence (null = hide). */
const STANDARD_INFO: Record<string, { title: string; text: string } | null> = {
  info_flaresolverr: {
    title: "Cloudflare",
    text: "This site may sit behind Cloudflare's bot check. Playfish gets past it with FlareSolverr when one is set up in Settings → General.",
  },
  info_cookie: { title: "Cookie", text: "This site signs in with a browser cookie, which Playfish doesn't support yet." },
  info_useragent: { title: "User agent", text: "This site may expect the same user agent as the browser you use it from." },
  info_category_8000: null,
};

const truthy = (v: unknown) => v === true || (typeof v === "string" && v.trim().toLowerCase() === "true");

/** Coerces a stored or default value to the shape the setting's control works with. */
function coerce(s: DefinitionSetting, v: SettingValue | null | undefined): SettingValue {
  switch (s.type) {
    case "checkbox":
      return truthy(v);
    case "multi-select":
      return Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : [];
    case "select": {
      const opts = s.options ?? [];
      const str = Array.isArray(v) ? v[0] : v == null ? undefined : String(v);
      if (str !== undefined && (opts.length === 0 || opts.some((o) => o.value === str))) return str;
      return opts[0]?.value ?? "";
    }
    default:
      return Array.isArray(v) ? v.join(",") : v == null ? "" : String(v);
  }
}

/** Values for every non-info setting of a site: the stored value when there is one, else the default. */
export function initialSettings(entry: CatalogEntry, stored?: SettingValues): SettingValues {
  const out: SettingValues = {};
  for (const s of entry.settings) {
    if (isInfoSetting(s)) continue;
    out[s.name] = coerce(s, stored && s.name in stored ? stored[s.name] : s.default);
  }
  return out;
}

/** Human-readable form of a stored value (for definitions no longer in the catalog). */
export function displayValue(v: SettingValue): string {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  return v === "" ? "—" : v;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Renders the HTML help text of an info setting through a tiny safe subset: line breaks, bold and italic.
 * Every other tag is dropped (its text kept); nothing is ever inserted as HTML.
 */
function SafeHtml({ html }: { html: string }) {
  const out: ReactNode[] = [];
  let bold = 0;
  let italic = 0;
  html.split(/(<[^>]*>)/g).forEach((part, i) => {
    if (!part) return;
    const tag = /^<\s*(\/)?\s*([a-z0-9]+)/i.exec(part);
    if (part.startsWith("<")) {
      if (!tag) return;
      const close = Boolean(tag[1]);
      const name = tag[2].toLowerCase();
      if (name === "br" || (close && (name === "p" || name === "div" || name === "li"))) out.push(<br key={i} />);
      else if (name === "b" || name === "strong") bold = Math.max(0, bold + (close ? -1 : 1));
      else if (name === "i" || name === "em") italic = Math.max(0, italic + (close ? -1 : 1));
      return;
    }
    let node: ReactNode = decodeEntities(part);
    if (italic) node = <em>{node}</em>;
    if (bold) node = <strong>{node}</strong>;
    out.push(<span key={i}>{node}</span>);
  });
  return <>{out}</>;
}

function InfoBox({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="setting-info">
      {title && <div className="setting-info-title">{title}</div>}
      <div className="setting-info-text">{children}</div>
    </div>
  );
}

/** One control for a site setting, chosen by its type. Returns null for settings that show nothing. */
export function SettingControl({
  setting: s,
  value,
  onChange,
}: {
  setting: DefinitionSetting;
  value: SettingValue | undefined;
  onChange: (v: SettingValue) => void;
}) {
  const label = s.label?.trim() || s.name;

  if (isInfoSetting(s)) {
    const key = s.type in STANDARD_INFO ? s.type : s.name in STANDARD_INFO ? s.name : null;
    if (key !== null) {
      const std = STANDARD_INFO[key];
      return std ? <InfoBox title={s.label?.trim() || std.title}>{std.text}</InfoBox> : null;
    }
    if (typeof s.default !== "string" || !s.default.trim()) return null;
    return (
      <InfoBox title={s.label?.trim()}>
        <SafeHtml html={s.default} />
      </InfoBox>
    );
  }

  const v = coerce(s, value);
  switch (s.type) {
    case "checkbox":
      return (
        <div className="field-wide">
          <Checkbox label={label} checked={v === true} onChange={onChange} />
        </div>
      );
    case "select":
      return (
        <Field label={label}>
          <select value={String(v)} onChange={(e) => onChange(e.target.value)}>
            {(s.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      );
    case "multi-select": {
      const cur = v as string[];
      return (
        <div className="field field-wide">
          <span className="field-label">{label}</span>
          <div className="chips">
            {(s.options ?? []).map((o) => {
              const on = cur.includes(o.value);
              return (
                <button
                  type="button"
                  key={o.value}
                  aria-pressed={on}
                  className={on ? "chip chip-btn active" : "chip chip-btn"}
                  onClick={() => onChange(on ? cur.filter((x) => x !== o.value) : [...cur, o.value])}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    case "password":
      return (
        <Field label={label}>
          <input type="password" value={String(v)} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" />
        </Field>
      );
    default:
      // "text", and any type this UI doesn't know yet
      return (
        <Field label={label}>
          <input value={String(v)} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
      );
  }
}

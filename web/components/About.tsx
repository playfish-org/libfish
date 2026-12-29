// web/components/About.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The About dialog both apps show: name, version, and an update when there is one.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Spinner } from "./ui";
import type { TvBridge } from "../lib/remote";

/** What the server says it is (GET /api/about on both apps). */
export interface AboutInfo {
  name: string;
  version: string;
  build: string;
}

/** An update there is: what it's called, and what UPDATE does. */
export interface UpdateOffer {
  /** Which update ("tv:0.4.0", "web:<build>"): one declined at start-up isn't offered there again. */
  id: string;
  title: string;
  detail?: string;
  install: () => void;
}

/** Whether there's something newer, as the dialog shows it. */
export type AboutStatus =
  | { state: "checking" }
  | { state: "current" }
  | { state: "available"; title: string; detail?: string; action: string }
  | { state: "error"; message: string };

/** This page's own version and build (vite.config.ts puts them in at build time). */
export const PAGE_VERSION: string = import.meta.env.FISH_VERSION ?? "0.0.0";
export const PAGE_BUILD: string = import.meta.env.FISH_BUILD ?? "dev";

/** "1a2b3c4d" stays; "1a2b3c4d-dirty-202612271530" becomes "1a2b3c4d+"; "dev" stays. */
export function shortBuild(build: string): string {
  const m = /^([0-9a-f]{7,})(-dirty.*)?$/.exec(build);
  return m ? m[1].slice(0, 8) + (m[2] ? "+" : "") : build;
}

/**
 * A newer build of the web app on the server than this page (deployed since it was loaded, as
 * happens to a TV left on for days, or a tab left open): UPDATE reloads the page with it.
 * A development build (or a server without /api/about) never has one.
 */
export async function newerWebBuild(name: string): Promise<UpdateOffer | null> {
  const r = await fetch("/api/about", { cache: "no-store", credentials: "same-origin" });
  if (!r.ok) throw new Error(`the server answered ${r.status}`);
  const info = (await r.json()) as AboutInfo;
  if (info.build === "dev" || PAGE_BUILD === "dev" || info.build === PAGE_BUILD) return null;
  return {
    id: `web:${info.build}`,
    title: info.version === PAGE_VERSION ? `A newer build of ${name} is ready` : `${name} ${info.version} is ready`,
    detail: `It's on the server already: updating reloads ${name} with it.`,
    install: () => window.location.reload(),
  };
}

/** "0.3.0" → 300, as the Android TV apps make their versionCode; null if it isn't one. */
export function versionCode(v: string): number | null {
  const p = v.split(".").map(Number);
  return p.length === 3 && p.every((n) => Number.isInteger(n) && n >= 0) ? p[0] * 10000 + p[1] * 100 + p[2] : null;
}

interface GitHubRelease {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  body: string | null;
  assets: { name: string }[];
}

/**
 * A newer release of the Android TV app this page runs in (`tv`, the app's bridge: on GitHub,
 * `repo`'s releases tagged `tag` + version, with an APK attached) than the app: UPDATE has the app
 * download and install it (the app looks again itself, in its own repository only). Null outside
 * the app.
 */
export async function newerTvApp(o: { tv: TvBridge | null; repo: string; tag: string; name: string; fresh?: boolean }): Promise<UpdateOffer | null> {
  const tv = o.tv;
  const have = tv?.appVersion?.();
  if (!tv || !have) return null;
  // (GitHub is asked at most every half hour, unless About asks: `fresh`.)
  if (!o.fresh && tvLook && Date.now() - tvLook.at < GITHUB_AGAIN_MS) return tvLook.found;
  let found: UpdateOffer | null = null;
  try {
    found = await askGitHub(tv, have, o);
  } catch (e) {
    // (About says why; the look in the background goes on to the server's build.)
    if (o.fresh) throw e;
  }
  tvLook = { at: Date.now(), found };
  return found;
}

/** GitHub's newest TV app release, when it was last asked. */
let tvLook: { at: number; found: UpdateOffer | null } | null = null;
const GITHUB_AGAIN_MS = 30 * 60_000;

async function askGitHub(tv: TvBridge, have: string, o: { repo: string; tag: string; name: string }): Promise<UpdateOffer | null> {
  const r = await fetch(`https://api.github.com/repos/${o.repo}/releases?per_page=30`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  let best: { version: string; notes: string; code: number } | null = null;
  for (const rel of (await r.json()) as GitHubRelease[]) {
    if (rel.draft || rel.prerelease || !rel.tag_name.startsWith(o.tag) || !rel.assets.some((a) => a.name.endsWith(".apk"))) continue;
    const version = rel.tag_name.slice(o.tag.length);
    const code = versionCode(version);
    if (code !== null && (!best || code > best.code)) best = { version, notes: (rel.body ?? "").trim(), code };
  }
  if (!best || best.code <= (versionCode(have) ?? 0)) return null;
  return {
    id: `tv:${best.version}`,
    title: `${o.name} for Android TV ${best.version} is available`,
    detail: best.notes || undefined,
    // (The app before installUpdate has only "check", which offers it again.)
    install: () => (tv.installUpdate ? tv.installUpdate() : tv.checkForUpdate?.()),
  };
}

/** The dialog's status from a look for updates (loading, failed, or what it found). */
export function statusOf(q: { isLoading: boolean; error: unknown; data: UpdateOffer | null | undefined }): AboutStatus {
  if (q.data) return { state: "available", title: q.data.title, detail: q.data.detail, action: "Update" };
  if (q.isLoading) return { state: "checking" };
  if (q.error) return { state: "error", message: q.error instanceof Error ? q.error.message : String(q.error) };
  return { state: "current" };
}

const SKIPPED = "fish.update.skipped";
/** Looks at most this often (coming back to the front again and again asks once)… */
const AGAIN_MS = 60_000;
/** …and this often while the app stays on the screen (a TV left on finds a deploy). */
const EVERY_MS = 10 * 60_000;
/** When it last looked, and what it found (kept while the page is: the app's frame comes and goes). */
let lastLook = 0;
let lastFound: UpdateOffer | null = null;
/** Updates About has shown since the page loaded: the start-up popup doesn't ask about them too. */
const seen = new Set<string>();

/** About showed this update (so the start-up popup needn't). */
export function sawUpdate(offer: UpdateOffer | null | undefined) {
  if (offer) seen.add(offer.id);
}

/**
 * Looking for updates when the app starts, when it comes back to the front, and every ten minutes
 * while it's on the screen (at most once a minute; the TV app's own releases on GitHub at most
 * every half hour), in the background: the app carries on loading and running meanwhile. An update found is
 * `offer`, for the start-up popup, unless it's one declined there before (`decline`: not offered
 * at start-up again, though About still shows it; closing the popup any way declines) or `paused` (e.g. while a video plays: it
 * waits). Failures say nothing: About shows them.
 */
export function useLaunchUpdate(find: () => Promise<UpdateOffer | null>, paused = false): { offer: UpdateOffer | null; decline: () => void } {
  const [found, setFound] = useState<UpdateOffer | null>(lastFound);
  const [skipped, setSkipped] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SKIPPED) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const findRef = useRef(find);
  useEffect(() => {
    findRef.current = find;
  });
  useEffect(() => {
    let live = true;
    const look = () => {
      if (Date.now() - lastLook < AGAIN_MS) return;
      lastLook = Date.now();
      findRef
        .current()
        .then((o) => {
          lastFound = o;
          if (live) setFound(o);
        })
        .catch(() => undefined);
    };
    // (After the page's own first requests: the look waits its turn.)
    const first = window.setTimeout(look, 1500);
    const onShow = () => document.visibilityState === "visible" && look();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    const every = window.setInterval(onShow, EVERY_MS);
    return () => {
      live = false;
      window.clearTimeout(first);
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, []);
  const offer = found && !paused && !skipped.includes(found.id) && !seen.has(found.id) ? found : null;
  return {
    offer,
    decline: () => {
      if (!found) return;
      const next = [...skipped.filter((id) => id !== found.id), found.id].slice(-20);
      setSkipped(next);
      try {
        localStorage.setItem(SKIPPED, JSON.stringify(next));
      } catch {
        /* (private browsing: asked again next time) */
      }
    },
  };
}

/**
 * The About dialog: the app's mark, name and version, extra lines (another part's version), and
 * whether there's an update, with UPDATE when there is and CLOSE. Escape (a remote's Back) or a
 * click outside closes it. Uses the shared dialog classes, so a TV keeps the focus inside it.
 */
export function AboutDialog({
  name,
  mark,
  version,
  build,
  lines,
  status,
  updating,
  onUpdate,
  onClose,
  site = "https://playfish.org",
  owner = "Michael Mattsson",
  closeLabel = "Close",
  extra,
  notice = "This product uses the TMDB API but is not endorsed or certified by TMDB.",
}: {
  name: string;
  mark: ReactNode;
  version: string;
  build?: string;
  lines?: ReactNode[];
  status: AboutStatus;
  updating?: boolean;
  onUpdate?: () => void;
  onClose: () => void;
  site?: string;
  owner?: string;
  /** CLOSE's label ("No thanks" when the dialog asks about an update at start-up). */
  closeLabel?: string;
  /** Under the buttons: something more the app offers here (the TV app's "Change address…"). */
  extra?: ReactNode;
  /** Small print above the foot: TMDB's attribution (its terms ask for it where its data shows). */
  notice?: ReactNode;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const update = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const available = status.state === "available";
  // Closed, the focus goes back to what opened it (when that's still there).
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      if (opener && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // The button to press: UPDATE when there's one, else CLOSE (moves when the check finishes,
  // unless the focus has gone elsewhere in the dialog already).
  useEffect(() => {
    const active = document.activeElement;
    if (active && dialog.current?.contains(active) && active !== close.current && active !== dialog.current) return;
    (available ? update.current : close.current)?.focus({ preventScroll: true });
  }, [available]);
  const host = site.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div className="modal-backdrop about-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal about" role="dialog" aria-modal aria-labelledby="about-name" tabIndex={-1} ref={dialog}>
        <div className="about-hero">
          <div className="about-mark">{mark}</div>
          <h2 id="about-name" className="about-name">
            {name}
          </h2>
          <div className="about-version">
            <span className="about-pill">Version {version}</span>
            {build && build !== "dev" && (
              <span className="about-build" title={`Build ${build}`}>
                build {shortBuild(build)}
              </span>
            )}
          </div>
          {lines?.map((l, i) => (
            <div key={i} className="about-line">
              {l}
            </div>
          ))}
        </div>
        <div className={`about-status about-${status.state}`} role="status" aria-live="polite">
          <span className="about-status-icon" aria-hidden>
            {status.state === "checking" ? <Spinner small /> : status.state === "current" ? "✓" : status.state === "available" ? "↑" : "!"}
          </span>
          <span className="about-status-text">
            {status.state === "checking" && "Checking for updates…"}
            {status.state === "current" && "Up to date"}
            {status.state === "available" && (
              <>
                <strong>{status.title}</strong>
                {status.detail && <span className="about-detail">{status.detail}</span>}
              </>
            )}
            {status.state === "error" && <>Couldn't check for updates: {status.message}</>}
          </span>
        </div>
        <div className="about-buttons">
          {available && (
            <button ref={update} type="button" className="btn btn-primary about-btn" onClick={onUpdate} disabled={updating}>
              {updating ? <Spinner small /> : null}
              <span>{status.action}</span>
            </button>
          )}
          <button ref={close} type="button" className={available ? "btn btn-subtle about-btn" : "btn btn-primary about-btn"} onClick={onClose}>
            <span>{closeLabel}</span>
          </button>
        </div>
        {extra && <div className="about-extra">{extra}</div>}
        {notice && <p className="about-notice">{notice}</p>}
        <div className="about-foot">
          <a href={site} target="_blank" rel="noreferrer">
            {host}
          </a>
          <span>
            © {new Date().getFullYear()} {owner}
          </span>
        </div>
      </div>
    </div>
  );
}

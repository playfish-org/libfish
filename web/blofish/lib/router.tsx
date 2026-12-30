// web/blofish/lib/router.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Links and navigation for Blofish's pages, under whatever path the app shows them at.

import { useCallback } from "react";
import { Link as RouterLink, Navigate as RouterNavigate, useNavigate as useRouterNavigate, type LinkProps, type NavigateOptions, type NavigateProps, type To } from "react-router";

/** Where the app shows Blofish's pages: "" in Blofish itself; in Playfish, the path they sit under. */
let routeBase = "";

/** Sets where Blofish's pages are (once, before they render): e.g. "/blofish". */
export function setRouteBase(base: string) {
  routeBase = base.replace(/\/+$/, "");
}

/** What the app around the pages offers them. */
export interface Host {
  /** Blofish's pages for managing the library (Movies, Series, Activity…) are there to link to. */
  libraryPages: boolean;
  /** Where a title in the library is watched, in the app (none: it isn't). */
  watch: ((mediaType: "movie" | "tv", id: number) => string) | null;
}

/** Blofish itself: its library pages, nowhere to watch. */
export const host: Host = { libraryPages: true, watch: null };

/** Says what the app offers (once, before the pages render). */
export function setHost(h: Partial<Host>) {
  Object.assign(host, h);
}

/** A path of Blofish's pages ("/movies/3") as the app has it ("/blofish/movies/3"). */
export const at = (path: string) => (routeBase && path.startsWith("/") ? routeBase + path : path);

const fix = (to: To): To => (typeof to === "string" ? at(to) : to.pathname ? { ...to, pathname: at(to.pathname) } : to);

/** react-router's Link, for Blofish's paths. */
export function Link({ to, ...rest }: LinkProps) {
  return <RouterLink to={fix(to)} {...rest} />;
}

/** react-router's Navigate, for Blofish's paths. */
export function Navigate({ to, ...rest }: NavigateProps) {
  return <RouterNavigate to={fix(to)} {...rest} />;
}

/** react-router's useNavigate, for Blofish's paths. */
export function useNavigate() {
  const navigate = useRouterNavigate();
  return useCallback(
    (to: To | number, options?: NavigateOptions) => {
      if (typeof to === "number") void navigate(to);
      else void navigate(fix(to), options);
    },
    [navigate],
  );
}

// web/src/components/MediaHero.tsx
// Blofish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Backdrop and poster header shared by the movie, series, artist and album pages.

import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { Icons } from "./icons";
import { Poster } from "./ui";
import { img } from "../lib/images";
import type { LibraryKind } from "../api/types";

/** Backdrop + poster header shared by the movie, series, artist and album pages. */
export default function MediaHero({
  title,
  year,
  posterUrl,
  backdropUrl,
  badges,
  facts,
  actions,
  children,
  square,
  kind,
}: {
  title: string;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  badges?: ReactNode;
  facts?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** Square artwork (artists, album covers) instead of a 2:3 poster. */
  square?: boolean;
  /** The library kind, for the image cache setting. */
  kind?: LibraryKind;
}) {
  const navigate = useNavigate();
  return (
    <>
      <div className="hero hero-short" style={backdropUrl ? { backgroundImage: `url("${img(backdropUrl, 1280, kind)}")` } : undefined}>
        <div className="hero-shade" />
        <button className="hero-back icon-btn" onClick={() => navigate(-1)} aria-label="Back">
          {Icons.back}
        </button>
      </div>
      <div className="detail-body">
        <Poster url={posterUrl} title={title} width={500} kind={kind} className={square ? "detail-poster poster-square" : "detail-poster"} />
        <div className="detail-main">
          {badges && <div className="detail-badges">{badges}</div>}
          <h1 className="detail-title">
            {title} {year && <span className="muted">({year})</span>}
          </h1>
          {facts && <div className="detail-facts">{facts}</div>}
          {actions && <div className="detail-actions">{actions}</div>}
          {children}
        </div>
      </div>
    </>
  );
}

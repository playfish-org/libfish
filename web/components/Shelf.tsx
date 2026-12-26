// web/src/components/Shelf.tsx
// Blofish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A titled horizontal scroller with snap points and arrow buttons.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icons } from "./icons";

/** A titled horizontal scroller: native scroll with snap points, plus arrow buttons on wide screens. */
export default function Shelf({ title, children }: { title: ReactNode; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, children]);

  const page = (dir: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.85, 200), behavior: "smooth" });
  };

  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        {!(edges.start && edges.end) && (
          <div className="shelf-arrows">
            <button className="icon-btn" onClick={() => page(-1)} disabled={edges.start} aria-label="Scroll left">
              {Icons.chevronLeft}
            </button>
            <button className="icon-btn" onClick={() => page(1)} disabled={edges.end} aria-label="Scroll right">
              {Icons.chevron}
            </button>
          </div>
        )}
      </div>
      <div className="shelf-track" ref={track} onScroll={measure}>
        {children}
      </div>
    </section>
  );
}

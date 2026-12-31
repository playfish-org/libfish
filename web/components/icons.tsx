// web/components/icons.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Blofish pufferfish mark and the app's other SVG icons.

import type { ReactNode } from "react";

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const Icons = {
  /** Live TV: a television with an aerial. */
  live: (
    <Svg>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M8 3l4 5 4-5" />
    </Svg>
  ),
  discover: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </Svg>
  ),
  requests: (
    <Svg>
      <path d="M5 4h14v16l-7-4-7 4z" />
    </Svg>
  ),
  movies: (
    <Svg>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" />
    </Svg>
  ),
  tv: (
    <Svg>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M8 21h8M9 2l3 4 3-4" />
    </Svg>
  ),
  wanted: (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" />
    </Svg>
  ),
  activity: (
    <Svg>
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </Svg>
  ),
  torrents: (
    <Svg>
      <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
    </Svg>
  ),
  indexers: (
    <Svg>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </Svg>
  ),
  settings: (
    <Svg>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </Svg>
  ),
  system: (
    <Svg>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3" />
    </Svg>
  ),
  search: (
    <Svg>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Svg>
  ),
  user: (
    <Svg>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </Svg>
  ),
  info: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.01" />
    </Svg>
  ),
  logout: (
    <Svg>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
    </Svg>
  ),
  menu: (
    <Svg>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  ),
  plus: (
    <Svg>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  ),
  refresh: (
    <Svg>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4" />
    </Svg>
  ),
  trash: (
    <Svg>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </Svg>
  ),
  pause: (
    <Svg>
      <path d="M8 5v14M16 5v14" />
    </Svg>
  ),
  play: (
    <Svg>
      <path d="M7 4.5v15l12-7.5z" />
    </Svg>
  ),
  person: (
    <Svg>
      <path d="M11 4l-6 6 6 6" />
    </Svg>
  ),
  grid: (
    <Svg>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </Svg>
  ),
  list: (
    <Svg>
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </Svg>
  ),
  download: (
    <Svg>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </Svg>
  ),
  back: (
    <Svg>
      <path d="M15 5l-7 7 7 7" />
    </Svg>
  ),
  chevron: (
    <Svg>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  ),
  edit: (
    <Svg>
      <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />
    </Svg>
  ),
  bolt: (
    <Svg>
      <path d="M13 3L5 13h6l-1 8 8-10h-6z" />
    </Svg>
  ),
  check: (
    <Svg>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  ),
  alert: (
    <Svg>
      <path d="M12 3.5L2.5 20h19z" />
      <path d="M12 10v4.5M12 17.5v.01" />
    </Svg>
  ),
  power: (
    <Svg>
      <path d="M12 3v8" />
      <path d="M6.3 7.2a8 8 0 1 0 11.4 0" />
    </Svg>
  ),
  external: (
    <Svg>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </Svg>
  ),
  pulse: (
    <Svg>
      <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />
    </Svg>
  ),
  tag: (
    <Svg>
      <path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z" />
      <circle cx="8.5" cy="8.5" r="1.4" />
    </Svg>
  ),
  ticket: (
    <Svg>
      <path d="M3 6.5h18v3.5a2 2 0 0 0 0 4v3.5H3V14a2 2 0 0 0 0-4z" />
      <path d="M14.5 7v10" strokeDasharray="1.5 2.5" />
    </Svg>
  ),
  cloud: (
    <Svg>
      <path d="M7 18.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.3 9.6 4.5 4.5 0 0 0 7 18.5z" />
    </Svg>
  ),
  disc: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.5" />
    </Svg>
  ),
  star: (
    <Svg>
      <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" />
    </Svg>
  ),
  clock: (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Svg>
  ),
  close: (
    <Svg>
      <path d="M7 7l10 10M17 7L7 17" />
    </Svg>
  ),
  kids: (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8" />
      <path d="M9 9.5h.01M15 9.5h.01" />
    </Svg>
  ),
  music: (
    <Svg>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </Svg>
  ),
  headphones: (
    <Svg>
      <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <rect x="17" y="14" width="4" height="6" rx="1.5" />
    </Svg>
  ),
  book: (
    <Svg>
      <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" />
      <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19" />
    </Svg>
  ),
  chevronLeft: (
    <Svg>
      <path d="M15 6l-6 6 6 6" />
    </Svg>
  ),
};

/** The Blofish mark: a pufferfish. */
export function BlofishMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="blofish-mark">
      <path d="M22.6 16.5 30.2 11.4c.5-.3 1 .1.9.6l-1.2 4.5 1.2 4.5c.1.5-.4.9-.9.6z" fill="var(--mark-fin)" />
      <path d="M5.5 19.9 3.5 22.8 7.1 22.6z M8.4 23.9 8.2 27.5 11.1 25.5z M13.0 26.0 14.5 29.2 16.0 26.0z M17.9 25.5 20.9 27.5 20.6 23.9z M21.9 22.6 25.5 22.8 23.5 19.9z M23.5 13.1 25.5 10.2 21.9 10.4z M20.6 9.1 20.9 5.5 17.9 7.5z M16.0 7.0 14.5 3.8 13.0 7.0z M11.1 7.5 8.2 5.5 8.4 9.1z M7.1 10.4 3.5 10.2 5.5 13.1z" fill="var(--mark-spike)" />
      <circle cx="14.5" cy="16.5" r="9.6" fill="var(--mark-body)" />
      <ellipse cx="14" cy="20.6" rx="7.2" ry="4.3" fill="var(--mark-belly)" />
      <circle cx="17.4" cy="11.6" r="1.1" fill="var(--mark-spot)" />
      <circle cx="20.4" cy="14.4" r=".85" fill="var(--mark-spot)" />
      <circle cx="15.2" cy="13.9" r=".7" fill="var(--mark-spot)" />
      <path d="M16.6 18.2c1.6-1.4 3.7-1.5 4.6-.6-.9 1.6-3 2.3-4.6.6z" fill="var(--mark-fin)" />
      <circle cx="10.2" cy="13.7" r="2.7" fill="#fff" />
      <circle cx="9.7" cy="13.9" r="1.45" fill="var(--mark-pupil)" />
      <circle cx="9.2" cy="13.3" r=".45" fill="#fff" />
      <ellipse cx="5.4" cy="17.8" rx=".8" ry=".95" fill="var(--mark-pupil)" />
    </svg>
  );
}

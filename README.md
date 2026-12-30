# Libfish

The code Blofish and Playfish share, from
[playfish.org](https://playfish.org). Blofish finds, downloads and organises a media library;
Playfish plays it. Each includes Libfish as a git submodule at `libfish/`.

## What's here

| Path | What it is |
|---|---|
| `crates/libfish-model` | The library's data model (films, series, episodes, music, books, libraries) as Blofish's API serves it. With `--features ts` it writes the TypeScript types in `web/api/generated` |
| `crates/blofish-client` | Playfish's client for Blofish's API: the library, pictures and the change feed, with an API key |
| `crates/libfish-images` | The picture cache: fetches from known image hosts, resizes and keeps pictures on disk |
| `crates/libfish-scan` | What a library scan reads from the media folders, without a database: video files (no samples or extras), names to titles, years and episode numbers, release names and qualities, TMDB matches and age ratings, music folder layouts and tags, and a frame from a video as its picture. Blofish's scan and Playfish's own use it |
| `android/` | The TV shell Playfish's Android TV app is made from (`tvshell`: the web app full screen, its address, the remote's Back, updates from GitHub) and its release script |
| `deploy/unraid/` | Deploying an app to an Unraid server: send the sources, build there, recreate containers from their templates ([README](deploy/unraid/README.md)) |
| `web/` | Web pieces both web apps use (TypeScript and React source, the npm package `@libfish/web`): UI components (the About dialog among them), the TV remote's navigation and TV layout (`lib/remote.ts`, `remote.css`), the shared stylesheet, formatting, list filters and sorting, and Blofish's API types |
| `web/blofish/` | Blofish's pages (Discover, requests, the library's management, activity, torrents, indexers, settings, system) with their API client, so Playfish can show them too. Blofish's own web app doesn't show them: it's only first setup, sign-in, Playfish's key (`components/ApiKeys.tsx`) and a link to Playfish. An app says where Blofish's API is (`setApiBase` in `api/client.ts`: Blofish `/api`, Playfish `/api/blofish`) and where the pages sit (`setRouteBase` in `lib/router.tsx`); the pages link with that file's `Link`, `Navigate` and `useNavigate` |

## Using it from an app

```sh
git clone --recursive <app repo>          # or, in a clone: git submodule update --init
```

Rust: `libfish-model = { path = "libfish/crates/libfish-model" }` in the app's workspace.
Web: `"@libfish/web": "file:../libfish/web"` in the app's `web/package.json`, then
`import { Button } from "@libfish/web/components/ui"`. The app's Vite and TypeScript settings keep
`preserveSymlinks` on, so these files find React and the rest in the app's own `node_modules`.

A change here is committed in Libfish first; each app then moves its submodule to it
(`git -C libfish pull && git add libfish`).

## Develop

```sh
cargo test --workspace
cargo test -p libfish-model --features ts   # writes web/api/generated (commit the result)
cargo fmt --all
```

## Licence

Copyright (c) 2026 Michael Mattsson. All rights reserved: the source is published to be read,
not reused. See [LICENSE](LICENSE).

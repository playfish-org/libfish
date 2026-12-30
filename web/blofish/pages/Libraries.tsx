// web/blofish/pages/Libraries.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The Libraries settings page: create and edit libraries and their root folders.

import { useState } from "react";
import { useParams } from "react-router";
import { Navigate } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Library, LibraryKind, LibraryMove, LibraryRule, MediaType, QualityProfile } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { Badge, Button, Checkbox, Field, Loading, Modal, QueryView, Toggle } from "@libfish/web/components/ui";
import { formatBytes } from "@libfish/web/lib/format";
import { kindLabel, libraryOf, profileKind, useLibraries } from "../lib/libraries";
import { useApiMutation } from "../lib/mutation";
import { useToast } from "../lib/toast";
import AddMedia from "./AddMedia";
import AddArtist from "./AddArtist";
import Artists from "./Artists";
import Authors from "./Authors";
import AddAuthor from "./AddAuthor";
import Movies from "./Movies";
import SeriesList from "./SeriesList";
import NotFound from "./NotFound";

const icon = (name: string) => (Icons as Record<string, React.ReactNode>)[name] ?? Icons.movies;
const invalidateLibrary = [["libraries"], ["rootfolders"], ["movies"], ["series"], ["artists"], ["discover"]];

// ---------- Pages ----------

/** /library/:slug and /library/:slug/add */
export function LibraryPage({ add = false }: { add?: boolean }) {
  const { slug } = useParams();
  const libs = useLibraries();
  if (libs.isPending) return <Loading />;
  const lib = libs.data?.find((l) => l.slug === slug);
  if (!lib) return libs.data ? <NotFound /> : <Navigate to="/movies" replace />;
  if (lib.kind === "music") return add ? <AddArtist library={lib} /> : <Artists key={lib.id} library={lib} />;
  if (lib.kind === "audiobook" || lib.kind === "book") return add ? <AddAuthor library={lib} /> : <Authors key={lib.id} library={lib} />;
  if (add) return <AddMedia kind={lib.kind} library={lib} />;
  return lib.kind === "movie" ? <Movies key={lib.id} library={lib} /> : <SeriesList key={lib.id} library={lib} />;
}

// ---------- Moving a title ----------

/** "Library" control on a movie or series page: shows its library, moves it to another. */
export function LibraryPicker({ mediaType, id, rootFolderId }: { mediaType: MediaType; id: number; rootFolderId: number }) {
  const libs = useLibraries();
  const current = libraryOf(libs.data, rootFolderId);
  const [target, setTarget] = useState<Library | null>(null);
  const options = libs.data?.filter((l) => l.kind === mediaType) ?? [];
  return (
    <>
      <select
        value={current?.id ?? ""}
        onChange={(e) => setTarget(options.find((l) => l.id === Number(e.target.value)) ?? null)}
        aria-label="Library"
      >
        {!current && <option value="">—</option>}
        {options.map((l) => (
          <option key={l.id} value={l.id} disabled={l.root_folders.length === 0}>
            {l.name}
            {l.root_folders.length === 0 ? " (no root folder)" : ""}
          </option>
        ))}
      </select>
      {target && <MoveDialog mediaType={mediaType} id={id} library={target} onClose={() => setTarget(null)} />}
    </>
  );
}

function MoveDialog({ mediaType, id, library, onClose }: { mediaType: MediaType; id: number; library: Library; onClose: () => void }) {
  const toast = useToast();
  const plan = useQuery({ queryKey: ["libraries", "move", mediaType, id, library.id], queryFn: () => api.libraries.movePreview(mediaType, id, library.id), gcTime: 0, retry: false });
  const move = useApiMutation(() => api.libraries.move(mediaType, id, library.id), {
    invalidate: [...invalidateLibrary, ["history"]],
    onSuccess: (r) => {
      if (r.moved) toast.success(`Moved to ${library.name}`);
      for (const f of r.failed) toast.error(`${f.title}: ${f.error}`);
      onClose();
    },
  });
  return (
    <Modal
      title={`Move to ${library.name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!plan.data} loading={move.isPending} onClick={() => move.mutate()}>
            Move
          </Button>
        </>
      }
    >
      {plan.isPending && <Loading />}
      {plan.error && <p className="form-error">{String((plan.error as Error).message ?? plan.error)}</p>}
      {plan.data && <MoveLines m={plan.data} />}
      <p className="muted small">The folder keeps its name. Plex is told about both libraries.</p>
    </Modal>
  );
}

function MoveLines({ m }: { m: LibraryMove }) {
  return (
    <div className="rename-changes">
      <div className="rename-change">
        <span className="rename-kind">From</span>
        <span className="rename-from">{m.file ?? m.path}</span>
        <span className="rename-arrow" />
        <span className="muted small">{m.from_library ?? ""}</span>
      </div>
      <div className="rename-change">
        <span className="rename-kind">To</span>
        <span className="rename-to">{m.new_path}</span>
        <span className="rename-arrow" />
        <span className="muted small">{m.to_library}</span>
      </div>
    </div>
  );
}

// ---------- Sorting existing titles ----------

function SortDialog({ mediaType, onClose }: { mediaType: MediaType; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const preview = useQuery({ queryKey: ["libraries", "sort", mediaType], queryFn: () => api.libraries.sortPreview(mediaType), gcTime: 0 });
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const moves = preview.data?.moves ?? [];
  const chosen = moves.filter((m) => !skipped.has(m.id));
  const run = useApiMutation(() => api.libraries.sort(mediaType, chosen.map((m) => ({ id: m.id, library_id: m.library_id }))), {
    onSuccess: (r) => {
      for (const key of [...invalidateLibrary, ["history"]]) void qc.invalidateQueries({ queryKey: key });
      if (r.moved) toast.success(`Moved ${r.moved} ${r.moved === 1 ? "title" : "titles"}`);
      for (const f of r.failed) toast.error(`${f.title}: ${f.error}`);
      if (!r.failed.length) onClose();
    },
  });
  const byTarget = new Map<string, LibraryMove[]>();
  for (const m of moves) byTarget.set(m.to_library, [...(byTarget.get(m.to_library) ?? []), m]);
  return (
    <Modal
      wide
      title={`Sort ${kindLabel(mediaType).toLowerCase()} into libraries`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!chosen.length} loading={run.isPending} onClick={() => run.mutate()}>
            Move {chosen.length}
          </Button>
        </>
      }
    >
      <p className="muted small">
        Titles in the default library that another library's rules claim, going by their TMDB genres, language, keywords and age rating. Each
        folder moves into that library's root folder and keeps its name.
      </p>
      {preview.isPending && <Loading label="Checking the library…" />}
      {preview.data && preview.data.pending > 0 && (
        <p className="notice notice-info">
          {preview.data.pending} titles haven't been looked up on TMDB yet. That runs in the background (System → “Look up titles for library
          sorting”); check back later for them.
        </p>
      )}
      {preview.data && !moves.length && <p>Nothing to sort: every title is where its library's rules would put it.</p>}
      {[...byTarget.entries()].map(([target, list]) => (
        <section key={target} className="sort-group">
          <Checkbox
            label={
              <strong>
                {target} ({list.length})
              </strong>
            }
            checked={list.every((m) => !skipped.has(m.id))}
            onChange={(v) =>
              setSkipped((s) => {
                const n = new Set(s);
                for (const m of list) {
                  if (v) n.delete(m.id);
                  else n.add(m.id);
                }
                return n;
              })
            }
          />
          <ul className="sort-list">
            {list.map((m) => (
              <li key={m.id}>
                <Checkbox
                  label={m.title}
                  hint={`${m.path.slice(m.path.lastIndexOf("/") + 1)} → ${m.new_path.slice(0, m.new_path.lastIndexOf("/"))}`}
                  checked={!skipped.has(m.id)}
                  onChange={(v) =>
                    setSkipped((s) => {
                      const n = new Set(s);
                      if (v) n.delete(m.id);
                      else n.add(m.id);
                      return n;
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}

// ---------- Settings → Libraries ----------

const csv = (v: string[]) => v.join(", ");
const uncsv = (v: string) =>
  v
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const EMPTY_RULE: LibraryRule = { genres: [], languages: [], keywords: [], certifications: [] };

/** "Animation · ja" — one rule, short, for the table. */
function ruleShort(r: LibraryRule) {
  return [r.genres.join("/"), r.languages.join("/"), r.keywords.join("/"), r.certifications.length ? `rated ${r.certifications.join("/")}` : ""].filter(Boolean).join(" · ");
}

const defaultIcon = (k: LibraryKind) => ({ movie: "movies", tv: "tv", music: "music", audiobook: "headphones", book: "book" })[k];

function LibraryDialog({ existing, kind, profiles: allProfiles, onClose }: { existing: Library | null; kind: LibraryKind; profiles: QualityProfile[]; onClose: () => void }) {
  const meta = useQuery({ queryKey: ["libraries", "meta"], queryFn: api.libraries.meta, staleTime: Infinity });
  const [name, setName] = useState(existing?.name ?? "");
  const [k, setK] = useState<LibraryKind>(existing?.kind ?? kind);
  // Music libraries use music profiles; the others video ones.
  const profiles = allProfiles.filter((p) => p.kind === profileKind(k));
  const [iconName, setIconName] = useState(existing?.icon ?? defaultIcon(kind));
  const [profile, setProfile] = useState<number | null>(existing?.quality_profile_id ?? null);
  const [anime, setAnime] = useState(existing?.anime ?? false);
  const [isDefault, setIsDefault] = useState(existing?.is_default ?? false);
  const [position, setPosition] = useState(existing?.position ?? 50);
  const [rules, setRules] = useState<LibraryRule[]>(existing?.rules.length ? existing.rules : []);
  const [rootPath, setRootPath] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const genres = meta.data?.genres[k] ?? [];
  const libs = useLibraries();
  // The live copy, so root folders added or removed in this dialog show at once.
  const live = existing ? (libs.data?.find((l) => l.id === existing.id) ?? existing) : null;

  const save = useApiMutation(
    async () => {
      const body = { name: name.trim(), icon: iconName, quality_profile_id: profile, anime, rules, position };
      if (existing) return api.libraries.update(existing.id, { ...body, ...(isDefault !== existing.is_default ? { is_default: isDefault } : {}) });
      const lib = await api.libraries.create({ ...body, kind: k });
      if (rootPath.trim()) await api.rootFolders.create({ path: rootPath.trim(), library_id: lib.id });
      return lib;
    },
    { invalidate: invalidateLibrary, success: (l) => `Saved ${l.name}`, onSuccess: onClose },
  );
  const remove = useApiMutation(() => api.libraries.remove(existing!.id), { invalidate: invalidateLibrary, success: "Library deleted", onSuccess: onClose });
  const setRule = (i: number, r: Partial<LibraryRule>) => setRules((rs) => rs.map((x, j) => (j === i ? { ...x, ...r } : x)));

  return (
    <Modal
      wide
      title={existing ? `Edit ${existing.name}` : "New library"}
      onClose={onClose}
      footer={
        <>
          {live && !live.is_default && (
            <div className="footer-left">
              {confirmDelete ? (
                <>
                  <span className="small">Delete {live.name}?</span>
                  <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
                    Delete
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Keep
                  </Button>
                </>
              ) : (
                <Button
                  variant="ghost"
                  icon={Icons.trash}
                  disabled={live.root_folders.length > 0}
                  title={live.root_folders.length ? "Remove its root folders first" : undefined}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete library
                </Button>
              )}
            </div>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <h4 className="dialog-section">Library</h4>
      <div className="form-grid">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Anime Movies" autoFocus />
        </Field>
        <Field label="Kind" hint={existing ? "Can't change once created" : "What the library holds"}>
          <select
            value={k}
            disabled={!!existing}
            onChange={(e) => {
              const next = e.target.value as LibraryKind;
              if (iconName === defaultIcon(k)) setIconName(defaultIcon(next));
              setProfile(null);
              setK(next);
            }}
          >
            <option value="movie">Movies</option>
            <option value="tv">Series</option>
            <option value="music">Music</option>
            <option value="audiobook">Audiobooks</option>
            <option value="book">Books</option>
          </select>
        </Field>
        <Field label="Icon">
          <div className="icon-pick">
            {(meta.data?.icons ?? [iconName]).map((n) => (
              <button type="button" key={n} className={n === iconName ? "icon-btn active" : "icon-btn"} onClick={() => setIconName(n)} title={n} aria-label={n}>
                {icon(n)}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Quality profile" hint="For titles added to this library">
          <select value={profile ?? ""} onChange={(e) => setProfile(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Blofish's default</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Order" hint="Sidebar order; rules are tried in this order, lowest first">
          <input type="number" value={position} onChange={(e) => setPosition(Number(e.target.value) || 0)} />
        </Field>
        <div className="field stack-sm">
          {k === "tv" && <Toggle checked={anime} onChange={setAnime} label="Anime: absolute episode numbers (search, import, naming)" />}
          <Toggle
            checked={isDefault}
            onChange={setIsDefault}
            disabled={existing?.is_default}
            label={`Default ${kindLabel(k).toLowerCase()} library (takes what no rule claims)`}
          />
        </div>
      </div>

      <h4 className="dialog-section">Root folders</h4>
      {live ? (
        <RootFolders library={live} />
      ) : (
        <Field label="Root folder" hint="Where its titles live; you can add more later. Without one the library is off.">
          <input value={rootPath} onChange={(e) => setRootPath(e.target.value)} placeholder="/data/media/anime-movies" />
        </Field>
      )}

      <h4 className="dialog-section">Rules</h4>
      {isDefault ? (
        <p className="muted small">The default library takes every title no other library's rules claim, so it needs no rules.</p>
      ) : k === "audiobook" || k === "book" ? (
        <p className="muted small">Books go to the default library of their kind; rules for books come later.</p>
      ) : (
        <>
          <p className="muted small">
            {k === "music"
              ? "New artists go to the first library whose rules match their MusicBrainz genres. Separate genres with commas; any rule is enough."
              : "New titles go to the first library whose rules match, going by TMDB. A title matches a rule when it fits every filled-in line of it; any one rule is enough. Separate values with commas."}
          </p>
          {rules.map((r, i) => (
            <div key={i} className="rule-box">
              {k === "music" ? (
                <div className="form-grid">
                  <Field label="Genres" hint={genres.length ? `For example: ${genres.join(", ")}` : undefined} wide>
                    <input value={csv(r.genres)} onChange={(e) => setRule(i, { genres: uncsv(e.target.value) })} placeholder="classical" />
                  </Field>
                </div>
              ) : (
              <div className="form-grid">
                <Field label="Genres" hint={genres.length ? `TMDB: ${genres.join(", ")}` : undefined} wide>
                  <input value={csv(r.genres)} onChange={(e) => setRule(i, { genres: uncsv(e.target.value) })} placeholder="Animation" />
                </Field>
                <Field label="Original language" hint="ISO codes: ja, ko, fr…">
                  <input value={csv(r.languages)} onChange={(e) => setRule(i, { languages: uncsv(e.target.value) })} placeholder="ja" />
                </Field>
                <Field label="Age ratings" hint="For your region, e.g. G, PG, TV-Y">
                  <input value={csv(r.certifications)} onChange={(e) => setRule(i, { certifications: uncsv(e.target.value) })} placeholder="G, PG" />
                </Field>
                <Field label="TMDB keywords" wide>
                  <input value={csv(r.keywords)} onChange={(e) => setRule(i, { keywords: uncsv(e.target.value) })} placeholder="concert, stand-up comedy" />
                </Field>
              </div>
              )}
              <Button variant="ghost" icon={Icons.trash} onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}>
                Remove rule
              </Button>
            </div>
          ))}
          <Button icon={Icons.plus} onClick={() => setRules((rs) => [...rs, { ...EMPTY_RULE }])}>
            Add rule
          </Button>
          {!rules.length && <p className="muted small">Without rules, titles only arrive here when you choose this library yourself.</p>}
        </>
      )}
    </Modal>
  );
}

/** A library's root folders, with add and remove, inside the edit dialog. */
function RootFolders({ library }: { library: Library }) {
  const [path, setPath] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  const add = useApiMutation(() => api.rootFolders.create({ path: path.trim(), library_id: library.id }), {
    invalidate: invalidateLibrary,
    success: (f) => `Added ${f.path}`,
    onSuccess: () => setPath(""),
  });
  const remove = useApiMutation((id: number) => api.rootFolders.remove(id), { invalidate: invalidateLibrary, success: "Root folder removed", onSuccess: () => setRemoving(null) });
  return (
    <div className="stack-sm">
      {library.root_folders.length === 0 && <p className="muted small">None yet, so the library is off: it takes no titles and isn't in the sidebar.</p>}
      {library.root_folders.length > 0 && (
        <ul className="root-list">
          {library.root_folders.map((r) => (
            <li key={r.id}>
              <code>{r.path}</code>
              <span className="muted small nowrap">{r.free_space === null ? <span className="text-bad">unavailable</span> : `${formatBytes(r.free_space)} free`}</span>
              {removing === r.id ? (
                <>
                  <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(r.id)}>
                    Remove
                  </Button>
                  <Button variant="ghost" onClick={() => setRemoving(null)}>
                    Keep
                  </Button>
                </>
              ) : (
                <button type="button" className="icon-btn" title="Remove (files on disk aren't touched)" onClick={() => setRemoving(r.id)}>
                  {Icons.trash}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="input-row">
        <input value={path} onChange={(e) => setPath(e.target.value)} placeholder={`/data/media/${library.slug}`} aria-label={`New root folder for ${library.name}`} />
        <Button icon={Icons.plus} loading={add.isPending} disabled={!path.trim()} onClick={() => add.mutate()}>
          Add folder
        </Button>
      </div>
    </div>
  );
}

export function LibrariesTab() {
  const libs = useLibraries();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const [editing, setEditing] = useState<Library | "new" | null>(null);
  const [sorting, setSorting] = useState<MediaType | null>(null);
  const profileName = (id: number | null) => profiles.data?.find((p) => p.id === id)?.name;
  const kinds: LibraryKind[] = ["movie", "tv", "music", "audiobook", "book"];

  return (
    <QueryView query={libs}>
      {(list) => (
        <section className="panel">
          <div className="panel-head">
            <h3>Libraries</h3>
            <div className="inline-actions">
              <Button size="sm" icon={Icons.grid} onClick={() => setSorting("movie")}>
                Sort movies
              </Button>
              <Button size="sm" icon={Icons.grid} onClick={() => setSorting("tv")}>
                Sort series
              </Button>
              <Button size="sm" variant="primary" icon={Icons.plus} onClick={() => setEditing("new")}>
                New library
              </Button>
            </div>
          </div>
          <p className="muted small">
            New titles go to the first library whose rules match their TMDB details (artists: their MusicBrainz genres), else to the
            default. Libraries without a root folder are off. “Sort” moves existing titles the rules claim.
          </p>
          <div className="table-wrap flush">
            <table className="table hover library-table">
              <thead>
                <tr>
                  <th>Library</th>
                  <th>Root folder</th>
                  <th>Takes</th>
                  <th className="hide-sm">Profile</th>
                </tr>
              </thead>
              {kinds.map((k) => {
                const rows = list.filter((l) => l.kind === k).sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.position - b.position || a.name.localeCompare(b.name));
                return (
                  <tbody key={k}>
                    <tr className="group-row">
                      <td colSpan={4}>{kindLabel(k)}</td>
                    </tr>
                    {rows.map((l) => {
                      const off = l.root_folders.length === 0;
                      return (
                        <tr key={l.id} className={off ? "dim" : undefined} tabIndex={0} onClick={() => setEditing(l)} title="Edit">
                          <td>
                            <span className="library-name">
                              <span className="library-icon">{icon(l.icon)}</span>
                              {l.name}
                              {l.is_default && <Badge tone="accent">default</Badge>}
                              {l.anime && <Badge tone="info">anime</Badge>}
                            </span>
                          </td>
                          <td>
                            {off ? (
                              <span className="muted">off</span>
                            ) : (
                              <>
                                <code>{l.root_folders[0].path}</code>
                                {l.root_folders.length > 1 && <span className="muted small"> +{l.root_folders.length - 1}</span>}
                              </>
                            )}
                          </td>
                          <td className="muted small">{l.is_default ? "everything else" : l.rules.length ? l.rules.map(ruleShort).join("; ") : "only what you put here"}</td>
                          <td className="muted small hide-sm">{profileName(l.quality_profile_id) ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
          {editing && (
            <LibraryDialog existing={editing === "new" ? null : editing} kind="movie" profiles={profiles.data ?? []} onClose={() => setEditing(null)} />
          )}
          {sorting && <SortDialog mediaType={sorting} onClose={() => setSorting(null)} />}
        </section>
      )}
    </QueryView>
  );
}

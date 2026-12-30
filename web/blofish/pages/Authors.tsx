// web/blofish/pages/Authors.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// An audiobook or ebook library's authors page: grid or table with filters.

import { useMemo, useState } from "react";
import { Link, useNavigate } from "../lib/router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Author, Library } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import ScanFoldersButton from "../components/ScanFoldersButton";
import { EmptyState, PageHeader, Poster, QueryView, SearchInput, Segmented } from "@libfish/web/components/ui";
import { formatBytes, formatDate } from "@libfish/web/lib/format";
import { ListControls, SortTh, useListView, type ListConfig } from "@libfish/web/lib/listView";
import { useViewMode } from "../lib/useViewMode";
import { libraryPath } from "../lib/libraries";

/** One audiobook or ebook library's authors. */
export default function Authors({ library }: { library: Library }) {
  const navigate = useNavigate();
  const kind = library.kind as "audiobook" | "book";
  const progress = useQuery({
    queryKey: ["books", "progress", kind],
    queryFn: () => api.books.progress(kind),
    refetchInterval: (q) => (q.state.data && (q.state.data.books_to_link > 0 || q.state.data.matching) ? 10_000 : 60_000),
  });
  const busy = !!progress.data && (progress.data.books_to_link > 0 || progress.data.matching);
  const all = useQuery({ queryKey: ["authors", kind], queryFn: () => api.authors.list(kind), refetchInterval: busy ? 15_000 : false });
  const authors = { ...all, data: all.data?.filter((a) => library.root_folders.some((r) => r.id === a.root_folder_id)) } as typeof all;
  const [mode, setMode] = useViewMode(`authors-${kind}`);
  const [q, setQ] = useState("");
  const noun = kind === "audiobook" ? "audiobooks" : "books";

  const config = useMemo<ListConfig<Author>>(
    () => ({
      storageKey: `authors.${library.slug}`,
      id: (a) => a.id,
      text: (a) => a.name,
      quick: [
        { key: "monitored", label: "Monitored", test: (a) => a.monitored },
        { key: "unmonitored", label: "Unmonitored", test: (a) => !a.monitored },
        { key: "wanted", label: "Missing books", test: (a) => a.book_count > a.book_file_count },
        { key: "unlinked", label: kind === "audiobook" ? "Not found on Audible" : "Not found on OpenLibrary", test: (a) => !a.linked },
        { key: "nophoto", label: "No photo", test: (a) => !a.image_url },
      ],
      fields: [],
      sorts: [
        { key: "name", label: "Name", value: (a) => (a.sort_name || a.name).toLowerCase() },
        { key: "first", label: "First Name", value: (a) => a.name.toLowerCase() },
        { key: "added", label: "Date Added", value: (a) => a.added_at, desc: true },
        { key: "books", label: "Books on Disk", value: (a) => a.book_file_count, desc: true },
        { key: "missing", label: "Missing Books", value: (a) => a.book_count - a.book_file_count, desc: true },
        { key: "size", label: "Size", value: (a) => a.size_on_disk, desc: true },
      ],
      defaultSort: "name",
    }),
    [library.slug, kind],
  );
  const view = useListView(config, authors.data, q);

  return (
    <div className="page">
      <PageHeader
        title={library.name}
        subtitle={
          authors.data &&
          `${authors.data.length} authors · ${authors.data.reduce((n, a) => n + a.book_file_count, 0)} ${noun} on disk · ${formatBytes(authors.data.reduce((n, a) => n + a.size_on_disk, 0))}`
        }
        actions={
          <>
            <ScanFoldersButton />
            <Link className="btn btn-primary" to={`${libraryPath(library)}/add`}>
              <span className="btn-icon">{Icons.plus}</span>
              <span>Add author</span>
            </Link>
          </>
        }
      />
      {progress.data && busy && (
        <div className="notice notice-info music-progress">
          <span className="spinner spinner-sm" />
          <span>
            {progress.data.books_on_disk.toLocaleString()} {noun} on disk; looking up {progress.data.books_to_link.toLocaleString()} on{" "}
            {kind === "audiobook" ? "Audible" : "OpenLibrary"} for covers, narrators and series.
          </span>
        </div>
      )}
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Filter authors…" />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { key: "grid", label: Icons.grid, title: "Grid" },
            { key: "table", label: Icons.list, title: "Table" },
          ]}
        />
      </div>
      {!!authors.data?.length && <ListControls view={view} noun={["author", "authors"]} />}
      <QueryView query={authors}>
        {(list) => {
          if (!list.length)
            return (
              <EmptyState
                icon={kind === "audiobook" ? "🎧" : "📚"}
                title="No authors yet"
                hint={
                  library.root_folders.length ? (
                    `The next library scan adds the ${noun} in ${library.root_folders.map((r) => r.path).join(", ")}.`
                  ) : (
                    <>
                      Give {library.name} a root folder in <Link to="/settings/libraries">Settings → Libraries</Link>.
                    </>
                  )
                }
              />
            );
          const shown = view.shown;
          if (!shown.length) return <EmptyState title="Nothing matches" hint="Try another filter." />;
          if (mode === "grid")
            return (
              <div className="poster-grid">
                {shown.map((a) => (
                  <Link key={a.id} to={`/books/author/${a.id}`} className={a.monitored ? "media-card" : "media-card unmonitored"}>
                    <div className="media-card-poster">
                      <Poster url={a.image_url} title={a.name} className="poster-square" kind={kind} />
                    </div>
                    <div className="media-card-meta">
                      <div className="media-card-title" title={a.name}>
                        {a.name}
                      </div>
                      <div className="media-card-sub">
                        <span className="muted small">
                          {a.book_file_count} on disk
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            );
          return (
            <div className="table-wrap">
              <table className="table hover">
                <thead>
                  <tr>
                    <SortTh view={view} sort="name">Author</SortTh>
                    <SortTh view={view} sort="books">On disk</SortTh>
                    <SortTh view={view} sort="missing" className="hide-sm">Missing</SortTh>
                    <SortTh view={view} sort="size" className="hide-sm">Size</SortTh>
                    <SortTh view={view} sort="added" className="hide-sm">Added</SortTh>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => (
                    <tr key={a.id} tabIndex={0} onClick={() => navigate(`/books/author/${a.id}`)} className={a.monitored ? "" : "dim"}>
                      <td>
                        <Link to={`/books/author/${a.id}`} className="strong-link">
                          {a.name}
                        </Link>
                      </td>
                      <td>{a.book_file_count}</td>
                      <td className="hide-sm">{a.book_count - a.book_file_count || "—"}</td>
                      <td className="hide-sm nowrap">{formatBytes(a.size_on_disk)}</td>
                      <td className="hide-sm nowrap">{formatDate(a.added_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}

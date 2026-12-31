// web/blofish/components/LibraryActions.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A library's admin buttons: scan its folders, its duplicates, rename files, and add a title.

import { useState } from "react";
import type { Library } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import { Button } from "@libfish/web/components/ui";
import { libraryPath } from "../lib/libraries";
import { Link } from "../lib/router";
import DuplicatesDialog, { useDuplicates } from "./DuplicatesDialog";
import RenameDialog from "./RenameDialog";
import ScanFoldersButton from "./ScanFoldersButton";

const ADD: Partial<Record<Library["kind"], string>> = { movie: "Add movie", tv: "Add series", music: "Add artist", audiobook: "Add author", book: "Add author" };

/** The buttons above a library's titles for an admin (as Blofish's own library pages have them),
 *  for an app that shows the library itself, as Playfish does. */
export default function LibraryActions({ library }: { library: Library }) {
  const [renaming, setRenaming] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const video = library.kind === "movie" || library.kind === "tv";
  const dups = useDuplicates(library.kind === "tv" ? "tv" : "movie", library);
  const dupCount = video ? (dups.data?.length ?? 0) : 0;
  return (
    <>
      <ScanFoldersButton />
      {dupCount > 0 && (
        <Button icon={Icons.alert} onClick={() => setDupOpen(true)} title="Copies of titles already in the library">
          {dupCount} {dupCount === 1 ? "duplicate" : "duplicates"}
        </Button>
      )}
      {(video || library.kind === "music" || library.kind === "audiobook") && (
        <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename folders and files to the naming formats">
          Rename files
        </Button>
      )}
      {ADD[library.kind] && (
        <Link className="btn btn-primary" to={`${libraryPath(library)}/add`}>
          <span className="btn-icon">{Icons.plus}</span>
          <span>{ADD[library.kind]}</span>
        </Link>
      )}
      {dupOpen && <DuplicatesDialog mediaType={library.kind === "tv" ? "tv" : "movie"} library={library} onClose={() => setDupOpen(false)} />}
      {renaming && <RenameDialog mediaType={library.kind} onClose={() => setRenaming(false)} />}
    </>
  );
}

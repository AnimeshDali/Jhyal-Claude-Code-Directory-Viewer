# Changelog

## 0.3.1 — 2026-12-29

- **A new name:** Jhyal - Claude Code Directory Viewer. The plugin's id and its commands are still
  `directory-viewer`, so an existing install keeps working.
- The README has an About section.

## 0.3.0 — 2026-11-04

A pane for choosing the folder Directory Viewer uses.

- **`/directory-viewer`** opens it, beside the conversation or above the prompt, on the terminal, the desktop
  app, VS Code and the phone:
  - breadcrumbs, and ↑ for the folder above;
  - places: home, Desktop, Documents, Downloads (also under OneDrive), the folder Claude Code runs in, and
    the drives, or `/` and where disks are mounted;
  - the folders used lately;
  - a find field that narrows the list, opens the best match on Enter, and opens a typed path;
  - the folders inside, in the order people read ("run 2" before "run 10"), hidden and system folders left
    out until asked for;
  - **Use this folder**, kept between sessions, and **Publish this folder**.
- **`/directory-viewer:publish`** with no folder publishes the chosen one, or opens the pane when none is
  chosen.
- **`/directory-viewer:send`** looks for the file in the chosen folder (`--in <folder>`).
- The pane is a plugin hook module and needs Claude Code 2.1.312 or later. Its tests run with
  `claude plugin test .`.
- **A new name:** Directory Viewer (`directory-viewer`), called Folder Viewer before its first release. The
  entries below use the new name.

## 0.2.0 — 2026-10-26

Published snapshots open every chosen file type, not just PDFs.

- **The page:**
  - A plain look: a white background, the system's fonts (none downloaded), thin grey rules and underlined
    View links. There is no dark theme.
  - The PDFs panel at the top is gone.
  - Any published file opens with View in the folder tree: PDFs, images, tables, text and code.
  - The list of latest files has View buttons too.
  - A snapshot can name folders to show open when the page loads.
- **`snapshot.py`:**
  - `--file-glob` (any type, PDFs included) replaces `--pdf-glob`; `--no-files` replaces `--no-pdfs`; `--open`
    is new.
  - Files are published under stable hashed names, as types claude.ai serves.
  - An SVG's published copy loses its DOCTYPE line, which claude.ai refuses.
  - Files are taken pattern by pattern until the page is full (500 files, 240 MB); larger ones are listed
    only.
  - Names that suggest secrets are never published.
  - The snapshot goes in the last batch, so the page offers a file only once it is there.
  - Changes are listed since the last publish, not the last run.
  - `--dry-run` lists `openable_folders` to suggest patterns.

## 0.1.0 — 2026-10-24

First version.

- `/directory-viewer:publish`: a snapshot of a folder as a private claude.ai page. It shows every file's name,
  size and date, what changed since the last snapshot, and the chosen PDFs. Refreshes send only new or
  changed PDFs.
- `/directory-viewer:send`: one file, sent to the device in use.
- The page:
  - a published snapshot;
  - a folder opened in the browser, with no upload;
  - an example folder when there is neither.
- Its viewer opens PDFs (with bookmarks), images, tables, text and `.gz` files.
- `scripts/snapshot.py` and `scripts/build_standalone.py`.

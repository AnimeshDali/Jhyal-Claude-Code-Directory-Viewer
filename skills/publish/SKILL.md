---
description: Publish or refresh a browsable snapshot of a folder on this computer as a private claude.ai page, to look at from a phone or another computer. It lists every file's name, size and date, and publishes the contents of the files the user chooses (PDFs, figures, tables, text, code), which open in a viewer on the page.
argument-hint: "[folder] [--file-glob <pattern>] [--label <text>] [--open <folder>]"
disable-model-invocation: true
---

# Publish a folder snapshot

The user wants to look at a folder on this computer from another device. Make a snapshot of it and publish
it with your Artifact tool as a private claude.ai page. Arguments: `$ARGUMENTS`

The script is `${CLAUDE_PLUGIN_ROOT}/scripts/snapshot.py`. It needs Python 3.8 or later: use `python3`,
`python` or `py -3`, whichever this computer has. If Python runs only inside WSL while Claude Code runs on
Windows, convert the paths you pass it with `wslpath`.

## 1. The folder and the files to open

- The folder is the first argument. When the user names none, Directory Viewer's pane (`/directory-viewer`)
  fills in the folder chosen there, or opens for them to choose one, so there is usually one. If there is
  still none, use the current working directory. Pass its absolute path.
- Look at the folder first, without writing anything:

      python3 "${CLAUDE_PLUGIN_ROOT}/scripts/snapshot.py" "<folder>" --data "${CLAUDE_PLUGIN_DATA}" --dry-run

- If `url` in that output is null, this folder hasn't been published before. Before publishing, tell the
  user what will be uploaded:
  - the names, sizes and dates of all `files` in it, and each folder's README title;
  - the contents of the files they choose to open on the page.
- Ask which files to open on the page, as path patterns such as `results/*.svg`, `*.csv` or `*.md` (`*`
  also matches `/`), or none. Suggest patterns from `openable_folders`, which counts the files the page can
  show (PDF, images, tables, text and code) in each folder.
- **Order matters.** A page holds at most 511 files and 256 MB, so the script takes files pattern by pattern
  until the page is full. Put the small, important patterns first (READMEs, tables) and bulky ones last.
- **Patterns are kept for the folder.** Pass `--file-glob` only to change them, and `--no-files` to publish
  names only. `--open <folder>` (repeatable) picks the folders shown open when the page loads.
- Publish only what the user chose. If the folder may hold patient, confidential or otherwise regulated
  data, ask whether they are allowed to put it on claude.ai before going on.

## 2. Make the snapshot and stage it

    python3 "${CLAUDE_PLUGIN_ROOT}/scripts/snapshot.py" "<folder>" --data "${CLAUDE_PLUGIN_DATA}" --stage "<stage folder>" [--file-glob "<pattern>" ...] [--label "<text>"] [--open "<folder>"]

- `<stage folder>`: a folder named `directory-viewer-stage` in your scratchpad directory if you have one,
  otherwise in the current working directory. The Artifact tool only publishes files from under the working
  directory or the scratchpad. If a publish is refused because of a Read permission rule, stage in the
  working directory instead and publish again.
- The output is a JSON summary: the file count, `changes` since the last publish, how many files are
  published and their size, the files left out (`files_too_large`, over 15 MB; `files_no_room`;
  `secret_names_skipped`, names such as `.env` or keys, never published), any `warning`, and under
  `publish` exactly what to send. If there is a `warning`, tell the user and stop.
- **Look at what will be sent before you publish it.** For each staged file you haven't seen, read it, or for
  a large set search it for passwords, tokens, keys and personal data. Leave out anything doubtful (change
  the patterns) and tell the user.

## 3. Publish

Call the Artifact tool once for each entry in `publish.batches`, in order:

- `file_path`: `publish.file_path`
- `files`: the batch as given: each published path with the staged file to send, or `null`, which removes a
  file no longer chosen. The snapshot (`file_tree.json`) is in the last batch, so the page offers a file
  only once every batch is up.
- `url`: `publish.url` when it isn't null. If this conversation hasn't published or read that page yet, read
  it first (`action: "read"`). On a first publish, leave `url` out for the first batch; it creates the page,
  and the later batches go to the URL it returns.
- `icon`: `folder`, on the first publish only.
- `description`: one sentence, such as "Snapshot of <folder name>: its files, and the ones chosen to open."

Every file goes under a name its host serves: its own extension for PDF, images, CSV, TXT, Markdown and JSON,
and `.txt` added for everything else, which is served as plain text. The published copy of an SVG has no
DOCTYPE line, which the host refuses. `.gz` files are never published.

## 4. Record the publish

    python3 "${CLAUDE_PLUGIN_ROOT}/scripts/snapshot.py" "<folder>" --data "${CLAUDE_PLUGIN_DATA}" --published "<page URL>"

The next refresh then updates the same page, sends only new or changed files, and lists the changes since
this publish.

## 5. Tell the user

Give the page's link, the number of files, what changed since the last publish, how many files open on the
page, and any left out and why. Say the page is private until they share it from its Share menu, and that
`/directory-viewer:publish` refreshes it (`/directory-viewer` chooses another folder).

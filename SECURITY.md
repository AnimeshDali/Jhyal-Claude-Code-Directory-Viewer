# Security

Directory Viewer reads folders on your computer and can put what it reads on a web page. This page says what
it touches and what it sends.

## What it can do on your computer

- **Permissions.** Like every Claude Code plugin, it runs with your permissions.
- **What it reads.** `scripts/snapshot.py` reads the names, sizes and dates of the files in the folder you
  name, and the first heading of each `README.md`. When staging a publish, it copies the files you chose
  into a staging folder; the copy of an SVG loses its DOCTYPE line. It reads no other file's contents.
- **The pane** (`/directory-viewer`) lists the folders you open in it: the names of the folders inside, and
  how many files each holds and their total size. It reads no file's contents and uploads nothing.
- **Names that suggest secrets** (`.env`, private keys, credentials, token files) are listed but never
  published, whatever the patterns say.
- **What it writes.** It writes only in Claude Code's data folder for the plugin and in the staging folder.
  The pane keeps the chosen folder, the recent ones and the folder it showed last in the plugin's own store,
  which Claude Code keeps in its configuration folder. It deletes nothing.
- **Commands.** The commands run only when you type them, or press **Publish this folder** in the pane; Claude
  doesn't start them on its own.
- **Filled-in folders.** When you name no folder, the pane adds the chosen one to `/directory-viewer:publish`
  and `/directory-viewer:send`. The command line in the conversation shows the folder it added.

## What it sends, and where

- **Snapshots** go to private pages on your own claude.ai account, as listed in the README.
- **Sharing.** Anyone you share a page with sees the folder's file names and the files you published.
- **Sensitive data.** Don't publish folders that hold patient data or other confidential or regulated
  information. Check your institution's rules before putting unpublished research data on any outside
  service.

## The page

- **pdf.js.** It loads pdf.js 2.16.105 from cdnjs, pinned to the sha512 hashes cdnjs publishes (subresource
  integrity).
- **No eval.** It runs pdf.js with `isEvalSupported: false`. That is the published mitigation for
  CVE-2024-4367, which affects pdf.js before 4.2.67.
- **Opening a folder** with **Open a folder…** reads the files in the browser and doesn't upload them. To
  show what changed next time, the browser keeps the folder's list of names, sizes and dates.

## Reporting a problem

Please report security problems privately, through this repository's **Security** tab ("Report a
vulnerability"), not in a public issue.

# Directory Viewer

Look at the folders on the computer where Claude Code runs, from your phone or any other computer. Browse the
file tree, open the files you choose (PDFs, figures, tables, text and code), and change files by asking
Claude.

![The page, on its example folder: what changed since the last update, the latest files, and the folder tree](docs/screenshots/page.png)

Try the page in your browser: **https://animeshdali.github.io/ClaudeCode-DirectoryViewerPlugin/**. It opens
on an example folder, and **Open a folder…** shows one of yours without uploading anything.

Directory Viewer is a plugin for [Claude Code](https://code.claude.com). It adds three commands, a pane and a
page:

| | what it does |
|---|---|
| `/directory-viewer` | opens a pane for choosing the folder Directory Viewer uses: browse this computer's folders, then use or publish one |
| `/directory-viewer:publish [folder]` | publishes a snapshot of a folder (the chosen one when none is named) as a private page on claude.ai: every file's name, size and date, what changed since the last publish, and the files you choose, which open in a viewer on the page |
| `/directory-viewer:send <file>` | sends one file, from the chosen folder, to the device you are using |
| [`docs/index.html`](docs/index.html) | the same page on its own: open a folder on the computer you are using and view its files in the browser, without uploading them |

[Remote Control](https://code.claude.com/docs/en/remote-control) connects the Claude app on your phone, or
claude.ai/code in a browser, to the Claude Code session on your computer. Your files stay on that computer,
and Claude works on them there. Directory Viewer adds what Remote Control leaves out: a way to look at the
files.

## Install

At the prompt of a Claude Code session:

```text
/plugin install directory-viewer --marketplace AnimeshDali/ClaudeCode-DirectoryViewerPlugin
```

Answer `y` to add the marketplace, then choose where to install it (your user, first in the list, makes it
work in every project).

From a shell:

```bash
claude plugin install directory-viewer --marketplace AnimeshDali/ClaudeCode-DirectoryViewerPlugin
```

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add
marketplace** with `AnimeshDali/ClaudeCode-DirectoryViewerPlugin`, then **Add plugin**.

To try it without installing, start Claude Code from a clone with `claude --plugin-dir ./directory-viewer`.

## Quick start

1. **Choose the folder.** Run `/directory-viewer`, browse to the folder in the pane, and press **Use this
   folder**.
2. **Publish it.** Run `/directory-viewer:publish`. The first time, Claude says what will be uploaded and asks
   which files should open on the page, as patterns such as `*.pdf`, `results/*.svg` or `*.csv`.
3. **Open the link** Claude gives you, on your phone or on any computer signed in to your claude.ai account.
4. **Change files** by asking Claude in a Remote Control session, for example "move the old runs into
   archive/". Claude Code asks for your permission as usual, on your phone. Run `/directory-viewer:publish`
   again to refresh the page.
5. **Need a single file?** `/directory-viewer:send figure_2.pdf` sends it to the device you are using.

## Requirements

- Claude Code, signed in with a claude.ai account. Remote Control needs a Pro, Max, Ultra, Team or
  Enterprise plan; on Team and Enterprise, an Owner turns it on first.
- A Claude Code setup that can publish pages (artifacts) to claude.ai, for `/directory-viewer:publish`.
- Python 3.8 or later on the computer. Only the standard library is used.
- For the pane: Claude Code 2.1.312 or later. The pane is a plugin hook module, an early-access part of
  Claude Code that may change between releases. Without it, name the folder:
  `/directory-viewer:publish <folder>`.
- For the page on its own: any recent browser.

## Use

### Choose the folder

```text
/directory-viewer
```

A pane opens beside the conversation, or above the prompt, showing this computer's folders:

- **Where you are**, as breadcrumbs. Click one to go back up, or ↑ for the folder above.
- **Places:** your home folder, Desktop, Documents, Downloads, the folder Claude Code runs in, and the drives
  (Windows) or `/` and where disks are mounted (macOS, Linux). **Recent** lists the folders used lately.
- **Find:** type part of a folder's name to narrow the list; Enter opens the best match. A path such as
  `D:\data` or `~/projects` opens that folder. The phone app has no text field yet, so tap instead.
- **The folders inside.** Click one, or Tab to it and press Enter, to open it. Hidden and system folders are
  left out until you ask for them.
- **Use this folder** makes it the folder Directory Viewer uses, kept between sessions. **Publish this
  folder** uses it and publishes it.

Escape or **Close** closes the pane. The pane reads only folder listings: names, and how many files a folder
holds and their size.

### Publish a snapshot

```text
/directory-viewer:publish ~/projects/my-analysis
```

- **With no folder**, it publishes the folder chosen in the pane, or opens the pane when none is chosen yet.
- **The first time**, Claude says what will be uploaded and asks which files to open on the page, as
  patterns such as `results/*.svg`, `*.csv` or `*.md`. Every other file is listed by name only.
- **Later runs** update the same page and send only new or changed files. The patterns are remembered for
  each folder.
- **Options:**
  - `--file-glob <pattern>` (repeatable) replaces the patterns. When the page is full, the first patterns
    win.
  - `--no-files` publishes names only.
  - `--open <folder>` (repeatable) shows that folder open when the page loads.
  - `--label <text>` adds a line above the folder's name.
- **Limits:**
  - A page holds at most 511 files and 256 MB, so a snapshot publishes up to 500 files and 240 MB.
  - A file over 15 MB is listed only.
  - Files whose names suggest secrets (`.env`, keys, credentials, tokens) are never published.
- **How files are published:**
  - claude.ai serves only web file types, so code, logs, TSV and other text files go up as plain text.
    The page still shows each one by its own name.
  - An SVG's published copy has no DOCTYPE line, which claude.ai refuses.
  - `.gz` files can't be published. They open only in a folder opened on the computer itself.

### Send a file

```text
/directory-viewer:send figure_2.pdf
```

Claude finds the file in the folder chosen in the pane (or, with none chosen, the folder Claude Code runs in),
asks which one if several match, and sends it to the device you are on. A path sends that file.

### Open a folder on the computer you are using

Open https://animeshdali.github.io/ClaudeCode-DirectoryViewerPlugin/, or [`docs/index.html`](docs/index.html)
from a clone, in a browser. Click **Open a folder…** and pick a folder. The browser may say it will "upload" the files; the page
only reads them, in the browser, and sends them nowhere. The next time you open the same folder in that
browser, the page lists what was added, changed or removed.

### The viewer

![A figure open in the viewer, with zoom buttons and Close](docs/screenshots/viewer.png)

Files open with **View**, in the folder tree and in the list of latest files.

- **PDFs:** ‹ › or the arrow keys turn pages, a menu jumps to a figure by its bookmark, and − Fit + zoom.
- **Images:** SVG, PNG, JPEG, GIF and WebP, with zoom.
- **Tables:** CSV, TSV and tab-separated `.txt` (the first 1,000 rows).
- **Text:** Markdown, code and logs (the first 1 MB).
- **`.gz` files**, decompressed, in a folder opened on the computer itself.

In a published snapshot, the files you chose open; the rest are listed by name. On a phone, the page fits the
screen and the viewer fills it.

## What leaves your computer

| when you use | what is uploaded | where it goes |
|---|---|---|
| `/directory-viewer` (the pane) | nothing | |
| `/directory-viewer:publish` | names, sizes and dates of all the folder's files, each folder's README title, and the contents of the files you chose | a private page on your claude.ai account |
| `/directory-viewer:send` | the one file | your Claude conversation |
| the page on its own | nothing | |

- **Paths:** the snapshot shows the folder's path with your home folder written as `~`.
- **Sharing:** pages stay private until you share them from their Share menu. Anyone you share a page with
  sees its file names and the files you published.

See [SECURITY.md](SECURITY.md).

## Where things are kept

- **Snapshots and the choices for each folder:** Claude Code's data folder for the plugin,
  `~/.claude/plugins/data/directory-viewer-directory-viewer-marketplace/`.
- **The chosen folder,** the recent ones and the folder the pane showed last: the plugin's store, a JSON file
  Claude Code keeps for it in its configuration folder.
- **Copies staged for publishing:** a `directory-viewer-stage` folder in Claude's scratchpad, or in the
  working directory if there is no scratchpad or the publish refuses files from it.

## Development

```bash
claude plugin validate --strict .          # check the manifest, the marketplace file, the skills and the pane
claude plugin test .                       # the pane's tests, on the terminal, desktop, VS Code and phone
python scripts/build_standalone.py         # remake docs/index.html after editing page/directory_viewer.html
python scripts/snapshot.py <folder> --dry-run
```

| path | what |
|---|---|
| `.claude-plugin/plugin.json` | the plugin's manifest |
| `.claude-plugin/marketplace.json` | lists the plugin, so this repository can be added as a marketplace |
| `skills/publish/SKILL.md`, `skills/send/SKILL.md` | the two commands, as instructions Claude follows |
| `hooks/hooks.json`, `hooks/register.tsx` | the pane, and `/directory-viewer` |
| `hooks/register.test.tsx` | the pane's tests |
| `types/index.d.ts` | the values the pane keeps while it is open |
| `scripts/snapshot.py` | makes a folder's snapshot and stages what to publish |
| `page/directory_viewer.html` | the page Claude publishes |
| `scripts/build_standalone.py` | makes `docs/index.html` from it |
| `docs/index.html` | the page on its own |
| `docs/screenshots/` | the pictures in this README, taken from `docs/index.html` |

## Feedback

Bugs and ideas: open an issue. Security problems: report them privately, as [SECURITY.md](SECURITY.md)
explains.

## Credits and license

- **Authorship:** written with [Claude Code](https://code.claude.com) and reviewed by the author.
- **PDF drawing:** [pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0), loaded from cdnjs and checked
  against its published hashes.

Released under the MIT License; see [LICENSE](LICENSE).

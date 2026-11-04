#!/usr/bin/env python3
# This script makes a snapshot of a folder for Directory Viewer: every file with its size and last change, each
# folder's README title, and what was added, changed or removed since the snapshot last published. Without
# --stage it reads no file's contents except the first "# " heading of each README.md (or _INDEX.md).
# With --stage it also gathers what to publish, laid out as it is published: the viewer page, the snapshot,
# and the files chosen with --file-glob, whose contents are published so they open on the page (PDFs,
# figures, tables, text and code). After a publish, --published records the page's URL, so the next refresh
# updates the same page and sends only the files that are new or changed.
# A page holds at most 511 files and 256 MB, so the chosen files are taken pattern by pattern, in the order
# the patterns were given, until it is full; the rest are listed only, as are files over 15 MB.
# Each chosen file is published as f/<16 characters of the SHA-1 of its path>.<its extension>. A type the
# page's host doesn't serve by name (code, logs, TSV, HTML, ...) gets .txt added, so it is served as plain
# text; the page still shows it by its own name. The published copy of an SVG has no DOCTYPE line, which the
# host refuses.
# The choices for each folder (patterns, label, title, open folders, page URL) are kept with its snapshots,
# so a refresh needs only the folder.
# Left out: .git, __pycache__, node_modules, virtual environments (.venv, venv), .ipynb_checkpoints, .pyc and
# .tmp files, system files (.DS_Store, Thumbs.db, desktop.ini), and the snapshot's own folders. Files whose
# names suggest secrets (.env, keys, credentials, tokens) are listed but never published.
# Input:  the folder
# Output: <data>/<folder>-<id>/file_tree.json, file_tree_previous.json (the snapshot before),
#         file_tree_published.json (the one last published) and settings.json; with --stage, page.html,
#         file_tree.json and f/ in the stage folder; on stdout, a JSON summary that says what to publish
# Usage (Python 3.8 or later, standard library only):
#   python snapshot.py <folder> --dry-run                    counts, and the folders with files the page opens
#   python snapshot.py <folder> --data <data folder> --stage <stage folder> --file-glob '<pattern>' \
#                      --label '<text>' --open '<folder in it>'
#   python snapshot.py <folder> --data <data folder> --published <page URL>
import argparse
import fnmatch
import hashlib
import html
import json
import os
import re
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.normpath(os.path.join(HERE, "..", "page", "directory_viewer.html"))
PAGE_TITLE = "<title>Directory Viewer</title>"
SKIP_DIRS = {".git", "__pycache__", "node_modules", ".venv", "venv", ".ipynb_checkpoints", "directory-viewer-stage"}
SKIP_FILES = {".DS_Store", "Thumbs.db", "desktop.ini"}
SKIP_EXT = (".pyc", ".tmp")
MAX_FILE = 15 * 1000 * 1000                         # Bytes: the largest file a published page can carry.
MAX_BATCH = 60 * 1000 * 1000                        # Bytes sent in one publish, which carries at most 64 MB.
MAX_BATCH_FILES = 240                               # Files sent in one publish, which carries at most 255.
MAX_FILES = 500                                     # Files a page holds, itself and the snapshot included (511 at most).
MAX_TOTAL = 240 * 1000 * 1000                       # Bytes a page holds (256 MB at most).
# The files the page opens, by extension, and the extensions its host serves by name.
IMAGES = {"svg", "png", "jpg", "jpeg", "gif", "webp"}
TEXT = {"csv", "tsv", "txt", "tab", "md", "py", "r", "rmd", "sh", "json", "log", "yaml", "yml", "toml", "ini", "cfg",
        "html", "js", "css", "xml", "ipynb", "tex", "bib", "rst", "bed", "gff", "gff3", "gtf", "fa", "fasta", "fai",
        "sizes", "sam", "vcf", "fastq", "fq", "wig", "bedgraph"}
SERVED = {"pdf", "svg", "png", "jpg", "jpeg", "gif", "webp", "csv", "txt", "md", "json"}
DOCTYPE = re.compile(rb"<!DOCTYPE[^>\[]*(\[.*?\])?\s*>", re.S)
SECRET = re.compile(r"(^|/)(\.env(\.[^/]*)?|\.netrc|\.npmrc|\.pypirc|\.pgpass|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?"
                    r"|[^/]*\.(pem|key|p12|pfx|kdbx|keystore|jks)|credentials?(\.[^/]*)?|secrets?(\.[^/]*)?"
                    r"|[^/]*token[^/]*\.(json|txt|env|ya?ml))$", re.I)


# Function that reads the first "# " heading of a folder's README.md (or _INDEX.md).
# Variables:
# folder is the folder.
# Returns the heading without the "# ", or "".
def readme_title(folder):
    for name in ("README.md", "_INDEX.md"):
        p = os.path.join(folder, name)
        if os.path.isfile(p):
            with open(p, encoding="utf-8", errors="replace") as fh:
                for i, line in enumerate(fh):
                    if line.startswith("# "):
                        return line[2:].strip()
                    if i > 200:
                        break
    return ""


# Function that lists one folder and everything under it.
# Variables:
# path is the folder; rel is its path under the snapshot's root ("" for the root); skip holds folders to leave
# out; flat collects {relative path: [size, last change]} for every file.
# Returns the folder's node: n name, t "d", s bytes under it, k files under it, m latest change, r README
# title, c its children (folders first); a file's node is n, t "f", s, m.
def walk(path, rel, skip, flat):
    node = {"n": os.path.basename(path) or path, "t": "d", "s": 0, "k": 0, "m": 0, "c": []}
    title = readme_title(path)
    if title:
        node["r"] = title
    try:
        entries = sorted(os.scandir(path), key=lambda e: (not e.is_dir(follow_symlinks=False), e.name.lower()))
    except OSError:
        return node
    for e in entries:
        er = rel + "/" + e.name if rel else e.name
        try:
            is_dir = e.is_dir(follow_symlinks=False)
            st = None if is_dir else e.stat(follow_symlinks=False)
        except OSError:
            continue
        if is_dir:
            if e.name in SKIP_DIRS or os.path.abspath(e.path) in skip:
                continue
            child = walk(e.path, er, skip, flat)
            node["k"] += child["k"]
        else:
            if e.name in SKIP_FILES or e.name.endswith(SKIP_EXT):
                continue
            child = {"n": e.name, "t": "f", "s": st.st_size, "m": int(st.st_mtime)}
            flat[er] = [st.st_size, int(st.st_mtime)]
            node["k"] += 1
        node["s"] += child["s"]
        node["m"] = max(node["m"], child["m"])
        node["c"].append(child)
    return node


# Function that gives the folder's path as the page shows it, with the home folder written as "~" so the
# page doesn't carry the user's account name.
# Variables:
# root is the folder's absolute path.
def shown_path(root):
    m = re.match(r"^/mnt/[a-z]/Users/[^/]+(/.*)?$", root)          # A Windows home folder seen from WSL.
    if m:
        return "~" + (m.group(1) or "")
    home = os.path.expanduser("~")
    if root == home or root.startswith(home + os.sep):
        return "~" + root[len(home):]
    return root


# Function that gives the folder where one folder's snapshots and choices are kept.
# Variables:
# data is the data folder; root is the snapshot's folder.
def state_dir(data, root):
    name = re.sub(r"[^\w.-]+", "_", os.path.basename(root)) or "folder"
    return os.path.join(data, "%s-%s" % (name, hashlib.sha1(root.encode("utf-8")).hexdigest()[:8]))


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def write_json(path, obj):
    with open(path + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(path + ".tmp", path)


# Function that says how the page shows a file: "pdf", "image" or "text", or None if it can't show it from a
# snapshot.
# Variables:
# p is the file's path in the folder.
def kind(p):
    name = p.rsplit("/", 1)[-1].lower()
    e = name.rsplit(".", 1)[-1] if "." in name else ""
    return "pdf" if e == "pdf" else "image" if e in IMAGES else "text" if e in TEXT else None


# Function that counts, in each folder, the files the page can open, to suggest --file-glob patterns.
# Variables:
# flat is {relative path: [size, last change]}.
# Returns up to 30 {folder, files, mb, types}, the folders with the most such files first; types counts them
# by extension.
def openable_folders(flat):
    count = {}
    for p, (size, _) in flat.items():
        if kind(p) is None:
            continue
        c = count.setdefault(p.rsplit("/", 1)[0] if "/" in p else ".", {"files": 0, "bytes": 0, "types": {}})
        e = p.rsplit(".", 1)[-1].lower()
        c["files"], c["bytes"], c["types"][e] = c["files"] + 1, c["bytes"] + size, c["types"].get(e, 0) + 1
    top = sorted(count.items(), key=lambda kv: (-kv[1]["files"], kv[0]))[:30]
    return [{"folder": f, "files": c["files"], "mb": round(c["bytes"] / 1e6, 1), "types": c["types"]} for f, c in top]


# Function that gives the path a chosen file is published at, next to the page. The name stays the same from
# one snapshot to the next, so a file that hasn't changed is not sent again.
# Variables:
# p is the file's path in the folder.
def pub_path(p):
    name = p.rsplit("/", 1)[-1].lower()
    e = re.sub(r"[^a-z0-9]", "", name.rsplit(".", 1)[-1])[:8] if "." in name else ""
    return "f/%s.%s%s" % (hashlib.sha1(p.encode("utf-8")).hexdigest()[:16], e or "bin", "" if e in SERVED else ".txt")


# Function that copies a chosen file to the stage folder as it is published. An SVG loses its DOCTYPE line,
# which the page's host refuses in an XML file and browsers don't need; an SVG whose DOCTYPE declares
# entities can't lose it, so it is published whole as plain text instead (the page still shows it as a
# figure). The file in the folder is never changed.
# Variables:
# src is the file; pub is its published path; stage is the stage folder.
# Returns the path it is published at, with .txt added when an SVG goes as plain text.
def stage_file(src, pub, stage):
    data = None
    if pub.endswith(".svg"):
        with open(src, "rb") as fh:
            data = fh.read()
        m = DOCTYPE.search(data)
        if m is None:
            data = None
        elif b"<!ENTITY" in data:
            pub, data = pub + ".txt", None
        else:
            data = data[:m.start()] + data[m.end():].lstrip(b"\r\n")
    dst = os.path.join(stage, *pub.split("/"))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if data is None:
        shutil.copy2(src, dst)
    else:
        with open(dst, "wb") as fh:
            fh.write(data)
    return pub


# Function that picks the files whose contents are published, and stages those that are new or changed since
# the last publish. Files are taken pattern by pattern, in the order the patterns were given, while the page
# has room.
# Variables:
# root is the folder; flat is {relative path: [size, last change]}; globs are the patterns; sent is
# {published path: [size, last change]} of the files the page already holds; stage is the stage folder, or
# None to only count.
# Returns {path: [published path, bytes]}, {published path: staged file} to send, and the paths left out: over
# 15 MB, no room left on the page, and names that suggest secrets.
def pick_files(root, flat, globs, sent, stage):
    chosen, to_send, too_large, no_room, secret = {}, {}, [], [], []
    n, total = 2, 0                                 # The page and the snapshot.
    for g in globs:
        for p in sorted(flat):
            if p in chosen or not fnmatch.fnmatch(p, g) or kind(p) is None:
                continue
            if SECRET.search(p):
                secret.append(p)
                continue
            size = flat[p][0]
            if size > MAX_FILE:
                too_large.append(p)
                continue
            if n + 1 > MAX_FILES or total + size > MAX_TOTAL:
                no_room.append(p)
                continue
            pub = pub_path(p)
            if sent.get(pub + ".txt") == flat[p]:
                pub += ".txt"                       # An SVG published as plain text last time.
            elif stage and sent.get(pub) != flat[p]:  # New or changed since the last publish.
                pub = stage_file(os.path.join(root, *p.split("/")), pub, stage)
                to_send[pub] = os.path.join(stage, *pub.split("/"))
            chosen[p] = [pub, size]
            n, total = n + 1, total + size
    return chosen, to_send, sorted(too_large), sorted(no_room), sorted(secret)


# Function that runs the script.
def main():
    ap = argparse.ArgumentParser(description="Make a Directory Viewer snapshot of a folder.")
    ap.add_argument("folder", help="the folder to snapshot")
    ap.add_argument("--data", default="~/.directory-viewer", help="where snapshots and choices are kept")
    ap.add_argument("--stage", help="gather the page, the snapshot and the chosen files here, ready to publish")
    ap.add_argument("--file-glob", action="append", default=[],
                    help="publish the contents of the files whose path in the folder matches this pattern, so "
                         "they open on the page, e.g. 'results/*.svg' (* also matches /); may be repeated, the "
                         "first patterns first when the page is full; replaces the patterns kept for this folder")
    ap.add_argument("--no-files", action="store_true", help="publish names only from now on")
    ap.add_argument("--open", action="append", default=[], metavar="FOLDER",
                    help="a folder in the snapshot to show open when the page loads, e.g. 'results'; may be "
                         "repeated; replaces the folders kept")
    ap.add_argument("--label", help="a line shown above the folder's name on the page (kept)")
    ap.add_argument("--title", help="the page's title; default '<folder name> Files' (kept)")
    ap.add_argument("--dry-run", action="store_true", help="only count the files; write nothing")
    ap.add_argument("--published", metavar="URL", help="record that the staged snapshot is published at URL")
    a = ap.parse_args()
    root = os.path.abspath(os.path.expanduser(a.folder))
    if not os.path.isdir(root):
        sys.exit("[snapshot] Not a folder: %s" % root)
    data = os.path.abspath(os.path.expanduser(a.data))
    state = state_dir(data, root)
    listing, previous, last_published, kept = (os.path.join(state, n) for n in (
        "file_tree.json", "file_tree_previous.json", "file_tree_published.json", "settings.json"))
    settings = read_json(kept, {})

    # Step 1: After a publish, record the page's URL and the files it now holds, keep the published snapshot
    # (the next one lists the changes since it), and stop. The PDF choices of earlier versions, published under
    # pdf/, are gone from the page by then.
    if a.published:
        snap = read_json(listing, {})
        settings["url"] = a.published
        settings["published_files"] = {e[0]: snap["files"][p] for p, e in snap.get("published", {}).items()}
        settings.pop("published_pdfs", None)
        settings.pop("pdf_globs", None)
        os.makedirs(state, exist_ok=True)
        shutil.copyfile(listing, last_published)
        write_json(kept, settings)
        print(json.dumps({"recorded": a.published, "files_published": len(settings["published_files"])}))
        return

    # Step 2: Choices given now replace the ones kept for this folder.
    if a.label is not None:
        settings["label"] = a.label
    if a.title is not None:
        settings["title"] = a.title
    if a.no_files:
        settings["file_globs"] = []
    elif a.file_glob:
        settings["file_globs"] = a.file_glob
    if a.open:
        settings["open"] = [f.strip("/") for f in a.open]
    globs = settings.get("file_globs", [])

    # Step 3: The tree, and every file's size and last change. The data and stage folders are left out when
    # they sit inside the folder.
    skip = {data, state} | ({os.path.abspath(a.stage)} if a.stage else set())
    flat = {}
    tree = walk(root, "", skip, flat)
    out = {"folder": root, "files": tree["k"], "mb": round(tree["s"] / 1e6, 1),
           "openable_folders": openable_folders(flat), "file_globs": globs, "url": settings.get("url")}
    if a.dry_run:
        print(json.dumps(out, indent=1))
        return

    # Step 4: The files whose contents are published. With --stage, the new or changed ones are copied to
    # f/ in the stage folder as they are picked. What the page already holds is known only once it has a URL.
    stage = os.path.abspath(a.stage) if a.stage else None
    sent = {}
    if settings.get("url"):
        sent.update(settings.get("published_pdfs", {}))
        sent.update(settings.get("published_files", {}))
    if stage:
        if os.path.isdir(os.path.join(stage, "f")):
            shutil.rmtree(os.path.join(stage, "f"))                    # Last time's staged files.
        os.makedirs(stage, exist_ok=True)
    chosen, to_send, too_large, no_room, secret = pick_files(root, flat, globs, sent, stage)

    # Step 5: What changed since the last published snapshot (or, before the first publish, the last snapshot).
    old = read_json(listing, None)
    base = read_json(last_published, None) or old
    changes = {"since": None, "added": [], "updated": [], "removed": []}
    if base:
        before = base.get("files", {})
        changes["since"] = base.get("generated")
        changes["added"] = sorted(p for p in flat if p not in before)
        changes["updated"] = sorted(p for p in flat if p in before and flat[p] != before[p])
        changes["removed"] = sorted(p for p in before if p not in flat)

    # Step 6: Write the snapshot and the choices.
    os.makedirs(state, exist_ok=True)
    if old:
        shutil.copyfile(listing, previous)
    doc = {"generated": int(time.time()), "path": shown_path(root), "name": tree["n"],
           "label": settings.get("label", ""), "open": settings.get("open", []), "tree": tree, "changes": changes,
           "files": flat, "published": chosen, "published_left_out": sorted(too_large + no_room + secret)}
    write_json(listing, doc)
    write_json(kept, settings)
    out.update({"snapshot": listing, "changes": {k: len(changes[k]) for k in ("added", "updated", "removed")},
                "published_files": len(chosen), "published_mb": round(sum(e[1] for e in chosen.values()) / 1e6, 1),
                "files_too_large": too_large, "files_no_room": len(no_room), "secret_names_skipped": secret})
    if os.path.getsize(listing) > MAX_FILE:
        out["warning"] = "The file list is over 15 MB, too large to publish. Snapshot a smaller folder."

    # Step 7: Gather what to publish. Only files new or changed since the last publish are sent, in batches
    # that keep each publish under 60 MB and MAX_BATCH_FILES files. The snapshot goes in the last batch, with
    # the files no longer chosen (null, which removes them), so the page offers a file only once it is there.
    if stage:
        with open(PAGE, encoding="utf-8") as fh:
            page = fh.read()
        if page.count(PAGE_TITLE) != 1:
            sys.exit("[snapshot] %s has no %s to replace" % (PAGE, PAGE_TITLE))
        title = settings.get("title") or tree["n"] + " Files"
        page_path = os.path.join(stage, "page.html")
        with open(page_path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(page.replace(PAGE_TITLE, "<title>%s</title>" % html.escape(title)))
        shutil.copyfile(listing, os.path.join(stage, "file_tree.json"))
        batches, batch, size = [], None, 0
        for pub, dst in to_send.items():
            nbytes = os.path.getsize(dst)
            if batch is None or (size and size + nbytes > MAX_BATCH) or len(batch) >= MAX_BATCH_FILES:
                batch, size = {}, 0
                batches.append(batch)
            batch[pub], size = dst, size + nbytes
        kept_pubs = {e[0] for e in chosen.values()}
        last = {"file_tree.json": os.path.join(stage, "file_tree.json")}
        last.update({pub: None for pub in sorted(sent) if pub not in kept_pubs})
        if batch is not None and len(batch) + len(last) <= MAX_BATCH_FILES \
                and size + os.path.getsize(listing) <= MAX_BATCH:
            batch.update(last)
        else:
            batches.append(last)
        out["publish"] = {"file_path": page_path, "url": settings.get("url"), "batches": batches,
                          "batch_mb": [round(sum(os.path.getsize(v) for v in b.values() if v) / 1e6, 1)
                                       for b in batches]}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()

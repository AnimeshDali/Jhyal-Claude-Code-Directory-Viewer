#!/usr/bin/env python3
# This script makes docs/index.html, the stand-alone Directory Viewer page (opened from disk, or served by
# GitHub Pages), from page/directory_viewer.html, the page Claude publishes. claude.ai wraps a published
# page in its own document skeleton, so page/directory_viewer.html has none; a stand-alone file needs one, or
# browsers draw it in quirks mode. Run it after every edit to the page.
# Input:  page/directory_viewer.html
# Output: docs/index.html
# Usage:
#   python build_standalone.py
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "page", "directory_viewer.html"))
DST = os.path.normpath(os.path.join(HERE, "..", "docs", "index.html"))
# What claude.ai's skeleton gives a published page: the charset, the viewport and a small reset.
HEAD = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
        '<style>body { margin: 0; } img { max-width: 100%; }</style>\n')


# Function that runs the script.
def main():
    with open(SRC, encoding="utf-8") as fh:
        page = fh.read()
    # The page's <title>, font links and <style> come first and go in <head>; the rest goes in <body>.
    cut = page.index("</style>") + len("</style>")
    out = HEAD + page[:cut] + "\n</head>\n<body>\n" + page[cut:].lstrip("\n") + "</body>\n</html>\n"
    os.makedirs(os.path.dirname(DST), exist_ok=True)
    with open(DST, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(out)
    print("[build_standalone] wrote %s (%d bytes)" % (DST, len(out.encode("utf-8"))))


if __name__ == "__main__":
    main()

---
description: Send one file from this computer, such as a figure, a PDF or a table, to the device the user is on when they work from a phone or another computer.
argument-hint: "<file name or path> [--in <folder>]"
disable-model-invocation: true
---

# Send a file to the user's device

The user wants a file from this computer on the device they are using now: `$ARGUMENTS`

1. **Find it.** Use the argument as a path if it is one. Otherwise look for files whose name contains it:
   under the folder after `--in` when there is one (Directory Viewer's pane adds the folder chosen there),
   else under the current working directory. If several match, list them with path, size and last change,
   and ask which one. If none match, say so and offer to look elsewhere.
2. **Check it.** Ask before sending a file over 25 MB, or one that may hold secrets or private data: `.env`
   files, keys, credentials, or patient or confidential data.
3. **Send it** with your tool for putting a file in front of the user on their other device (in a Remote
   Control session, a file-sending tool such as SendUserFile). Then say in one line what you sent.
4. **No such tool?** Say so, and offer what you can do instead: show a text or CSV file's contents in your
   reply, or add the file to the folder's snapshot page with `/directory-viewer:publish`.

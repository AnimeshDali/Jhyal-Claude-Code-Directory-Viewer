// This module adds Directory Viewer's pane: a folder browser for choosing the folder the plugin uses.
// /directory-viewer opens it. The pane shows where you are as breadcrumbs, buttons for the usual places (home,
// Desktop, Documents, Downloads, the folder Claude Code runs in, the drives) and the folders used lately,
// a field that finds a folder by name or opens a typed path, and the folders inside the one shown.
// The chosen folder is kept between sessions. /directory-viewer:publish with no folder publishes it (and opens
// the pane when none is chosen yet), and /directory-viewer:send looks for files in it.
// The pane only reads folder listings on this computer: names, and the count and size of the files. Nothing is
// uploaded until a publish.
// Input:  the folders opened in the pane
// Output: the chosen folder, the recent ones and the folder last shown, in the plugin's store
// Usage (in Claude Code, version 2.1.312 or later):
//   /directory-viewer                  opens the pane
//   /directory-viewer:publish          publishes the chosen folder, or opens the pane when none is chosen
//   /directory-viewer:send <file>      sends a file from the chosen folder
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface, UiOpenResult } from 'claude-code'

import type { DirectoryViewerEntry, DirectoryViewerListing, DirectoryViewerPlace, DirectoryViewerPlaces } from '../types'

const PAGE = 200 // Folders listed before "show more".
const RECENT = 6 // Recent folders kept.
const LINKS = 100 // Links looked up in one folder; any past these are left out.
// Folders Windows keeps out of its own listings (lower case). Names starting with "." or "$" are hidden everywhere.
const WINDOWS_HIDDEN = new Set([
  'system volume information', 'recovery', 'config.msi', 'programdata', 'msocache', 'appdata', 'application data',
  'local settings', 'cookies', 'nethood', 'printhood', 'recent', 'sendto', 'start menu', 'templates',
  'my documents', 'my music', 'my pictures', 'my videos', 'documents and settings',
])

// The values the drawing reads. A shape's tag changes when its fields change, so that a value an earlier version
// stored (which outlives a reload) reads as the initial one.
const browse = atom({ plugin: 'directory-viewer', key: 'browse' } as const,
  { path: '', filter: '', showHidden: false, limit: PAGE }, { shape: 'browse-1' })
const listing = atom({ plugin: 'directory-viewer', key: 'listing' } as const,
  { path: '', dirs: [], files: 0, bytes: 0, error: '' }, { shape: 'listing-1' })
const places = atom({ plugin: 'directory-viewer', key: 'places' } as const,
  { home: '', places: [], drives: [] }, { shape: 'places-1' })
const chosen = atom({ plugin: 'directory-viewer', key: 'chosen' } as const, '', { shape: 'chosen-1' })
const recent = atom({ plugin: 'directory-viewer', key: 'recent' } as const, [], { shape: 'recent-1' })

// Function that tells a Windows path (C:\...) from a macOS or Linux one.
// Variables:
// path is the path.
// Returns true when it starts with a drive letter.
function isWindowsPath(path: string): boolean {
  return /^[A-Za-z]:([\\/]|$)/.test(path)
}

// Function that returns a path's separator: \ on Windows, / elsewhere.
function sepOf(path: string): string {
  return isWindowsPath(path) ? '\\' : '/'
}

// Function that returns the root a path starts from: its drive (C:\), or /.
function rootOf(path: string): string {
  return isWindowsPath(path) ? `${path[0].toUpperCase()}:\\` : '/'
}

// Function that writes a path one way: quotes and spaces trimmed, a leading ~ made the home folder, \ between
// Windows folders, and no separator at the end but a root's.
// Variables:
// path is the path as typed; home is the home folder ('' leaves ~ as it is).
// Returns the path, or '' when it is not absolute.
function tidy(path: string, home: string): string {
  let p = path.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim()
  if (home !== '' && (p === '~' || /^~[\\/]/.test(p))) p = home + p.slice(1)
  if (isWindowsPath(p)) {
    p = p.replace(/\//g, '\\').replace(/\\{2,}/g, '\\')
    p = p[0].toUpperCase() + p.slice(1)
    if (p.length === 2) p += '\\' // C: is the drive's root.
    return p.length > 3 ? p.replace(/\\$/, '') : p
  }
  if (!p.startsWith('/')) return ''
  p = p.replace(/\/{2,}/g, '/')
  return p.length > 1 ? p.replace(/\/$/, '') : p
}

// Function that joins a folder and the name of something in it.
function join(folder: string, name: string): string {
  const sep = sepOf(folder)
  return folder.endsWith(sep) ? folder + name : folder + sep + name
}

// Function that returns the folder a path is in.
// Variables:
// path is a tidy path.
// Returns the folder above it, or undefined for a root.
function parentOf(path: string): string | undefined {
  const root = rootOf(path)
  if (path === root) return undefined
  const up = path.slice(0, path.lastIndexOf(sepOf(path)))
  return up.length < root.length ? root : up
}

// Function that returns the last name of a path; a root is its own name.
function nameOf(path: string): string {
  return path === rootOf(path) ? path : path.slice(path.lastIndexOf(sepOf(path)) + 1)
}

// Function that splits a path into its breadcrumbs.
// Variables:
// path is a tidy path.
// Returns each folder on the way, root first: its name as the label, and its path.
function crumbsOf(path: string): DirectoryViewerPlace[] {
  const root = rootOf(path)
  const crumbs = [{ label: root, path: root }]
  let at = root
  for (const part of path.slice(root.length).split(sepOf(path)).filter(Boolean)) {
    at = join(at, part)
    crumbs.push({ label: part, path: at })
  }
  return crumbs
}

// Function that orders two names as people read them: case aside, and "run 2" before "run 10".
// Variables:
// a and b are the names.
// Returns a negative number when a goes first, a positive one when b does, and 0 for the same name.
function byName(a: string, b: string): number {
  const x = a.toLowerCase().match(/\d+|\D+/g) ?? []
  const y = b.toLowerCase().match(/\d+|\D+/g) ?? []
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    if (x[i] === y[i]) continue
    if (/^\d/.test(x[i]) && /^\d/.test(y[i])) return Number(x[i]) - Number(y[i]) || x[i].length - y[i].length
    return x[i] < y[i] ? -1 : 1
  }
  return x.length - y.length
}

// Function that tells whether a folder is one that listings usually hide.
// Variables:
// folder is the folder it is in; name is its name.
// Returns true for a dot folder, a $ folder, or one Windows hides.
function isHidden(folder: string, name: string): boolean {
  return name.startsWith('.') || name.startsWith('$') || (isWindowsPath(folder) && WINDOWS_HIDDEN.has(name.toLowerCase()))
}

// Function that writes a number with its noun: "1 file", "1,204 files".
function count(n: number, noun: string): string {
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ${noun}${n === 1 ? '' : 's'}`
}

// Function that writes a size in bytes as people read it: 812 bytes, 3.4 MB, 21 GB.
function sizeOf(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i += 1
  }
  return i === 0 ? `${n} bytes` : `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}

// Function that says why a folder could not be read.
// Variables:
// err is what the file system rejected with.
// Returns the reason in a few words.
function reasonOf(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : ''
  const message = err instanceof Error ? err.message : String(err)
  if (code === 'EPERM' || code === 'EACCES' || /EPERM|EACCES/.test(message)) return 'access is denied'
  if (code === 'ENOENT' || /ENOENT/.test(message)) return 'it is not there'
  if (code === 'ENOTDIR' || /ENOTDIR/.test(message)) return 'it is not a folder'
  return message.slice(0, 200)
}

// Function that quotes a path for a command, so a name with spaces stays one argument.
function quote(path: string): string {
  return `"${path}"`
}

// Function that tells whether a path is a folder that is there.
async function isDir($: EngineInterface, path: string): Promise<boolean> {
  return $.fs.stat(path).then(stat => stat.kind === 'dir', () => false)
}

// Function that returns the home folder: USERPROFILE on Windows, else HOME, else the session's folder.
// Variables:
// cwd is the folder the session runs in.
// Returns the home folder, tidy.
async function homeOf($: EngineInterface, cwd: string): Promise<string> {
  const isWindows = (await $.env.get('OS')) === 'Windows_NT' || isWindowsPath(cwd)
  const profile = isWindows ? await $.env.get('USERPROFILE') : undefined
  return tidy(profile ?? (await $.env.get('HOME')) ?? '', '') || tidy(cwd, '')
}

// Function that reads one folder: its folders (links to folders included) and how many files and bytes it holds.
// Variables:
// path is the folder.
// Returns its listing; a folder that cannot be read has no folders and the reason.
async function readFolder($: EngineInterface, path: string): Promise<DirectoryViewerListing> {
  let entries
  try {
    entries = await $.fs.list(path)
  } catch (err) {
    return { path, dirs: [], files: 0, bytes: 0, error: reasonOf(err) }
  }
  const dirs: DirectoryViewerEntry[] = []
  const links: string[] = []
  let files = 0
  let bytes = 0
  for (const one of entries) {
    if (one.kind === 'dir') dirs.push({ name: one.name, isLink: false, isHidden: isHidden(path, one.name) })
    else if (one.kind === 'file') {
      files += 1
      bytes += one.size
    } else if (one.isLink) links.push(one.name)
  }
  // A link (or Windows junction) counts as what it leads to.
  const ends = await Promise.all(links.slice(0, LINKS).map(name => $.fs.stat(join(path, name)).catch(() => undefined)))
  links.slice(0, LINKS).forEach((name, i) => {
    const end = ends[i]
    if (end?.kind === 'dir') dirs.push({ name, isLink: true, isHidden: isHidden(path, name) })
    else if (end?.kind === 'file') {
      files += 1
      bytes += end.size
    }
  })
  dirs.sort((a, b) => byName(a.name, b.name))
  return { path, dirs, files, bytes, error: '' }
}

// Function that finds the places the pane has buttons for: the home folder and its usual folders, the folder
// Claude Code runs in, and the drives (Windows) or the root and where disks are mounted (macOS, Linux).
// Variables:
// cwd is the folder the session runs in.
// Returns the places.
async function findPlaces($: EngineInterface, cwd: string): Promise<DirectoryViewerPlaces> {
  const home = await homeOf($, cwd)
  const isWindows = isWindowsPath(home)
  const cloud = isWindows ? tidy((await $.env.get('OneDrive')) ?? '', home) : '' // OneDrive often holds Desktop and Documents.
  const found: DirectoryViewerPlace[] = [{ label: 'Home', path: home }]
  for (const name of ['Desktop', 'Documents', 'Downloads']) {
    const own = join(home, name)
    const synced = cloud !== '' ? join(cloud, name) : ''
    if (await isDir($, own)) found.push({ label: name, path: own })
    else if (synced !== '' && (await isDir($, synced))) found.push({ label: name, path: synced })
  }
  if (cloud !== '' && (await isDir($, cloud))) found.push({ label: 'OneDrive', path: cloud })
  const project = tidy(cwd, home)
  if (project !== '' && project !== home) found.push({ label: 'Project', path: project })
  const drives: string[] = []
  if (isWindows) {
    const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
    const isThere = await Promise.all(letters.map(letter => isDir($, `${letter}:\\`)))
    letters.forEach((letter, i) => {
      if (isThere[i]) drives.push(`${letter}:\\`)
    })
  } else {
    drives.push('/')
    for (const mount of ['/Volumes', '/mnt', '/media']) if (await isDir($, mount)) drives.push(mount)
  }
  return { home, places: found, drives }
}

// Function that shows a folder in the pane, and keeps it as the folder last shown.
// Variables:
// path is the folder, tidy.
async function goTo($: EngineInterface, path: string): Promise<void> {
  await update($, browse, now => ({ ...now, path, filter: '', limit: PAGE })) // The breadcrumbs move at once.
  const folder = await readFolder($, path)
  if ((await read($, browse)).path !== path) return // Another folder was opened meanwhile.
  await update($, listing, () => folder)
  if (folder.error === '') await $.store.set('lastBrowsed', path)
}

// Function that puts the keyboard in the find field after a move, on a surface that draws one.
function focusFind($: EngineInterface, surface: RenderSurface): void {
  if (surface !== 'mobile') void $.ui.focus({ requestId: 'directory-viewer', key: 'find' }).catch(() => undefined)
}

// Function that opens the pane, at the folder shown last (or the chosen folder, the folder last shown in an
// earlier session, or home), and looks the places up again.
// Returns whether the pane is drawn, and if not, why.
async function openPane($: EngineInterface): Promise<UiOpenResult> {
  const opened = await $.ui.open({ id: 'directory-viewer', title: 'Directory Viewer', focus: true, closeOnEscape: true })
  const cwd = await $.session.cwd()
  const shown = (await read($, browse)).path
  const kept = [shown, await $.store.get('folder'), await $.store.get('lastBrowsed')]
  let start = ''
  for (const one of kept) {
    if (typeof one === 'string' && one !== '' && (await isDir($, one))) {
      start = one
      break
    }
  }
  if (start === '') start = await homeOf($, cwd)
  await Promise.all([findPlaces($, cwd).then(found => update($, places, () => found)), goTo($, start)])
  return opened
}

// Function that makes a folder the one Directory Viewer uses, first among the recent ones.
async function choose($: EngineInterface, path: string): Promise<void> {
  const before = await $.store.get('recent')
  const kept = Array.isArray(before) ? before.filter((p): p is string => typeof p === 'string' && p !== path) : []
  const lately = [path, ...kept].slice(0, RECENT)
  await $.store.set('folder', path)
  await $.store.set('recent', lately)
  await update($, chosen, () => path)
  await update($, recent, () => lately)
}

// Function that answers Enter in the find field: a path opens that folder, other text the folder here whose name
// matches it best (the same name, then one that starts with it, then one that holds it).
// Variables:
// text is what the field holds.
async function submit($: EngineInterface, text: string): Promise<void> {
  const { home } = await read($, places)
  const now = await read($, browse)
  const path = tidy(text, home)
  if (path !== '') {
    if (await isDir($, path)) await goTo($, path)
    else $.ui.toast(`No folder at ${path}`)
    return
  }
  const word = text.trim().toLowerCase()
  if (word === '') return
  const dirs = (await read($, listing)).dirs.filter(d => now.showHidden || !d.isHidden)
  const match = dirs.find(d => d.name.toLowerCase() === word)
    ?? dirs.find(d => d.name.toLowerCase().startsWith(word))
    ?? dirs.find(d => d.name.toLowerCase().includes(word))
  if (match !== undefined) await goTo($, join(now.path, match.name))
  else $.ui.toast(`No folder here matches "${text.trim()}"`)
}

export const register: Register = on => {
  // Step 1: the /directory-viewer command, and the chosen and recent folders from earlier sessions.
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'directory-viewer',
      description: 'Choose the folder Directory Viewer uses: browse this computer in a pane, then use or publish a folder',
    })
    const folder = await $.store.get('folder')
    const lately = await $.store.get('recent')
    if (typeof folder === 'string') await update($, chosen, () => folder)
    if (Array.isArray(lately)) await update($, recent, () => lately.filter((p): p is string => typeof p === 'string'))
    return next(e)
  })

  on('command.run', { command: 'directory-viewer' }, async $ => {
    const opened = await openPane($)
    if (opened.isPlaced) return { text: 'Directory Viewer: pick a folder in the pane, then Use this folder or Publish this folder.' }
    return {
      text: `The Directory Viewer pane can't be shown here (${opened.reason}). Name the folder instead: /directory-viewer:publish <folder>`,
    }
  })

  // Step 2: /directory-viewer:publish with no folder publishes the chosen one; with none chosen, the pane opens.
  on('command.run', { command: 'directory-viewer:publish' }, async ($, e, next) => {
    const args = (e.args ?? '').trim() // A plugin's run may leave the arguments out.
    if (args !== '' && !args.startsWith('-')) return next(e) // A folder was named.
    const folder = await $.store.get('folder')
    if (typeof folder === 'string' && folder !== '' && (await isDir($, folder))) {
      return next({ ...e, args: args === '' ? quote(folder) : `${quote(folder)} ${args}` })
    }
    const opened = await openPane($)
    if (opened.isPlaced) return { text: 'Choose a folder in the Directory Viewer pane, then press Publish this folder.' }
    await $.ui.close({ id: 'directory-viewer' })
    return next(e) // No pane here: the skill publishes the folder Claude Code runs in.
  })

  // Step 3: /directory-viewer:send looks for the file in the chosen folder, unless it is given as a path.
  on('command.run', { command: 'directory-viewer:send' }, async ($, e, next) => {
    const args = (e.args ?? '').trim()
    const folder = await $.store.get('folder')
    const isPath = tidy(args, '') !== '' || args.startsWith('~')
    if (typeof folder !== 'string' || folder === '' || args === '' || isPath || /(^|\s)--in(\s|$)/.test(args)) return next(e)
    return next({ ...e, args: `${args} --in ${quote(folder)}` })
  })

  // Step 4: the pane.
  on('ui.render', { component: 'Pane', requestId: 'directory-viewer' }, async ($, e) => {
    const table = $.ui.resolve(e)
    const { Box, Text, Button } = table
    const Input = 'Input' in table ? table.Input : undefined
    const now = await read($, browse)
    const folder = await read($, listing)
    const where = await read($, places)
    const inUse = await read($, chosen)
    const lately = await read($, recent)
    if (now.path === '') return <Text dimColor>Opening…</Text>

    // What the list holds: the folder's folders, hidden ones only when asked, and only those the find field matches.
    const isRead = folder.path === now.path
    const word = now.filter.trim().toLowerCase()
    const hidden = folder.dirs.filter(d => d.isHidden).length
    const visible = folder.dirs.filter(d => now.showHidden || !d.isHidden)
    const matching = word === '' ? visible : visible.filter(d => d.name.toLowerCase().includes(word))
    const page = matching.slice(0, now.limit)
    const up = parentOf(now.path)
    const crumbs = crumbsOf(now.path)
    const files = folder.files === 0 ? 'no files' : `${count(folder.files, 'file')} (${sizeOf(folder.bytes)})`
    const summary = !isRead ? 'Reading the folder…'
      : folder.error !== '' ? ''
      : word !== '' ? `${matching.length} of ${count(visible.length, 'folder')} match`
      : `${count(visible.length, 'folder')} and ${files} in here`
    const go = (path: string) => (press: { surface: RenderSurface }) => goTo($, path).then(() => focusFind($, press.surface))

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>Choose the folder Directory Viewer uses</Text>
          <Box flexDirection="row" flexWrap="wrap">
            {crumbs.map((crumb, i) => (i === crumbs.length - 1
              ? <Text bold>{crumb.label}</Text>
              : [
                <Button key={`crumb:${i}`} plain dimColor onPress={go(crumb.path)}>{crumb.label}</Button>,
                <Text dimColor>{' › '}</Text>,
              ]))}
          </Box>
        </Box>

        <Box flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Button
              key="use"
              variant="primary"
              onPress={async () => {
                const { path } = await read($, browse)
                await choose($, path)
                $.ui.toast(`Directory Viewer will use ${path}`)
              }}
            >
              {inUse === now.path ? 'In use' : 'Use this folder'}
            </Button>
            <Button
              key="publish"
              onPress={async () => {
                const { path } = await read($, browse)
                await choose($, path)
                await $.ui.close({ id: 'directory-viewer' })
                void $.command.run({ command: 'directory-viewer:publish', args: quote(path) })
                  .catch(err => $.ui.toast(`The publish didn't start: ${reasonOf(err)}`))
              }}
            >
              Publish this folder
            </Button>
            <Button key="close" role="dismiss" onPress={() => $.ui.close({ id: 'directory-viewer' })}>Close</Button>
          </Box>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Text dimColor>
              {inUse === '' ? 'None chosen yet: Directory Viewer uses the folder Claude Code runs in.' : `In use: ${inUse}`}
            </Text>
            {inUse !== '' && inUse !== now.path && <Button key="show-in-use" plain dimColor onPress={go(inUse)}>show it</Button>}
          </Box>
        </Box>

        <Box flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Text dimColor>Places</Text>
            {where.places.map((place, i) => <Button key={`place:${i}`} plain onPress={go(place.path)}>{place.label}</Button>)}
            {where.drives.map((drive, i) => <Button key={`drive:${i}`} plain onPress={go(drive)}>{drive}</Button>)}
          </Box>
          {lately.length > 0 && (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              <Text dimColor>Recent</Text>
              {lately.map((path, i) => <Button key={`recent:${i}`} plain onPress={go(path)}>{nameOf(path)}</Button>)}
            </Box>
          )}
        </Box>

        {Input !== undefined && (
          <Input
            key="find"
            label="Find "
            placeholder="part of a folder's name, or a path; Enter opens it"
            value={now.filter}
            autoFocus
            onInput={value => update($, browse, b => ({ ...b, filter: value, limit: PAGE }))}
            onSubmit={(value, input) => submit($, value).then(() => focusFind($, input.surface))}
          />
        )}

        <Box flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {summary !== '' && <Text dimColor>{summary}</Text>}
            {isRead && hidden > 0 && (
              <Button
                key="hidden"
                plain
                dimColor
                onPress={() => update($, browse, b => ({ ...b, showHidden: !b.showHidden, limit: PAGE }))}
              >
                {now.showHidden ? 'hide hidden' : `show ${hidden} hidden`}
              </Button>
            )}
          </Box>
          {isRead && folder.error !== '' && <Text color="error">{`Can't open this folder: ${folder.error}.`}</Text>}
          {up !== undefined && <Button key="up" plain onPress={go(up)}>{'↑ '}<Text dimColor>{nameOf(up)}</Text></Button>}
          {isRead && page.map(dir => (
            <Button key={`dir:${dir.name}`} plain onPress={go(join(now.path, dir.name))}>
              {`▸ ${dir.name}`}
              {dir.isLink && <Text dimColor>{' (link)'}</Text>}
            </Button>
          ))}
          {isRead && matching.length > page.length && (
            <Button key="more" plain dimColor onPress={() => update($, browse, b => ({ ...b, limit: b.limit + PAGE }))}>
              {`show ${Math.min(PAGE, matching.length - page.length)} more (${matching.length - page.length} not shown)`}
            </Button>
          )}
          {isRead && folder.error === '' && matching.length === 0 && (
            <Text dimColor>{word !== '' ? 'No folder in here matches.' : 'No folders in here.'}</Text>
          )}
        </Box>
      </Box>
    )
  })
}

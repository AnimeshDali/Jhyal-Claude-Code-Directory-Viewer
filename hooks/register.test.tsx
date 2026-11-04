// Tests of Directory Viewer's pane and the commands it changes, run against the engine by
//   claude plugin test <plugin folder>
// Nothing sits beneath the plugin: the hooks `engine` registers stand for the engine (a call on $ is answered
// { value }, or { deny } for a refusal), over a made-up Windows home folder.
import { expect, mock, test } from 'claude-code/testing'
import type { FsEntry, On } from 'claude-code'

const HOME = 'C:\\Users\\ann'
const DESKTOP = 'C:\\Users\\ann\\Desktop'
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const PANE = {
  plugin: 'directory-viewer',
  component: 'Pane',
  requestId: 'directory-viewer',
  props: {
    title: 'Directory Viewer',
    isFocused: true,
    bodyColumns: 70,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

// Function that makes one entry of a made-up listing.
function entry(name: string, kind: 'dir' | 'file', size = 0): FsEntry {
  return { name, kind, size, mtimeMs: 0, isLink: false }
}

// The made-up folders, by path: what each one lists.
const FOLDERS: Record<string, FsEntry[]> = {
  'C:\\': [entry('Users', 'dir'), entry('Windows', 'dir'), entry('$Recycle.Bin', 'dir')],
  'C:\\Users': [entry('ann', 'dir')],
  [HOME]: [
    entry('Desktop', 'dir'), entry('Documents', 'dir'), entry('AppData', 'dir'), entry('.config', 'dir'),
    entry('notes.txt', 'file', 2048),
  ],
  [`${HOME}\\Documents`]: [],
  [DESKTOP]: [entry('run 10', 'dir'), entry('run 2', 'dir'), entry('Run 1', 'dir'), entry('table.csv', 'file', 3 * 1024 * 1024)],
  [`${DESKTOP}\\run 2`]: [],
}

// Function that stands for the engine: the made-up folders, a Windows environment, a store that holds `stored`,
// and panes that are drawn when opened.
// Variables:
// on is the test's own; stored is what the plugin's store holds at the start; denied is a folder whose listing
// is refused.
// Returns what the plugin asked of it: how many times the pane was opened, the commands that ran, and the store.
function engine(on: On, stored: Record<string, unknown> = {}, denied = '') {
  const asked = { opened: 0, ran: [] as string[], store: new Map(Object.entries(stored)) }
  mock.env(on, { OS: 'Windows_NT', USERPROFILE: HOME })
  on('store.get', (_, e) => ({ value: asked.store.get(e.key) }))
  on('store.set', (_, e) => {
    asked.store.set(e.key, e.value)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: DESKTOP }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => {
    asked.opened += 1
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.focus', () => ({}))
  on('command.run', (_, e) => {
    asked.ran.push(`${e.command} ${e.args}`)
    return { text: 'ran' }
  })
  on('fs.list', (_, e) => (e.path === denied ? { deny: 'EPERM: operation not permitted' }
    : e.path in FOLDERS ? { value: FOLDERS[e.path] } : { deny: 'ENOENT: no such folder' }))
  on('fs.stat', (_, e) => (e.path in FOLDERS
    ? { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }
    : { deny: 'ENOENT: no such folder' }))
  return asked
}

test('/directory-viewer opens the pane at home, hidden folders aside, on every surface', async ($, on) => {
  const asked = engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'desktop', isInteractive: true })
  const { text } = await $.command.run({ command: 'directory-viewer' })
  expect(text).toMatch(/pick a folder/)
  expect(asked.opened).toBe(1)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'dir:Desktop' })).toBeDefined()
    expect(await ui.find({ key: 'dir:Documents' })).toBeDefined()
    expect(await ui.find({ key: 'dir:AppData' })).toBeUndefined() // Windows hides it.
    expect(await ui.find({ key: 'dir:.config' })).toBeUndefined()
    expect((await ui.find({ key: 'hidden' }))?.text).toBe('show 2 hidden')
    expect(await ui.find({ type: 'Text', text: '2 folders and 1 file (2.0 KB) in here' })).toBeDefined()
    expect((await ui.findAll({ type: 'Button' })).map(b => b.key).filter(k => k?.startsWith('place:'))).toHaveLength(4)
    expect((await ui.find({ key: 'drive:0' }))?.text).toBe('C:\\')
    expect(await ui.find({ key: 'find' }), surface).toEqual(surface === 'mobile' ? undefined : expect.anything())
    await ui.unmount()
  }
})

test('a folder opens on a press, its folders in the order people read', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'directory-viewer' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  await ui.press({ key: 'dir:Desktop' })
  const rows = (await ui.findAll({ type: 'Button' })).map(b => b.key).filter(k => k?.startsWith('dir:'))
  expect(rows).toEqual(['dir:Run 1', 'dir:run 2', 'dir:run 10'])
  expect(await ui.find({ type: 'Text', text: '3 folders and 1 file (3.0 MB) in here' })).toBeDefined()

  await ui.press({ key: 'up' })
  expect(await ui.find({ key: 'dir:Desktop' })).toBeDefined()
  await ui.press({ key: 'crumb:0' })
  expect(await ui.find({ key: 'dir:Users' })).toBeDefined()
  expect(await ui.find({ key: 'dir:$Recycle.Bin' })).toBeUndefined()
  await ui.unmount()
})

test('the find field opens a typed path, or the folder whose name matches', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'directory-viewer' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  await ui.input({ key: 'find', text: 'desk', kind: 'change' })
  expect(await ui.find({ key: 'dir:Documents' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '1 of 2 folders match' })).toBeDefined()
  await ui.input({ key: 'find', text: 'desk' })
  expect(await ui.find({ key: 'dir:run 2' })).toBeDefined()

  await ui.input({ key: 'find', text: 'c:/Users/' })
  expect(await ui.find({ key: 'dir:ann' })).toBeDefined()
  await ui.unmount()
})

test('Use this folder keeps it, and /directory-viewer:publish then publishes it', async ($, on) => {
  const asked = engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'directory-viewer' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'dir:Desktop' })
  await ui.press({ key: 'use' })
  expect(asked.store.get('folder')).toBe(DESKTOP)
  expect((await ui.find({ key: 'use' }))?.text).toBe('In use')
  expect((await ui.find({ key: 'recent:0' }))?.text).toBe('Desktop')
  await ui.unmount()

  await $.command.run({ command: 'directory-viewer:publish' })
  await $.command.run({ command: 'directory-viewer:publish', args: '--label "lab PC"' })
  await $.command.run({ command: 'directory-viewer:publish', args: 'D:\\data' })
  expect(asked.ran).toEqual([
    `directory-viewer:publish "${DESKTOP}"`,
    `directory-viewer:publish "${DESKTOP}" --label "lab PC"`,
    'directory-viewer:publish D:\\data',
  ])
})

test('Publish this folder closes the pane and runs the publish for it', async ($, on) => {
  const asked = engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'mobile', isInteractive: true })
  await $.command.run({ command: 'directory-viewer' })
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  await ui.press({ key: 'dir:Documents' })
  await ui.press({ key: 'publish' })
  expect(asked.store.get('folder')).toBe(`${HOME}\\Documents`)
  expect(asked.ran).toEqual([`directory-viewer:publish "${HOME}\\Documents"`])
  await ui.unmount()
})

test('with no folder chosen, /directory-viewer:publish opens the pane instead', async ($, on) => {
  const asked = engine(on)
  await $.session.start({ cwd: DESKTOP, surface: 'desktop', isInteractive: true })
  const { text } = await $.command.run({ command: 'directory-viewer:publish' })
  expect(text).toMatch(/Choose a folder/)
  expect(asked.opened).toBe(1)
  expect(asked.ran).toEqual([])
})

test('a chosen folder that is gone is not published', async ($, on) => {
  const asked = engine(on, { folder: 'E:\\gone' })
  await $.session.start({ cwd: DESKTOP, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'directory-viewer:publish' })
  expect(asked.opened).toBe(1)
  expect(asked.ran).toEqual([])
})

test('/directory-viewer:send looks in the chosen folder unless given a path', async ($, on) => {
  const asked = engine(on, { folder: DESKTOP })
  await $.session.start({ cwd: HOME, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'directory-viewer:send', args: 'table.csv' })
  await $.command.run({ command: 'directory-viewer:send', args: 'C:\\Users\\ann\\notes.txt' })
  await $.command.run({ command: 'directory-viewer:send', args: 'a.pdf --in "D:\\x"' })
  expect(asked.ran).toEqual([
    `directory-viewer:send table.csv --in "${DESKTOP}"`,
    'directory-viewer:send C:\\Users\\ann\\notes.txt',
    'directory-viewer:send a.pdf --in "D:\\x"',
  ])
})

test('a folder that cannot be read says why', async ($, on) => {
  engine(on, { folder: DESKTOP }, DESKTOP)
  await $.session.start({ cwd: DESKTOP, surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'directory-viewer' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /access is denied/ })).toBeDefined()
  expect(await ui.find({ key: 'up' })).toBeDefined()
  await ui.unmount()
})

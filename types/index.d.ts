// The values Directory Viewer's pane keeps for the session ($.state), which its drawing reads. The chosen
// folder, the recent ones and the folder last looked at are also kept between sessions, in $.store.

// What the pane shows: the folder, the filter, whether hidden folders are listed, and how many folders.
export type DirectoryViewerBrowse = {
  path: string // the folder shown; '' until the pane first opens
  filter: string // the filter field's text
  showHidden: boolean // whether hidden and system folders are listed
  limit: number // how many of the folder's folders the list shows
}

// One folder inside the folder shown.
export type DirectoryViewerEntry = {
  name: string
  isLink: boolean // a link (or Windows junction) to a folder
  isHidden: boolean // a dot folder, or one Windows hides
}

// What the folder shown holds: its folders, and how many files and bytes are in it (not counting subfolders).
export type DirectoryViewerListing = {
  path: string
  dirs: DirectoryViewerEntry[]
  files: number
  bytes: number
  error: string // why the folder could not be read; '' when it was
}

// A place the pane offers a button for.
export type DirectoryViewerPlace = {
  label: string
  path: string
}

// The places: the home folder, its usual folders, the session's folder, and the drives (or roots).
export type DirectoryViewerPlaces = {
  home: string
  places: DirectoryViewerPlace[]
  drives: string[]
}

declare module 'claude-code' {
  interface PluginState {
    'directory-viewer': {
      browse: Shaped<DirectoryViewerBrowse>
      listing: Shaped<DirectoryViewerListing>
      places: Shaped<DirectoryViewerPlaces>
      chosen: Shaped<string> // the folder Directory Viewer uses; '' when none was chosen
      recent: Shaped<string[]> // the folders chosen or published lately, newest first
    }
  }
}

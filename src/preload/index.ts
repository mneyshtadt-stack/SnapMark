import { contextBridge, ipcRenderer, webUtils } from 'electron'

type Rect = { x: number; y: number; width: number; height: number }
type Hotkey = [number, number]

// Windows' accent colour (contrast-safe) for every view, before the first paint
const accent = ipcRenderer.sendSync('accent') as string
window.addEventListener('DOMContentLoaded', () => document.documentElement.style.setProperty('--accent-sys', accent))

const api = {
  /** View-specific start data that main prepared for this window. */
  init: () => ipcRenderer.invoke('init'),
  pickRegion: (r: Rect, scroll = false) => ipcRenderer.send('pick', { type: 'region', ...r, scroll }),
  pickWindow: (x: number, y: number, scroll = false) => ipcRenderer.send('pick', { type: 'window', x, y, scroll }),
  pickFull: () => ipcRenderer.send('pick', { type: 'full' }),
  pickLast: () => ipcRenderer.send('pick', { type: 'last' }),
  pickDelay: () => ipcRenderer.send('pick', { type: 'delay' }),
  pickCancel: () => ipcRenderer.send('pick', { type: 'cancel' }),
  /** A prepared overlay gets its screenshot pushed when the capture starts. */
  onShot: (cb: (s: { dataUrl: string; scale: number; loupe: boolean; last: boolean; scroll?: boolean }) => void) => ipcRenderer.on('overlay-shot', (_e, s) => cb(s)),
  overlayReady: () => ipcRenderer.send('overlay-ready'),
  /** A selection that crosses displays is drawn on every overlay. */
  overlaySel: (r: Rect | null) => ipcRenderer.send('overlay-sel', r),
  onOverlaySel: (cb: (r: Rect | null) => void) => ipcRenderer.on('overlay-sel', (_e, r) => cb(r)),
  /** ops: the marks behind this picture (JSON) when marks were copied; Ctrl+V in SnapForge then pastes those */
  copy: (dataUrl: string, ops?: string) => ipcRenderer.invoke('copy', dataUrl, ops),
  /** A picture on the clipboard that did not come from an editor, as a data URL. */
  clipboardImage: (): Promise<{ image: string | null; ops: string }> => ipcRenderer.invoke('clipboard-image'),
  /** Opens a dropped file in SnapForge. */
  openFile: (file: File) => ipcRenderer.invoke('open-file', webUtils.getPathForFile(file)),
  saveDialog: (defaultPath: string): Promise<string | null> => ipcRenderer.invoke('save-dialog', defaultPath),
  writeImage: (path: string, dataUrl: string) => ipcRenderer.invoke('write-image', path, dataUrl),
  writeProject: (path: string, json: string) => ipcRenderer.invoke('write-project', path, json),
  /** Saves over the editor's own file; `edits` (a capture's editable annotations) is kept beside SnapMark's settings. */
  saveOver: (dataUrl: string, edits: string | null) => ipcRenderer.invoke('save-over', dataUrl, edits),
  editorState: (s: { dirty: boolean; auto: boolean }) => ipcRenderer.send('editor-state', s),
  onEditorOpen: (cb: (d: { dataUrl: string; path: string; ops?: unknown; auto?: boolean }) => void) => ipcRenderer.on('editor-open', (_e, d) => cb(d)),
  onSaveAndClose: (cb: () => void) => ipcRenderer.on('save-and-close', () => cb()),
  onSaveNow: (cb: () => void) => ipcRenderer.on('save-now', () => cb()),
  onCaptureGone: (cb: () => void) => ipcRenderer.on('capture-gone', () => cb()),
  closeCancelled: () => ipcRenderer.send('editor-close-cancelled'),
  /** Starts a Windows drag of the picture (into a chat, mail or folder). Call from dragstart. */
  editorDrag: (dataUrl: string) => ipcRenderer.send('editor-drag', dataUrl),
  pinImage: (dataUrl: string) => ipcRenderer.send('pin-image', dataUrl),
  printImage: (dataUrl: string, options?: unknown): Promise<boolean> => ipcRenderer.invoke('print-image', dataUrl, options),
  setWallpaper: (dataUrl: string): Promise<boolean> => ipcRenderer.invoke('set-wallpaper', dataUrl),
  ask: (o: { message: string; detail: string; ok: string }): Promise<boolean> => ipcRenderer.invoke('ask', o),
  ocr: (dataUrl: string, words = false): Promise<string> => ipcRenderer.invoke('ocr', dataUrl, words),
  /** Remove background's model files; null = not downloaded yet (pass fetch to download them). */
  aiFiles: (fetch = false): Promise<{ wasm: Uint8Array; model: Uint8Array } | null> => ipcRenderer.invoke('ai-files', fetch),
  /** download progress in percent; returns the unsubscribe */
  onAiProgress: (cb: (pct: number) => void) => {
    const f = (_e: unknown, p: number) => cb(p)
    ipcRenderer.on('ai-progress', f)
    return () => void ipcRenderer.off('ai-progress', f)
  },
  /** folder: '' for the captures folder, else the folder of the picture this window opened */
  recent: (): Promise<{ folder: string; files: { path: string; t: number }[] }> => ipcRenderer.invoke('recent'),
  stripThumb: (path: string): Promise<string> => ipcRenderer.invoke('strip-thumb', path),
  captureAction: (path: string, action: 'folder' | 'copy' | 'window' | 'delete') => ipcRenderer.invoke('capture-action', path, action),
  /** null: another window already shows it, and is brought forward */
  openRecent: (path: string): Promise<{ dataUrl: string; path: string; ops?: unknown; auto?: boolean } | null> => ipcRenderer.invoke('open-recent', path),
  /** Applies one setting at once; '' = done, else why not (hotkeys). */
  setSetting: (key: string, value: unknown): Promise<string> => ipcRenderer.invoke('settings-set', key, value),
  settingsData: () => ipcRenderer.invoke('settings-data'),
  /** A preloaded Settings window is being shown: fresh data. */
  onSettingsOpen: (cb: (d: unknown) => void) => ipcRenderer.on('settings-open', (_e, d) => cb(d)),
  hotkeysPause: (on: boolean) => ipcRenderer.send('hotkeys-pause', on),
  /** a Win+key pressed while a hotkey box is focused (Windows never delivers those to the page) */
  onHotkeyKey: (cb: (k: [number, number]) => void) => ipcRenderer.on('hotkey-key', (_e, k) => cb(k)),
  openLink: (which: 'notes' | 'issues' | 'idea' | 'repo' | 'releases' | 'help', page?: string) => ipcRenderer.send('open-link', which, page),
  trayMenu: (action: string, value?: unknown) => ipcRenderer.send('tray-menu', action, value),
  traySize: (h: number) => ipcRenderer.send('tray-size', h),
  onTrayData: (cb: (d: unknown) => void) => ipcRenderer.on('tray-data', (_e, d) => cb(d)),
  chooseLibrary: (): Promise<{ library: string; libraryLabel: string } | null> => ipcRenderer.invoke('choose-library'),
  checkUpdate: (): Promise<{ latest?: string; newer?: boolean; error?: string }> => ipcRenderer.invoke('check-update'),
  installUpdate: (): Promise<string | undefined> => ipcRenderer.invoke('install-update'),
  onUpdateProgress: (cb: (pct: number) => void) => ipcRenderer.on('update-progress', (_e, pct) => cb(pct)),
  widget: (action: 'edit' | 'full' | 'quick' | 'forge' | 'settings' | 'hide') => ipcRenderer.send('widget', action),
  /** Saves the widget's button order (the first is its default). */
  widgetOrder: (order: string[]) => ipcRenderer.send('widget-order', order),
  /** Grow into / shrink from the menu; says which way it opened (away from screen edges). */
  widgetExpand: (open: boolean): Promise<{ up: boolean; left: boolean }> => ipcRenderer.invoke('widget-expand', open),
  widgetDrag: (phase: 'start' | 'move' | 'end', grabX?: number, grabY?: number) => ipcRenderer.send('widget-drag', phase, grabX, grabY),
  /** Auto-hide tab: take clicks (true) or let them through to the app below (false). */
  widgetSolid: (on: boolean) => ipcRenderer.send('widget-solid', on),
  onSound: (cb: () => void) => ipcRenderer.on('sound', () => cb()),
  onWidgetKeys: (cb: (k: Record<string, string>) => void) => ipcRenderer.on('widget-keys', (_e, k) => cb(k)),
  thumb: (action: 'edit' | 'copy' | 'pin' | 'folder' | 'close') => ipcRenderer.send('thumb', action),
  thumbDrag: () => ipcRenderer.send('thumb-drag'),
  pin: (action: 'close' | 'opacity' | 'copy' | 'edit' | 'drag', value?: number | [number, number]) => ipcRenderer.send('pin', action, value)
}

export type SnapApi = typeof api
export type { Hotkey }
contextBridge.exposeInMainWorld('snap', api)

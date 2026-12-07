import { contextBridge, ipcRenderer, webUtils } from 'electron'

const api = {
  /** View-specific start data that main prepared for this window. */
  init: () => ipcRenderer.invoke('init'),
  pickRegion: (r: { x: number; y: number; width: number; height: number }) => ipcRenderer.send('pick', { type: 'region', ...r }),
  pickWindow: (x: number, y: number) => ipcRenderer.send('pick', { type: 'window', x, y }),
  pickFull: () => ipcRenderer.send('pick', { type: 'full' }),
  windowAt: (x: number, y: number): Promise<{ x: number; y: number; width: number; height: number } | null> => ipcRenderer.invoke('window-at', x, y),
  pickCancel: () => ipcRenderer.send('pick', { type: 'cancel' }),
  /** A prepared overlay gets its screenshot pushed when the capture starts. */
  onShot: (cb: (s: { dataUrl: string; scale: number }) => void) => ipcRenderer.on('overlay-shot', (_e, s) => cb(s)),
  overlayReady: () => ipcRenderer.send('overlay-ready'),
  copy: (dataUrl: string) => ipcRenderer.invoke('copy', dataUrl),
  /** A picture on the clipboard that did not come from an editor, as a data URL. */
  clipboardImage: (): Promise<string | null> => ipcRenderer.invoke('clipboard-image'),
  /** Opens a dropped file in a new editor window. */
  openFile: (file: File) => ipcRenderer.invoke('open-file', webUtils.getPathForFile(file)),
  saveDialog: (defaultPath: string): Promise<string | null> => ipcRenderer.invoke('save-dialog', defaultPath),
  writeImage: (path: string, dataUrl: string) => ipcRenderer.invoke('write-image', path, dataUrl),
  writeProject: (path: string, json: string) => ipcRenderer.invoke('write-project', path, json),
  ocr: (dataUrl: string): Promise<string> => ipcRenderer.invoke('ocr', dataUrl),
  recent: (): Promise<{ path: string; thumb: string }[]> => ipcRenderer.invoke('recent'),
  captureAction: (path: string, action: 'folder' | 'copy' | 'window' | 'delete') => ipcRenderer.invoke('capture-action', path, action),
  openRecent: (path: string): Promise<{ dataUrl: string; path: string }> => ipcRenderer.invoke('open-recent', path),
  saveSettings: (s: { edit: [number, number]; quick: [number, number]; login: boolean; widgetStyle: 'round' | 'bar' | 'edge' }) => ipcRenderer.invoke('save-settings', s),
  trayMenu: (action: string, value?: unknown) => ipcRenderer.send('tray-menu', action, value),
  onTrayData: (cb: (d: unknown) => void) => ipcRenderer.on('tray-data', (_e, d) => cb(d)),
  chooseLibrary: (): Promise<string | null> => ipcRenderer.invoke('choose-library'),
  checkUpdate:(): Promise<{ latest?: string; newer?: boolean; error?: string }> => ipcRenderer.invoke('check-update'),
  installUpdate: (): Promise<string | undefined> => ipcRenderer.invoke('install-update'),
  onUpdateProgress: (cb: (pct: number) => void) => ipcRenderer.on('update-progress', (_e, pct) => cb(pct)),
  widget: (action: 'edit' | 'full' | 'quick' | 'forge' | 'settings' | 'hide') => ipcRenderer.send('widget', action),
  /** Grow into / shrink from the menu; says which way it opened (away from screen edges). */
  widgetExpand: (open: boolean): Promise<{ up: boolean; left: boolean }> => ipcRenderer.invoke('widget-expand', open),
  widgetDrag: (phase: 'start' | 'move' | 'end', grabX?: number, grabY?: number) => ipcRenderer.send('widget-drag', phase, grabX, grabY)
}

export type SnapApi = typeof api
contextBridge.exposeInMainWorld('snap', api)

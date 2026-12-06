import {
  app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, ipcMain, nativeImage, net, Notification, screen, shell, Tray,
  type Display, type NativeImage
} from 'electron'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { isNewer, isWidgetStyle, keyName, parseConfig, type Config, type WidgetStyle } from '../shared/keys'

const RELEASES = 'https://github.com/mneyshtadt-stack/SnapMark/releases'

app.setPath('userData', join(app.getPath('appData'), 'SnapMark')) // same folder as v1, so config.json carries over
app.setAppUserModelId('com.snapmark.app')
const CONFIG = join(app.getPath('userData'), 'config.json')
const LIBRARY = join(app.getPath('pictures'), 'SnapMark')

// Start at sign-in = HKCU Run value com.snapmark.app (the installer writes the same one). A dev run points it at the
// installed SnapMark.exe, so dev and installed builds show and change the same setting.
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const LOGIN_ITEM = {
  name: 'com.snapmark.app',
  path: app.isPackaged ? process.execPath : join(process.env.LOCALAPPDATA ?? '', 'Programs', 'snapmark', 'SnapMark.exe')
}
function startsAtLogin() {
  try {
    execFileSync('reg', ['query', RUN_KEY, '/v', LOGIN_ITEM.name], { stdio: 'ignore', windowsHide: true })
    return true
  } catch {
    return false // reg exits 1 when the value is missing
  }
}
const setStartAtLogin = (on: boolean) => app.setLoginItemSettings({ openAtLogin: on, enabled: on, ...LOGIN_ITEM })
const PRELOAD = join(__dirname, '../preload/index.js')
const resource = (f: string) =>
  app.isPackaged ? join(process.resourcesPath, f) : join(app.getAppPath(), f === 'icon.ico' ? 'build' : 'resources', f)

let config: Config = parseConfig(fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : null)
const saveConfig = () => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(CONFIG, JSON.stringify(config))
}

// The installer's "SnapMark + widget" / "SnapMark only" choice (build/installer.nsh), applied once.
const INSTALL_CHOICE = join(app.getPath('userData'), 'installer-widget.txt')
if (fs.existsSync(INSTALL_CHOICE)) {
  config.widget.visible = fs.readFileSync(INSTALL_CHOICE, 'utf8').trim() !== '0'
  saveConfig()
  fs.rmSync(INSTALL_CHOICE, { force: true })
}

let tray: Tray | null = null
let widget: BrowserWindow | null = null
let settings: BrowserWindow | null = null
let quitting = false
const startData = new Map<number, unknown>() // webContents id -> what that window's init() returns
const allowedSavePath = new Map<number, string>() // write-image only to a path the user picked in the dialog
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const notify = (body: string) => new Notification({ title: 'SnapMark', body }).show()
const copyPng = (png: Buffer) =>
  clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])

function load(win: BrowserWindow, view: string, extra: Record<string, string> = {}) {
  const query = { view, ...extra }
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}?${new URLSearchParams(query)}`)
  else win.loadFile(join(__dirname, '../renderer/index.html'), { query })
}

// ---------- hotkeys (native/hotkey-helper.exe: low-level keyboard hook that can override PrintScreen) ----------

let helper: ChildProcess | null = null
let hookFailed = false
const waiters = new Map<string, (r: number[] | null) => void>() // reply word -> pending ask()
const tell = (line: string) => helper?.stdin?.write(line + '\n')
const sendKeys = () => {
  tell(`set edit ${config.edit.join(' ')}`)
  tell(`set quick ${config.quick.join(' ')}`)
}

function startHelper() {
  const h = spawn(resource('hotkey-helper.exe'), [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  helper = h
  let buf = ''
  h.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) onHelperLine(buf.slice(0, i).trim())
  })
  h.on('error', () => notify('Hotkeys are off: hotkey-helper.exe could not start. Use the tray icon or widget.'))
  h.on('exit', () => {
    helper = null
    if (!quitting && !hookFailed) setTimeout(startHelper, 1000)
  })
  sendKeys()
}

function onHelperLine(line: string) {
  const [cmd, ...rest] = line.split(' ')
  if (cmd === 'hotkey') capture(rest[0] === 'quick' ? 'quick' : 'edit')
  else if (cmd === 'rect' || cmd === 'grabbed') waiters.get(cmd)?.(rest.map(Number))
  else if (cmd === 'error' && rest[0] === 'grab') waiters.get('grabbed')?.(null)
  else if (line === 'error hook') {
    hookFailed = true
    notify('Hotkeys are off: the keyboard hook could not be installed. Use the tray icon or widget.')
  }
}

/** Sends a command to the helper and waits for its reply line (numbers after the reply word), or null. */
function ask(command: string, reply: string, timeoutMs: number): Promise<number[] | null> {
  if (!helper) return Promise.resolve(null)
  return new Promise((resolve) => {
    const t = setTimeout(() => done(null), timeoutMs)
    const done = (r: number[] | null) => {
      clearTimeout(t)
      waiters.delete(reply)
      resolve(r)
    }
    waiters.set(reply, done)
    tell(command)
  })
}

/** Physical-pixel bounds of the top-level window at a physical screen point. */
const windowRectAt = async (x: number, y: number) => {
  const r = await ask(`rect ${Math.round(x)} ${Math.round(y)} ${process.pid}`, 'rect', 1000) // skip our own windows
  return r && r.length === 4 && r.every(Number.isFinite) ? r : null
}

// ---------- capture ----------

type Shot = { display: Display; image: NativeImage }
type Mode = 'edit' | 'quick'
let capturing = false
let overlays: { win: BrowserWindow; shot: Shot }[] = []
let restoreWidget = false

/** Exact physical-pixel screenshot of every display, taken by the helper (GDI). */
async function grabScreens(): Promise<Shot[]> {
  const displays = screen.getAllDisplays()
  const tmp = join(app.getPath('temp'), `snapmark-grab-${process.pid}.png`)
  const r = await ask(`grab ${tmp}`, 'grabbed', 5000)
  if (r) {
    const all = nativeImage.createFromPath(tmp)
    fs.rmSync(tmp, { force: true })
    const [left, top] = r
    return displays.map((display) => {
      const p = screen.dipToScreenRect(null, display.bounds)
      return { display, image: all.crop({ x: p.x - left, y: p.y - top, width: p.width, height: p.height }) }
    })
  }
  return grabScreensElectron(displays) // helper missing: Electron's capture (may be downscaled)
}

async function grabScreensElectron(displays: Display[]): Promise<Shot[]> {
  const size = { width: 0, height: 0 }
  for (const d of displays) {
    size.width = Math.max(size.width, Math.round(d.size.width * d.scaleFactor))
    size.height = Math.max(size.height, Math.round(d.size.height * d.scaleFactor))
  }
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
  return displays.map((display, i) => ({
    display,
    image: (sources.find((s) => s.display_id === String(display.id)) ?? sources[i] ?? sources[0]).thumbnail
  }))
}

async function capture(mode: Mode, full = false) {
  if (capturing) return
  capturing = true
  restoreWidget = !!widget?.isVisible()
  widget?.hide()
  settings?.hide()
  await sleep(200) // let our own windows disappear before the screen is grabbed
  let shots: Shot[]
  try {
    shots = await grabScreens()
  } catch (e) {
    notify(`Capture failed: ${(e as Error).message}`)
    return endCapture()
  }
  if (full) {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    return finish(mode, (shots.find((s) => s.display.id === d.id) ?? shots[0]).image)
  }
  const cursor = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  overlays = shots.map((shot) => {
    const win = new BrowserWindow({
      ...shot.display.bounds, frame: false, show: false, skipTaskbar: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true,
      webPreferences: { preload: PRELOAD }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    startData.set(win.webContents.id, {
      dataUrl: shot.image.toDataURL(),
      scale: shot.image.getSize().width / shot.display.bounds.width
    })
    win.once('ready-to-show', () => {
      win.setBounds(shot.display.bounds) // again after show: fixes mixed-DPI placement
      win.show()
      if (shot.display.id === cursor.id) win.focus()
    })
    load(win, 'overlay')
    return { win, shot }
  })
  pickMode = mode
}

let pickMode: Mode = 'edit'
ipcMain.on('pick', async (e, msg: { type: string; x?: number; y?: number; width?: number; height?: number }) => {
  const hit = overlays.find((o) => o.win.webContents.id === e.sender.id)
  if (!hit) return
  for (const o of overlays) {
    startData.delete(o.win.webContents.id)
    o.win.destroy()
  }
  overlays = []
  const { display, image } = hit.shot
  const { width: iw, height: ih } = image.getSize()
  const k = iw / display.bounds.width // image pixels per DIP
  const clampCrop = (x: number, y: number, w: number, h: number) => {
    const x0 = Math.max(0, Math.round(x))
    const y0 = Math.max(0, Math.round(y))
    return image.crop({ x: x0, y: y0, width: Math.min(iw, Math.round(x + w)) - x0, height: Math.min(ih, Math.round(y + h)) - y0 })
  }
  if (msg.type === 'cancel') return endCapture()
  if (msg.type === 'full') return finish(pickMode, image)
  if (msg.type === 'region') return finish(pickMode, clampCrop(msg.x! * k, msg.y! * k, msg.width! * k, msg.height! * k))
  // window: overlays are gone, so the window under the point is the real one
  await sleep(120)
  const p = screen.dipToScreenPoint({ x: display.bounds.x + msg.x!, y: display.bounds.y + msg.y! })
  const r = await windowRectAt(p.x, p.y)
  const phys = screen.dipToScreenRect(null, display.bounds)
  if (!r) return finish(pickMode, image)
  const s = iw / phys.width
  return finish(pickMode, clampCrop((r[0] - phys.x) * s, (r[1] - phys.y) * s, (r[2] - r[0]) * s, (r[3] - r[1]) * s))
})

function finish(mode: Mode, image: NativeImage) {
  const { width, height } = image.getSize()
  if (width < 2 || height < 2) return endCapture()
  fs.mkdirSync(LIBRARY, { recursive: true })
  const n = new Date()
  const p2 = (v: number) => String(v).padStart(2, '0')
  const stamp = `${n.getFullYear()}${p2(n.getMonth() + 1)}${p2(n.getDate())}_${p2(n.getHours())}${p2(n.getMinutes())}${p2(n.getSeconds())}`
  const file = join(LIBRARY, `capture_${stamp}.png`)
  const png = image.toPNG()
  fs.writeFileSync(file, png)
  if (mode === 'quick') {
    copyPng(png).then(
      () => notify(`Copied + saved ${basename(file)}`),
      (e) => notify(`Saved ${basename(file)}; copy failed: ${e.message}`)
    )
  } else openEditor(image, file)
  endCapture()
}

function endCapture() {
  capturing = false
  if (restoreWidget && config.widget.visible) widget?.showInactive()
  if (settings) settings.show()
}

// ---------- windows ----------

function openEditor(image: NativeImage, file: string) {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const wa = d.workArea
  const { width, height } = image.getSize()
  const win = new BrowserWindow({
    x: wa.x + 30, y: wa.y + 30,
    width: Math.min(Math.max(Math.round(width / d.scaleFactor) + 300, 1200), wa.width - 60), // 1200: toolbar on one row + side panel
    height: Math.min(Math.max(Math.round(height / d.scaleFactor) + 230, 720), wa.height - 60),
    title: 'SnapForge', icon: resource('icon.ico'), autoHideMenuBar: true, show: false,
    webPreferences: { preload: PRELOAD }
  })
  startData.set(win.webContents.id, { dataUrl: image.toDataURL(), path: file })
  const id = win.webContents.id
  win.on('closed', () => {
    startData.delete(id)
    allowedSavePath.delete(id)
  })
  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })
  load(win, 'editor')
}

function openSettings() {
  if (settings) return settings.focus()
  settings = new BrowserWindow({
    width: 520, height: 630, useContentSize: true, resizable: false, minimizable: false, maximizable: false, alwaysOnTop: true,
    title: 'SnapMark settings', icon: resource('icon.ico'), autoHideMenuBar: true, webPreferences: { preload: PRELOAD }
  })
  const id = settings.webContents.id
  startData.set(id, {
    edit: config.edit, quick: config.quick, login: startsAtLogin(), widgetStyle: config.widget.style,
    version: app.getVersion()
  })
  tell('pause') // so the current hotkeys can be typed into the boxes
  settings.on('closed', () => {
    startData.delete(id)
    settings = null
    tell('resume')
  })
  load(settings, 'settings')
}

function onScreen(x: number, y: number) {
  return screen.getAllDisplays().some(({ workArea: a }) => x + 10 >= a.x && y + 10 >= a.y && x + 10 < a.x + a.width && y + 10 < a.y + a.height)
}

// Widget = round floating button. Collapsed, the window is just the button (BTN x BTN, DIP).
// On hover it grows into a menu, downward/rightward unless that would leave the screen.
// widgetPos is always the button's top-left, whatever way the menu opens.
const BTN = 60
const MENU = { width: 150, height: 5 * 36 + 12 }
let widgetPos = { x: 0, y: 0 }
let dragOrigin = { x: 0, y: 0 }

// bar style: fixed size, moved by its CSS drag handle.
// edge style: the same bar docked at the top of the screen, shrunk to a thin TAB until the mouse comes near.
const BAR = { width: 268, height: 44 }
const TAB = { width: 140, height: 14 }
// Windows keeps windows at least ~37 DIP tall, so the tab window pokes up above the screen top
// and only its bottom TAB.height shows (the renderer draws the tab at the window's bottom).

/** Keeps the widget wholly inside the work area of the display it is (mostly) on; edge style docks to its top. */
function fit(x: number, y: number) {
  const s = config.widget.style === 'round' ? { width: BTN, height: BTN } : BAR
  const a = screen.getDisplayNearestPoint({ x: Math.round(x + s.width / 2), y: Math.round(y + s.height / 2) }).workArea
  return {
    x: Math.round(Math.min(Math.max(x, a.x), a.x + a.width - s.width)),
    y: config.widget.style === 'edge' ? a.y : Math.round(Math.min(Math.max(y, a.y), a.y + a.height - s.height))
  }
}

/** Puts the widget back at a valid spot: after a monitor/resolution change, or from the tray ("Reset"). */
function placeWidget(reset = false) {
  if (!widget) return
  const wa = screen.getPrimaryDisplay().workArea
  const def = config.widget.style === 'edge'
    ? { x: wa.x + (wa.width - BAR.width) / 2, y: wa.y }
    : { x: wa.x + wa.width - (config.widget.style === 'round' ? BTN : BAR.width) - 24, y: wa.y + wa.height * 0.4 }
  widgetPos = fit(reset ? def.x : widgetPos.x, reset ? def.y : widgetPos.y)
  ;[config.widget.x, config.widget.y] = [widgetPos.x, widgetPos.y]
  saveConfig()
  if (config.widget.style === 'edge') collapseToTab(widget)
  else widget.setBounds({ ...widgetPos, ...(config.widget.style === 'round' ? { width: BTN, height: BTN } : BAR) })
}

function collapseToTab(w: BrowserWindow) {
  const x = Math.round(widgetPos.x + (BAR.width - TAB.width) / 2)
  w.setBounds({ x, y: widgetPos.y, ...TAB })
  const h = w.getBounds().height
  if (h > TAB.height) w.setPosition(x, widgetPos.y - (h - TAB.height))
}

function createWidget() {
  const wa = screen.getPrimaryDisplay().workArea
  const { style } = config.widget
  const size = style === 'round' ? { width: BTN, height: BTN } : BAR
  let { x, y } = config.widget
  if (x === undefined || y === undefined || !onScreen(x, y)) {
    x = style === 'edge' ? Math.round(wa.x + (wa.width - BAR.width) / 2) : wa.x + wa.width - size.width - 24
    y = Math.round(wa.y + wa.height * 0.4)
  }
  ;({ x, y } = fit(x, y))
  widgetPos = { x, y }
  const w = (widget = new BrowserWindow({
    x, y, ...size, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, skipTaskbar: true, show: false, hasShadow: false, focusable: false,
    thickFrame: false, minWidth: 1, minHeight: 1, // else Windows' minimum window height (~37 DIP) swallows the thin edge tab
    webPreferences: { preload: PRELOAD }
  }))
  if (style === 'edge') collapseToTab(w)
  w.setAlwaysOnTop(true, 'screen-saver') // highest level: stays above other always-on-top windows
  w.once('ready-to-show', () => config.widget.visible && w.showInactive())
  load(w, 'widget', { style })
}

ipcMain.handle('widget-expand', (_e, open: boolean) => {
  if (!widget) return { up: false, left: false }
  if (config.widget.style === 'edge') {
    if (open) widget.setBounds({ ...widgetPos, ...BAR })
    else collapseToTab(widget)
    return { up: false, left: false }
  }
  const { x, y } = widgetPos
  if (!open) {
    widget.setBounds({ x, y, width: BTN, height: BTN })
    return { up: false, left: false }
  }
  const wa = screen.getDisplayNearestPoint({ x, y }).workArea
  const up = y + BTN + MENU.height > wa.y + wa.height
  const left = x + MENU.width > wa.x + wa.width
  widget.setBounds({
    x: left ? x + BTN - MENU.width : x,
    y: up ? y - MENU.height : y,
    width: MENU.width,
    height: BTN + MENU.height
  })
  return { up, left }
})

// Drag from the real cursor (renderer deltas drift once the window moves under the pointer);
// the button keeps its click, which an app-region drag would swallow.
ipcMain.on('widget-drag', (_e, phase: 'start' | 'move' | 'end', grabX = 0, grabY = 0) => {
  if (!widget) return
  const c = screen.getCursorScreenPoint()
  if (phase === 'start') dragOrigin = { x: Math.round(grabX), y: Math.round(grabY) }
  else {
    // 'end' moves too: the last pointermove can be coalesced away before the release
    widgetPos = fit(c.x - dragOrigin.x, c.y - dragOrigin.y) // never off screen; edge stays docked
    widget.setBounds({ ...widgetPos, ...(config.widget.style === 'round' ? { width: BTN, height: BTN } : BAR) })
    if (phase === 'end') {
      config.widget.x = widgetPos.x
      config.widget.y = widgetPos.y
      saveConfig()
    }
  }
})

function setWidgetVisible(v: boolean) {
  config.widget.visible = v
  saveConfig()
  if (v) widget?.showInactive()
  else widget?.hide()
}

// Tray right-click: SnapMark's own menu window (the design), not a native Menu.
// Opens above the tray icon, closes when it loses focus or an item is picked.
let trayMenu: BrowserWindow | null = null
const TRAY_MENU = { width: 316, height: 559 } // 300 x 543 menu + 8 px for its shadow

function openTrayMenu() {
  trayMenu?.destroy()
  const c = screen.getCursorScreenPoint()
  const a = screen.getDisplayNearestPoint(c).workArea
  const x = Math.min(Math.max(c.x - TRAY_MENU.width + 8, a.x), a.x + a.width - TRAY_MENU.width)
  const y = c.y - TRAY_MENU.height >= a.y ? Math.min(c.y, a.y + a.height) - TRAY_MENU.height : Math.max(c.y, a.y)
  const m = (trayMenu = new BrowserWindow({
    x, y, ...TRAY_MENU, useContentSize: true, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true,
    thickFrame: false, webPreferences: { preload: PRELOAD }
  }))
  m.setAlwaysOnTop(true, 'pop-up-menu')
  startData.set(m.webContents.id, {
    version: app.getVersion(), edit: keyName(config.edit), quick: keyName(config.quick),
    widget: config.widget.visible, style: config.widget.style, login: startsAtLogin()
  })
  const id = m.webContents.id
  m.on('blur', () => !m.isDestroyed() && m.close())
  m.on('closed', () => {
    startData.delete(id)
    if (trayMenu === m) trayMenu = null
  })
  m.once('ready-to-show', () => (m.show(), m.focus()))
  load(m, 'traymenu')
}

/** Opens an image file in the editor; the editor's Save as starts from that file's name. */
function openInEditor(file: string) {
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) return notify(`SnapMark can't open ${basename(file)}.`)
  openEditor(image, file)
}

/** Library images, newest first. */
function recentCaptures(n: number) {
  if (!fs.existsSync(LIBRARY)) return []
  return fs.readdirSync(LIBRARY)
    .filter((f) => /\.(png|jpe?g)$/i.test(f))
    .map((f) => ({ file: join(LIBRARY, f), t: fs.statSync(join(LIBRARY, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(0, n)
    .map((x) => x.file)
}

function openLastCapture() {
  const [last] = recentCaptures(1)
  if (!last) return notify('No captures yet. Take one first, or use "Open image in SnapForge".')
  openInEditor(last)
}

async function openImageFile() {
  const r = await dialog.showOpenDialog({
    title: 'Open image in SnapForge',
    defaultPath: fs.existsSync(LIBRARY) ? LIBRARY : app.getPath('pictures'),
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp'] }]
  })
  if (!r.canceled && r.filePaths[0]) openInEditor(r.filePaths[0])
}

function setWidgetStyle(style: WidgetStyle) {
  if (style === config.widget.style) return
  config.widget.style = style
  saveConfig()
  // the styles differ in size and drag handling, so rebuild the window at the same spot
  widget?.destroy()
  createWidget()
}

ipcMain.on('tray-menu', (_e, action: string, value?: unknown) => {
  const close = () => trayMenu?.close()
  if (action === 'edit' || action === 'quick' || action === 'full') {
    close()
    // let the menu vanish before the screen is frozen for the capture
    setTimeout(() => (action === 'full' ? capture('edit', true) : capture(action)), 150)
  } else if (action === 'widget') setWidgetVisible(value === true)
  else if (action === 'style' && isWidgetStyle(value)) {
    setWidgetStyle(value)
    setWidgetVisible(true)
  } else if (action === 'reset') (close(), placeWidget(true), setWidgetVisible(true))
  else if (action === 'library') (close(), fs.mkdirSync(LIBRARY, { recursive: true }), shell.openPath(LIBRARY))
  else if (action === 'editor-last') (close(), openLastCapture())
  else if (action === 'editor-open') (close(), openImageFile())
  else if (action === 'settings') (close(), openSettings())
  else if (action === 'login') {
    setStartAtLogin(value === true)
  } else if (action === 'quit') app.quit()
  else if (action === 'close') close()
})
// ---------- IPC from views ----------

ipcMain.handle('init', (e) => startData.get(e.sender.id))
ipcMain.handle('copy', (_e, dataUrl: string) => copyPng(nativeImage.createFromDataURL(dataUrl).toPNG()))
ipcMain.handle('save-dialog', async (e, defaultPath: string) => {
  const win = BrowserWindow.fromWebContents(e.sender)!
  const r = await dialog.showSaveDialog(win, {
    defaultPath, filters: [{ name: 'PNG', extensions: ['png'] }, { name: 'JPEG', extensions: ['jpg', 'jpeg'] }]
  })
  if (r.canceled || !r.filePath) return null
  allowedSavePath.set(e.sender.id, r.filePath)
  return r.filePath
})
ipcMain.handle('write-image', (e, path: string, dataUrl: string) => {
  if (allowedSavePath.get(e.sender.id) !== path) throw new Error('Path was not chosen in the save dialog')
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl)
  if (!m) throw new Error('Not an image')
  fs.writeFileSync(path, Buffer.from(m[2], 'base64'))
})
// SnapForge's recent-captures strip
ipcMain.handle('recent', () =>
  recentCaptures(15).map((file) => ({ path: file, thumb: nativeImage.createFromPath(file).resize({ height: 72, quality: 'good' }).toDataURL() }))
)
ipcMain.handle('open-recent', (e, file: string) => {
  // only files from the captures folder (the renderer is not trusted with arbitrary paths)
  if (typeof file !== 'string' || dirname(resolve(file)) !== resolve(LIBRARY) || !/\.(png|jpe?g)$/i.test(file)) throw new Error('Not a capture')
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) throw new Error('Unreadable image')
  const data = { dataUrl: image.toDataURL(), path: file }
  startData.set(e.sender.id, data)
  return data
})
ipcMain.handle('save-settings', (_e, s: { edit: unknown; quick: unknown; login: unknown; widgetStyle: unknown }) => {
  const parsed = parseConfig(JSON.stringify({ edit: s.edit, quick: s.quick, widget: { style: s.widgetStyle } }))
  config = { ...config, edit: parsed.edit, quick: parsed.quick }
  setWidgetStyle(parsed.widget.style)
  saveConfig()
  sendKeys()
  setStartAtLogin(s.login === true)
  settings?.close()
})
// About box: latest GitHub release vs this build. Installing stays manual (download the setup from Releases).
ipcMain.handle('check-update', async () => {
  try {
    const r = await net.fetch('https://api.github.com/repos/mneyshtadt-stack/SnapMark/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'SnapMark' }
    })
    if (!r.ok) return { error: `GitHub answered ${r.status}` }
    const latest = String(((await r.json()) as { tag_name?: string }).tag_name ?? '').replace(/^v/, '')
    return { latest, newer: isNewer(latest, app.getVersion()) }
  } catch {
    return { error: 'No connection to GitHub' }
  }
})
ipcMain.on('open-releases', () => shell.openExternal(`${RELEASES}/latest`))

ipcMain.on('widget', (_e, action: string) => {
  if (action === 'edit') capture('edit')
  else if (action === 'full') capture('edit', true)
  else if (action === 'quick') capture('quick')
  else if (action === 'settings') openSettings()
  else if (action === 'hide') setWidgetVisible(false)
  else if (action === 'forge') openLastCapture()
})

// ---------- app ----------

if (!app.requestSingleInstanceLock()) app.quit()
else {
  // SnapMark.exe --edit <image> opens the image in SnapForge (also when SnapMark is already running)
  const editArg = (argv: string[]) => (argv.includes('--edit') ? argv[argv.indexOf('--edit') + 1] : undefined)
  app.on('second-instance', (_e, argv) => {
    const file = editArg(argv)
    if (file) openInEditor(resolve(file))
    else setWidgetVisible(true)
  })
  app.on('window-all-closed', () => {}) // keep running in the tray
  app.on('before-quit', () => {
    quitting = true
    helper?.stdin?.end()
  })
  app.whenReady().then(() => {
    tray = new Tray(resource('icon.ico'))
    tray.setToolTip('SnapMark')
    tray.on('click', () => capture('edit'))
    tray.on('right-click', openTrayMenu)
    createWidget()
    startHelper()
    // monitor unplugged, resolution or scaling changed: pull the widget back on screen
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const)
      screen.on(ev as 'display-added', () => setTimeout(() => placeWidget(), 500))
    // other apps can claim topmost too (e.g. after a full-screen window); keep the widget above them
    setInterval(() => widget?.isVisible() && widget.moveTop(), 2000)
    const file = editArg(process.argv)
    if (file) openInEditor(resolve(file))
  })
}

import {
  app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, ipcMain, Menu, nativeImage, net, Notification, screen, shell, Tray,
  type Display, type NativeImage
} from 'electron'
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { isNewer, isWidgetStyle, keyName, parseConfig, widgetOrder, type Config, type WidgetStyle } from '../shared/keys'

const RELEASES = 'https://github.com/mneyshtadt-stack/SnapMark/releases'

app.setPath('userData', process.env.SNAPMARK_DATA || join(app.getPath('appData'), 'SnapMark')) // same folder as v1, so config.json carries over; SNAPMARK_DATA lets a test copy run beside the installed app
// dev runs electron.exe: a separate id, so Windows doesn't file the Electron icon under the installed app's taskbar group
app.setAppUserModelId(app.isPackaged ? 'com.snapmark.app' : 'com.snapmark.app.dev')
const CONFIG = join(app.getPath('userData'), 'config.json')
let LIBRARY = join(app.getPath('pictures'), 'SnapMark') // or config.library, set below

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
// reg.exe takes ~80 ms, too slow for every tray right-click: look it up once, then track our own changes
let loginOn: boolean | undefined
const setStartAtLogin = (on: boolean) => ((loginOn = on), app.setLoginItemSettings({ openAtLogin: on, enabled: on, ...LOGIN_ITEM }))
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
// captures folder chosen in the installer (UTF-16 with BOM, as NSIS writes it)
const INSTALL_LIBRARY = join(app.getPath('userData'), 'installer-library.txt')
if (fs.existsSync(INSTALL_LIBRARY)) {
  const b = fs.readFileSync(INSTALL_LIBRARY)
  const dir = (b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('utf8')).trim()
  if (dir) config.library = dir
  saveConfig()
  fs.rmSync(INSTALL_LIBRARY, { force: true })
}
if (config.library) LIBRARY = config.library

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
      if (waiters.get(reply) === done) waiters.delete(reply) // a newer ask may have taken the slot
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
  // the widget stays up: content protection keeps it out of the screenshot
  if (settings?.isVisible()) {
    settings.hide()
    await sleep(200) // let it disappear before the screen is grabbed
  }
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
    // a spare window is already loaded, so the overlay shows at once (a new one took ~1.5 s)
    let win = spares.get(shot.display.id)
    spares.delete(shot.display.id)
    if (!win || win.isDestroyed()) win = makeOverlay(shot.display)
    // JPEG: the overlay only shows it (the capture is cut from the exact image); encodes ~10x faster than PNG
    const data = { dataUrl: `data:image/jpeg;base64,${shot.image.toJPEG(92).toString('base64')}`, scale: shot.image.getSize().width / shot.display.bounds.width }
    startData.set(win.webContents.id, data) // a window still loading gets it from init()
    win.webContents.send('overlay-shot', data) // a loaded spare gets it now
    return { win, shot }
  })
  overlayCursor = cursor.id
  pickMode = mode
}

let pickMode: Mode = 'edit'
let overlayCursor = 0
const spares = new Map<number, BrowserWindow>() // display id -> hidden, loaded overlay window
function makeOverlay(d: Display) {
  const win = new BrowserWindow({
    ...d.bounds, frame: false, show: false, skipTaskbar: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true,
    webPreferences: { preload: PRELOAD, backgroundThrottling: false } // a hidden spare must still paint the next shot and say it is ready
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  load(win, 'overlay')
  return win
}
function prepareOverlays() {
  for (const d of screen.getAllDisplays()) if (!spares.get(d.id) || spares.get(d.id)!.isDestroyed()) spares.set(d.id, makeOverlay(d))
}
function resetOverlays() {
  for (const w of spares.values()) if (!w.isDestroyed()) w.destroy()
  spares.clear()
  if (!capturing) prepareOverlays()
}
// the overlay painted its screenshot: show it now, so no blank or old frame flashes
ipcMain.on('overlay-ready', (e) => {
  const o = overlays.find((x) => x.win.webContents.id === e.sender.id)
  if (!o) return
  o.win.setBounds(o.shot.display.bounds)
  o.win.show()
  o.win.setBounds(o.shot.display.bounds) // again after show: fixes mixed-DPI placement
  o.win.moveTop()
  if (o.shot.display.id === overlayCursor) o.win.focus()
})
ipcMain.on('pick', async (e, msg: { type: string; x?: number; y?: number; width?: number; height?: number }) => {
  const hit = overlays.find((o) => o.win.webContents.id === e.sender.id)
  if (!hit) return
  for (const o of overlays) {
    startData.delete(o.win.webContents.id)
    // keep it as the next capture's spare: a new overlay window takes ~1.5 s to load
    o.win.hide()
    if (spares.get(o.shot.display.id)?.isDestroyed() === false) o.win.destroy()
    else spares.set(o.shot.display.id, o.win)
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
  } else {
    // every capture is on the clipboard straight away, so it can be pasted before (or without) editing
    copyPng(png).catch((e) => notify(`Copy to clipboard failed: ${e.message}`))
    openEditor(image, file)
  }
  endCapture()
}

function endCapture() {
  capturing = false
  if (settings) settings.show()
  setTimeout(prepareOverlays, 500) // spares for the next capture
}

// ---------- windows ----------

function openEditor(image: NativeImage, file: string, ops?: unknown) {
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
  startData.set(win.webContents.id, { dataUrl: image.toDataURL(), path: file, ops })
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
    width: 520, height: 690, useContentSize: true, resizable: false, minimizable: false, maximizable: false, alwaysOnTop: true,
    title: 'SnapMark settings', icon: resource('icon.ico'), autoHideMenuBar: true, webPreferences: { preload: PRELOAD }
  })
  const id = settings.webContents.id
  startData.set(id, {
    edit: config.edit, quick: config.quick, login: startsAtLogin(), widgetStyle: config.widget.style,
    version: app.getVersion(), library: LIBRARY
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
const BAR = { width: 344, height: 44 } // the default (leftmost) button is a 108 px labelled pill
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
  w.setContentProtection(true) // left out of screenshots, so it needn't hide while capturing
  w.once('ready-to-show', () => config.widget.visible && w.showInactive())
  load(w, 'widget', { style, order: config.widget.order.join(',') })
}
ipcMain.on('widget-order', (_e, order: unknown) => {
  config.widget.order = widgetOrder(order)
  saveConfig()
})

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

// Built once and kept hidden (a new window took about a second to load); each right-click only moves and shows it.
let trayReady = false
const trayData = () => ({
  version: app.getVersion(), edit: keyName(config.edit), quick: keyName(config.quick),
  widget: config.widget.visible, style: config.widget.style, login: (loginOn ??= startsAtLogin())
})
function makeTrayMenu() {
  trayReady = false
  const m = (trayMenu = new BrowserWindow({
    ...TRAY_MENU, useContentSize: true, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true,
    thickFrame: false, webPreferences: { preload: PRELOAD }
  }))
  m.setAlwaysOnTop(true, 'pop-up-menu')
  const id = m.webContents.id
  startData.set(id, trayData())
  m.on('blur', () => !m.isDestroyed() && m.hide())
  m.on('closed', () => {
    startData.delete(id)
    if (trayMenu === m) trayMenu = null
  })
  m.once('ready-to-show', () => (trayReady = true))
  load(m, 'traymenu')
  return m
}

function openTrayMenu() {
  const m = trayMenu && !trayMenu.isDestroyed() ? trayMenu : makeTrayMenu()
  const c = screen.getCursorScreenPoint()
  const a = screen.getDisplayNearestPoint(c).workArea
  const x = Math.min(Math.max(c.x - TRAY_MENU.width + 8, a.x), a.x + a.width - TRAY_MENU.width)
  const y = c.y - TRAY_MENU.height >= a.y ? Math.min(c.y, a.y + a.height) - TRAY_MENU.height : Math.max(c.y, a.y)
  m.setBounds({ x, y, ...TRAY_MENU })
  const d = trayData()
  startData.set(m.webContents.id, d)
  m.webContents.send('tray-data', d) // hotkeys, widget or sign-in may have changed since it was built
  const show = () => (m.show(), m.focus())
  if (trayReady) show()
  else m.once('ready-to-show', show)
}

/** Opens an image file in the editor; the editor's Save as starts from that file's name. */
function openInEditor(file: string) {
  if (/\.snapforge$/i.test(file)) {
    const project = readProject(file)
    if (!project) return notify(`SnapMark can't open ${basename(file)}: not a SnapForge project.`)
    return openEditor(project.image, file, project.ops)
  }
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) return notify(`SnapMark can't open ${basename(file)}.`)
  openEditor(image, file)
}

/** A .snapforge project: {app: 'SnapForge', version: 1, image: PNG data URL, ops: [...]}. The editor re-checks the ops. */
function readProject(file: string) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (data?.app !== 'SnapForge' || typeof data.image !== 'string' || !data.image.startsWith('data:image/png;base64,')) return null
    const image = nativeImage.createFromDataURL(data.image)
    return image.isEmpty() ? null : { image, ops: data.ops as unknown }
  } catch {
    return null
  }
}

// Grab Text: Windows' built-in OCR (Windows.Media.Ocr, the languages of the user's profile) run through PowerShell.
const OCR_SCRIPT = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime] | Out-Null
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:SNAPFORGE_OCR)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$result = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
$stream.Dispose()
$result.Lines | % { $_.Text }
`

function grabText(dataUrl: string): Promise<string> {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl)
  if (!m) return Promise.reject(new Error('Not an image'))
  const file = join(app.getPath('temp'), `snapforge-ocr-${process.pid}-${Date.now()}.png`)
  fs.writeFileSync(file, Buffer.from(m[1], 'base64'))
  const encoded = Buffer.from(OCR_SCRIPT, 'utf16le').toString('base64')
  return new Promise((done, fail) => {
    // the image path goes in an environment variable, so it is never parsed as script
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, SNAPFORGE_OCR: file }, windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        fs.rmSync(file, { force: true })
        if (err) fail(new Error(stderr.trim().split('\n')[0] || err.message))
        else done(stdout.replace(/\r/g, '').trim())
      }
    )
  })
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
    filters: [{ name: 'Images and SnapForge projects', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp', 'snapforge'] }]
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
  const close = () => trayMenu?.hide()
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
ipcMain.handle('choose-library', async () => {
  const r = await dialog.showOpenDialog(settings!, { title: 'Save captures to', defaultPath: LIBRARY, properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled || !r.filePaths[0]) return null
  LIBRARY = config.library = r.filePaths[0]
  saveConfig()
  return LIBRARY
})
let editorClip: Electron.NativeImage | null = null // what an editor last copied: Ctrl+V then pastes its objects, not that picture
ipcMain.handle('copy', (_e, dataUrl: string) => {
  editorClip = nativeImage.createFromDataURL(dataUrl)
  return copyPng(editorClip.toPNG())
})
/** The clipboard's picture as a data URL, or null when there is none or an editor copied it itself. */
ipcMain.handle('clipboard-image', async () => {
  const item = (await clipboard.read())[0]
  const type = item?.types.find((t) => t.startsWith('image/'))
  if (!type) return null
  const image = nativeImage.createFromBuffer(Buffer.from(await ((await item.getType(type)) as Blob).arrayBuffer()))
  if (image.isEmpty()) return null
  const own = editorClip && image.getSize().width === editorClip.getSize().width && image.getSize().height === editorClip.getSize().height && image.toBitmap().equals(editorClip.toBitmap())
  return own ? null : image.toDataURL()
})
// a file dropped on an editor opens in a new editor window (the open dialog's file types)
ipcMain.handle('open-file', (_e, file: unknown) => {
  if (typeof file !== 'string' || !/\.(png|jpe?g|bmp|gif|webp|snapforge)$/i.test(file) || !fs.existsSync(file)) throw new Error('Not an image')
  openInEditor(file)
})
ipcMain.handle('save-dialog', async (e, defaultPath: string) => {
  const win = BrowserWindow.fromWebContents(e.sender)!
  const r = await dialog.showSaveDialog(win, {
    defaultPath,
    filters: [{ name: 'PNG', extensions: ['png'] }, { name: 'JPEG', extensions: ['jpg', 'jpeg'] }, { name: 'WebP', extensions: ['webp'] }, { name: 'SnapForge project (keeps annotations editable)', extensions: ['snapforge'] }]
  })
  if (r.canceled || !r.filePath) return null
  allowedSavePath.set(e.sender.id, r.filePath)
  return r.filePath
})
ipcMain.handle('write-project', (e, path: string, json: string) => {
  if (allowedSavePath.get(e.sender.id) !== path || !/\.snapforge$/i.test(path)) throw new Error('Path was not chosen in the save dialog')
  JSON.parse(json) // only well-formed JSON reaches the disk
  fs.writeFileSync(path, json)
})
ipcMain.handle('ocr', (_e, dataUrl: string) => grabText(dataUrl))
ipcMain.handle('write-image', (e, path: string, dataUrl: string) => {
  if (allowedSavePath.get(e.sender.id) !== path) throw new Error('Path was not chosen in the save dialog')
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl)
  if (!m) throw new Error('Not an image')
  fs.writeFileSync(path, Buffer.from(m[2], 'base64'))
})
// SnapForge's recent-captures strip
ipcMain.handle('recent', () =>
  recentCaptures(15).map((file) => ({ path: file, thumb: nativeImage.createFromPath(file).resize({ height: 72, quality: 'good' }).toDataURL() }))
)
// only files from the captures folder (the renderer is not trusted with arbitrary paths)
const isCapture = (file: unknown): file is string => typeof file === 'string' && dirname(resolve(file)) === resolve(LIBRARY) && /\.(png|jpe?g)$/i.test(file)
// recent strip right-click menu
ipcMain.handle('capture-action', async (_e, file: unknown, action: unknown) => {
  if (!isCapture(file) || !fs.existsSync(file)) throw new Error('Not a capture')
  if (action === 'folder') shell.showItemInFolder(file)
  else if (action === 'copy') return copyPng(nativeImage.createFromPath(file).toPNG())
  else if (action === 'window') openInEditor(file)
  else if (action === 'delete') await shell.trashItem(file) // Recycle Bin, so it can be restored
})
ipcMain.handle('open-recent', (e, file: string) => {
  if (!isCapture(file)) throw new Error('Not a capture')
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
// Updates: latest GitHub release vs this build; "Update now" downloads its setup, checks the SHA-256 GitHub lists and runs it silently.
type Release = { latest: string; newer: boolean; url?: string; size?: number; sha256?: string }
let release: Release | undefined // kept here so the renderer never chooses what gets downloaded and run
async function checkRelease(): Promise<Release | { error: string }> {
  try {
    const r = await net.fetch('https://api.github.com/repos/mneyshtadt-stack/SnapMark/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'SnapMark' }
    })
    if (!r.ok) return { error: `GitHub answered ${r.status}` }
    const j = (await r.json()) as { tag_name?: string; assets?: { name: string; browser_download_url: string; size: number; digest?: string }[] }
    const latest = String(j.tag_name ?? '').replace(/^v/, '')
    const a = j.assets?.find((x) => /^SnapMark-Setup-.*\.exe$/.test(x.name))
    release = { latest, newer: isNewer(latest, app.getVersion()), url: a?.browser_download_url, size: a?.size, sha256: a?.digest?.replace(/^sha256:/, '') }
    return release
  } catch {
    return { error: 'No connection to GitHub' }
  }
}
ipcMain.handle('check-update', async () => {
  const r = await checkRelease()
  return 'error' in r ? r : { latest: r.latest, newer: r.newer }
})
let updating = false
async function installUpdate(progress: (pct: number) => void): Promise<string | undefined> {
  const u = release
  if (!u?.newer) return 'No newer version'
  // trust boundary: run only our own release asset, and only with the hash GitHub published for it
  if (!u.url?.startsWith(`${RELEASES}/download/`) || !u.sha256 || !u.size) return (shell.openExternal(`${RELEASES}/latest`), 'Opened the download page')
  if (updating) return 'Already updating'
  updating = true
  const file = join(app.getPath('temp'), `SnapMark-Setup-${u.latest.replace(/[^\w.-]/g, '')}.exe`)
  try {
    const r = await net.fetch(u.url)
    if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`)
    const hash = createHash('sha256')
    const out = fs.createWriteStream(file)
    const reader = r.body.getReader()
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value)
      if (!out.write(value)) await new Promise((res) => out.once('drain', res))
      got += value.length
      progress(Math.floor((got * 100) / u.size))
    }
    await new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())))
    if (got !== u.size || hash.digest('hex') !== u.sha256) throw new Error('The download is damaged; try again')
    // start (ShellExecute) so a per-machine install can ask for admin rights; --force-run reopens SnapMark afterwards
    spawn('cmd.exe', ['/d', '/c', `start "" "${file}" /S --force-run`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
    setTimeout(() => app.quit(), 500)
    return undefined
  } catch (e) {
    updating = false
    fs.rmSync(file, { force: true })
    return (e as Error).message
  }
}
ipcMain.handle('install-update', (e) => installUpdate((pct) => e.sender.isDestroyed() || e.sender.send('update-progress', pct)))
// a quiet check soon after start: a Windows notification offers the update, a click installs it
function offerUpdate() {
  // the setup an earlier "Update now" downloaded has done its job by now
  for (const f of fs.readdirSync(app.getPath('temp'))) if (/^SnapMark-Setup-.*\.exe$/.test(f)) try { fs.rmSync(join(app.getPath('temp'), f)) } catch { /* still in use: next start */ }
  checkRelease().then((r) => {
    if ('error' in r || !r.newer) return
    const n = new Notification({ title: 'SnapMark', body: `Version ${r.latest} is available. Click to update now.` })
    n.on('click', () => installUpdate(() => {}).then((err) => err && notify(err)))
    n.show()
  })
}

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
  // Chromium moves its own switches between --edit and the file name, so look for the first real file after it
  const editArg = (argv: string[], cwd = process.cwd()) =>
    argv.includes('--edit')
      ? argv.slice(argv.indexOf('--edit') + 1).map((a) => resolve(cwd, a)).find((a) => !basename(a).startsWith('-') && fs.statSync(a, { throwIfNoEntry: false })?.isFile())
      : undefined
  app.on('second-instance', (_e, argv, cwd) => {
    const file = editArg(argv, cwd)
    if (file) openInEditor(file)
    else setWidgetVisible(true)
  })
  app.on('window-all-closed', () => {}) // keep running in the tray
  app.on('before-quit', () => {
    quitting = true
    helper?.stdin?.end()
  })
  app.whenReady().then(() => {
    // no app menu: its hidden Edit accelerators (Ctrl+Z/C/V/A) took the keys before SnapForge saw them; text fields still get them natively
    Menu.setApplicationMenu(null)
    tray = new Tray(resource('icon.ico'))
    tray.setToolTip('SnapMark')
    tray.on('click', () => capture('edit'))
    tray.on('right-click', openTrayMenu)
    createWidget()
    startHelper()
    // monitor unplugged, resolution or scaling changed: pull the widget back on screen
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const)
      screen.on(ev as 'display-added', () => setTimeout(() => (placeWidget(), resetOverlays()), 500))
    // other apps can claim topmost too (e.g. after a full-screen window); keep the widget above them
    setInterval(() => !capturing && widget?.isVisible() && widget.moveTop(), 2000)
    setTimeout(prepareOverlays, 1500)
    setTimeout(() => trayMenu || makeTrayMenu(), 2000)
    if (app.isPackaged) setTimeout(offerUpdate, 10000)
    const file = editArg(process.argv)
    if (file) openInEditor(file)
  })
}

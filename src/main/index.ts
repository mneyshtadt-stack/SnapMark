import {
  app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray,
  type Display, type NativeImage
} from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import { basename, join } from 'node:path'
import { keyName, parseConfig, type Config } from '../shared/keys'

app.setPath('userData', join(app.getPath('appData'), 'SnapMark')) // same folder as v1, so config.json carries over
app.setAppUserModelId('com.snapmark.app')
const CONFIG = join(app.getPath('userData'), 'config.json')
const LIBRARY = join(app.getPath('pictures'), 'SnapMark')
const PRELOAD = join(__dirname, '../preload/index.js')
const resource = (f: string) =>
  app.isPackaged ? join(process.resourcesPath, f) : join(app.getAppPath(), f === 'icon.ico' ? 'build' : 'resources', f)

let config: Config = parseConfig(fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : null)
const saveConfig = () => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  fs.writeFileSync(CONFIG, JSON.stringify(config))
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

function load(win: BrowserWindow, view: string) {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}?view=${view}`)
  else win.loadFile(join(__dirname, '../renderer/index.html'), { query: { view } })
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
    x: wa.x + 40, y: wa.y + 40,
    width: Math.min(Math.max(Math.round(width / d.scaleFactor) + 40, 1000), wa.width - 100), // 1000: toolbar on one row
    height: Math.min(Math.max(Math.round(height / d.scaleFactor) + 90, 400), wa.height - 100),
    title: 'SnapMark', icon: resource('icon.ico'), autoHideMenuBar: true, show: false,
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
    width: 440, height: 230, resizable: false, minimizable: false, maximizable: false, alwaysOnTop: true,
    title: 'SnapMark hotkeys', icon: resource('icon.ico'), autoHideMenuBar: true, webPreferences: { preload: PRELOAD }
  })
  const id = settings.webContents.id
  startData.set(id, { edit: config.edit, quick: config.quick, login: app.getLoginItemSettings().openAtLogin })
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

function createWidget() {
  const wa = screen.getPrimaryDisplay().workArea
  let { x, y } = config.widget
  if (x === undefined || y === undefined || !onScreen(x, y)) {
    x = wa.x + wa.width - BTN - 24
    y = Math.round(wa.y + wa.height * 0.4)
  }
  widgetPos = { x, y }
  widget = new BrowserWindow({
    x, y, width: BTN, height: BTN, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, skipTaskbar: true, show: false, hasShadow: false, focusable: false,
    webPreferences: { preload: PRELOAD }
  })
  widget.setAlwaysOnTop(true, 'floating')
  widget.once('ready-to-show', () => config.widget.visible && widget!.showInactive())
  load(widget, 'widget')
}

ipcMain.handle('widget-expand', (_e, open: boolean) => {
  if (!widget) return { up: false, left: false }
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
  if (phase === 'start') dragOrigin = { x: grabX, y: grabY }
  else {
    // 'end' moves too: the last pointermove can be coalesced away before the release
    const wa = screen.getDisplayNearestPoint(c).workArea
    widgetPos = {
      x: Math.min(Math.max(c.x - dragOrigin.x, wa.x), wa.x + wa.width - BTN),
      y: Math.min(Math.max(c.y - dragOrigin.y, wa.y), wa.y + wa.height - BTN)
    }
    widget.setBounds({ ...widgetPos, width: BTN, height: BTN })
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
  updateTray()
}

function updateTray() {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Capture + edit\t${keyName(config.edit)}`, click: () => capture('edit') },
      { label: `Quick capture\t${keyName(config.quick)}`, click: () => capture('quick') },
      { label: 'Full screen', click: () => capture('edit', true) },
      { type: 'separator' },
      { label: 'Show widget', type: 'checkbox', checked: config.widget.visible, click: (i) => setWidgetVisible(i.checked) },
      { label: 'Hotkey settings...', click: openSettings },
      { label: 'Open library folder', click: () => (fs.mkdirSync(LIBRARY, { recursive: true }), shell.openPath(LIBRARY)) },
      {
        label: 'Start at sign-in', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
        click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked })
      },
      { type: 'separator' },
      { label: 'Quit SnapMark', click: () => app.quit() }
    ])
  )
}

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
ipcMain.handle('save-settings', (_e, s: { edit: unknown; quick: unknown; login: unknown }) => {
  const parsed = parseConfig(JSON.stringify({ edit: s.edit, quick: s.quick }))
  config = { ...config, edit: parsed.edit, quick: parsed.quick }
  saveConfig()
  sendKeys()
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.login === true })
  updateTray()
  settings?.close()
})
ipcMain.on('widget', (_e, action: string) => {
  if (action === 'edit') capture('edit')
  else if (action === 'full') capture('edit', true)
  else if (action === 'quick') capture('quick')
  else if (action === 'settings') openSettings()
  else if (action === 'hide') setWidgetVisible(false)
})

// ---------- app ----------

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => setWidgetVisible(true))
  app.on('window-all-closed', () => {}) // keep running in the tray
  app.on('before-quit', () => {
    quitting = true
    helper?.stdin?.end()
  })
  app.whenReady().then(() => {
    tray = new Tray(resource('icon.ico'))
    tray.setToolTip('SnapMark')
    tray.on('click', () => capture('edit'))
    updateTray()
    createWidget()
    startHelper()
  })
}

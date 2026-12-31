/// <reference types="electron-vite/node" />
import {
  app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, screen, shell,
  systemPreferences, Tray, type Display, type NativeImage
} from 'electron'
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import {
  captureName, freeName, HOTKEYS, hotkeyProblem, isNewer, isWidgetStyle, parseConfig, shortKey, widgetOrder,
  type Capture, type Config, type Hotkey, type HotkeyName, type WidgetStyle
} from '../shared/keys'
import { Stitcher, type Frame } from '../shared/stitch'
import { jpegPdf, pagesFor, parseLayout, type PdfLayout } from '../shared/pdf'
import { cleanPrint, printLayout } from '../shared/print'
import FORGE_ICON from '../../build/forge.ico?asset' // SnapForge shortcut icon; inside app.asar, so quick updates bring it too

const REPO = 'https://github.com/mneyshtadt-stack/SnapMark'
const RELEASES = `${REPO}/releases`
// the only pages the help buttons may open
const LINKS: Record<string, (page?: string) => string> = {
  notes: () => `${RELEASES}/tag/v${app.getVersion()}`,
  issues: () => `${REPO}/issues/new?labels=bug&body=${encodeURIComponent(`SnapMark ${app.getVersion()}, Windows ${process.getSystemVersion()}

What happened:

What you expected:

Steps:
1. `)}`,
  idea: () => `${REPO}/issues/new?labels=enhancement`,
  repo: () => REPO,
  releases: () => RELEASES,
  // a wiki page and heading, e.g. 'SnapForge-tool-buttons#arrow-a'; anything else opens the wiki's start
  help: (page = '') => `${REPO}/wiki/${/^[A-Za-z-]+(#[a-z0-9-]+)?$/.test(page) ? page : ''}`
}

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
// Start at sign-in is a scheduled task with a logon trigger, not the Run key: Explorer starts Run entries one at a time
// and stops for good when one never reports ready (2026-12-13: it stalled on Claude, so SnapMark never started).
// A logon task for your own account needs no admin rights. One per Windows user, as tasks are per machine.
const LOGIN_TASK = `SnapMark - ${process.env.USERNAME ?? 'user'}`
const quiet = { stdio: 'ignore' as const, windowsHide: true }
const hasRunValue = () => {
  try {
    execFileSync('reg', ['query', RUN_KEY, '/v', LOGIN_ITEM.name], quiet)
    return true
  } catch {
    return false // reg exits 1 when the value is missing
  }
}
const hasLoginTask = () => {
  try {
    execFileSync('schtasks', ['/query', '/tn', LOGIN_TASK], quiet)
    return true
  } catch {
    return false
  }
}
const startsAtLogin = () => hasLoginTask() || hasRunValue() // Run: an install from before 2.15.2, or no task could be made
const xmlText = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function loginTaskXml() {
  const user = xmlText(`${process.env.USERDOMAIN}\\${process.env.USERNAME}`)
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Starts SnapMark when you sign in (Settings, Start with Windows).</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${user}</UserId><Delay>PT30S</Delay></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${user}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="Author"><Exec><Command>${xmlText(LOGIN_ITEM.path)}</Command></Exec></Actions>
</Task>`
}
function writeLoginTask(on: boolean) {
  try {
    if (on) {
      const f = join(app.getPath('temp'), 'snapmark-login-task.xml')
      fs.writeFileSync(f, '\ufeff' + loginTaskXml(), 'utf16le')
      execFileSync('schtasks', ['/create', '/tn', LOGIN_TASK, '/xml', f, '/f'], quiet)
      fs.rmSync(f, { force: true })
    } else execFileSync('schtasks', ['/delete', '/tn', LOGIN_TASK, '/f'], quiet)
  } catch {
    // off and no task yet: nothing to delete; on: Windows refused the task, see below
  }
  app.setLoginItemSettings({ openAtLogin: on && !hasLoginTask(), ...LOGIN_ITEM }) // the Run value only stands in for a task Windows refused
}
// Started right at sign-in (2026-12-14: 26 s after boot), the widget got a taskbar button and SnapForge drew blank, so the
// task waits 30 s (<Delay>). A task made before 2.15.12 has no delay: rewrite it once.
const oldLoginTask = () => {
  try {
    return !execFileSync('schtasks', ['/query', '/tn', LOGIN_TASK, '/xml'], { windowsHide: true }).toString().includes('<Delay>')
  } catch {
    return false // no task: start at sign-in is off
  }
}
// once: an install that starts from the Run key (the installer writes it, older versions used it) moves to the task
const moveLoginToTask = () => app.isPackaged && !TEST_PROFILE && (hasRunValue() || oldLoginTask()) && writeLoginTask(true)
// reg.exe takes ~80 ms, too slow for every tray right-click: look it up once, then track our own changes
let loginOn: boolean | undefined
// a test copy on a scratch profile (dev or packaged) must not change the real sign-in entry, which it shares with the installed app
const TEST_PROFILE = !!process.env.SNAPMARK_DATA
const setStartAtLogin = (on: boolean) => ((loginOn = on), TEST_PROFILE || writeLoginTask(on))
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
let quitRequested = false // Quit was asked for; an editor that was saving closes and quits again
const startData = new Map<number, unknown>() // webContents id -> what that window's init() returns
const allowedSavePath = new Map<number, string>() // write-image only to a path the user picked in the dialog
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const notify = (body: string, title = 'SnapMark', onClick?: () => void) => {
  const n = new Notification({ title, body })
  if (onClick) n.on('click', onClick)
  n.show()
}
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
// the helper can die (killed, crashed) before its 'exit' event clears `helper`: never write to a closed pipe
const tell = (line: string) => helper?.stdin?.writable && helper.stdin.write(line + '\n')
const sendKeys = () => {
  for (const k of HOTKEYS) tell(`set ${k} ${config[k].join(' ')}`)
}

function startHelper() {
  const h = spawn(resource('hotkey-helper.exe'), [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  helper = h
  let buf = ''
  h.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) onHelperLine(buf.slice(0, i).trim())
  })
  h.stdin!.on('error', () => {}) // EPIPE when it died mid-write; 'exit' restarts it
  h.on('error', () => notify('Hotkeys are off: hotkey-helper.exe could not start. Use the tray icon or widget.'))
  h.on('exit', () => {
    helper = null
    if (!quitting && !hookFailed) setTimeout(startHelper, 1000)
  })
  sendKeys()
  // a restarted helper knows nothing of a pause
  if (hotkeysPaused || settingsKeys) tell('pause')
  if (settingsKeys) tell('record on')
}

function onHelperLine(line: string) {
  const [cmd, ...rest] = line.split(' ')
  if (cmd === 'hotkey') rest[0] === 'full' ? capture('edit', true) : capture(rest[0] === 'quick' ? 'quick' : 'edit')
  else if (cmd === 'app') appWaiter?.(rest.join(' '))
  else if (cmd === 'key') settings?.webContents.send('hotkey-key', [Number(rest[0]), Number(rest[1])]) // a Win+key for the Settings box
  else if (['rect', 'grabbed', 'wheeled', 'cursor', 'moved'].includes(cmd)) waiters.get(cmd)?.(rest.map(Number))
  else if (cmd === 'error' && /^grab/.test(rest[0])) waiters.get('grabbed')?.(null)
  else if (cmd === 'error' && rest[0] === 'wheel') waiters.get('wheeled')?.(null)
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

// the program in front when a capture starts (for the file name); '' when the helper doesn't answer in time
let appWaiter: ((name: string) => void) | null = null
const foregroundApp = () =>
  helper
    ? new Promise<string>((done) => {
        const t = setTimeout(() => finish(''), 300)
        const finish = (n: string) => (clearTimeout(t), (appWaiter = null), done(n))
        appWaiter = finish
        tell('app')
      })
    : Promise.resolve('')
// SnapMark's own windows and Windows' shell are not useful names
const appLabel = (n: string) => (/^(snapmark|electron|windows explorer|explorer|desktop window manager|program manager)$/i.test(n.trim()) ? '' : n.trim())

/** Physical-pixel bounds of the top-level window at a physical screen point. */
const windowRectAt = async (x: number, y: number) => {
  const r = await ask(`rect ${Math.round(x)} ${Math.round(y)} ${process.pid}`, 'rect', 1000) // skip our own windows
  return r && r.length === 4 && r.every(Number.isFinite) ? r : null
}

// ---------- capture ----------

type Shot = { display: Display; image: NativeImage }
type Mode = 'edit' | 'quick'
type Full = { image: NativeImage; left: number; top: number } // the whole virtual screen, physical pixels
let capturing = false
let overlays: { win: BrowserWindow; shot: Shot }[] = []
let fullGrab: Full | null = null
let captureApp = '' // program in front when the capture started
let lastRegion: { x: number; y: number; width: number; height: number } | null = null // physical, virtual-screen coords (R repeats it)

/** Exact physical-pixel screenshot of every display, taken by the helper (GDI), plus the whole virtual screen. */
async function grabScreens(): Promise<Shot[]> {
  const displays = screen.getAllDisplays()
  const tmp = join(app.getPath('temp'), `snapmark-grab-${process.pid}.png`)
  const r = await ask(`${config.capture.cursor ? 'grabc' : 'grab'} ${tmp}`, 'grabbed', 5000)
  if (r) {
    const all = nativeImage.createFromPath(tmp)
    fs.rmSync(tmp, { force: true })
    const [left, top] = r
    fullGrab = { image: all, left, top }
    return displays.map((display) => {
      const p = screen.dipToScreenRect(null, display.bounds)
      return { display, image: all.crop({ x: p.x - left, y: p.y - top, width: p.width, height: p.height }) }
    })
  }
  fullGrab = null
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

let delayTimer: NodeJS.Timeout | undefined
/** Capture after `seconds`; the tray tooltip counts down (a notification would end up in the picture). */
function captureLater(mode: Mode, seconds: number, full = false) {
  clearInterval(delayTimer)
  let left = seconds
  const tick = () => {
    if (left <= 0) {
      clearInterval(delayTimer)
      tray?.setToolTip('SnapMark')
      return capture(mode, full)
    }
    tray?.setToolTip(`SnapMark – capturing in ${left} s`)
    left--
  }
  tick()
  delayTimer = setInterval(tick, 1000)
}

async function capture(mode: Mode, full = false, scroll = false) {
  if (capturing) return
  capturing = true
  // the widget stays up: content protection keeps it out of the screenshot
  if (settings?.isVisible()) {
    settings.hide()
    await sleep(200) // let it disappear before the screen is grabbed
  }
  let shots: Shot[]
  try {
    const name = foregroundApp()
    shots = await grabScreens()
    captureApp = appLabel(await name)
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
    const data = {
      dataUrl: `data:image/jpeg;base64,${shot.image.toJPEG(92).toString('base64')}`,
      scale: shot.image.getSize().width / shot.display.bounds.width,
      loupe: config.capture.loupe,
      last: !!lastRegion,
      scroll // the overlay starts in scrolling-capture mode (S toggles it)
    }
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
// a selection dragged past its own display is drawn on the others too (rect relative to each display, DIP)
ipcMain.on('overlay-sel', (e, r: { x: number; y: number; width: number; height: number } | null) => {
  const from = overlays.find((o) => o.win.webContents.id === e.sender.id)
  if (!from) return
  const fb = from.shot.display.bounds
  for (const o of overlays) {
    if (o === from) continue
    const b = o.shot.display.bounds
    o.win.webContents.send('overlay-sel', r && { x: fb.x + r.x - b.x, y: fb.y + r.y - b.y, width: r.width, height: r.height })
  }
})
ipcMain.on('pick', async (e, msg: { type: string; x?: number; y?: number; width?: number; height?: number; scroll?: boolean }) => {
  const hit = overlays.find((o) => o.win.webContents.id === e.sender.id)
  if (!hit) return
  for (const o of overlays) {
    startData.delete(o.win.webContents.id)
    // keep it as the next capture's spare: a new overlay window takes ~1.5 s to load
    // Chromium hides without activating another window, so the hidden overlay stayed the active window:
    // keys went nowhere, and Chromium apps (Edge, Teams) still thought they were covered and stopped painting.
    // Move it off screen first (they re-check on that), then let blur() hand focus to the window that had it
    // before the capture (only once it is not always-on-top), then hide. overlay-ready puts it back in place.
    o.win.setPosition(-32000, -32000)
    const active = o.win.isFocused()
    if (active) (o.win.setAlwaysOnTop(false), o.win.blur())
    o.win.hide()
    if (active) o.win.setAlwaysOnTop(true, 'screen-saver')
    if (spares.get(o.shot.display.id)?.isDestroyed() === false) o.win.destroy()
    else spares.set(o.shot.display.id, o.win)
  }
  overlays = []
  const { display, image } = hit.shot
  const { width: iw, height: ih } = image.getSize()
  const clampCrop = (x: number, y: number, w: number, h: number) => {
    const x0 = Math.max(0, Math.round(x))
    const y0 = Math.max(0, Math.round(y))
    return image.crop({ x: x0, y: y0, width: Math.min(iw, Math.round(x + w)) - x0, height: Math.min(ih, Math.round(y + h)) - y0 })
  }
  /** A physical, virtual-screen rect cut from the whole-desktop grab (regions may cross monitors). */
  const cropVirtual = (r: { x: number; y: number; width: number; height: number }) => {
    if (!fullGrab) return null
    const { image: all, left, top } = fullGrab
    const size = all.getSize()
    const x0 = Math.max(0, Math.round(r.x - left))
    const y0 = Math.max(0, Math.round(r.y - top))
    const x1 = Math.min(size.width, Math.round(r.x - left + r.width))
    const y1 = Math.min(size.height, Math.round(r.y - top + r.height))
    return x1 - x0 >= 2 && y1 - y0 >= 2 ? all.crop({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }) : null
  }
  if (msg.type === 'cancel') return endCapture()
  if (msg.type === 'delay') {
    endCapture()
    return captureLater(pickMode, 3)
  }
  if (msg.type === 'full') return finish(pickMode, image)
  if (msg.type === 'last') {
    const img = lastRegion && cropVirtual(lastRegion)
    return img ? finish(pickMode, img) : endCapture()
  }
  if (msg.type === 'region') {
    // corners in global DIP -> physical: right even when the drag crossed onto a display with another scale
    const b = display.bounds
    const p0 = screen.dipToScreenPoint({ x: b.x + msg.x!, y: b.y + msg.y! })
    const p1 = screen.dipToScreenPoint({ x: b.x + msg.x! + msg.width!, y: b.y + msg.y! + msg.height! })
    let r = { x: p0.x, y: p0.y, width: p1.x - p0.x, height: p1.y - p0.y }
    const s = display.scaleFactor
    if (msg.x! >= 0 && msg.y! >= 0 && msg.x! + msg.width! <= b.width + 0.01 && msg.y! + msg.height! <= b.height + 0.01) {
      // on one display: round like the overlay's size label, so the file is exactly the W x H it showed
      // (dipToScreenPoint rounds fractional DIP corners its own way and was 1 px off at 150%)
      const o = screen.dipToScreenRect(null, b)
      const x = Math.round(msg.x! * s), y = Math.round(msg.y! * s)
      r = { x: o.x + x, y: o.y + y, width: Math.min(Math.round(msg.width! * s), o.width - x), height: Math.min(Math.round(msg.height! * s), o.height - y) }
    }
    lastRegion = r
    if (msg.scroll) return scrollCapture(r)
    const img = cropVirtual(r)
    if (img) return finish(pickMode, img)
    const k = iw / b.width // no whole-desktop grab (helper missing): this display only
    return finish(pickMode, clampCrop(msg.x! * k, msg.y! * k, msg.width! * k, msg.height! * k))
  }
  // window: overlays are gone, so the window under the point is the real one
  await sleep(120)
  const p = screen.dipToScreenPoint({ x: display.bounds.x + msg.x!, y: display.bounds.y + msg.y! })
  const r = await windowRectAt(p.x, p.y)
  const phys = screen.dipToScreenRect(null, display.bounds)
  if (!r) {
    notify("Couldn't find a window there – captured the whole screen.")
    return finish(pickMode, image)
  }
  lastRegion = { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] }
  if (msg.scroll) return scrollCapture(lastRegion)
  const s = iw / phys.width
  return finish(pickMode, clampCrop((r[0] - phys.x) * s, (r[1] - phys.y) * s, (r[2] - r[0]) * s, (r[3] - r[1]) * s))
})

// ---------- scrolling capture: scroll the area with the mouse wheel and join the screenshots ----------

const SCROLL_MAX = 30000 // px tall; SnapForge's canvas and the clipboard get slow past this

/** Scrolls a physical, virtual-screen rect step by step and joins the frames (shared/stitch.ts), then finishes it. */
async function scrollCapture(area: { x: number; y: number; width: number; height: number }) {
  // only the part on the area's monitor and off the taskbar: a window can reach past the screen edge or under the taskbar,
  // which is see-through and changes as the page scrolls behind it; the wheel also needs a visible point
  const display = screen.getDisplayNearestPoint(screen.screenToDipPoint({ x: area.x + area.width / 2, y: area.y + area.height / 2 }))
  const mon = screen.dipToScreenRect(null, display.workArea)
  const x = Math.round(Math.max(area.x, mon.x)), y = Math.round(Math.max(area.y, mon.y))
  const w = Math.round(Math.min(area.x + area.width, mon.x + mon.width)) - x, h = Math.round(Math.min(area.y + area.height, mon.y + mon.height)) - y
  const r = { x, y, width: w, height: h }
  if (w < 40 || h < 80 || !helper) {
    notify(helper ? 'Choose a taller area for a scrolling capture.' : 'Scrolling capture needs hotkey-helper.exe, which is not running.')
    return endCapture()
  }
  const centre = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) }
  const tmp = join(app.getPath('temp'), `snapmark-scroll-${process.pid}.raw`)
  const grab = async (): Promise<Frame | null> => {
    if (!(await ask(`grabr ${x} ${y} ${w} ${h} ${tmp}`, 'grabbed', 3000))) return null
    const b = fs.readFileSync(tmp)
    return b.length === w * h * 4 ? { data: new Uint8Array(b.buffer, b.byteOffset, b.length).slice(), width: w, height: h } : null
  }
  const same = (a: Frame, b: Frame) => Buffer.from(a.data.buffer, a.data.byteOffset, a.data.length).equals(b.data)
  // smooth scrolling animates for a while: grab until two grabs in a row match (a blinking caret never settles: take the last)
  const settled = async () => {
    let f = await grab()
    for (let i = 0; f && i < 10; i++) {
      await sleep(80)
      const g = await grab()
      if (!g || same(f, g)) return g
      f = g
    }
    return f
  }
  const wheel = (notches: number) => ask(`wheel ${centre.x} ${centre.y} ${Math.round(-120 * notches)}`, 'wheeled', 1000)
  const cursor = await ask('cursor', 'cursor', 500)

  // Stop bar beside the area; content protection keeps it out of the frames even when it overlaps them
  const dip = screen.screenToDipRect(null, r)
  const work = display.workArea
  const bw = 300, bh = 44
  const below = dip.y + dip.height + 10
  const by = below + bh <= work.y + work.height ? below : dip.y - 10 - bh >= work.y ? dip.y - 10 - bh : dip.y + 10
  const bar = new BrowserWindow({
    x: Math.round(Math.min(Math.max(dip.x + dip.width / 2 - bw / 2, work.x), work.x + work.width - bw)), y: Math.round(by), width: bw, height: bh,
    frame: false, resizable: false, skipTaskbar: true, focusable: false, show: false, backgroundColor: '#202020'
  })
  bar.setAlwaysOnTop(true, 'screen-saver')
  bar.setContentProtection(true)
  bar.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>SnapMark</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;gap:10px;padding:0 6px 0 14px;font:13px 'Segoe UI',sans-serif;color:#fff;background:#202020;box-sizing:border-box;user-select:none">
<span style="flex:1">Scrolling… <span id="n"></span> <b>Esc</b> to stop</span>
<button onclick="window.close()" style="font:inherit;font-weight:600;color:#fff;background:#0067c0;border:0;border-radius:6px;padding:6px 14px;cursor:pointer">Stop</button></body>`)}`)
  bar.once('ready-to-show', () => bar.showInactive())
  let stopped = false
  bar.on('closed', () => (stopped = true))
  globalShortcut.register('Escape', () => (stopped = true))

  let image: NativeImage | null = null
  let moved = false
  let lost = false // the frames stopped lining up: a layout change, or blank space taller than the area
  let full = false // reached SCROLL_MAX or the step limit
  try {
    await sleep(150) // the overlays are hiding
    const first = await settled()
    if (!first) throw new Error('the screen could not be read')
    const st = new Stitcher(first, Math.round(20 * display.scaleFactor)) // scrollbar strip left out of the matching
    let notches = 3
    let perNotch = 0
    let i = 0
    for (; i < 200 && !stopped && st.height < SCROLL_MAX; i++) {
      if (!(await wheel(notches))) break
      await sleep(60) // the app needs a moment to start scrolling, or the frame looks unchanged
      let f = await settled()
      if (!f || stopped) break
      let got = st.add(f, perNotch * notches)
      if (got === 'same') {
        // a slow app may only now begin, or a feed may be loading more: look once more before calling it the end
        await sleep(800)
        f = await settled()
        if (!f || stopped) break
        got = st.add(f, perNotch * notches)
      }
      if (got === 'same') break // the end of the page (or nothing under the pointer scrolls)
      if (got === 'none') {
        // scrolled further than the area is tall: go back and take smaller steps
        // below one notch for short areas: browsers scroll part of a notch, like a touchpad does
        if (notches <= 0.25) {
          lost = true
          break
        }
        await wheel(-notches)
        await sleep(60)
        await settled()
        notches = notches > 1 ? Math.floor(notches / 2) : notches / 2
        continue
      }
      moved = true
      bar.webContents.executeJavaScript(`n.textContent = '${st.height} px ·'`).catch(() => {})
      perNotch = got / notches
      notches = Math.min(10, Math.max(0.25, Math.round((h * 0.5) / perNotch * 4) / 4)) // about half the area per step keeps a safe overlap
    }
    full = !stopped && !lost && (i === 200 || st.height >= SCROLL_MAX)
    const out = st.result()
    image = nativeImage.createFromBitmap(Buffer.from(out.data.buffer, out.data.byteOffset, out.data.length), { width: out.width, height: out.height })
  } catch (e) {
    notify(`Scrolling capture failed: ${(e as Error).message}`)
  } finally {
    globalShortcut.unregister('Escape')
    if (!bar.isDestroyed()) bar.destroy()
    if (cursor?.length === 2) tell(`move ${cursor[0]} ${cursor[1]}`) // the pointer goes back where it was
    fs.rmSync(tmp, { force: true })
  }
  if (!image) return endCapture()
  if (lost) notify('Scrolling capture stopped early: the frames no longer lined up (the page changed its layout, or the area showed only empty space).')
  else if (full) notify(`Scrolling capture stopped at its size limit (${SCROLL_MAX.toLocaleString('en-US')} px or 200 steps).`)
  else if (!moved) notify('Nothing scrolled there, so the area was captured as it is. Point at a page or list that scrolls.')
  finish(pickMode, image)
}

/** Saves (unless turned off), copies, then opens SnapForge or shows the thumbnail, per mode and Settings. */
function finish(mode: Mode, image: NativeImage) {
  const { width, height } = image.getSize()
  if (width < 2 || height < 2) return endCapture()
  const c = config.capture
  const ext = c.format === 'jpg' ? 'jpg' : 'png'
  const bytes = ext === 'jpg' ? image.toJPEG(92) : image.toPNG()
  // never overwrite: two captures in the same second get "… 2.png"
  const write = (dir: string) => {
    fs.mkdirSync(dir, { recursive: true })
    const f = join(dir, freeName(captureName(new Date(), captureApp), ext, (n) => fs.existsSync(join(dir, n))))
    fs.writeFileSync(f, bytes)
    return f
  }
  const temp = join(app.getPath('temp'), 'SnapMark')
  let saved = c.save
  let file: string
  try {
    file = write(c.save ? LIBRARY : temp)
  } catch (e) {
    // the captures folder is gone (unplugged drive, offline share): keep the capture going instead of blocking every later one
    saved = false
    try {
      file = write(temp)
    } catch {
      notify(`Couldn't save the capture: ${(e as Error).message}`)
      return endCapture()
    }
    if (c.save) notify(`Couldn't save to ${folderLabel(LIBRARY)}, so this capture is only copied. Check the folder in Settings.`)
  }
  if (c.sound) widget?.webContents.send('sound')
  const where = folderLabel(LIBRARY)
  try {
    const copied = copyPng(image.toPNG())
    copied.catch((e) => notify(`Copy to clipboard failed: ${e.message}`))
    const after = mode === 'edit' ? 'editor' : c.after
    if (after === 'editor') openEditor(image, saved ? file : '')
    else if (after === 'thumb') showThumb(file, image)
    else copied.then(() => notify(saved ? `Saved to ${where}` : 'Captured (not saved)', 'Copied to clipboard', () => openInEditor(file)))
  } finally {
    endCapture()
  }
}
/** "Pictures\SnapMark" rather than the whole path. */
function folderLabel(dir: string) {
  const home = app.getPath('home')
  const pics = app.getPath('pictures')
  if (dir.toLowerCase().startsWith(pics.toLowerCase())) return join(basename(pics), dir.slice(pics.length))
  return dir.toLowerCase().startsWith(home.toLowerCase()) ? dir.slice(home.length + 1) : dir
}

function endCapture() {
  capturing = false
  if (settings) settings.show()
  setTimeout(prepareOverlays, 500) // spares for the next capture
}

// ---------- after a capture: floating thumbnail (drag it out, copy, edit, pin) ----------

const THUMB = { width: 236, height: 156 }
const thumbs: BrowserWindow[] = []
function placeThumbs() {
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  thumbs.forEach((t, i) => !t.isDestroyed() && t.setBounds({ x: a.x + a.width - THUMB.width - 16, y: a.y + a.height - (THUMB.height + 12) * (i + 1) - 4, ...THUMB }))
}
function showThumb(file: string, image: NativeImage) {
  while (thumbs.length >= 3) thumbs.pop()?.destroy()
  const t = new BrowserWindow({
    ...THUMB, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, skipTaskbar: true,
    show: false, hasShadow: false, alwaysOnTop: true, webPreferences: { preload: PRELOAD }
  })
  t.setAlwaysOnTop(true, 'pop-up-menu')
  t.setContentProtection(true)
  thumbs.unshift(t)
  placeThumbs()
  const id = t.webContents.id
  startData.set(id, { path: file, thumb: image.resize({ width: 440, quality: 'good' }).toDataURL(), size: image.getSize() })
  t.on('closed', () => {
    startData.delete(id)
    const i = thumbs.indexOf(t)
    if (i >= 0) thumbs.splice(i, 1)
    placeThumbs()
  })
  t.once('ready-to-show', () => t.showInactive())
  load(t, 'thumb')
}
ipcMain.on('thumb', (e, action: string) => {
  const t = BrowserWindow.fromWebContents(e.sender)
  const file = (startData.get(e.sender.id) as { path?: string } | undefined)?.path
  if (!t || !file || !thumbs.includes(t)) return
  if (action === 'edit') openInEditor(file)
  else if (action === 'copy') copyPng(nativeImage.createFromPath(file).toPNG())
  else if (action === 'pin') pinImage(nativeImage.createFromPath(file))
  else if (action === 'folder') shell.showItemInFolder(file)
  if (action !== 'copy') t.close()
})
// drag the capture into a chat, mail or folder: Windows drag and drop of the file
const dragIcon = (img: NativeImage) => img.resize({ width: 96, quality: 'good' })
ipcMain.on('thumb-drag', (e) => {
  const file = (startData.get(e.sender.id) as { path?: string } | undefined)?.path
  if (file && fs.existsSync(file)) e.sender.startDrag({ file, icon: dragIcon(nativeImage.createFromPath(file)) })
})
ipcMain.on('editor-drag', (e, dataUrl: string) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl)
  if (!m) return
  const own = editorFile.get(e.sender.id)
  const name = own ? basename(own).replace(/\.[^.]+$/, '') : 'SnapForge image'
  const dir = join(app.getPath('temp'), 'SnapMark', 'drag')
  fs.mkdirSync(dir, { recursive: true })
  const file = join(dir, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(m[1], 'base64'))
  e.sender.startDrag({ file, icon: dragIcon(nativeImage.createFromPath(file)) })
})

// ---------- pin to screen: the picture floats above other windows ----------

function pinImage(image: NativeImage) {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const a = d.workArea
  const s = image.getSize()
  const k = Math.min(1, (a.width * 0.8) / (s.width / d.scaleFactor), (a.height * 0.8) / (s.height / d.scaleFactor))
  const width = Math.max(80, Math.round((s.width / d.scaleFactor) * k))
  const height = Math.max(60, Math.round((s.height / d.scaleFactor) * k))
  const p = screen.getCursorScreenPoint()
  const w = new BrowserWindow({
    x: Math.round(Math.min(Math.max(p.x - width / 2, a.x), a.x + a.width - width)),
    y: Math.round(Math.min(Math.max(p.y - height / 2, a.y), a.y + a.height - height)),
    width, height, frame: false, resizable: true, maximizable: false, minimizable: false, skipTaskbar: true, alwaysOnTop: true,
    title: 'SnapMark pin', icon: resource('icon.ico'), webPreferences: { preload: PRELOAD }
  })
  w.setAspectRatio(width / height)
  w.setAlwaysOnTop(true, 'floating')
  const id = w.webContents.id
  pins.add(id)
  startData.set(id, { dataUrl: image.toDataURL() })
  w.on('closed', () => (startData.delete(id), pins.delete(id)))
  load(w, 'pin')
}
const pins = new Set<number>() // webContents ids of pinned pictures
ipcMain.on('pin', (e, action: string, value?: number | number[]) => {
  const w = BrowserWindow.fromWebContents(e.sender)
  const d = startData.get(e.sender.id) as { dataUrl?: string } | undefined
  if (!w || !d?.dataUrl || !pins.has(e.sender.id)) return // not by title: the page's <title> renames the window
  if (action === 'close') w.close()
  else if (action === 'opacity' && typeof value === 'number') w.setOpacity(Math.min(1, Math.max(0.2, value)))
  else if (action === 'copy') copyPng(nativeImage.createFromDataURL(d.dataUrl).toPNG())
  else if (action === 'drag' && Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)) {
    const c = screen.getCursorScreenPoint() // value: where the pointer grabbed it, in the window
    w.setPosition(Math.round(c.x - value[0]), Math.round(c.y - value[1]))
  }
  else if (action === 'edit') openEditor(nativeImage.createFromDataURL(d.dataUrl), '')
})
ipcMain.on('pin-image', (_e, dataUrl: string) => {
  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png;base64,')) pinImage(nativeImage.createFromDataURL(dataUrl))
})

// SnapForge Print… (Ctrl+P): the print preview's layout (paper, margins, size, copies) on one page, through the Windows print dialog
ipcMain.handle('print-image', async (_e, dataUrl: string, options?: unknown) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return false
  const image = nativeImage.createFromDataURL(dataUrl)
  const o = cleanPrint(options)
  const { page, cells } = printLayout(o, image.getSize().width, image.getSize().height)
  if (!cells.length) return false
  const dir = join(app.getPath('temp'), 'SnapMark', 'print')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(join(dir, 'picture.png'), Buffer.from(dataUrl.slice(22), 'base64'))
  const mm = (v: number) => `${v.toFixed(2)}mm`
  const imgs = cells.map((c) => `<img src="picture.png" style="left:${mm(c.x)};top:${mm(c.y)};width:${mm(c.w)};height:${mm(c.h)}">`).join('')
  fs.writeFileSync(join(dir, 'print.html'), `<!doctype html><title>SnapMark</title><style>@page{size:${mm(page[0])} ${mm(page[1])};margin:0}html,body{margin:0}.p{position:relative;width:${mm(page[0])};height:${mm(page[1])};overflow:hidden}img{position:absolute}</style><div class="p">${imgs}</div>`)
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  try {
    await win.loadFile(join(dir, 'print.html'))
    return await new Promise<boolean>((done) => win.webContents.print({ pageSize: o.paper, landscape: o.landscape, margins: { marginType: 'none' } }, (ok) => done(ok)))
  } finally {
    win.destroy()
  }
})
// SnapForge Set as desktop background: a new file each time (Windows caches the old one), older ones removed
ipcMain.handle('set-wallpaper', async (_e, dataUrl: string) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return false
  const dir = join(app.getPath('userData'), 'wallpaper')
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) fs.rmSync(join(dir, f), { force: true })
  const file = join(dir, `SnapMark wallpaper ${Date.now()}.png`)
  fs.writeFileSync(file, Buffer.from(dataUrl.slice(22), 'base64'))
  if (TEST_PROFILE) return true // tests check the file; a dev test run must not change the real desktop
  // SPI_SETDESKWALLPAPER (20), saved to the profile and broadcast (3); the path comes in an env var, never in the script
  const script = "Add-Type -Namespace W -Name P -MemberDefinition '[DllImport(\"user32.dll\", CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfo(int a, int b, string c, int d);'; " +
    'if (-not [W.P]::SystemParametersInfo(20, 0, $env:SNAPMARK_WALLPAPER, 3)) { exit 1 }'
  return new Promise<boolean>((done) => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, SNAPMARK_WALLPAPER: file }, windowsHide: true }, (err) => done(!err)))
})

// ---------- windows ----------

// SnapForge windows: the file each one edits (it may write only there, or to a path picked in Save as) and unsaved state
const editorFile = new Map<number, string>()
// the folder a SnapForge window's recent strip lists: the folder of a picture opened from outside the captures folder
// (Explorer's Open with, File › Open, a dropped file); none = the captures folder, as after a capture
const stripDir = new Map<number, string>()
const dirty = new Map<number, boolean>()
const autoSaving = new Set<number>() // editors of a capture: their edits save themselves
const editors = () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && editorFile.has(w.webContents.id))
let editorSpare: BrowserWindow | null = null // loaded and hidden, so a capture opens SnapForge at once
let lastEditor: BrowserWindow | null = null

function makeEditor() {
  const win = new BrowserWindow({
    width: 1200, height: 760, title: 'SnapForge', icon: resource('icon.ico'), autoHideMenuBar: true, show: false,
    backgroundMaterial: 'mica', webPreferences: { preload: PRELOAD }
  })
  const id = win.webContents.id
  editorFile.set(id, '')
  win.on('focus', () => (lastEditor = win))
  win.on('closed', () => {
    startData.delete(id)
    allowedSavePath.delete(id)
    pdfLayout.delete(id)
    editorFile.delete(id)
    stripDir.delete(id)
    dirty.delete(id)
    autoSaving.delete(id)
    if (lastEditor === win) lastEditor = null
    if (quitRequested) setImmediate(() => app.quit())
  })
  // the page refused to close (unsaved edits): ask. Save asks the page to save, then it closes itself.
  win.webContents.on('will-prevent-unload', (ev) => {
    if (autoSaving.has(id)) return // a capture: it is saving and closes itself afterwards
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning', title: 'SnapForge', message: `Save changes to ${basename(editorFile.get(id) || 'Untitled')}?`,
      detail: 'Your annotations are lost if you don’t save them.',
      buttons: ['Save', 'Don’t save', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true
    })
    if (choice === 1) ev.preventDefault() // close without saving
    else if (choice === 0) win.webContents.send('save-and-close')
    else quitCancelled()
  })
  load(win, 'editor')
  return win
}
// the quit closed the widget before an editor stopped it, so bring the widget back
function quitCancelled() {
  quitRequested = false
  if (!widget || widget.isDestroyed()) createWidget()
}
ipcMain.on('editor-close-cancelled', quitCancelled)
ipcMain.on('editor-state', (e, s: { dirty: boolean; auto: boolean }) => {
  dirty.set(e.sender.id, !!s?.dirty)
  if (s?.auto) autoSaving.add(e.sender.id)
  else autoSaving.delete(e.sender.id)
})
const prepareEditor = () => {
  if (!editorSpare || editorSpare.isDestroyed()) editorSpare = makeEditor()
}

/** Brings forward the window that already shows this file (other than `not`); false when there is none. */
function showOpen(file: string, not?: number) {
  const open = editors().find((w) => w.isVisible() && w.webContents.id !== not && editorFile.get(w.webContents.id)?.toLowerCase() === file.toLowerCase())
  if (!open) return false
  if (open.isMinimized()) open.restore()
  open.show()
  open.focus()
  return true
}
/** Opens a picture in SnapForge: in the last SnapForge window when it has nothing unsaved, else (or with `fresh`) in a new one. */
function openEditor(image: NativeImage, file: string, ops?: unknown, layout?: PdfLayout, view = false, fresh = false) {
  // already open in a window: show that one, so two windows never save over each other
  if (file && showOpen(file)) return
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const wa = d.workArea
  const { width, height } = image.getSize()
  const edits = file && !ops ? readEdits(file) : null
  const data = { dataUrl: edits?.image ?? (file && STRIP_TYPES.test(file) && !isCapture(file) ? fileUrl(file) : image.toDataURL()), path: file, ops: edits?.ops ?? ops, auto: !!file && isCapture(file), pages: layout?.pages, view }
  const reuse = !fresh && lastEditor && !lastEditor.isDestroyed() && lastEditor.isVisible() && !dirty.get(lastEditor.webContents.id) ? lastEditor : null
  const win = reuse ?? (editorSpare && !editorSpare.isDestroyed() ? editorSpare : makeEditor())
  if (win === editorSpare) editorSpare = null
  const id = win.webContents.id
  editorFile.set(id, file)
  const dir = file && dirname(resolve(file))
  if (dir && !isCapture(file) && dir.toLowerCase() !== join(app.getPath('temp'), 'SnapMark').toLowerCase()) stripDir.set(id, dir)
  else stripDir.delete(id)
  allowedSavePath.delete(id)
  if (layout) pdfLayout.set(id, layout)
  else pdfLayout.delete(id)
  startData.set(id, data)
  if (!reuse) {
    win.setBounds({
      x: wa.x + 30, y: wa.y + 30,
      width: Math.min(Math.max(Math.round(width / d.scaleFactor) + 300, 1200), wa.width - 60), // 1200: tool rail + side panel
      height: Math.min(Math.max(Math.round(height / d.scaleFactor) + 230, 720), wa.height - 60)
    })
  }
  const show = () => {
    win.webContents.send('editor-open', data)
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    lastEditor = win
    setTimeout(prepareEditor, 800)
  }
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', show)
  else show()
}

// A capture's annotations are kept beside SnapMark's settings (not in the captures folder), keyed by the file's path,
// so it reopens with them still editable. They count only while the file is the one they were saved with.
const EDITS = join(app.getPath('userData'), 'edits')
const editsFile = (file: string) => join(EDITS, `${createHash('sha1').update(resolve(file).toLowerCase()).digest('hex')}.snapforge`)
function readEdits(file: string) {
  try {
    const j = JSON.parse(fs.readFileSync(editsFile(file), 'utf8'))
    if (j?.app !== 'SnapForge' || typeof j.image !== 'string' || !j.image.startsWith('data:image/png;base64,')) return null
    return Math.abs(fs.statSync(file).mtimeMs - j.mtime) < 2000 ? { image: j.image as string, ops: j.ops as unknown } : null
  } catch {
    return null
  }
}
/** Edits hold the picture as it was before redaction: remove those whose capture was deleted outside SnapMark. A missing
 *  folder (unplugged drive) proves nothing, and files from before 2.15.21 don't name their capture: both are kept. */
async function cleanEdits() {
  for (const name of await fs.promises.readdir(EDITS).catch(() => [] as string[])) {
    const f = join(EDITS, name)
    try {
      const h = await fs.promises.open(f)
      const head = await h.read(Buffer.alloc(65536), 0, 65536, 0).finally(() => h.close()) // the path comes before the picture
      const m = /^\{"app":"SnapForge","version":1,"path":("(?:[^"\\]|\\.)*")/.exec(head.buffer.toString('utf8', 0, head.bytesRead))
      const file = m && (JSON.parse(m[1]) as string)
      if (file && fs.existsSync(dirname(file)) && !fs.existsSync(file)) await fs.promises.rm(f, { force: true })
    } catch { /* unreadable or in use: next start */ }
  }
}
/** Saves the editor's picture over its own file (flattened) and, for a capture, its editable annotations beside it. */
ipcMain.handle('save-over', (e, dataUrl: string, edits: string | null) => {
  const file = editorFile.get(e.sender.id)
  if (!file) throw new Error('This picture has no file yet')
  if (/\.snapforge$/i.test(file)) {
    // a project: picture and annotations stay editable in the file itself
    const j = JSON.parse(edits ?? 'null')
    if (typeof j?.image !== 'string' || !j.image.startsWith('data:image/png;base64,')) throw new Error('Bad project')
    return fs.writeFileSync(file, JSON.stringify({ app: 'SnapForge', version: 1, image: j.image, ops: j.ops }))
  }
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl)
  if (!m) throw new Error('Not an image')
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'))
  if (edits && isCapture(file)) {
    const j = JSON.parse(edits)
    if (typeof j?.image !== 'string' || !j.image.startsWith('data:image/png;base64,')) throw new Error('Bad edits')
    fs.mkdirSync(EDITS, { recursive: true })
    fs.writeFileSync(editsFile(file), JSON.stringify({ app: 'SnapForge', version: 1, path: resolve(file), image: j.image, ops: j.ops, mtime: fs.statSync(file).mtimeMs }))
  }
})

let settingsKeys = false // a hotkey box has focus: the global hotkeys are paused so they can be typed into it
// a new window + renderer took up to seconds on a busy PC; like SnapForge, a loaded hidden spare waits for the next open
let settingsSpare: BrowserWindow | null = null
function makeSettings() {
  const win = new BrowserWindow({
    width: 560, height: 720, useContentSize: true, resizable: false, minimizable: false, maximizable: false, show: false,
    title: 'SnapMark settings', icon: resource('icon.ico'), autoHideMenuBar: true, backgroundMaterial: 'mica',
    webPreferences: { preload: PRELOAD }
  })
  const id = win.webContents.id
  startData.set(id, settingsData())
  win.on('closed', () => {
    startData.delete(id)
    if (settingsSpare === win) settingsSpare = null
    if (settings !== win) return
    settings = null
    if (settingsKeys && !hotkeysPaused) tell('resume')
    if (settingsKeys) tell('record off')
    settingsKeys = false
    setTimeout(prepareSettings, 800)
  })
  load(win, 'settings')
  return win
}
const prepareSettings = () => {
  if (!settingsSpare || settingsSpare.isDestroyed()) settingsSpare = makeSettings()
}
function openSettings() {
  if (settings) return settings.focus()
  const win = settingsSpare && !settingsSpare.isDestroyed() ? settingsSpare : makeSettings()
  settingsSpare = null
  settings = win
  // the spare read its data when it loaded: give it today's (a page still loading gets it from init)
  startData.set(win.webContents.id, settingsData())
  win.webContents.send('settings-open', settingsData())
  win.show()
  win.focus()
}
const settingsData = () => ({
  edit: config.edit, quick: config.quick, full: config.full, capture: config.capture, login: (loginOn ??= startsAtLogin()),
  widgetStyle: config.widget.style, version: app.getVersion(), library: LIBRARY, libraryLabel: folderLabel(LIBRARY)
})
ipcMain.on('hotkeys-pause', (_e, on: boolean) => {
  if (on === settingsKeys) return
  settingsKeys = on
  if (!hotkeysPaused) tell(on ? 'pause' : 'resume')
  tell(on ? 'record on' : 'record off') // Windows keeps Win shortcuts (Win+Shift+S) from the box: the helper reports them
})

// Widget = round floating button. Collapsed, the window is just the button (BTN x BTN, DIP).
// On hover it grows into a menu, downward/rightward unless that would leave the screen.
// widgetPos is always the button's top-left, whatever way the menu opens.
const BTN = 60
const MENU = { width: 150, height: 6 * 34 + 26 } // 6 items, a separator, padding
let widgetPos = { x: 0, y: 0 }
let dragOrigin = { x: 0, y: 0 }

// bar style: fixed size, moved by its CSS drag handle.
// edge style: the same bar docked at the top of the screen, shrunk to a thin TAB until the mouse comes near.
const BAR = { width: 372, height: 44 } // the default (leftmost) button is a 132 px labelled pill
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
  // a display change (at sign-in monitors and scaling settle late) goes back to the spot the user chose and never saves
  // over it, so the widget returns there once that monitor is back; only Reset (and a drag) saves a new spot
  const want = reset ? def : { x: config.widget.x ?? widgetPos.x, y: config.widget.y ?? widgetPos.y }
  widgetPos = fit(want.x, want.y)
  if (reset) ([config.widget.x, config.widget.y] = [widgetPos.x, widgetPos.y], saveConfig())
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
  if (x === undefined || y === undefined) { // a saved spot off every screen is pulled in by fit(), not lost
    x = style === 'edge' ? Math.round(wa.x + (wa.width - BAR.width) / 2) : wa.x + wa.width - size.width - 24
    y = Math.round(wa.y + wa.height * 0.4)
  }
  ;({ x, y } = fit(x, y))
  widgetPos = { x, y }
  const w = (widget = new BrowserWindow({
    x, y, ...size, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, skipTaskbar: true, show: false, hasShadow: false, focusable: false,
    // a tool window (WS_EX_TOOLWINDOW) never gets a taskbar button; skipTaskbar alone came back after sign-in and
    // whenever the edge tab's click-through style changed
    type: 'toolbar',
    thickFrame: false, minWidth: 1, minHeight: 1, // else Windows' minimum window height (~37 DIP) swallows the thin edge tab
    webPreferences: { preload: PRELOAD, autoplayPolicy: 'no-user-gesture-required' } // it plays the capture sound
  }))
  if (style === 'edge') {
    collapseToTab(w)
    // the tab sits over other apps' tab strips and title bars: clicks go through it until the pointer rests on it
    w.setIgnoreMouseEvents(true, { forward: true })
  }
  w.setAlwaysOnTop(true, 'screen-saver') // highest level: stays above other always-on-top windows
  w.setContentProtection(true) // left out of screenshots, so it needn't hide while capturing
  w.once('ready-to-show', () => config.widget.visible && w.showInactive())
  // backstop: after an update the widget once stayed hidden (no ready-to-show); it must never start invisible
  setTimeout(() => !w.isDestroyed() && w === widget && config.widget.visible && !w.isVisible() && w.showInactive(), 4000)
  // skipTaskbar is asked of the taskbar once; one not ready yet (just after sign-in) shows a button anyway: ask again once shown
  w.on('show', () => w.setSkipTaskbar(true))
  setTimeout(() => !w.isDestroyed() && w.setSkipTaskbar(true), 15000)
  load(w, 'widget', { style, order: config.widget.order.join(','), keys: widgetKeys().map(([k, v]) => `${k}=${v}`).join(',') })
}
ipcMain.on('widget-order', (_e, order: unknown) => {
  config.widget.order = widgetOrder(order)
  saveConfig()
})

ipcMain.on('widget-solid', (_e, on: boolean) => widget?.setIgnoreMouseEvents(!on, { forward: true }))
ipcMain.handle('widget-expand', (_e, open: boolean) => {
  if (!widget) return { up: false, left: false }
  if (config.widget.style === 'edge') {
    if (open) {
      widget.setIgnoreMouseEvents(false)
      widget.setBounds({ ...widgetPos, ...BAR })
    } else {
      collapseToTab(widget)
      widget.setIgnoreMouseEvents(true, { forward: true })
    }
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
const TRAY_MENU = { width: 316, height: 440 } // 300 px menu + 8 px around it for its shadow; the page reports its real height

// Built once and kept hidden (a new window took about a second to load); each right-click only moves and shows it.
let trayReady = false
const trayData = () => ({
  version: app.getVersion(), edit: shortKey(config.edit), quick: shortKey(config.quick), full: shortKey(config.full),
  widget: config.widget.visible, paused: hotkeysPaused,
  newer: release?.newer ? release.latest : '', // found by the check at start (or a later one), so the menu offers it too
  recent: recentCaptures(5).map((file) => ({ path: file, thumb: nativeImage.createFromPath(file).resize({ height: 96, quality: 'good' }).toDataURL() }))
})
ipcMain.on('tray-size', (e, h: number) => {
  if (!trayMenu || trayMenu.webContents.id !== e.sender.id || !Number.isFinite(h)) return
  TRAY_MENU.height = Math.min(800, Math.max(120, Math.ceil(h)))
  if (trayMenu.isVisible()) placeTrayMenu(trayMenu)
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

let trayAt = { x: 0, y: 0 }
function placeTrayMenu(m: BrowserWindow) {
  const c = trayAt
  const a = screen.getDisplayNearestPoint(c).workArea
  const x = Math.min(Math.max(c.x - TRAY_MENU.width + 8, a.x), a.x + a.width - TRAY_MENU.width)
  const want = c.y - TRAY_MENU.height >= a.y ? Math.min(c.y, a.y + a.height) - TRAY_MENU.height : Math.max(c.y, a.y)
  // opened from the hidden-icons flyout (high above the taskbar) it used to run down behind the taskbar
  const y = Math.max(a.y, Math.min(want, a.y + a.height - TRAY_MENU.height))
  m.setBounds({ x, y, ...TRAY_MENU })
}
function openTrayMenu() {
  const m = trayMenu && !trayMenu.isDestroyed() ? trayMenu : makeTrayMenu()
  trayAt = screen.getCursorScreenPoint()
  placeTrayMenu(m)
  const d = trayData()
  startData.set(m.webContents.id, d)
  m.webContents.send('tray-data', d) // hotkeys, widget or sign-in may have changed since it was built
  const show = () => (m.show(), m.focus())
  if (trayReady) show()
  else m.once('ready-to-show', show)
}

/** Opens an image file in the editor; the editor's Save as starts from that file's name. view: a picture opens in view mode
 *  (Explorer's Open with); a PDF or project always opens for editing. */
async function openInEditor(file: string, view = false, fresh = false) {
  if (/\.snapforge$/i.test(file)) {
    const project = readProject(file)
    if (!project) return notify(`SnapMark can't open ${basename(file)}: not a SnapForge project.`)
    return openEditor(project.image, file, project.ops)
  }
  if (/\.pdf$/i.test(file)) {
    const pdf = await renderPdf(file)
    if (!pdf) return notify(`SnapMark can't open ${basename(file)}. A password-protected PDF can't be opened.`)
    if (pdf.layout.pages.length < pdf.total) notify(`Opened pages 1–${pdf.layout.pages.length} of ${pdf.total} of ${basename(file)}.`)
    return openEditor(pdf.image, file, undefined, pdf.layout)
  }
  let image = /\.svg$/i.test(file) ? await renderSvg(file) : nativeImage.createFromPath(file)
  if (image.isEmpty() && !/\.svg$/i.test(file)) image = nativeImage.createFromBuffer((await decodeWithWindows(file)) ?? Buffer.alloc(0))
  if (image.isEmpty()) return notify(`SnapMark can't open ${basename(file)}.`)
  openEditor(image, file, undefined, undefined, view, fresh)
}
/** An SVG as a picture, drawn by Chromium in a hidden page. As an <img> its scripts don't run and it can't load anything
 *  from the disk or the internet. Small ones (icons) are drawn 1024 px large, so they stay sharp; empty when it can't be drawn. */
async function renderSvg(file: string) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  let timer: NodeJS.Timeout | undefined
  try {
    const src = `data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}`
    await win.loadURL('about:blank')
    const drawn = win.webContents.executeJavaScript(`new Promise((done, fail) => {
      const img = new Image()
      img.onerror = () => fail(new Error('Not an SVG'))
      img.onload = () => {
        const w = img.naturalWidth || 300, h = img.naturalHeight || 150
        const k = Math.min(Math.max(1, 1024 / Math.max(w, h)), Math.sqrt(40e6 / (w * h)), 16000 / Math.max(w, h))
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(w * k))
        c.height = Math.max(1, Math.round(h * k))
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        done(c.toDataURL('image/png'))
      }
      img.src = ${JSON.stringify(src)}
    })`) as Promise<string>
    const late = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error('Too slow')), 20000)))
    return nativeImage.createFromDataURL(await Promise.race([drawn, late]))
  } catch {
    return nativeImage.createEmpty()
  } finally {
    clearTimeout(timer)
    win.destroy()
  }
}
// A PDF as one picture of its pages under each other, drawn by Windows' own PDF renderer (Windows.Data.Pdf). It prints
// a line "y height widthPt heightPt" for each page it drew and "of N" for the page count.
const PDF_SCRIPT = String.raw`
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asOp = ($ext | ? { $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' })[0]
$asAction = ($ext | ? { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Await($op, $type) { $t = $asOp.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
function Done($action) { $asAction.Invoke($null, @($action)).Wait(-1) | Out-Null }
[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:SNAPMARK_IN)) ([Windows.Storage.StorageFile])
$doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
# as wide as $maxW and at most $maxH tall: narrower for many pages (down to $minW), then only the pages that fit
$maxW = 1600; $minW = 1000; $maxH = 20000; $gap = 24
$sizes = 0..($doc.PageCount - 1) | % { $doc.GetPage($_).Size }
$tall = 0; $sizes | % { $tall += $_.Height / $_.Width }
$w = [int][Math]::Max($minW, [Math]::Min($maxW, ($maxH - $gap * $sizes.Count) / $tall))
$pages = @(); $y = 0
foreach ($i in 0..($sizes.Count - 1)) {
  $h = [int][Math]::Round($w * $sizes[$i].Height / $sizes[$i].Width)
  if ($i -gt 0 -and $y + $h -gt $maxH) { break }
  $pages += ,@($i, $y, $h); $y += $h + $gap
}
$out = New-Object Drawing.Bitmap $w, ($y - $gap)
$g = [Drawing.Graphics]::FromImage($out); $g.Clear([Drawing.Color]::FromArgb(200, 204, 210))
foreach ($p in $pages) {
  $page = $doc.GetPage($p[0])
  $o = New-Object Windows.Data.Pdf.PdfPageRenderOptions; $o.DestinationWidth = $w; $o.DestinationHeight = $p[2]
  $s = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  Done ($page.RenderToStreamAsync($s, $o))
  $img = [Drawing.Image]::FromStream([IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s.GetInputStreamAt(0)))
  $g.DrawImage($img, 0, $p[1], $w, $p[2]); $img.Dispose(); $s.Dispose()
  '{0} {1} {2} {3}' -f $p[1], $p[2], ($sizes[$p[0]].Width * 0.75), ($sizes[$p[0]].Height * 0.75) # Size is in 1/96 inch
}
"of $($sizes.Count)"
$out.Save($env:SNAPMARK_OUT, [Drawing.Imaging.ImageFormat]::Png)
`
const pdfLayout = new Map<number, PdfLayout>() // an editor showing a PDF: where its pages are, for Save as PDF
function renderPdf(file: string): Promise<{ image: NativeImage; layout: PdfLayout; total: number } | null> {
  const out = join(app.getPath('temp'), `snapmark-pdf-${process.pid}-${Date.now()}.png`)
  const encoded = Buffer.from(PDF_SCRIPT, 'utf16le').toString('base64')
  return new Promise((done) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, SNAPMARK_IN: file, SNAPMARK_OUT: out }, windowsHide: true, timeout: 120000 }, (err, stdout) => {
        let result = null
        try {
          const image = err ? null : nativeImage.createFromPath(out)
          const { width, height } = image?.getSize() ?? { width: 0, height: 0 }
          const layout = image && !image.isEmpty() ? parseLayout(stdout, width, height) : null
          if (image && layout) result = { image, layout, total: Number(/of (\d+)/.exec(stdout)?.[1]) || layout.pages.length }
        } catch { /* nothing usable written */ }
        fs.rmSync(out, { force: true })
        done(result)
      })
  )
}
// Every picture type Windows can read (BMP, GIF, TIFF, ICO, WebP; HEIC and AVIF with their Store extensions) as PNG
// bytes, through the Windows Imaging Component; null when it can't. Only for what nativeImage can't read (PNG, JPEG).
const DECODE_SCRIPT = String.raw`
Add-Type -AssemblyName PresentationCore
$d = [Windows.Media.Imaging.BitmapDecoder]::Create([Uri]::new($env:SNAPMARK_IN), 'IgnoreColorProfile', 'OnLoad')
$e = New-Object Windows.Media.Imaging.PngBitmapEncoder
# an icon holds several sizes: take the largest (other types: the first frame of an animation or a multi-page TIFF)
$f = $d.Frames[0]; foreach ($x in $d.Frames) { if ($x.PixelWidth -gt $f.PixelWidth) { $f = $x } }
$e.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($f))
$s = [IO.File]::Create($env:SNAPMARK_OUT); $e.Save($s); $s.Dispose()
`
function decodeWithWindows(file: string): Promise<Buffer | null> {
  const out = join(app.getPath('temp'), `snapmark-open-${process.pid}-${Date.now()}.png`)
  const encoded = Buffer.from(DECODE_SCRIPT, 'utf16le').toString('base64')
  return new Promise((done) =>
    // the paths go in environment variables, so they are never parsed as script
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, SNAPMARK_IN: file, SNAPMARK_OUT: out }, windowsHide: true, timeout: 30000 }, (err) => {
        let png: Buffer | null = null
        try { if (!err) png = fs.readFileSync(out) } catch { /* nothing written */ }
        fs.rmSync(out, { force: true })
        done(png)
      })
  )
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
if ($env:SNAPFORGE_OCR_WORDS) {
  # one word per row: x y w h text; an empty row ends each line of text
  $result.Lines | % { $_.Words | % { $r = $_.BoundingRect; "{0} {1} {2} {3} {4}" -f [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height, $_.Text }; '' }
} else { $result.Lines | % { $_.Text } }
`

function grabText(dataUrl: string, words = false): Promise<string> {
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
      { env: { ...process.env, SNAPFORGE_OCR: file, SNAPFORGE_OCR_WORDS: words ? '1' : '' }, windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        fs.rmSync(file, { force: true })
        if (err) fail(new Error(stderr.trim().split('\n')[0] || err.message))
        else done(words ? stdout.replace(/\r/g, '') : stdout.replace(/\r/g, '').trim())
      }
    )
  })
}

/** Library images, newest first. */
const recentCaptures = (n: number) => newestFiles(LIBRARY, /\.(png|jpe?g)$/i, n)
/** Files of a folder whose names match, newest first (sub-folders and unreadable files skipped). */
function newestFiles(dir: string, types: RegExp, n: number) {
  let names: fs.Dirent[]
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return names
    .filter((d) => d.isFile() && types.test(d.name))
    .flatMap((d) => {
      try {
        return [{ file: join(dir, d.name), t: fs.statSync(join(dir, d.name)).mtimeMs }]
      } catch {
        return []
      }
    })
    .sort((a, b) => b.t - a.t)
    .slice(0, n)
    .map((x) => x.file)
}

/** Open SnapForge (tray menu and SnapForge shortcuts): the last capture, or a blank white canvas to paste into (Ctrl+V). */
function openForge() {
  const [last] = recentCaptures(1)
  if (last) openInEditor(last)
  else openBlank()
}
/** a blank white 800x600 picture (File > New) */
const openBlank = () => openEditor(nativeImage.createFromBitmap(Buffer.alloc(800 * 600 * 4, 255), { width: 800, height: 600 }), '')
/** Start menu and desktop shortcuts "SnapForge" (SnapMark.exe --forge), made once: one the user deletes stays deleted.
 *  The app makes them, not the installer, so quick updates (no installer) add them too; the uninstaller removes them. */
function makeForgeShortcuts() {
  const done = join(app.getPath('userData'), 'forge-shortcuts.txt')
  if (!app.isPackaged || TEST_PROFILE || fs.existsSync(done)) return
  try {
    const icon = join(app.getPath('userData'), 'snapforge.ico') // a shortcut can't use an icon inside app.asar
    fs.copyFileSync(FORGE_ICON, icon)
    const link = { target: process.execPath, args: '--forge', icon, iconIndex: 0, description: 'Edit pictures in SnapForge' }
    for (const dir of [join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'), app.getPath('desktop')])
      shell.writeShortcutLink(join(dir, 'SnapForge.lnk'), 'create', link)
    fs.writeFileSync(done, new Date().toISOString())
  } catch { /* no shortcut is no reason to stop SnapMark */ }
}
// Explorer's right-click › Open with › SnapForge for pictures and projects. Per user (HKCU), written at start so quick
// updates and moved installs get it too; the uninstaller removes it (build/installer.nsh).
const OPEN_WITH = 'HKCU\\Software\\Classes\\SnapMark.Edit'
const PICTURE_TYPES = ['.png', '.jpg', '.jpeg', '.jpe', '.jfif', '.bmp', '.dib', '.gif', '.tif', '.tiff', '.ico', '.webp', '.heic', '.heif', '.avif', '.svg']
const OPEN_WITH_TYPES = [...PICTURE_TYPES, '.pdf', '.snapforge']
function registerOpenWith() {
  if (!app.isPackaged || TEST_PROFILE) return
  const command = `"${process.execPath}" --view "%1"` // a picture opened from Explorer starts in view mode
  try {
    // up to date when it opens this SnapMark.exe and lists the same types (a later version may add some)
    const now = execFileSync('reg', ['query', OPEN_WITH, '/s'], { encoding: 'utf8', windowsHide: true })
    if (now.includes(command) && now.includes(OPEN_WITH_TYPES.join(' '))) return
  } catch { /* not there yet */ }
  try {
    const icon = join(app.getPath('userData'), 'snapforge.ico')
    fs.copyFileSync(FORGE_ICON, icon)
    const add = (key: string, value: string[]) => execFileSync('reg', ['add', key, ...value, '/f'], quiet)
    add(OPEN_WITH, ['/ve', '/d', 'SnapForge picture'])
    add(OPEN_WITH, ['/v', 'Types', '/d', OPEN_WITH_TYPES.join(' ')])
    add(`${OPEN_WITH}\\DefaultIcon`, ['/ve', '/d', icon])
    add(`${OPEN_WITH}\\Application`, ['/v', 'ApplicationName', '/d', 'SnapForge'])
    add(`${OPEN_WITH}\\Application`, ['/v', 'ApplicationIcon', '/d', icon])
    add(`${OPEN_WITH}\\shell\\open`, ['/v', 'FriendlyAppName', '/d', 'SnapForge'])
    add(`${OPEN_WITH}\\shell\\open\\command`, ['/ve', '/d', command])
    for (const ext of OPEN_WITH_TYPES) add(`HKCU\\Software\\Classes\\${ext}\\OpenWithProgids`, ['/v', 'SnapMark.Edit', '/t', 'REG_NONE'])
  } catch { /* no Open with entry is no reason to stop SnapMark */ }
}
function openLastCapture() {
  const [last] = recentCaptures(1)
  if (!last) return notify('No captures yet. Take one first, or open an image in SnapForge.')
  openInEditor(last)
}

async function openImageFile() {
  const r = await dialog.showOpenDialog({
    title: 'Open image in SnapForge',
    defaultPath: fs.existsSync(LIBRARY) ? LIBRARY : app.getPath('pictures'),
    properties: ['openFile'],
    filters: [{ name: 'Images, PDFs and SnapForge projects', extensions: [...PICTURE_TYPES.map((t) => t.slice(1)), 'pdf', 'snapforge'] }]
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
  if (action === 'edit' || action === 'quick' || action === 'full' || action === 'scroll') {
    close()
    // let the menu vanish before the screen is frozen for the capture
    setTimeout(() => (action === 'full' ? capture('edit', true) : action === 'scroll' ? capture('edit', false, true) : capture(action)), 150)
  } else if (action === 'delay') (close(), captureLater('edit', typeof value === 'number' && [3, 5, 10].includes(value) ? value : 5))
  else if (action === 'recent' && isCapture(value)) (close(), openInEditor(value))
  else if (action === 'pause') setHotkeysPaused(value === true)
  else if (action === 'widget') setWidgetVisible(value === true)
  else if (action === 'style' && isWidgetStyle(value)) {
    setWidgetStyle(value)
    setWidgetVisible(true)
  } else if (action === 'reset') (close(), placeWidget(true), setWidgetVisible(true))
  else if (action === 'library') (close(), fs.mkdirSync(LIBRARY, { recursive: true }), shell.openPath(LIBRARY))
  else if (action === 'editor-last') (close(), openLastCapture())
  else if (action === 'editor-open') (close(), openImageFile())
  else if (action === 'forge') (close(), openForge())
  else if (action === 'new') (close(), openBlank())
  else if (action === 'settings') (close(), openSettings())
  else if (action === 'login') {
    setStartAtLogin(value === true)
  } else if (action === 'quit') app.quit()
  else if (action === 'close') close()
})
// ---------- IPC from views ----------

ipcMain.handle('init', (e) => startData.get(e.sender.id))
/** Windows' accent colour (#rrggbb), darkened until white text on it reads (4.5:1), for every view's --accent. */
function accent() {
  let hex = '#0067c0'
  try {
    hex = `#${systemPreferences.getAccentColor().slice(0, 6)}`
  } catch { /* not available: the Windows 11 default blue */ }
  if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = '#0067c0'
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (let i = 0; i < 12 && 1.05 / (lum(hex) + 0.05) < 4.5; i++)
    hex = `#${[1, 3, 5].map((j) => Math.round(parseInt(hex.slice(j, j + 2), 16) * 0.85).toString(16).padStart(2, '0')).join('')}`
  return hex
}
ipcMain.on('accent', (e) => (e.returnValue = accent()))
ipcMain.handle('choose-library', async () => {
  const r = await dialog.showOpenDialog(settings!, { title: 'Save captures to', defaultPath: LIBRARY, properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled || !r.filePaths[0]) return null
  LIBRARY = config.library = r.filePaths[0]
  saveConfig()
  return { library: LIBRARY, libraryLabel: folderLabel(LIBRARY) }
})
// marks last copied in SnapForge (JSON, shared by its windows) and the picture that went to the clipboard with them:
// while that picture is still there, Ctrl+V pastes the marks and not the picture
let editorClip: Electron.NativeImage | null = null
let editorOps = '[]'
ipcMain.handle('copy', (_e, dataUrl: string, ops?: string) => {
  const image = nativeImage.createFromDataURL(dataUrl)
  editorClip = ops ? image : null
  if (ops) editorOps = String(ops)
  return copyPng(image.toPNG())
})
/** The clipboard's picture as a data URL (null when there is none, or it only stands for copied marks), and the copied marks. */
ipcMain.handle('clipboard-image', async () => {
  const none = { image: null, ops: editorOps }
  const item = (await clipboard.read())[0]
  const type = item?.types.find((t) => t.startsWith('image/'))
  if (!type) return none
  const image = nativeImage.createFromBuffer(Buffer.from(await ((await item.getType(type)) as Blob).arrayBuffer()))
  if (image.isEmpty()) return none
  const own = editorClip && image.getSize().width === editorClip.getSize().width && image.getSize().height === editorClip.getSize().height && image.toBitmap().equals(editorClip.toBitmap())
  return own ? none : { image: image.toDataURL(), ops: '[]' }
})
// a file dropped on an editor opens in a new editor window (the open dialog's file types)
ipcMain.handle('open-file', (_e, file: unknown) => {
  if (typeof file !== 'string' || !OPEN_WITH_TYPES.some((t) => file.toLowerCase().endsWith(t)) || !fs.existsSync(file)) throw new Error('Not an image')
  openInEditor(file)
})
ipcMain.handle('save-dialog', async (e, defaultPath: string) => {
  const win = BrowserWindow.fromWebContents(e.sender)!
  const pdf = { name: 'PDF', extensions: ['pdf'] }
  const filters = [{ name: 'PNG', extensions: ['png'] }, { name: 'JPEG', extensions: ['jpg', 'jpeg'] }, { name: 'WebP', extensions: ['webp'] }, pdf, { name: 'SnapForge project (keeps annotations editable)', extensions: ['snapforge'] }]
  // the first type is the dialog's default: PDF for a PDF
  const r = await dialog.showSaveDialog(win, { defaultPath, filters: /\.pdf$/i.test(String(defaultPath)) ? [pdf, ...filters.filter((f) => f !== pdf)] : filters })
  if (r.canceled || !r.filePath) return null
  allowedSavePath.set(e.sender.id, r.filePath)
  return r.filePath
})
ipcMain.handle('write-project', (e, path: string, json: string) => {
  if (allowedSavePath.get(e.sender.id) !== path || !/\.snapforge$/i.test(path)) throw new Error('Path was not chosen in the save dialog')
  JSON.parse(json) // only well-formed JSON reaches the disk
  fs.writeFileSync(path, json)
  editorFile.set(e.sender.id, path) // Ctrl+S now saves here
})
// a confirm dialog with real verbs: true when the user picked `ok`
ipcMain.handle('ask', async (e, o: { message: string; detail: string; ok: string }) => {
  const win = BrowserWindow.fromWebContents(e.sender)!
  const r = await dialog.showMessageBox(win, { type: 'question', message: String(o.message), detail: String(o.detail), buttons: [String(o.ok), 'Cancel'], defaultId: 0, cancelId: 1, noLink: true })
  return r.response === 0
})
ipcMain.handle('ocr', (_e, dataUrl: string, words?: boolean) => grabText(dataUrl, words === true))
// Remove background: the ISNet model (Apache-2.0, from rembg's releases) and onnxruntime-web's wasm, downloaded once into
// userData/models and checked against these pinned hashes, so the hosts can't swap them. After that it works offline.
const AI_FILES = {
  wasm: { name: 'ort-1.31.1-asyncify.wasm', url: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm', size: 28747738, sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec' },
  model: { name: 'isnet-general-use.onnx', url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx', size: 178648008, sha256: '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a' },
}
let aiFetching: Promise<void> | null = null
/** The model files' bytes; null when they aren't downloaded yet and `fetch` is false (the editor asks first). */
ipcMain.handle('ai-files', async (e, fetch?: boolean) => {
  const dir = join(app.getPath('userData'), 'models'), path = (f: { name: string }) => join(dir, f.name)
  const files = Object.values(AI_FILES)
  const have = () => files.every((f) => fs.existsSync(path(f)) && fs.statSync(path(f)).size === f.size)
  if (!have()) {
    if (fetch !== true) return null
    aiFetching ??= (async () => {
      fs.mkdirSync(dir, { recursive: true })
      const total = files.reduce((n, f) => n + f.size, 0)
      let before = 0
      for (const f of files) {
        if (fs.existsSync(path(f)) && fs.statSync(path(f)).size === f.size) { before += f.size; continue }
        const part = path(f) + '.part'
        try {
          await download(f, part, (pct) => e.sender.isDestroyed() || e.sender.send('ai-progress', Math.floor(((before + (pct / 100) * f.size) * 100) / total)))
        } catch (err) { fs.rmSync(part, { force: true }); throw err }
        fs.renameSync(part, path(f))
        before += f.size
      }
    })().finally(() => (aiFetching = null))
    await aiFetching
  }
  return { wasm: fs.readFileSync(path(AI_FILES.wasm)), model: fs.readFileSync(path(AI_FILES.model)) }
})
ipcMain.handle('write-image', (e, path: string, dataUrl: string) => {
  if (allowedSavePath.get(e.sender.id) !== path) throw new Error('Path was not chosen in the save dialog')
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl)
  if (!m) throw new Error('Not an image')
  if (/\.pdf$/i.test(path)) {
    // each page a JPEG: the opened PDF's pages while the picture keeps its size, else the whole picture as one page
    const image = nativeImage.createFromBuffer(Buffer.from(m[2], 'base64'))
    const { width, height } = image.getSize()
    const pages = pagesFor(pdfLayout.get(e.sender.id), width, height).map((p) => {
      const page = image.crop({ x: 0, y: p.y, width, height: p.h })
      return { jpeg: page.toJPEG(90), w: width, h: p.h, ptW: p.ptW, ptH: p.ptH }
    })
    fs.writeFileSync(path, jpegPdf(pages))
  } else fs.writeFileSync(path, Buffer.from(m[2], 'base64'))
  editorFile.set(e.sender.id, path)
})
// SnapForge's recent strip: the newest captures, or every PNG/JPG picture of the folder its picture came from, in name
// order as File Explorer lists them (DSC_9 before DSC_10). Only the list: the renderer asks for each thumbnail
// ('strip-thumb') after its picture is showing.
const STRIP_TYPES = /\.(png|jpe?g)$/i
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
ipcMain.handle('recent', (e) => {
  const dir = stripDir.get(e.sender.id)
  const files = dir ? newestFiles(dir, STRIP_TYPES, Infinity).sort((a, b) => byName(basename(a), basename(b))) : recentCaptures(15)
  return { folder: dir ? folderLabel(dir) : '', files: files.map((path) => ({ path, t: fs.statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0 })) }
})
// Windows' own thumbnail (its cache, off the main thread); a full decode only when Windows has none
ipcMain.handle('strip-thumb', async (e, file: unknown) => {
  if (!inStrip(e.sender.id, file)) throw new Error('Not in the recent strip')
  const shellThumb = await nativeImage.createThumbnailFromPath(file, { width: 160, height: 160 }).catch(() => null)
  return (shellThumb && !shellThumb.isEmpty() ? shellThumb : nativeImage.createFromPath(file).resize({ height: 72, quality: 'good' })).toDataURL()
})
/** A PNG/JPG as a data URL of its own bytes: re-encoding a camera photo as PNG took seconds (2.4 s for 12 MP). */
const fileUrl = (file: string) => `data:image/${/\.png$/i.test(file) ? 'png' : 'jpeg'};base64,${fs.readFileSync(file).toString('base64')}`
// only files from the captures folder (the renderer is not trusted with arbitrary paths)
const isCapture = (file: unknown): file is string => typeof file === 'string' && dirname(resolve(file)) === resolve(LIBRARY) && /\.(png|jpe?g)$/i.test(file)
// a capture, or a PNG/JPG in the folder this window's strip lists
const inStrip = (id: number, file: unknown): file is string => {
  const dir = stripDir.get(id)
  return isCapture(file) || (!!dir && typeof file === 'string' && STRIP_TYPES.test(file) && dirname(resolve(file)).toLowerCase() === dir.toLowerCase())
}
// recent strip right-click menu
ipcMain.handle('capture-action', async (e, file: unknown, action: unknown) => {
  if (!inStrip(e.sender.id, file) || !fs.existsSync(file)) throw new Error('Not in the recent strip')
  if (action === 'folder') shell.showItemInFolder(file)
  else if (action === 'copy') return copyPng(nativeImage.createFromPath(file).toPNG())
  else if (action === 'window') openInEditor(file, false, true)
  else if (action === 'delete') {
    await shell.trashItem(file) // Recycle Bin, so it can be restored
    fs.rmSync(editsFile(file), { force: true })
    // a window still showing it keeps the picture but forgets the file, so its next save can't bring the file back
    for (const w of BrowserWindow.getAllWindows()) {
      const id = w.webContents.id
      if (editorFile.get(id)?.toLowerCase() !== file.toLowerCase()) continue
      editorFile.set(id, '')
      w.webContents.send('capture-gone')
    }
  }
})
ipcMain.handle('open-recent', (e, file: string) => {
  if (!inStrip(e.sender.id, file)) throw new Error('Not in the recent strip')
  if (showOpen(file, e.sender.id)) return null // open in another window: two windows never save over each other
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) throw new Error('Unreadable image')
  const edits = isCapture(file) ? readEdits(file) : null
  const data = { dataUrl: edits?.image ?? fileUrl(file), path: file, ops: edits?.ops, auto: isCapture(file) }
  startData.set(e.sender.id, data)
  editorFile.set(e.sender.id, file)
  allowedSavePath.delete(e.sender.id)
  pdfLayout.delete(e.sender.id)
  return data
})
// Settings apply at once (no Save button). Hotkeys come back with an error instead of being applied when they clash or are unsafe.
ipcMain.handle('settings-set', (_e, key: string, value: unknown): string => {
  if ((HOTKEYS as string[]).includes(key)) {
    const k = value as Hotkey
    if (!Array.isArray(k) || k.length !== 2 || !k.every(Number.isInteger)) return 'Not a key'
    const problem = hotkeyProblem(k)
    if (problem) return problem
    const clash = HOTKEYS.find((o) => o !== key && (k[0] || k[1]) && config[o].join() === k.join())
    if (clash) return `Already used by ${HOTKEY_LABEL[clash]}`
    config[key as HotkeyName] = [k[0], k[1]]
    saveConfig()
    sendKeys()
    widget?.webContents.send('widget-keys', Object.fromEntries(widgetKeys()))
  } else if (key === 'capture') {
    config.capture = parseConfig(JSON.stringify({ capture: { ...config.capture, ...(value as Partial<Capture>) } })).capture
    saveConfig()
  } else if (key === 'widgetStyle' && isWidgetStyle(value)) setWidgetStyle(value)
  else if (key === 'login') setStartAtLogin(value === true)
  else if (key === 'defaults') {
    const d = parseConfig(null)
    config = { ...config, edit: d.edit, quick: d.quick, full: d.full, capture: d.capture }
    saveConfig()
    sendKeys()
    widget?.webContents.send('widget-keys', Object.fromEntries(widgetKeys()))
    setWidgetStyle(d.widget.style)
  }
  return ''
})
ipcMain.handle('settings-data', () => settingsData())
const widgetKeys = () => HOTKEYS.map((k) => [k, shortKey(config[k])] as [string, string])
const HOTKEY_LABEL: Record<HotkeyName, string> = { edit: 'Capture & edit', quick: 'Capture & copy', full: 'Full screen' }
// help buttons: only the fixed GitHub pages
ipcMain.on('open-link', (_e, which: string, page?: string) => {
  const url = LINKS[which]?.(typeof page === 'string' ? page : undefined)
  if (url) shell.openExternal(url)
})
// Updates: latest GitHub release vs this build; "Update now" downloads its setup, checks the SHA-256 GitHub lists and runs it silently.
type Asset = { url: string; size: number; sha256: string }
type Release = { latest: string; newer: boolean; setup?: Asset; app?: Asset; manifest?: Asset }
let release: Release | undefined // kept here so the renderer never chooses what gets downloaded and run
async function checkRelease(): Promise<Release | { error: string }> {
  try {
    const r = await net.fetch('https://api.github.com/repos/mneyshtadt-stack/SnapMark/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'SnapMark' }
    })
    if (!r.ok) return { error: `GitHub answered ${r.status}` }
    const j = (await r.json()) as { tag_name?: string; assets?: { name: string; browser_download_url: string; size: number; digest?: string }[] }
    const latest = String(j.tag_name ?? '').replace(/^v/, '')
    // trust boundary: only our own release assets, each with the hash GitHub published for it. (SnapMark-code-*: 2.13.1
    // looked for SnapMark-app/-update-* but its swap never ran, so it must not find them and takes the full setup instead.)
    const asset = (re: RegExp): Asset | undefined => {
      const a = j.assets?.find((x) => re.test(x.name))
      const sha256 = a?.digest?.replace(/^sha256:/, '')
      return a?.browser_download_url.startsWith(`${RELEASES}/download/`) && sha256 && a.size ? { url: a.browser_download_url, size: a.size, sha256 } : undefined
    }
    release = { latest, newer: isNewer(latest, app.getVersion()), setup: asset(/^SnapMark-Setup-.*\.exe$/), app: asset(/^SnapMark-code-.*\.asar$/), manifest: asset(/^SnapMark-code-.*\.json$/) }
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
/** Downloads a release asset to file, checking its size and SHA-256. */
async function download(a: Asset, file: string, progress: (pct: number) => void) {
  const r = await net.fetch(a.url)
  if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`)
  const hash = createHash('sha256')
  const out = fs.createWriteStream(file)
  const failed = new Promise<never>((_, rej) => out.once('error', rej)) // a full disk: 'drain' and 'finish' never come
  failed.catch(() => {})
  await Promise.race([failed, new Promise<void>((res) => out.once('open', () => res()))]) // a resources folder we can't write to fails here, before anything is downloaded
  const reader = r.body.getReader()
  let got = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value)
      if (!out.write(value)) await Promise.race([failed, new Promise((res) => out.once('drain', res))])
      got += value.length
      progress(Math.floor((got * 100) / a.size))
    }
  } finally {
    reader.cancel().catch(() => {}) // stops the rest of a failed download; nothing left to stop after a whole one
    await Promise.race([failed, new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())))])
  }
  if (got !== a.size || hash.digest('hex') !== a.sha256) throw new Error('The download is damaged; try again')
}
const NEW_ASAR = () => join(process.resourcesPath, 'app.asar.update')
/** The small update: only SnapMark's own code (about 1 MB), when this install has the same Electron and helper files
 *  as the release (its SnapMark-code-*.json says which). False = use the full setup. */
async function smallUpdate(u: Release, progress: (pct: number) => void): Promise<boolean> {
  if (!app.isPackaged || !u.app || !u.manifest) return false
  const r = await net.fetch(u.manifest.url).catch(() => undefined)
  const text = r?.ok ? Buffer.from(await r.arrayBuffer()) : undefined
  if (!text || createHash('sha256').update(text).digest('hex') !== u.manifest.sha256) return false
  const m = JSON.parse(text.toString('utf8')) as { version?: string; electron?: string; files?: Record<string, string> }
  const same = (f: string, sha: string) => {
    try { return createHash('sha256').update(fs.readFileSync(join(process.resourcesPath, f))).digest('hex') === sha } catch { return false }
  }
  if (m.version !== u.latest || m.electron !== process.versions.electron || !Object.entries(m.files ?? {}).every(([f, sha]) => same(f, sha))) return false
  try {
    await download(u.app, NEW_ASAR(), progress)
  } catch (e) {
    fs.rmSync(NEW_ASAR(), { force: true })
    const code = (e as NodeJS.ErrnoException).code
    if (code === 'EPERM' || code === 'EACCES') return false // per-machine install: the setup asks for admin rights
    throw e
  }
  // app.asar is in use until SnapMark exits: a hidden PowerShell waits for that, swaps the file, fixes the version
  // Windows shows in Installed apps (only our own uninstall entry) and starts SnapMark again
  const script = [
    'Wait-Process -Id $env:SM_PID -ErrorAction SilentlyContinue',
    // its GPU and window processes outlive it by seconds; a new SnapMark started beside them drew blank windows
    'for ($i = 0; $i -lt 60 -and (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:SM_EXE }); $i++) { Start-Sleep -Milliseconds 250 }',
    '$ok = $false',
    'for ($i = 0; $i -lt 60 -and -not $ok; $i++) { try { Move-Item -LiteralPath $env:SM_NEW -Destination $env:SM_ASAR -Force -ErrorAction Stop; $ok = $true } catch { Start-Sleep -Milliseconds 250 } }',
    'if ($ok) { Get-ChildItem HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.DisplayName -like "SnapMark*" -and "$($p.UninstallString)".Contains($env:SM_DIR)) { Set-ItemProperty $_.PSPath DisplayVersion $env:SM_VER; Set-ItemProperty $_.PSPath DisplayName "SnapMark $env:SM_VER" } } }',
    // through Explorer: started like a double-click, with Explorer's environment instead of the old SnapMark's
    'Start-Process -FilePath explorer.exe -ArgumentList (\'"\' + $env:SM_EXE + \'"\')'
  ].join('\n')
  // via cmd's start: PowerShell spawned detached has no console and exits at once, and a non-detached child dies with
  // SnapMark (Node's job object); start gives it its own console, hidden by -WindowStyle
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  spawn('cmd.exe', ['/d', '/c', `start "" /min powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ${encoded}`], {
    detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
    env: { ...process.env, SM_PID: String(process.pid), SM_NEW: NEW_ASAR(), SM_ASAR: join(process.resourcesPath, 'app.asar'), SM_DIR: dirname(process.execPath), SM_VER: u.latest, SM_EXE: process.execPath }
  }).unref()
  return true
}
async function installUpdate(progress: (pct: number) => void): Promise<string | undefined> {
  // ask GitHub again: an older check may name a version that has since been replaced (2.11.1 got installed over 2.11.2)
  const fresh = await checkRelease()
  const u = 'error' in fresh ? release : fresh
  if (!u?.newer) return 'No newer version'
  if (!u.setup) return (shell.openExternal(`${RELEASES}/latest`), 'Opened the download page')
  if (updating) return 'Already updating'
  if (!(await settleEditors(u.latest))) return 'Update postponed – save your SnapForge work first'
  updating = true
  const file = join(app.getPath('temp'), `SnapMark-Setup-${u.latest.replace(/[^\w.-]/g, '')}.exe`)
  try {
    if (await smallUpdate(u, progress)) return (setTimeout(() => app.quit(), 500), undefined)
    await download(u.setup, file, progress)
    // start (ShellExecute) so a per-machine install can ask for admin rights. We reopen SnapMark ourselves once the setup
    // exits: the installer's own --force-run relaunch (via Explorer) could hang and leave SnapMark closed after an update.
    spawn('cmd.exe', ['/d', '/c', `start "" /wait "${file}" /S & start "" "${process.execPath}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
    setTimeout(() => app.quit(), 500)
    return undefined
  } catch (e) {
    updating = false
    fs.rmSync(file, { force: true })
    return (e as Error).message
  }
}
/** Before SnapMark quits for an update: captures save themselves; other unsaved SnapForge windows ask first. False = don't update now. */
async function settleEditors(version: string) {
  const waitClean = (w: BrowserWindow, ms: number) =>
    new Promise<void>((done) => {
      const t0 = Date.now()
      const check = () => (w.isDestroyed() || !dirty.get(w.webContents.id) || Date.now() - t0 > ms ? done() : setTimeout(check, 200))
      check()
    })
  const open = editors().filter((w) => dirty.get(w.webContents.id))
  for (const w of open.filter((w) => autoSaving.has(w.webContents.id))) (w.webContents.send('save-now'), await waitClean(w, 5000))
  const manual = open.filter((w) => !w.isDestroyed() && !autoSaving.has(w.webContents.id) && dirty.get(w.webContents.id))
  if (!manual.length) return true
  const { response } = await dialog.showMessageBox({
    type: 'warning', title: 'SnapMark', message: `Update to ${version}?`,
    detail: `${manual.length} SnapForge window${manual.length > 1 ? 's have' : ' has'} unsaved changes. SnapMark restarts to update.`,
    buttons: ['Save all and update', 'Update later'], defaultId: 0, cancelId: 1, noLink: true
  })
  if (response !== 0) return false
  for (const w of manual) (w.show(), w.webContents.send('save-and-close'), await waitClean(w, 120000))
  return manual.every((w) => w.isDestroyed() || !dirty.get(w.webContents.id))
}
ipcMain.handle('install-update', (e) => installUpdate((pct) => e.sender.isDestroyed() || e.sender.send('update-progress', pct)))
/** At start, before any Update now: an earlier update's setup has done its job, and a small update that never got
 *  swapped in is stale. (Later, it could delete a download in progress: the setup then never runs.) */
// Windows' Installed apps list shows the version the last full installer wrote; a quick update (app.asar only) leaves
// it behind (2.13.2 shown while 2.15.1 ran). The key is electron-builder's per-user entry, a UUID made from the appId.
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\a609cb7c-52d5-5948-88f5-c7fd05157e67'
function syncInstalledVersion() {
  const v = app.getVersion()
  try {
    const now = execFileSync('reg', ['query', UNINSTALL_KEY, '/v', 'DisplayVersion'], { encoding: 'utf8', windowsHide: true })
    if (now.trim().split(/\s+/).at(-1) === v) return
    execFileSync('reg', ['add', UNINSTALL_KEY, '/v', 'DisplayVersion', '/d', v, '/f'], quiet)
    execFileSync('reg', ['add', UNINSTALL_KEY, '/v', 'DisplayName', '/d', `SnapMark ${v}`, '/f'], quiet)
  } catch {
    // no entry (a portable or dev copy): nothing to correct
  }
}
function cleanUpdateFiles() {
  for (const f of fs.readdirSync(app.getPath('temp'))) if (/^SnapMark-Setup-.*\.exe$/.test(f)) try { fs.rmSync(join(app.getPath('temp'), f)) } catch { /* still in use: next start */ }
  fs.rmSync(NEW_ASAR(), { force: true })
}
// a quiet check soon after start: a Windows notification offers the update, a click installs it
function offerUpdate() {
  checkRelease().then((r) => {
    if ('error' in r || !r.newer) return
    // the click opens Settings (Update now is there), it doesn't restart SnapMark on its own
    notify(`Version ${r.latest} is available. Click to see what's new and update.`, 'SnapMark update', openSettings)
  })
}

// Pause hotkeys (tray): PrtSc goes back to Windows until it is switched off again
let hotkeysPaused = false
function setHotkeysPaused(on: boolean) {
  hotkeysPaused = on
  if (!settingsKeys) tell(on ? 'pause' : 'resume')
  tray?.setToolTip(on ? 'SnapMark – hotkeys paused' : 'SnapMark')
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
  // SnapMark.exe --edit <image> opens the image in SnapForge (also when SnapMark is already running); --view <image>
  // opens a picture in view mode (Explorer's Open with). Chromium moves its own switches between the switch and the
  // file name, so look for the first real file after it.
  const editArg = (argv: string[], cwd = process.cwd()) => {
    const i = argv.findIndex((a) => a === '--edit' || a === '--view')
    return i < 0 ? undefined : argv.slice(i + 1).map((a) => resolve(cwd, a)).find((a) => !basename(a).startsWith('-') && fs.statSync(a, { throwIfNoEntry: false })?.isFile())
  }
  app.on('second-instance', (_e, argv, cwd) => {
    const file = editArg(argv, cwd)
    if (file) openInEditor(file, argv.includes('--view'))
    else if (argv.includes('--forge')) openForge() // the SnapForge shortcuts
    else setWidgetVisible(true)
  })
  app.on('window-all-closed', () => {}) // keep running in the tray
  // a SnapForge window with unsaved edits can still cancel the quit (it saves first, or the user picks Cancel),
  // so the hotkeys stop only once the quit really happens; a window that closes after saving quits again
  app.on('before-quit', () => (quitRequested = true))
  app.on('will-quit', () => {
    quitting = true
    helper?.stdin?.end()
  })
  app.whenReady().then(() => {
    // no app menu: its hidden Edit accelerators (Ctrl+Z/C/V/A) took the keys before SnapForge saw them; text fields still get them natively
    Menu.setApplicationMenu(null)
    nativeTheme.themeSource = 'system' // views follow Windows' light or dark mode
    tray = new Tray(resource('icon.ico'))
    tray.setToolTip('SnapMark')
    tray.on('click', () => capture('edit'))
    tray.on('right-click', openTrayMenu)
    createWidget()
    // a test copy with SNAPMARK_NO_HOTKEYS=1 leaves PrintScreen to the installed SnapMark (the helper restarts when killed)
    if (!process.env.SNAPMARK_NO_HOTKEYS) startHelper()
    // monitor unplugged, resolution or scaling changed: pull the widget back on screen
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const)
      screen.on(ev as 'display-added', () => setTimeout(() => (placeWidget(), resetOverlays()), 500))
    // other apps can claim topmost too (e.g. after a full-screen window); keep the widget above them
    setInterval(() => !capturing && widget && !widget.isDestroyed() && widget.isVisible() && widget.moveTop(), 2000)
    setTimeout(prepareOverlays, 1500)
    setTimeout(() => trayMenu || makeTrayMenu(), 2000)
    setTimeout(prepareEditor, 3000) // SnapForge opens at once after the first capture too
    setTimeout(prepareSettings, 4000)
    if (app.isPackaged) (cleanUpdateFiles(), setTimeout(offerUpdate, 10000), TEST_PROFILE || setTimeout(syncInstalledVersion, 6000))
    const file = editArg(process.argv)
    if (file) openInEditor(file, process.argv.includes('--view'))
    else if (process.argv.includes('--forge')) openForge()
    makeForgeShortcuts()
    registerOpenWith()
    setTimeout(moveLoginToTask, 5000)
    setTimeout(cleanEdits, 8000)
  })
}

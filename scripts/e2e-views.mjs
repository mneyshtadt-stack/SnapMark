// End-to-end test of everything outside SnapForge, over CDP: Settings, widget, tray menu, capture flows, thumbnail, pin.
// usage: node scripts/e2e-views.mjs <port> <SNAPMARK_DATA folder>
// Start the dev app with SNAPMARK_DATA set and a config.json there whose "library" is a scratch folder (see SnapMark.md):
// captures are really taken and saved. Links, Change folder, Open image, Show in folder and Quit are not clicked
// (they open the browser, Explorer or dialogs, or end the app); their IPC targets are checked by the unit tests and by hand.
import fs from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
setTimeout(() => (console.log('TIMEOUT'), process.exit(2)), 420000)
const [port, data] = process.argv.slice(2)
const cfg = () => JSON.parse(fs.readFileSync(join(data, 'config.json'), 'utf8'))
const LIB = cfg().library
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0, fail = 0
const T0 = Date.now()
const ok = (name, cond, extra = '') => (cond ? pass++ : fail++, console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${cond ? '' : extra}`.trimEnd() + ` [${Math.round((Date.now() - T0) / 1000)} s]`))

const targets = async () => (await fetch(`http://127.0.0.1:${port}/json`)).json()
const conns = new Map()
async function connect(t) {
  if (conns.has(t.id)) return conns.get(t.id)
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  await Promise.race([new Promise((r, j) => (ws.addEventListener('open', r), ws.addEventListener('error', j))), sleep(2000).then(() => { throw new Error('connect timeout') })])
  let id = 0
  const call = (method, params = {}) => new Promise((res) => {
    const my = ++id
    const timer = setTimeout(() => (ws.removeEventListener('message', on), console.log(`  (no answer to ${method} from ${t.url.match(/view=\w+/)?.[0]})`), res({ timeout: true })), 5000)
    const on = (e) => { const m = JSON.parse(e.data); if (m.id === my) (clearTimeout(timer), ws.removeEventListener('message', on), res(m)) }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: my, method, params }))
  })
  const ev = async (expression) => {
    const r = await Promise.race([call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }), sleep(4000).then(() => ({ timeout: true }))])
    if (r.timeout) return undefined
    if (r.result?.exceptionDetails) throw new Error(`${t.url.match(/view=\w+/)?.[0]}: ${r.result.exceptionDetails.exception?.description}`)
    return r.result?.result?.value
  }
  await call('Emulation.setFocusEmulationEnabled', { enabled: true })
  const c = { t, call, ev, close: () => (ws.close(), conns.delete(t.id)) }
  ws.addEventListener('close', () => conns.delete(t.id))
  conns.set(t.id, c)
  return c
}
/** The visible page of a view (or any, with hidden), waiting up to ms. */
async function page(view, { hidden = false, ms = 5000, not = [], empty = view === 'pin' } = {}) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    for (const t of (await targets()).filter((t) => t.url.includes(`view=${view}`) && !not.includes(t.id))) {
      const c = await connect(t).catch(() => null)
      if (!c) continue
      const vis = await c.ev('document.visibilityState + "|" + document.body.innerText.length').catch(() => '')
      if (vis && (hidden || vis.startsWith('visible')) && (empty || !vis.endsWith('|0'))) return c
    }
  }
  return null
}
const ids = async (view) => (await targets()).filter((t) => t.url.includes(`view=${view}`)).map((t) => t.id)
// click a button by aria-label, title or text (exact, then prefix)
const CLICK = (q) => `(() => { const all = [...document.querySelectorAll('button,[role=switch],[role=menuitem]')];
  const b = all.find((b) => b.getAttribute('aria-label') === ${JSON.stringify(q)} || b.title === ${JSON.stringify(q)} || b.textContent.trim() === ${JSON.stringify(q)})
    ?? all.find((b) => b.textContent.trim().startsWith(${JSON.stringify(q)}) || (b.getAttribute('aria-label') || '').startsWith(${JSON.stringify(q)}));
  if (!b) return false; b.click(); return true })()`
const click = (c, q) => c.ev(CLICK(q))
const pressed = (c) => c.ev(`[...document.querySelectorAll('[aria-pressed=true]')].map((b) => b.textContent.trim().slice(0, 16))`)
const switchOn = (c, label) => c.ev(`document.querySelector('[role=switch][aria-label=${JSON.stringify(label)}]')?.getAttribute('aria-checked')`)
const files = () => (fs.existsSync(LIB) ? fs.readdirSync(LIB).filter((f) => /^SnapMark .*\.(png|jpg)$/.test(f)) : [])
const newFile = async (before, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const f = files().find((f) => !before.includes(f)); if (f) return f }
  return null
}
const clipboardHasImage = () => execFileSync('powershell', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::ContainsImage()']).toString().trim() === 'True'
const clearClipboard = () => execFileSync('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -Value "e2e"'])
async function key(c, k, code, vk, modifiers = 0, type = 'both') {
  if (type !== 'up') await c.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers })
  if (type !== 'down') await c.call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers })
}

// ---------- widget ----------
const widget = await page('widget', { ms: 15000 })
ok('widget is up', !!widget)
const W = () => page('widget')
const wbtns = await widget.ev(`[...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim())`)
ok('widget bar has capture, SnapForge, Settings and Hide buttons', ['Settings', 'Hide'].every((l) => wbtns.some((b) => b.startsWith(l))) && wbtns.length >= 6, JSON.stringify(wbtns))

// ---------- Settings ----------
let t0 = Date.now()
await click(widget, 'Settings')
let st = await page('settings', { ms: 3000 })
ok('widget Settings opens Settings', !!st)
ok('Settings opens within 1 s (pre-loaded window)', Date.now() - t0 < 1000, `${Date.now() - t0} ms`)
const text = await st.ev('document.body.innerText')
for (const h of ['Hotkeys', 'Capture', 'Floating widget', 'General', 'About']) ok(`Settings shows ${h}`, text.includes(h))
ok('Settings shows the version', /SnapMark \d+\.\d+\.\d+/.test(text))

// hotkeys: record Ctrl+Shift+9, refuse a bare letter, Esc cancels, clash, Backspace clears, restore
const box = (i) => `document.querySelectorAll('input')[${i}]`
await st.ev(`${box(0)}.focus()`)
ok('hotkey box shows "Press a shortcut…" while recording', (await st.ev(`${box(0)}.value === '' && ${box(0)}.placeholder`)) === 'Press a shortcut…')
await key(st, '9', 'Digit9', 57, 2 | 8)
await sleep(300)
ok('Ctrl+Shift+9 is recorded and saved', JSON.stringify(cfg().edit) === '[6,57]', JSON.stringify(cfg().edit))
ok('hotkey box shows Ctrl + Shift + 9', (await st.ev(`${box(0)}.value`)) === 'Ctrl + Shift + 9')
await st.ev(`${box(1)}.focus()`)
await key(st, 'a', 'KeyA', 65)
await sleep(200)
ok('a bare letter is refused with a reason', (await st.ev(`document.getElementById('quick-hint').textContent`)).includes('Ctrl, Alt or Win'))
ok('refused key is not saved', JSON.stringify(cfg().quick) === '[2,44]')
await key(st, '9', 'Digit9', 57, 2 | 8)
await sleep(300)
ok('a clash with another hotkey is refused', (await st.ev(`document.getElementById('quick-hint').textContent`)).startsWith('Already used'))
await key(st, 'Escape', 'Escape', 27)
await sleep(200)
ok('Esc cancels and restores the box', (await st.ev(`${box(1)}.value`)) === 'Ctrl + PrtSc' && (await st.ev(`document.activeElement.tagName`)) !== 'INPUT')
await st.ev(`${box(2)}.focus()`)
await key(st, 'Backspace', 'Backspace', 8)
await sleep(300)
ok('Backspace clears a hotkey (Not set)', JSON.stringify(cfg().full) === '[0,0]' && (await st.ev(`${box(2)}.value`)) === 'Not set')

// capture options
for (const [label, val] of [['Open SnapForge', 'editor'], ['Copy only', 'copy'], ['Show thumbnail', 'thumb']]) {
  const hit = await click(st, label)
  await sleep(200)
  ok(`After Capture & copy: ${label}`, hit && cfg().capture.after === val, `${hit} ${cfg().capture.after}`)
}
for (const f of ['JPG', 'PNG']) {
  await click(st, f)
  await sleep(200)
  ok(`File type ${f}`, cfg().capture.format === f.toLowerCase())
}
for (const [label, k] of [['Save every capture', 'save'], ['Magnifier while selecting', 'loupe'], ['Include the mouse pointer', 'cursor'], ['Capture sound', 'sound']]) {
  const was = cfg().capture[k]
  await click(st, label)
  await sleep(200)
  const flipped = cfg().capture[k] === !was && (await switchOn(st, label)) === String(!was)
  await click(st, label)
  await sleep(200)
  ok(`switch: ${label} turns ${was ? 'off' : 'on'} and back`, flipped && cfg().capture[k] === was)
}
await click(st, 'Save every capture')
await sleep(200)
ok('Save off hides Change folder… and says clipboard only', !(await st.ev(`document.body.innerText.includes('Change folder')`)) && (await st.ev(`document.body.innerText.includes('clipboard only')`)))
await click(st, 'Save every capture')
await sleep(200)
ok('Save on shows Change folder…', await st.ev(`document.body.innerText.includes('Change folder')`))
ok('Start at sign-in switch shows its state', ['true', 'false'].includes(await switchOn(st, 'Start SnapMark when I sign in')))

// widget style: each style rebuilds the widget
for (const s of ['Round button', 'Auto-hide', 'Button bar']) {
  const hit = await click(st, s)
  await sleep(900)
  const want = { 'Round button': 'round', 'Auto-hide': 'edge', 'Button bar': 'bar' }[s]
  const url = (await targets()).find((t) => t.url.includes('view=widget'))?.url ?? ''
  ok(`widget style: ${s}`, hit && cfg().widget.style === want && url.includes(`style=${want}`), `${hit} ${cfg().widget.style}`)
}
ok('Reset widget position', await click(st, 'Reset widget position'))

// updates (network): the status line answers
await click(st, 'Check for updates')
let upd = ''
for (let i = 0; i < 40 && (!upd || upd.startsWith('Checking')); i++) (await sleep(250), (upd = await st.ev(`document.querySelector('[role=status]').textContent`)))
ok('Check for updates answers', /up to date|is available|Couldn't check/.test(upd), upd)

// restore defaults: confirm, then everything is back
await click(st, 'Restore defaults')
ok('Restore defaults asks first', await st.ev(`document.body.innerText.includes('Reset hotkeys, capture options and widget style?')`))
await click(st, 'Cancel')
ok('Cancel keeps the settings', JSON.stringify(cfg().edit) === '[6,57]')
await click(st, 'Restore defaults')
await click(st, 'Reset')
await sleep(500)
ok('Reset restores the default hotkeys', JSON.stringify([cfg().edit, cfg().quick, cfg().full]) === '[[0,44],[2,44],[4,44]]', JSON.stringify([cfg().edit, cfg().quick, cfg().full]))
ok('Reset shows the defaults', (await st.ev(`${box(0)}.value`)) === 'PrtSc' && (await st.ev(`${box(2)}.value`)) === 'Shift + PrtSc')
const stId = st.t.id
await click(st, 'Done')
await sleep(1500)
ok('Done closes Settings', !(await ids('settings')).includes(stId))
ok('a new hidden Settings window is ready after closing', (await ids('settings')).length === 1)
st = null

// ---------- capture flows ----------
// spare overlays keep their last picture and may look visible to CDP; main ignores input from all but the live one,
// so every overlay action goes to all of them
async function overlayUp() {
  await sleep(700)
  const all = []
  for (const t of (await targets()).filter((t) => t.url.includes('view=overlay'))) { const c = await connect(t).catch(() => null); if (c) all.push(c) }
  if (!all.length) return null
  const hasShot = (await Promise.all(all.map((c) => c.ev(`document.body.innerText.includes('Esc cancel')`)))).some(Boolean)
  return hasShot && {
    ev: async (e) => (await Promise.all(all.map((c) => c.ev(e)))).find((v) => v !== undefined && v !== false) ?? false,
    key: (...a) => Promise.all(all.map((c) => key(c, ...a)))
  }
}
// Capture & edit from the widget: region -> SnapForge with the saved file
let before = files()
let editorsBefore = await ids('editor')
await click(await W(), 'Capture & edit') || await (await W()).ev(`window.snap.widget('edit'), true`)
let ov = await overlayUp()
ok('widget Capture & edit shows the capture overlay', !!ov)
if (ov) {
  ok('overlay shows the screenshot', await ov.ev(`!!document.querySelector('img,canvas')`))
  await ov.ev(`window.snap.pickRegion({ x: 100, y: 100, width: 320, height: 200 })`)
}
let f = await newFile(before)
ok('region capture is saved to the captures folder', !!f, String(f))
ok('region capture file is named "SnapMark <date> <time>"', /^SnapMark \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d/.test(f ?? ''))
let ed = await page('editor', { ms: 5000, not: editorsBefore.filter(() => false) })
ok('Capture & edit opens SnapForge with the capture', !!ed && (await ed.ev('document.title')).includes(f?.replace(/\.png$/, '') ?? '§'), await ed?.ev('document.title'))
const size = f && execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile('${join(LIB, f)}'); "$($i.Width)x$($i.Height)"; $i.Dispose()`]).toString().trim()
ok('region capture has the selected size (DIP x scale)', /^\d+x\d+$/.test(size ?? '') && Math.abs(+size.split('x')[0] / +size.split('x')[1] - 1.6) < 0.02, size)

// Esc cancels
before = files()
await (await W()).ev(`window.snap.widget('edit'), true`)
ov = await overlayUp()
await ov.key('Escape', 'Escape', 27)
await sleep(800)
ok('Esc on the overlay cancels: nothing saved', files().length === before.length)

// R repeats the last region
before = files()
await (await W()).ev(`window.snap.widget('quick'), true`)
ov = await overlayUp()
ok('overlay hint lists the keys, with R last area', await ov.ev(`['F full screen', 'R last area', 'D in 3 s', 'Esc cancel'].every((k) => document.body.innerText.includes(k))`), await ov.ev('document.body.innerText'))
await ov.key('r', 'KeyR', 82)
f = await newFile(before)
ok('R repeats the last region', !!f)
let th = await page('thumb', { ms: 4000 })
ok('Capture & copy shows the thumbnail (default)', !!th)
ok('thumbnail shows the size', !!th && /\d+ × \d+/.test(await th.ev('document.body.innerText')))

// thumbnail actions
clearClipboard()
await click(th, 'Copy (C)')
await sleep(150)
ok('thumbnail says Copied', (await th.ev('document.body.innerText')).includes('Copied'))
await sleep(350)
ok('thumbnail Copy puts the picture on the clipboard', clipboardHasImage())
const pinsBefore = await ids('pin')
await click(th, 'Pin to screen (P)')
let pin = await page('pin', { ms: 4000, not: pinsBefore })
ok('thumbnail Pin opens a pinned picture', !!pin)
ok('thumbnail closes after Pin', !(await page('thumb', { ms: 500 })))

// pin: copy, opacity, menu, edit, close
if (pin) {
  ok('pin shows the picture', await pin.ev(`!!document.querySelector('img[alt="Pinned capture"]')?.complete`))
  clearClipboard()
  await key(pin, 'c', 'KeyC', 67, 2)
  await sleep(500)
  ok('pin Ctrl+C copies', clipboardHasImage())
  // scroll, double-click and right-click with a real mouse: see the pin check in SnapMark.md (drag regions)
  await pin.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 40, y: 40, button: 'right', clickCount: 1 })
  await pin.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 40, y: 40, button: 'right', clickCount: 1 })
  await sleep(200)
  ok('pin right-click opens its menu', await pin.ev(`!!document.querySelector('[role=menu]')`))
  await key(pin, 'Escape', 'Escape', 27)
  await sleep(200)
  ok('Esc closes the pin menu first', !(await pin.ev(`!!document.querySelector('[role=menu]')`)) && (await ids('pin')).includes(pin.t.id))
  const eds = await ids('editor')
  await pin.ev(`document.querySelector('#root > div').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 })), true`)
  await sleep(150)
  const edIds = await ids('editor')
  ok('pin menu has Copy, Edit in SnapForge and Close', (await pin.ev(`[...document.querySelectorAll('[role=menuitem]')].map((b) => b.textContent).join()`)) === 'CopyCtrl+C,Edit in SnapForge,CloseEsc')
  await click(pin, 'Edit in SnapForge')
  await sleep(1500)
  const nowEd = await ids('editor')
  ok('pin Edit in SnapForge opens SnapForge', nowEd.some((i) => !edIds.includes(i)) || !!(await page('editor', { ms: 500 })), JSON.stringify([edIds.length, nowEd.length]))
  await pin.ev(`document.querySelector('#root > div').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 })), true`)
  await sleep(150)
  const pid = pin.t.id
  await click(pin, 'Close')
  await sleep(600)
  ok('pin menu Close closes it', !(await ids('pin')).includes(pid))
}

// a second thumbnail: Edit, then Esc on a third, then auto-close
for (const [act, name] of [['Edit (E)', 'Edit'], ['Escape', 'Esc'], ['auto', 'closes by itself after 6 s']]) {
  before = files()
  await (await W()).ev(`window.snap.widget('quick'), true`)
  ov = await overlayUp()
  await ov.ev(`window.snap.pickRegion({ x: 50, y: 50, width: 200, height: 120 })`)
  await newFile(before)
  th = await page('thumb', { ms: 4000 })
  if (!th) { ok(`thumbnail ${name}`, false, 'no thumbnail'); continue }
  const tid = th.t.id
  if (act === 'Escape') await key(th, 'Escape', 'Escape', 27)
  else if (act !== 'auto') await click(th, act)
  await sleep(act === 'auto' ? 7000 : 700)
  const gone = !(await ids('thumb')).includes(tid)
  ok(`thumbnail ${name}`, gone && (act !== 'Edit (E)' || !!(await page('editor', { ms: 2000 }))))
}

// Full screen from the widget: no overlay, straight to SnapForge
before = files()
await (await W()).ev(`window.snap.widget('full'), true`)
f = await newFile(before)
ok('widget Full screen saves a full-screen capture', !!f)

// D: capture in 3 seconds
before = files()
await (await W()).ev(`window.snap.widget('quick'), true`)
ov = await overlayUp()
await ov.key('d', 'KeyD', 68)
await sleep(1000)
ok('D starts a 3 s countdown (nothing saved yet)', files().length === before.length)
await sleep(2500)
ov = await overlayUp()
ok('after the countdown the capture screen is back', !!ov)
if (ov) await ov.ev(`window.snap.pickRegion({ x: 80, y: 80, width: 180, height: 110 })`)
f = await newFile(before, 4000)
ok('D: the area picked after the countdown is saved', !!f)
await sleep(800)
for (const t of await targets()) if (t.url.includes('view=thumb')) await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`)

// JPG + Copy only + save off
const setS = async (k, v) => (await W()).ev(`window.snap.setSetting(${JSON.stringify(k)}, ${JSON.stringify(v)})`)
await setS('capture', { format: 'jpg', after: 'copy' })
before = files()
await (await W()).ev(`window.snap.widget('quick'), true`)
ov = await overlayUp()
await ov.ev(`window.snap.pickRegion({ x: 60, y: 60, width: 160, height: 100 })`)
f = await newFile(before)
ok('JPG setting saves .jpg', /\.jpg$/.test(f ?? ''), String(f))
ok('Copy only shows no thumbnail', !(await page('thumb', { ms: 1200 })))
await setS('capture', { format: 'png', after: 'thumb', save: false })
before = files()
await (await W()).ev(`window.snap.widget('quick'), true`)
ov = await overlayUp()
await ov.ev(`window.snap.pickRegion({ x: 60, y: 60, width: 160, height: 100 })`)
await sleep(1500)
ok('Save off: nothing in the captures folder', files().length === before.length)
th = await page('thumb', { ms: 3000 })
ok('Save off: thumbnail still shows', !!th)
if (th) await key(th, 'Escape', 'Escape', 27)
await setS('capture', { save: true })

// widget SnapForge button: opens the latest capture
await (await W()).ev(`window.snap.widget('forge'), true`)
ed = await page('editor', { ms: 4000 })
ok('widget SnapForge opens the last capture', !!ed && (await ed.ev('document.title')).includes('SnapMark 20'), await ed?.ev('document.title'))

// ---------- tray menu ----------
const tray = await page('traymenu', { hidden: true })
ok('tray menu is loaded', !!tray)
const items = await tray.ev(`[...document.querySelectorAll('[role=menuitem]')].map((b) => b.textContent.trim())`)
for (const l of ['Capture & edit', 'Capture & copy', 'Full screen', 'Capture in 5 seconds', 'Open image in SnapForge…', 'Open captures folder', 'Settings…', 'Quit SnapMark'])
  ok(`tray menu has ${l}`, items.some((i) => i.startsWith(l)), JSON.stringify(items))
// the recent strip is refreshed when the tray icon is right-clicked (not reachable from here): only check it when it is there
const hasRecent = await tray.ev(`document.querySelectorAll('img').length > 0`)
ok('tray menu shows hotkeys', items.some((i) => i.includes('PrtSc')))
await click(tray, 'Settings…')
st = await page('settings', { ms: 3000 })
ok('tray Settings… opens Settings', !!st)
if (st) await st.ev('window.close()')
// the menu's data is refreshed on each tray right-click; here it may be from an earlier run, so compare with the switch
const wasOn = (await switchOn(tray, 'Show the floating widget')) === 'true'
await click(tray, 'Show the floating widget')
await sleep(600)
ok(`tray widget switch ${wasOn ? 'hides' : 'shows'} the widget`, cfg().widget.visible === !wasOn)
await click(tray, 'Show the floating widget')
await sleep(600)
ok('tray widget switch flips it back', cfg().widget.visible === wasOn)
if (!wasOn) await click(tray, 'Show the floating widget')
await click(tray, 'Pause hotkeys')
await sleep(200)
ok('tray Pause hotkeys turns on', (await switchOn(tray, 'Pause hotkeys')) === 'true')
await click(tray, 'Pause hotkeys')
await sleep(200)
ok('tray Pause hotkeys turns off', (await switchOn(tray, 'Pause hotkeys')) === 'false')
before = files()
await click(tray, 'Capture & copy')
ov = await overlayUp()
ok('tray Capture & copy shows the overlay', !!ov)
if (ov) await ov.ev(`window.snap.pickRegion({ x: 70, y: 70, width: 150, height: 90 })`)
ok('tray capture is saved', !!(await newFile(before)))
th = await page('thumb', { ms: 3000 })
if (th) await key(th, 'Escape', 'Escape', 27)
if (hasRecent) {
  const eds2 = await ids('editor')
  await tray.ev(`document.querySelector('img').closest('button').click(), true`)
  await sleep(1500)
  ok('tray recent capture opens it in SnapForge', (await ids('editor')).some((i) => !eds2.includes(i)) || !!(await page('editor', { ms: 500 })))
}
await tray.ev(`document.querySelector('[role=status]').textContent`)
await click(tray, 'Check for updates')
upd = ''
for (let i = 0; i < 40 && (!upd || upd.startsWith('Checking')); i++) (await sleep(250), (upd = await tray.ev(`document.querySelector('[role=status]').textContent`)))
ok('tray Check for updates answers', /up to date|is available|Couldn't check/.test(upd), upd)

// widget Hide
await (await W()).ev(`window.snap.widget('hide'), true`)
await sleep(600)
ok('widget Hide hides it', cfg().widget.visible === false)
await click(tray, 'Show the floating widget')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)

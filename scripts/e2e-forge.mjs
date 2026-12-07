// End-to-end test of SnapForge in the running dev app, through the Chrome DevTools Protocol (see SnapMark.md).
// usage: node scripts/e2e-forge.mjs <port> [onlyStepsRegex]   (open scripts/e2e-forge.png in the app first)
setTimeout(() => { console.log('TIMEOUT'); process.exit(2) }, 280000)
const [port, only] = process.argv.slice(2)
const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const page = pages.find((p) => p.url.includes('view=editor'))
if (!page) throw new Error('no editor page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const call = (method, params = {}) =>
  new Promise((res) => {
    const my = ++id
    const on = (ev) => {
      const m = JSON.parse(ev.data)
      if (m.id === my) (ws.removeEventListener('message', on), res(m))
    }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id: my, method, params }))
  })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ev = async (expr) => {
  const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails))
  return r.result?.result?.value
}

// page helpers: editor state from React's hooks (order as declared in Editor), canvas mapping, element lookup
await ev(`
window.__st = () => {
  const cv = document.querySelector('canvas')
  let f = cv[Object.keys(cv).find((k) => k.startsWith('__reactFiber'))]
  while (f && typeof f.type !== 'function') f = f.return
  // the DOM node may point at the stale copy of the fiber; find the live one from the root
  const T = f.type
  let root = f
  while (root.return) root = root.return
  const stack = [root.stateNode.current]
  while (stack.length) { const x = stack.pop(); if (x.type === T) { f = x; break } if (x.sibling) stack.push(x.sibling); if (x.child) stack.push(x.child) }
  const v = []
  for (let h = f.memoizedState; h; h = h.next) v.push(h.memoizedState)
  return { base: v[0], ops: v[1], past: v[2], future: v[3], tool: v[4], shape: v[6], stamp: v[7], style: v[8], cut: v[9], sel: v[10], text: v[14], zoom: v[15], ocr: v[19] }
}
window.__s = () => { const s = __st(); return { w: s.base?.width, h: s.base?.height, ops: s.ops, past: s.past.length, future: s.future.length, tool: s.tool, style: s.style, sel: s.sel, cut: s.cut, zoom: s.zoom, ocr: s.ocr, shape: s.shape, stamp: s.stamp, text: s.text } }
window.__pt = (ix, iy) => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return [r.left + ix * r.width / c.width, r.top + iy * r.height / c.height] }
window.__el = (q) => {
  const all = [...document.querySelectorAll('button,label,span,input')]
  const e = all.find((b) => b.getAttribute('aria-label') === q || b.title === q || b.textContent.trim() === q) ?? all.find((b) => (b.title || '').startsWith(q))
  if (!e) return null
  e.scrollIntoView({ block: 'nearest' })
  const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]
}
window.__px = (x, y) => Array.from(document.querySelector('canvas').getContext('2d').getImageData(x, y, 1, 1).data)
window.__sum = () => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 97) s = (s * 31 + d[i]) % 1e9; return s }
window.confirm = () => true
true`)

const S = () => ev('__s()')
for (let i = 0; i < 50; i++) { if (await ev(`(() => { try { return !!__s().w } catch { return false } })()`)) break; await sleep(200) }
const mouse = async (type, x, y, mods = 0, clickCount = 1) => {
  await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount, modifiers: mods })
}
const at = (ix, iy) => ev(`__pt(${ix}, ${iy})`)
const dragC = async ([x1, y1], [x2, y2], mods = 0, steps = 6) => {
  await mouse('mouseMoved', x1, y1, mods)
  await mouse('mousePressed', x1, y1, mods)
  for (let i = 1; i <= steps; i++) await mouse('mouseMoved', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, mods)
  await mouse('mouseReleased', x2, y2, mods)
  await sleep(80)
}
const drag = async (a, b, c, d, mods = 0, steps) => dragC(await at(a, b), await at(c, d), mods, steps)
const clickC = async ([x, y], mods = 0, count = 1) => {
  await mouse('mouseMoved', x, y, mods)
  await mouse('mousePressed', x, y, mods, count)
  await mouse('mouseReleased', x, y, mods, count)
  await sleep(80)
}
const clickImg = async (x, y, mods = 0) => clickC(await at(x, y), mods)
const press = async (q) => {
  const p = await ev(`__el(${JSON.stringify(q)})`)
  if (!p) throw new Error('no element ' + q)
  await clickC(p)
}
const VK = { Delete: 46, Escape: 27, Enter: 13, ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40, ArrowUp: 38 }
const key = async (k, mods = 0) => {
  const isChar = k.length === 1
  const code = isChar ? (/[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : /\d/.test(k) ? 'Digit' + k : k === ']' ? 'BracketRight' : k === '[' ? 'BracketLeft' : k === '=' ? 'Equal' : k === '-' ? 'Minus' : '') : k
  const vk = isChar ? (/[a-z\d]/i.test(k) ? k.toUpperCase().charCodeAt(0) : { ']': 221, '[': 219, '=': 187, '-': 189 }[k]) : VK[k]
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods })
  if (isChar && !mods) await call('Input.dispatchKeyEvent', { type: 'char', text: k, key: k, modifiers: mods })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods })
  await sleep(80)
}
const CTRL = 2, SHIFT = 8
const type = async (t) => { await call('Input.insertText', { text: t }); await sleep(60) }
const last = async () => (await S()).ops.at(-1)

const results = []
const check = (name, ok, info = '') => { results.push([ok ? 'PASS' : 'FAIL', name, ok ? '' : info]); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(info).slice(0, 300)) }
const step = async (name, fn) => {
  if (only && !new RegExp(only).test(name)) return
  try { await fn() } catch (e) { check(name, false, 'threw ' + e.message) }
}
const reset = async () => { // undo everything, back to the loaded image
  let s = await S()
  for (let i = 0; i < 200 && s.past; i++) { await key('z', CTRL); s = await S() }
  await key('Escape')
}

await step('load', async () => { const s = await S(); check('loads the image', s.w === 800 && s.h === 500 && s.ops.length === 0, s) })

await step('arrow', async () => {
  await key('a')
  await press('One end'); await press('Solid')
  await drag(100, 300, 300, 400)
  let o = await last()
  check('arrow: drag draws an arrow', o?.kind === 'arrow' && !o.heads && !o.dash, o)
  await press('Both ends')
  o = await last()
  check('arrow: Both ends restyles the new arrow', o.heads === 'both', o)
  await press('Dashed')
  o = await last()
  check('line style: Dashed restyles the arrow', o.dash === 'dash', o)
  await key('Escape')
  await drag(100, 420, 300, 480)
  o = await last()
  check('arrow: next arrow uses the chosen heads and dash', o.heads === 'both' && o.dash === 'dash', o)
  await press('One end'); await press('Solid')
  await reset()
})

await step('text', async () => {
  await key('t')
  await clickImg(400, 100)
  await type('Hello world')
  await key('Enter')
  let o = await last()
  check('text: click, type, Enter adds text', o?.kind === 'text' && o.text === 'Hello world', o)
  await key('v')
  const [x, y] = await at(o.pts[0] + 10, o.pts[1] + 10)
  await clickC([x, y], 0, 1); await clickC([x, y], 0, 2)
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 2 }) // dblclick
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 2 })
  await sleep(100)
  const s = await S()
  check('text: double-click opens the text for editing', s.text?.replace === 0, s.text)
  await ev(`(() => { const i = document.querySelector('input[placeholder]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Changed'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await key('Enter')
  o = await last()
  check('text: editing changes the words', o.text === 'Changed', o)
  await reset()
})

await step('callout', async () => {
  await key('c')
  await drag(300, 250, 500, 150)
  await type('Look here')
  await key('Enter')
  const o = await last()
  check('callout: drag then type adds a callout with a tail', o?.kind === 'callout' && o.text === 'Look here' && o.pts.length === 4, o)
  await reset()
})

await step('shape', async () => {
  await key('r')
  await press('Box')
  await drag(50, 250, 200, 350)
  let o = await last()
  check('shape: rectangle', o?.kind === 'rect', o)
  await press('Ellipse')
  o = await last()
  check('shape: Ellipse turns the selected shape into an ellipse', o.kind === 'ellipse', o)
  await press('Solid fill')
  o = await last()
  check('shape: Solid fill fills it', o.fill === true, o)
  await press('Dotted')
  o = await last()
  check('line style: Dotted on a shape', o.dash === 'dot', o)
  await press('Solid fill'); await press('Solid')
  await key('Escape')
  await press('Line')
  await drag(50, 450, 300, 450)
  o = await last()
  check('shape: line', o?.kind === 'line', o)
  await press('Box')
  await reset()
})

await step('stamp', async () => {
  await key('k')
  await clickImg(600, 100)
  let o = await last()
  check('stamp: click places a stamp', o?.kind === 'stamp', o)
  await press('★')
  o = await last()
  check('stamp: picking a symbol changes the selected stamp', o.text === '★', o)
  await press('✔')
  await reset()
})

await step('highlight blur', async () => {
  await key('h')
  const before = await ev('__px(60, 190)')
  await drag(40, 180, 400, 210)
  let o = await last()
  check('highlight: draws', o?.kind === 'highlight', o)
  await key('b')
  const sum0 = await ev('__sum()')
  await drag(30, 100, 450, 160)
  o = await last()
  const sum1 = await ev('__sum()')
  check('blur: draws and changes pixels', o?.kind === 'blur' && sum0 !== sum1, o)
  await reset()
})

await step('step numbering', async () => {
  await key('s')
  await clickImg(100, 300); await clickImg(160, 300)
  let s = await S()
  check('step: clicks add steps 1, 2', s.ops.map((o) => o.n).join() === '1,2', s.ops)
  await press('A B C')
  let o = await last()
  check('numbering: A B C restyles the selected step', o.seq === 'upper', o)
  await key('Escape')
  await clickImg(220, 300)
  o = await last()
  check('numbering: next step uses letters', o.n === 3 && o.seq === 'upper', o)
  await press('I II III')
  check('numbering: Roman', (await last()).seq === 'roman')
  await key('Escape')
  await press('1 2 3')
  await reset()
})

await step('pen magnify spotlight', async () => {
  await key('p')
  await drag(100, 300, 300, 330, 0, 10)
  let o = await last()
  check('pen: draws a stroke with many points', o?.kind === 'pen' && o.pts.length > 8, o?.pts?.length)
  await key('m')
  await drag(420, 300, 520, 400)
  o = await last()
  check('magnify: draws a lens', o?.kind === 'magnify', o)
  await press('3×')
  o = await last()
  check('magnify: 3× sets the zoom', o.zoom === 3, o)
  await key('l')
  await drag(600, 300, 750, 450)
  o = await last()
  const dark = await ev('__px(20, 20)')
  check('spotlight: draws and dims outside', o?.kind === 'spotlight' && dark[0] < 200, dark)
  await reset()
})

await step('select move multi', async () => {
  await key('r'); await drag(50, 250, 150, 350)
  await key('a'); await drag(400, 300, 600, 300)
  await key('v')
  await clickImg(50, 300)
  let s = await S()
  check('select: click selects the shape', s.sel.join() === '0', s.sel)
  await drag(50, 300, 80, 320)
  s = await S()
  check('select: drag moves it', s.ops[0].pts[0] === 80 && s.ops[0].pts[1] === 270, s.ops[0].pts)
  await clickImg(500, 300, SHIFT)
  s = await S()
  check('select: Shift+click adds to the selection', s.sel.length === 2, s.sel)
  await key('Escape')
  await drag(20, 220, 700, 380)
  s = await S()
  check('select: dragging a box selects what it touches', s.sel.length === 2, s.sel)
  await key('Escape')
  await key('a', CTRL)
  s = await S()
  check('select: Ctrl+A selects all', s.sel.length === 2 && s.tool === 'select', s)
  await key('ArrowRight', SHIFT)
  s = await S()
  check('select: Shift+arrow nudges 10 px', s.ops[0].pts[0] === 90 && s.ops[1].pts[0] === 410, s.ops.map((o) => o.pts[0]))
  await press('#2f9e44')
  s = await S()
  check('select: colour applies to every selected object', s.ops.every((o) => o.color === '#2f9e44'), s.ops.map((o) => o.color))
  await reset()
})

await step('resize rotate', async () => {
  await key('r'); await drag(200, 200, 400, 300)
  const handle = async (c) => ev(`(() => { const e = [...document.querySelectorAll('span')].find((s) => s.style.cursor === '${c}'); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  let p = await handle('ew-resize') // w first in DOM order? find the e one
  p = await ev(`(() => { const es = [...document.querySelectorAll('span')].filter((s) => s.style.cursor === 'ew-resize'); const e = es.find((s) => s.style.left === '100%'); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  const k = await ev(`(() => { const c = document.querySelector('canvas'); return c.getBoundingClientRect().width / c.width })()`)
  await dragC(p, [p[0] + 100 * k, p[1]])
  let o = await last()
  check('resize: e handle widens the shape', Math.abs(o.pts[2] - 500) <= 2 && o.pts[0] === 200, o.pts)
  const r = await ev(`(() => { const e = [...document.querySelectorAll('span')].find((s) => (s.title || '').startsWith('Rotate')); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  const [cx, cy] = await at(350, 250)
  await dragC(r, [cx + 200 * k, cy], SHIFT) // to the right of the centre: 90 degrees
  o = await last()
  check('rotate: handle turns it (Shift snaps to 90°)', Math.abs(o.rot - Math.PI / 2) < 0.01, o.rot)
  // resize while rotated: the e handle is now at the bottom; drag it down; the top (w side) must stay
  const before = await ev(`(() => { const e = [...document.querySelectorAll('span')].filter((s) => s.style.cursor === 'ew-resize').find((s) => s.style.left === '0px' || s.style.left === '0'); const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)] })()`)
  p = await ev(`(() => { const e = [...document.querySelectorAll('span')].filter((s) => s.style.cursor === 'ew-resize').find((s) => s.style.left === '100%'); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await dragC(p, [p[0], p[1] + 60 * k])
  const after = await ev(`(() => { const e = [...document.querySelectorAll('span')].filter((s) => s.style.cursor === 'ew-resize').find((s) => s.style.left === '0px' || s.style.left === '0'); const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)] })()`)
  o = await last()
  check('resize rotated: opposite side stays put', Math.abs(before[0] - after[0]) <= 2 && Math.abs(before[1] - after[1]) <= 2 && Math.abs(o.pts[2] - o.pts[0] - 360) <= 3, { before, after, pts: o.pts })
  await press('Straighten')
  o = await last()
  check('rotate: Straighten resets it', o.rot === 0, o.rot)
  await key('Escape')
  await key('t'); await clickImg(100, 400); await type('Size me'); await key('Enter')
  await key('v'); const t0 = await last()
  await clickImg(t0.pts[0] + 5, t0.pts[1] + 5)
  p = await ev(`(() => { const e = [...document.querySelectorAll('span')].find((s) => s.style.cursor === 'nwse-resize' && s.style.top === '100%'); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await dragC(p, [p[0] + 40 * k, p[1] + 40 * k])
  const t1 = await last()
  check('resize: text corner handle makes the text bigger', t1.width > t0.width && t1.pts[0] === t0.pts[0] && t1.pts[1] === t0.pts[1], { t0, t1 })
  await reset()
})

await step('arrange clipboard undo', async () => {
  await key('r'); await drag(100, 100, 200, 200)
  await key('r'); await drag(150, 150, 250, 250)
  await key('v'); await clickImg(100, 150) // the first one
  await press('Front')
  let s = await S()
  check('arrange: Front moves it to the top', s.ops[1].pts[0] === 100 && s.sel.join() === '1', s)
  await key('[', CTRL)
  s = await S()
  check('arrange: Ctrl+[ sends it back one', s.ops[0].pts[0] === 100, s.ops)
  await key('c', CTRL); await key('v', CTRL)
  s = await S()
  check('clipboard: Ctrl+C, Ctrl+V pastes a copy offset by 20', s.ops.length === 3 && s.ops[2].pts[0] === 120, s.ops)
  await key('d', CTRL)
  s = await S()
  check('duplicate: Ctrl+D', s.ops.length === 4, s.ops.length)
  await key('Delete')
  s = await S()
  check('delete: Delete removes the selection', s.ops.length === 3, s.ops.length)
  await key('z', CTRL)
  check('undo: brings it back', (await S()).ops.length === 4)
  await key('y', CTRL)
  check('redo: removes it again', (await S()).ops.length === 3)
  await press('Undo')
  check('undo button', (await S()).ops.length === 4)
  await press('Redo')
  check('redo button', (await S()).ops.length === 3)
  await reset()
})

await step('style controls', async () => {
  await press('Box').catch(() => {})
  await key('r'); await drag(100, 100, 200, 200)
  const setRange = (label, v) => ev(`(() => { const i = [...document.querySelectorAll('input[type=range]')][${label}]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '${v}'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await setRange(0, 12)
  let o = await last()
  check('size slider restyles the selection', o.width === 12, o)
  await setRange(1, 50)
  o = await last()
  check('opacity slider restyles the selection', o.opacity === 0.5, o)
  await ev(`document.querySelector('input[type=range]').focus()`)
  await key('a', CTRL)
  const s = await S()
  check('Ctrl+A works while a slider has focus', s.sel.length === s.ops.length && s.ops.length > 0, { sel: s.sel, n: s.ops.length })
  await key('Escape'); await clickImg(150, 150)
  await press('Rounded, #2f9e44, outline')
  o = await last()
  check('shape quick style makes a rounded box', o.kind === 'rect' && o.round === true && o.color === '#2f9e44', o)
  await press('Box, #1b1f24, solid')
  o = await last()
  check('quick style applies colour, width and fill', o.color === '#1b1f24' && o.width === 4 && o.fill === true && !o.round, o)
  const saved = await ev(`JSON.parse(localStorage.getItem('snapforge-settings'))`)
  check('settings are saved for next time', saved?.style?.color === '#1b1f24' && saved.style.fill === true, saved)
  await press('Box, #e5322d, outline')
  await reset()
})

await step('zoom', async () => {
  await key('1', CTRL)
  check('zoom: Ctrl+1 = 100%', (await S()).zoom === 1)
  await key('=', CTRL)
  check('zoom: Ctrl+= zooms in', (await S()).zoom > 1.2)
  await key('-', CTRL)
  check('zoom: Ctrl+- zooms out', Math.abs((await S()).zoom - 1) < 0.01)
  await press('Fit')
  check('zoom: Fit', (await S()).zoom > 0)
  await press('Zoom in')
  await key('0', CTRL)
})

const panel = (t) => ev(`[...document.querySelectorAll('aside button')].find((b) => b.textContent.trim() === ${JSON.stringify(t)}).click()`)
await step('cut whole picture', async () => {
  await reset()
  const before = await ev('__sum()')
  await key('a', CTRL)
  await key('x', CTRL)
  const px = await ev('__px(10, 10)')
  check('Ctrl+A, Ctrl+X: picture cut, canvas blank', px.join() === '255,255,255,255' && (await S()).past === 1, px)
  check('Ctrl+X: copied toast shows', /cut and copied/.test(await ev(`document.querySelector('[role=status]').textContent`)))
  await key('z', CTRL)
  check('Ctrl+Z brings the picture back', (await ev('__sum()')) === before)
})

await step('crop cut', async () => {
  await key('x')
  await panel('Crop')
  await drag(100, 50, 500, 350)
  let s = await S()
  check('crop: keeps the dragged area', s.w === 400 && s.h === 300, [s.w, s.h])
  await key('z', CTRL)
  s = await S()
  check('crop: undo restores the size', s.w === 800 && s.h === 500, [s.w, s.h])
  await press('Cut out')
  check('cut: Cut out picks vertical strips', (await S()).cut === 'cols')
  await drag(300, 100, 400, 100)
  s = await S()
  check('cut: vertical strip removes 100 columns', s.w === 700 && s.h === 500, [s.w, s.h])
  await press('Horizontal strip')
  await drag(100, 100, 100, 150)
  s = await S()
  check('cut: horizontal strip removes 50 rows', s.w === 700 && s.h === 450, [s.w, s.h])
  await panel('Crop')
  await reset()
  s = await S()
  check('cut: undo all restores the image', s.w === 800 && s.h === 500, [s.w, s.h])
})

await step('image panel', async () => {
  await key('r'); await drag(100, 100, 200, 200)
  await press('Rotate right')
  let s = await S()
  check('image: rotate right swaps size and merges annotations', s.w === 500 && s.h === 800 && s.ops.length === 0, [s.w, s.h, s.ops.length])
  await press('Rotate left')
  s = await S()
  check('image: rotate left', s.w === 800 && s.h === 500)
  const px0 = await ev('__px(50, 150)')
  await press('Flip ↔')
  const px1 = await ev('__px(749, 150)')
  check('image: flip horizontally mirrors pixels', px0.join() === px1.join(), [px0, px1])
  await press('Flip ↕')
  check('image: flip vertically keeps size', (await S()).h === 500)
  await ev(`(() => { const i = document.querySelector('input[aria-label=Width]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '400'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const hv = await ev(`document.querySelector('input[aria-label=Height]').value`)
  check('image: Keep proportions fills in the height', hv === '250', hv)
  await press('Resize')
  s = await S()
  check('image: Resize', s.w === 400 && s.h === 250, [s.w, s.h])
  await press('Border in the current color')
  s = await S()
  check('image: border adds 8 px a side', s.w === 416 && s.h === 266, [s.w, s.h])
  await press('Add shadow')
  s = await S()
  check('image: shadow adds margins', s.w === 464 && s.h === 318, [s.w, s.h])
  await ev(`(() => { const i = document.querySelector('input[aria-label=Width]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '0'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await press('Resize')
  s = await S()
  check('image: Resize refuses 0 px', s.w === 464, s.w)
  await reset()
  s = await S()
  check('image: undo all restores the original', s.w === 800 && s.h === 500 && s.ops.length === 0, [s.w, s.h])
})

await step('ocr', async () => {
  await key('g')
  await drag(30, 100, 500, 160)
  let s
  for (let i = 0; i < 60; i++) { await sleep(500); s = await S(); if (s.ocr && !s.ocr.busy) break }
  check('grab text: reads the dragged area', /Quarterly Report/i.test(s.ocr?.text ?? ''), s.ocr)
  await press('Grab text from the whole image')
  for (let i = 0; i < 60; i++) { await sleep(500); s = await S(); if (s.ocr && !s.ocr.busy) break }
  check('grab text: whole image', /Revenue/i.test(s.ocr?.text ?? ''), s.ocr)
  await press('Close grabbed text')
  check('grab text: panel closes', !(await S()).ocr)
})

await step('toolbar order and tool tiles', async () => {
  const btn = (label) => ev(`(() => { const r = [...document.querySelectorAll('button[draggable]')].find((b) => b.title.startsWith(${JSON.stringify(label)} + ' (')).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width] })()`)
  const names = () => ev(`[...document.querySelectorAll('button[draggable]')].map((b) => b.title.split(' (')[0])`)
  const a = await btn('Text'), t = await btn('Select')
  await mouse('mouseMoved', a[0], a[1]); await mouse('mousePressed', a[0], a[1])
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', a[0] + (t[0] - t[2] / 4 - a[0]) * i / 12, a[1]); await sleep(30) }
  await mouse('mouseReleased', t[0] - t[2] / 4, t[1]); await sleep(400)
  check('dragging Text before Select reorders the toolbar', (await names())[0] === 'Text', await names())
  await sleep(1200)
  check('toolbar order is saved', JSON.parse(await ev(`localStorage.getItem('snapforge-settings')`)).order[0] === 'text')
  await key('a')
  check('Arrow quick styles are arrow tiles', await ev(`[...document.querySelectorAll('aside button')].some((b) => b.title === 'Arrow, #e5322d, two heads')`))
  await press('Arrow, #e5322d, two heads'); await drag(100, 300, 300, 250)
  const o = await last()
  check('arrow tile draws a two-headed arrow', o.kind === 'arrow' && o.heads === 'both' && o.color === '#e5322d', o)
  await key('Escape')
  await key('b')
  check('Blur shows no colour, size or opacity', !(await ev(`document.querySelector('aside').innerText`)).match(/Color|Opacity|QUICK STYLES/i))
  // put the toolbar back
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('snapforge-settings')); delete s.order; localStorage.setItem('snapforge-settings', JSON.stringify(s)) })()`)
  await key('a')
})

await step('right-click menu', async () => {
  const rclick = async ([x, y]) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 })
    await sleep(250)
  }
  const items = () => ev(`[...document.querySelectorAll('[role=menuitem]')].map((b) => b.firstChild.textContent)`)
  const pick = async (label) => clickC(await ev(`(() => { const r = [...document.querySelectorAll('[role=menuitem]')].find((b) => b.firstChild.textContent === ${JSON.stringify(label)}).getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2] })()`))
  await key('a'); await drag(60, 60, 220, 140); await key('Escape')
  const n = (await S()).ops.length
  await rclick(await at(140, 100))
  check('right-click on an object selects it and shows object actions', (await items()).includes('Delete') && (await S()).sel.length === 1, await items())
  await pick('Delete')
  check('menu Delete removes the object and closes the menu', (await S()).ops.length === n - 1 && !(await items()).length)
  await rclick(await at(700, 470))
  check('right-click on empty image shows image actions', (await items()).includes('Copy image'), await items())
  await key('Escape')
  check('Escape closes the menu', !(await items()).length)
  await rclick(await ev(`(() => { const r = document.querySelector('img').closest('button').getBoundingClientRect(); return [r.left + 20, r.top + 20] })()`))
  check('right-click on a recent capture shows its actions', (await items()).includes('Show in folder'), await items())
  await key('Escape')
})

await step('recent', async () => {
  const n = await ev(`document.querySelectorAll('img').length`)
  check('recent strip shows captures', n > 0, n)
  await press('Hide recent')
  check('recent: Hide recent hides the strip', (await ev(`document.querySelectorAll('img').length`)) === 0)
  await press('Show recent')
})

console.log(`\n${results.filter((r) => r[0] === 'PASS').length} passed, ${results.filter((r) => r[0] === 'FAIL').length} failed`)
ws.close()
process.exit(0)

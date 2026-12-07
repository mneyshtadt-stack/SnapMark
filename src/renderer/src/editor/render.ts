// Pure drawing of annotation ops (port of v1 Python render()). Works on any 2D canvas context.
export type Kind =
  | 'arrow' | 'rect' | 'ellipse' | 'line' | 'pen' | 'text' | 'highlight' | 'blur' | 'step' | 'callout' | 'stamp' | 'magnify' | 'spotlight'
export const KINDS: Kind[] = ['arrow', 'rect', 'ellipse', 'line', 'pen', 'text', 'highlight', 'blur', 'step', 'callout', 'stamp', 'magnify', 'spotlight']
export interface Op {
  kind: Kind
  color: string
  width: number
  // x1,y1,x2,y2 for shapes; x,y for text/step/stamp; x,y,x,y,... for pen; box x,y then tail tip x,y for callout
  pts: number[]
  text?: string // text, callout, stamp symbol
  n?: number // step number
  opacity?: number // 0..1, default 1
  fill?: boolean // rect, ellipse: solid
  round?: boolean // rect: rounded corners
  fx?: Fx // text: white outline and/or soft shadow; callout: shadow or both; default none
  hollow?: boolean // callout: white bubble with a coloured border
  rot?: number // radians, around the op's centre (kinds in canRotate)
  zoom?: number // magnify factor, default 2
  dash?: Dash // stroke style for kinds in dashable, default solid
  heads?: 'end' | 'both' // arrow: where the heads go, default end
  seq?: Seq // step: how the number is written, default 1 2 3
}
export type Dash = 'solid' | 'dash' | 'dot'
export type Fx = 'none' | 'outline' | 'shadow' | 'both'
export type Seq = 'num' | 'upper' | 'lower' | 'roman'
export const dashable = (k: Kind) => k === 'arrow' || k === 'rect' || k === 'ellipse' || k === 'line' || k === 'pen'

/** Step number n written as 1, A, a or I (letters go on as AA, AB, ...). */
export function stepLabel(n: number, seq: Seq = 'num') {
  n = Math.max(1, Math.round(n))
  if (seq === 'upper' || seq === 'lower') {
    let s = ''
    for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s
    return seq === 'lower' ? s.toLowerCase() : s
  }
  if (seq === 'roman' && n < 4000) {
    const R: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
    let s = ''
    for (const [v, r] of R) for (; n >= v; n -= v) s += r
    return s
  }
  return String(n)
}

/** Kinds that turn with a rotation handle; the others are reshaped through their points. */
export const canRotate = (k: Kind) => k === 'rect' || k === 'ellipse' || k === 'text' || k === 'stamp' || k === 'highlight'
/** Kinds whose resize changes their size setting (text height) rather than their points. */
export const sized = (k: Kind) => k === 'text' || k === 'stamp' || k === 'step' || k === 'callout'
type Ctx = CanvasRenderingContext2D
export type Box = [number, number, number, number]

export function box(p: number[]): Box {
  const [x1, y1, x2, y2] = p
  return [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)]
}

const font = (size: number) => `bold ${size}px Arial, sans-serif`
const STAMP_FONT = (size: number) => `${size}px "Segoe UI Symbol", "Segoe UI", sans-serif`
export const textSize = (w: number) => Math.max(14, w * 5)
const stampSize = (w: number) => Math.max(28, w * 10)

/** Black or white, whichever reads better on the given #rrggbb color. */
export function ink(color: string) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (!m) return '#fff'
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16))
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? '#000' : '#fff'
}

/** Pixelates a region in place (12 px blocks), so the text under it can't be recovered. */
function pixelate(ctx: Ctx, p: number[]) {
  let [x, y, w, h] = box(p).map(Math.round)
  x = Math.max(0, x)
  y = Math.max(0, y)
  w = Math.min(w, ctx.canvas.width - x)
  h = Math.min(h, ctx.canvas.height - y)
  if (w < 2 || h < 2) return
  const img = ctx.getImageData(x, y, w, h)
  const d = img.data
  const B = 12
  for (let by = 0; by < h; by += B)
    for (let bx = 0; bx < w; bx += B) {
      const sum = [0, 0, 0, 0]
      let n = 0
      for (let yy = by; yy < Math.min(by + B, h); yy++)
        for (let xx = bx; xx < Math.min(bx + B, w); xx++, n++) {
          const i = (yy * w + xx) * 4
          for (let c = 0; c < 4; c++) sum[c] += d[i + c]
        }
      for (let yy = by; yy < Math.min(by + B, h); yy++)
        for (let xx = bx; xx < Math.min(bx + B, w); xx++) {
          const i = (yy * w + xx) * 4
          for (let c = 0; c < 4; c++) d[i + c] = sum[c] / n
        }
    }
  ctx.putImageData(img, x, y)
}

/** Enlarges the middle of an elliptical area in place, as a lens over the image. */
function magnify(ctx: Ctx, p: number[], zoom: number) {
  let [x, y, w, h] = box(p).map(Math.round)
  x = Math.max(0, x)
  y = Math.max(0, y)
  w = Math.min(w, ctx.canvas.width - x)
  h = Math.min(h, ctx.canvas.height - y)
  if (w < 4 || h < 4) return
  const src = ctx.getImageData(x, y, w, h)
  const out = ctx.getImageData(x, y, w, h)
  const cx = w / 2
  const cy = h / 2
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const nx = (xx + 0.5 - cx) / cx
      const ny = (yy + 0.5 - cy) / cy
      if (nx * nx + ny * ny > 1) continue
      const sx = Math.min(w - 1, Math.max(0, Math.floor(cx + (xx + 0.5 - cx) / zoom)))
      const sy = Math.min(h - 1, Math.max(0, Math.floor(cy + (yy + 0.5 - cy) / zoom)))
      const o = (yy * w + xx) * 4
      const s = (sy * w + sx) * 4
      for (let c = 0; c < 4; c++) out.data[o + c] = src.data[s + c]
    }
  ctx.putImageData(out, x, y)
}

/** Callout bubble box (x, y, w, h) for its text. */
function calloutBox(ctx: Ctx, op: Op): Box {
  const f = textSize(op.width)
  ctx.save()
  ctx.font = font(f)
  const tw = ctx.measureText(op.text ?? '').width
  ctx.restore()
  const pad = Math.round(f * 0.55)
  return [op.pts[0], op.pts[1], Math.ceil(tw) + pad * 2, f + pad * 2]
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export function drawOp(ctx: Ctx, op: Op) {
  const { kind, color, width: w, pts: p } = op
  ctx.save()
  if (op.rot && canRotate(kind)) {
    const [bx, by, bw, bh] = bounds(ctx, op)
    ctx.translate(bx + bw / 2, by + bh / 2)
    ctx.rotate(op.rot)
    ctx.translate(-(bx + bw / 2), -(by + bh / 2))
  }
  ctx.globalAlpha = op.opacity ?? 1
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = w
  ctx.lineCap = ctx.lineJoin = 'round'
  if (dashable(kind) && op.dash === 'dash') ctx.setLineDash([w * 3, w * 2.5])
  if (dashable(kind) && op.dash === 'dot') ctx.setLineDash([0.01, w * 2]) // round caps turn these into dots
  switch (kind) {
    case 'rect': {
      const [x, y, bw, bh] = box(p)
      if (op.round) roundRect(ctx, x, y, bw, bh, Math.min(bw, bh) / 4)
      else (ctx.beginPath(), ctx.rect(x, y, bw, bh))
      if (op.fill) ctx.fill()
      else ctx.stroke()
      break
    }
    case 'ellipse': {
      const [x, y, bw, bh] = box(p)
      ctx.beginPath()
      ctx.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2)
      if (op.fill) ctx.fill()
      else ctx.stroke()
      break
    }
    case 'line':
    case 'pen':
      ctx.beginPath()
      ctx.moveTo(p[0], p[1])
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
      ctx.stroke()
      break
    case 'arrow': {
      const [x1, y1, x2, y2] = p
      const a = Math.atan2(y2 - y1, x2 - x1)
      const head = Math.max(14, w * 4)
      const both = op.heads === 'both'
      const cut = head * 0.8
      ctx.beginPath()
      ctx.moveTo(both ? x1 + cut * Math.cos(a) : x1, both ? y1 + cut * Math.sin(a) : y1)
      ctx.lineTo(x2 - cut * Math.cos(a), y2 - cut * Math.sin(a))
      ctx.stroke()
      const tip = (x: number, y: number, a: number) => {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - head * Math.cos(a - 0.45), y - head * Math.sin(a - 0.45))
        ctx.lineTo(x - head * Math.cos(a + 0.45), y - head * Math.sin(a + 0.45))
        ctx.closePath()
        ctx.fill()
      }
      tip(x2, y2, a)
      if (both) tip(x1, y1, a + Math.PI)
      break
    }
    case 'text':
      ctx.font = font(textSize(w))
      ctx.textBaseline = 'top'
      if (op.fx === 'shadow' || op.fx === 'both') {
        ctx.shadowColor = 'rgba(0,0,0,.45)'
        ctx.shadowBlur = textSize(w) / 6
        ctx.shadowOffsetY = textSize(w) / 14
      }
      if (op.fx === 'outline' || op.fx === 'both') {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = Math.max(2, textSize(w) / 7)
        ctx.strokeText(op.text ?? '', p[0], p[1])
        ctx.shadowColor = 'transparent' // shadow once, under the outline
      }
      ctx.fillText(op.text ?? '', p[0], p[1])
      break
    case 'callout': {
      const [x, y, bw, bh] = calloutBox(ctx, op)
      const [tx, ty] = [p[2] ?? x, p[3] ?? y]
      const cx = x + bw / 2
      const cy = y + bh / 2
      if (op.hollow) {
        ctx.strokeStyle = color
        ctx.lineWidth = Math.max(2, textSize(w) / 8)
        ctx.fillStyle = '#ffffff'
      }
      if (op.fx === 'shadow' || op.fx === 'both') {
        ctx.shadowColor = 'rgba(0,0,0,.4)'
        ctx.shadowBlur = textSize(w) / 4
        ctx.shadowOffsetY = textSize(w) / 10
      }
      // tail: a triangle from the bubble's centre to the tip, drawn first so the bubble covers its base
      if (tx < x || tx > x + bw || ty < y || ty > y + bh) {
        const a = Math.atan2(ty - cy, tx - cx)
        const half = Math.min(bw, bh) / 3
        ctx.beginPath()
        ctx.moveTo(cx + half * Math.sin(a), cy - half * Math.cos(a))
        ctx.lineTo(tx, ty)
        ctx.lineTo(cx - half * Math.sin(a), cy + half * Math.cos(a))
        ctx.closePath()
        if (op.hollow) ctx.stroke()
        ctx.fill()
      }
      roundRect(ctx, x, y, bw, bh, Math.min(10, bh / 3))
      ctx.fill()
      ctx.shadowColor = 'transparent'
      if (op.hollow) ctx.stroke()
      ctx.fillStyle = op.hollow ? '#1b1f24' : ink(color)
      ctx.font = font(textSize(w))
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(op.text ?? '', cx, cy + 1)
      break
    }
    case 'stamp':
      ctx.font = STAMP_FONT(stampSize(w))
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(op.text ?? '★', p[0], p[1])
      break
    case 'step': {
      const r = Math.max(14, w * 4)
      ctx.beginPath()
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = ink(color)
      const label = stepLabel(op.n ?? 1, op.seq)
      ctx.font = font(r)
      const tw = ctx.measureText(label).width
      if (tw > r * 1.6) ctx.font = font((r * r * 1.6) / tw) // long labels (VIII, AB) shrink to fit the badge
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, p[0], p[1] + 1)
      break
    }
    case 'highlight':
      ctx.globalAlpha *= 90 / 255
      ctx.fillRect(...box(p))
      break
    case 'blur':
      pixelate(ctx, p)
      break
    case 'magnify': {
      magnify(ctx, p, op.zoom ?? 2)
      const [x, y, bw, bh] = box(p)
      ctx.beginPath()
      ctx.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    case 'spotlight':
      // dim everything outside the box
      ctx.globalAlpha = 0.55 * (op.opacity ?? 1)
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height)
      ctx.rect(...box(p))
      ctx.fill('evenodd')
      break
  }
  ctx.restore()
}

/** Draws base and then every op, in order, onto ctx (whose canvas is sized to the base). */
export function render(ctx: Ctx, base: CanvasImageSource, ops: Op[]) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.drawImage(base, 0, 0)
  for (const op of ops) drawOp(ctx, op)
}

export const nextStep = (ops: Op[]) => ops.filter((o) => o.kind === 'step').length + 1

/** The area an op covers (x, y, w, h), for the selection frame and hit testing. */
export function bounds(ctx: Ctx, op: Op): Box {
  const { kind, pts: p, width: w } = op
  if (kind === 'text') {
    ctx.save()
    ctx.font = font(textSize(w))
    const tw = ctx.measureText(op.text ?? '').width
    ctx.restore()
    return [p[0], p[1], tw, textSize(w) * 1.15]
  }
  if (kind === 'callout') return calloutBox(ctx, op)
  if (kind === 'stamp') {
    const s = stampSize(w)
    return [p[0] - s / 2, p[1] - s / 2, s, s]
  }
  if (kind === 'step') {
    const r = Math.max(14, w * 4)
    return [p[0] - r, p[1] - r, r * 2, r * 2]
  }
  const xs = p.filter((_, i) => i % 2 === 0)
  const ys = p.filter((_, i) => i % 2 === 1)
  const pad = kind === 'highlight' || kind === 'blur' || kind === 'magnify' || kind === 'spotlight' ? 0 : w / 2
  const x = Math.min(...xs) - pad
  const y = Math.min(...ys) - pad
  return [x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y]
}

function nearSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1
  const dy = y2 - y1
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** True when the point (image px) is on the op; lines count within their width plus `slop`. */
export function hit(ctx: Ctx, op: Op, x: number, y: number, slop = 6) {
  const p = op.pts
  if (op.rot && canRotate(op.kind)) [x, y] = unrotate(ctx, op, x, y)
  if (op.kind === 'line' || op.kind === 'arrow' || op.kind === 'pen') {
    for (let i = 0; i + 3 < p.length; i += 2)
      if (nearSegment(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= op.width / 2 + slop) return true
    return false
  }
  const [bx, by, bw, bh] = bounds(ctx, op)
  if (op.kind === 'callout' && p.length > 3 && nearSegment(x, y, bx + bw / 2, by + bh / 2, p[2], p[3]) <= slop) return true
  return x >= bx - slop && x <= bx + bw + slop && y >= by - slop && y <= by + bh + slop
}

/** Index of the topmost op under the point, or -1. */
export function topHit(ctx: Ctx, ops: Op[], x: number, y: number) {
  for (let i = ops.length - 1; i >= 0; i--) if (hit(ctx, ops[i], x, y)) return i
  return -1
}

export const moveOp = (op: Op, dx: number, dy: number): Op => ({ ...op, pts: op.pts.map((v, i) => v + (i % 2 ? dy : dx)) })

const center = (b: Box) => [b[0] + b[2] / 2, b[1] + b[3] / 2]

/** The point (x, y) in the op's own unrotated frame. */
export function unrotate(ctx: Ctx, op: Op, x: number, y: number) {
  const [cx, cy] = center(bounds(ctx, op))
  const c = Math.cos(-(op.rot ?? 0))
  const s = Math.sin(-(op.rot ?? 0))
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
}

/** The box resize handles sit on: the drawn area for text-like ops, the points' extent for the rest. */
export function frame(ctx: Ctx, op: Op): Box {
  if (sized(op.kind)) return bounds(ctx, op)
  const p = op.pts
  const xs = p.filter((_, i) => i % 2 === 0)
  const ys = p.filter((_, i) => i % 2 === 1)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
}

/** A frame after dragging one of its handles (n, ne, e, ... ) by dx, dy. */
export function dragFrame(f: Box, handle: string, dx: number, dy: number): Box {
  let [x, y, w, h] = f
  if (handle.includes('w')) (x += dx), (w -= dx)
  if (handle.includes('e')) w += dx
  if (handle.includes('n')) (y += dy), (h -= dy)
  if (handle.includes('s')) h += dy
  return [x, y, Math.max(w, 2), Math.max(h, 2)]
}

/** The op stretched from frame `from` to frame `to`; text-like ops scale their size with the height instead. */
export function resizeOp(op: Op, from: Box, to: Box): Op {
  if (sized(op.kind)) {
    const k = from[3] > 0 ? to[3] / from[3] : 1
    const width = Math.max(1, Math.min(30, Math.round(op.width * k * 10) / 10))
    const anchor = op.kind === 'stamp' || op.kind === 'step' ? center(to) : [to[0], to[1]]
    return { ...op, width, pts: [anchor[0], anchor[1], ...op.pts.slice(2)] }
  }
  const sx = from[2] > 0 ? to[2] / from[2] : 1
  const sy = from[3] > 0 ? to[3] / from[3] : 1
  return { ...op, pts: op.pts.map((v, i) => (i % 2 ? to[1] + (v - from[1]) * sy : to[0] + (v - from[0]) * sx)) }
}

/** Resizes by dragging `handle` (dx, dy in the op's own unrotated frame); the opposite side stays where it is on screen. */
export function resizeBy(ctx: Ctx, op: Op, from: Box, handle: string, dx: number, dy: number): Op {
  const next = resizeOp(op, from, dragFrame(from, handle, dx, dy))
  const r = op.rot && canRotate(op.kind) ? op.rot : 0
  // the fixed point (opposite handle) on screen, around the frame's centre, which is also the rotation centre
  const fixed = (b: Box) => {
    const ax = b[0] + b[2] * (handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5)
    const ay = b[1] + b[3] * (handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5)
    const [cx, cy] = center(b)
    return [cx + (ax - cx) * Math.cos(r) - (ay - cy) * Math.sin(r), cy + (ax - cx) * Math.sin(r) + (ay - cy) * Math.cos(r)]
  }
  const [x0, y0] = fixed(from)
  const [x1, y1] = fixed(frame(ctx, next))
  const [dx2, dy2] = [x0 - x1, y0 - y1]
  // a callout's tail keeps pointing at its spot
  if (op.kind === 'callout') return { ...next, pts: [next.pts[0] + dx2, next.pts[1] + dy2, ...next.pts.slice(2)] }
  return moveOp(next, dx2, dy2)
}

/** Reorders the selected ops; returns the new list and where the selected ones ended up. */
export function arrange(ops: Op[], sel: number[], how: 'front' | 'back' | 'forward' | 'backward') {
  const on = new Set(sel)
  let items = ops.map((op, i) => ({ op, s: on.has(i) }))
  if (how === 'front') items = [...items.filter((x) => !x.s), ...items.filter((x) => x.s)]
  else if (how === 'back') items = [...items.filter((x) => x.s), ...items.filter((x) => !x.s)]
  else if (how === 'forward')
    for (let i = items.length - 2; i >= 0; i--) {
      if (items[i].s && !items[i + 1].s) [items[i], items[i + 1]] = [items[i + 1], items[i]]
    }
  else
    for (let i = 1; i < items.length; i++) {
      if (items[i].s && !items[i - 1].s) [items[i], items[i - 1]] = [items[i - 1], items[i]]
    }
  return { ops: items.map((x) => x.op), sel: items.flatMap((x, i) => (x.s ? [i] : [])) }
}

/** Ops from a project file or the clipboard: drops anything that isn't a well-formed op. */
export function sanitizeOps(data: unknown): Op[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((o): Op[] => {
    if (!o || typeof o !== 'object') return []
    const { kind, color, width, pts, text, n, opacity, fill, round, fx, hollow, rot, zoom, dash, heads, seq } = o as Record<string, unknown>
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
    if (!KINDS.includes(kind as Kind) || typeof color !== 'string' || !num(width) || !Array.isArray(pts) || !pts.length || !pts.every(num)) return []
    return [{
      kind: kind as Kind, color: color.slice(0, 32), width: width as number, pts: pts as number[],
      ...(typeof text === 'string' && { text: text.slice(0, 2000) }), ...(num(n) && { n: n as number }),
      ...(num(opacity) && { opacity: opacity as number }), ...(fill === true && { fill: true }), ...(round === true && { round: true }), ...(hollow === true && { hollow: true }), ...((fx === 'outline' || fx === 'shadow' || fx === 'both') && { fx }),
      ...(num(rot) && { rot: rot as number }), ...(num(zoom) && { zoom: zoom as number }),
      ...((dash === 'dash' || dash === 'dot') && { dash }), ...(heads === 'both' && { heads }),
      ...((seq === 'upper' || seq === 'lower' || seq === 'roman') && { seq })
    }]
  })
}
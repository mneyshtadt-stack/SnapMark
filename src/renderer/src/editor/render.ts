// Pure drawing of annotation ops (port of v1 Python render()). Works on any 2D canvas context.
export type Kind = 'arrow' | 'rect' | 'ellipse' | 'line' | 'pen' | 'text' | 'highlight' | 'blur' | 'step' | 'callout' | 'stamp'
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
}
type Ctx = CanvasRenderingContext2D
type Box = [number, number, number, number]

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
  ctx.globalAlpha = op.opacity ?? 1
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = w
  ctx.lineCap = ctx.lineJoin = 'round'
  switch (kind) {
    case 'rect':
      if (op.fill) ctx.fillRect(...box(p))
      else ctx.strokeRect(...box(p))
      break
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
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2 - head * 0.8 * Math.cos(a), y2 - head * 0.8 * Math.sin(a))
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - head * Math.cos(a - 0.45), y2 - head * Math.sin(a - 0.45))
      ctx.lineTo(x2 - head * Math.cos(a + 0.45), y2 - head * Math.sin(a + 0.45))
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'text':
      ctx.font = font(textSize(w))
      ctx.textBaseline = 'top'
      ctx.fillText(op.text ?? '', p[0], p[1])
      break
    case 'callout': {
      const [x, y, bw, bh] = calloutBox(ctx, op)
      const [tx, ty] = [p[2] ?? x, p[3] ?? y]
      const cx = x + bw / 2
      const cy = y + bh / 2
      // tail: a triangle from the bubble's centre to the tip, drawn first so the bubble covers its base
      if (tx < x || tx > x + bw || ty < y || ty > y + bh) {
        const a = Math.atan2(ty - cy, tx - cx)
        const half = Math.min(bw, bh) / 3
        ctx.beginPath()
        ctx.moveTo(cx + half * Math.sin(a), cy - half * Math.cos(a))
        ctx.lineTo(tx, ty)
        ctx.lineTo(cx - half * Math.sin(a), cy + half * Math.cos(a))
        ctx.closePath()
        ctx.fill()
      }
      roundRect(ctx, x, y, bw, bh, Math.min(10, bh / 3))
      ctx.fill()
      ctx.fillStyle = ink(color)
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
      ctx.font = font(r)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(op.n ?? 1), p[0], p[1] + 1)
      break
    }
    case 'highlight':
      ctx.globalAlpha *= 90 / 255
      ctx.fillRect(...box(p))
      break
    case 'blur':
      pixelate(ctx, p)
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
  const pad = kind === 'highlight' || kind === 'blur' ? 0 : w / 2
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

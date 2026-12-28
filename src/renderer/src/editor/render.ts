// Pure drawing of annotation ops (port of v1 Python render()). Works on any 2D canvas context.
export type Kind =
  | 'arrow' | 'rect' | 'ellipse' | 'line' | 'pen' | 'text' | 'highlight' | 'blur' | 'step' | 'callout' | 'stamp' | 'magnify' | 'spotlight' | 'image'
export const KINDS: Kind[] = ['arrow', 'rect', 'ellipse', 'line', 'pen', 'text', 'highlight', 'blur', 'step', 'callout', 'stamp', 'magnify', 'spotlight', 'image']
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
  poly?: Poly // rect: drawn as this outline inside its box (Paint's shape gallery)
  fx?: Fx // text: white outline and/or soft shadow; callout: shadow or both; default none
  hollow?: boolean // callout: white bubble with a coloured border
  rot?: number // radians, around the op's centre (kinds in canRotate)
  zoom?: number // magnify factor, default 2
  dash?: Dash // stroke style for kinds in dashable, default solid
  heads?: 'end' | 'both' // arrow: where the heads go, default end
  seq?: Seq // step: how the number is written, default 1 2 3
  // rich properties
  shadow?: boolean // arrow, line, pen, rect, ellipse: soft drop shadow
  s0?: number // arrow: start head size, x the normal head; default 1 with heads 'both', else 0 (none)
  s1?: number // arrow: end head size, default 1; 0 = no head
  curve?: boolean // arrow: Bezier curve, pts[4], pts[5] is its control point
  font?: string // text, callout: font family (one of FONTS), default Arial
  bold?: boolean // text, callout: default true (SnapForge text was always bold)
  italic?: boolean
  under?: boolean // underline
  strike?: boolean // strikethrough
  align?: Align // text default left, callout default center
  bg?: string // text: box fill (default none); callout: bubble fill (default the colour)
  line?: string // text, callout: box outline colour (default none; a hollow callout uses its colour)
  tc?: string // callout: text colour (default black or white, whichever reads on the fill)
  pad?: number // text, callout: padding as a share of the font size (default 0.3 text box, 0.55 callout)
  shape?: CShape // callout: bubble shape, default 'round'
  img?: string // image: a picture pasted on top, as a data URL (decoded in `pictures`)
  mode?: Redact // blur (the Redact tool): solid box, pixelate or blur; missing = pixelate (projects before 2.11)
}
/** Decoded pictures of image ops by data URL: drawing can't wait, so the editor fills this before such an op is shown.
 *  shortcut: kept until the window closes (undo needs them), evict if someone pastes hundreds */
export const pictures = new Map<string, CanvasImageSource>()
/** How the Redact tool hides an area. Only solid is safe for text: pixelated or blurred large text can sometimes be read back. */
export type Redact = 'solid' | 'pixel' | 'blur'
export const REDACTS: Redact[] = ['solid', 'pixel', 'blur']
/** Paint-style outlines drawn inside a rect op's box. */
export type Poly = 'triangle' | 'right' | 'diamond' | 'pentagon' | 'hexagon' | 'arrowR' | 'arrowL' | 'arrowU' | 'arrowD' | 'star4' | 'star5' | 'star6' | 'heart' | 'lightning'
export const POLYS: Poly[] = ['triangle', 'right', 'diamond', 'pentagon', 'hexagon', 'arrowR', 'arrowL', 'arrowU', 'arrowD', 'star4', 'star5', 'star6', 'heart', 'lightning']
const regular = (n: number, star = 0) => Array.from({ length: n * (star ? 2 : 1) }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI * 2) / (n * (star ? 2 : 1))
  const r = star && i % 2 ? star : 1
  return [0.5 + 0.5 * r * Math.cos(a), 0.5 + 0.5 * r * Math.sin(a)]
})
const ARROW_R = [[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]]
/** Corner points of each outline in a unit box (heart is drawn with curves instead). */
export const POLY_PTS: Record<Exclude<Poly, 'heart'>, number[][]> = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  right: [[0, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  pentagon: regular(5),
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  arrowR: ARROW_R,
  arrowL: ARROW_R.map(([x, y]) => [1 - x, y]),
  arrowU: ARROW_R.map(([x, y]) => [y, 1 - x]),
  arrowD: ARROW_R.map(([x, y]) => [y, x]),
  star4: regular(4, 0.38),
  star5: regular(5, 0.38),
  star6: regular(6, 0.55),
  lightning: [[0.38, 0], [0.75, 0.33], [0.6, 0.4], [0.9, 0.68], [0.75, 0.74], [1, 1], [0.42, 0.79], [0.58, 0.72], [0.15, 0.48], [0.32, 0.41], [0, 0.18]]
}
/** Path of a Paint-style outline in box x, y, w, h. */
export function polyPath(ctx: Ctx, poly: Poly, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  if (poly === 'heart') {
    ctx.moveTo(x + w / 2, y + h)
    ctx.bezierCurveTo(x - w * 0.1, y + h * 0.55, x, y + h * 0.05, x + w * 0.25, y + h * 0.05)
    ctx.bezierCurveTo(x + w * 0.42, y + h * 0.05, x + w / 2, y + h * 0.2, x + w / 2, y + h * 0.28)
    ctx.bezierCurveTo(x + w / 2, y + h * 0.2, x + w * 0.58, y + h * 0.05, x + w * 0.75, y + h * 0.05)
    ctx.bezierCurveTo(x + w, y + h * 0.05, x + w * 1.1, y + h * 0.55, x + w / 2, y + h)
  } else POLY_PTS[poly].forEach(([u, v], i) => (i ? ctx.lineTo(x + u * w, y + v * h) : ctx.moveTo(x + u * w, y + v * h)))
  ctx.closePath()
}
/** Callout shapes: rounded box, box, oval, cloud, thought bubble (cloud with a trail of bubbles), box with a pointer line. */
export type CShape = 'round' | 'rect' | 'ellipse' | 'cloud' | 'thought' | 'line'
export const CSHAPES: CShape[] = ['round', 'rect', 'ellipse', 'cloud', 'thought', 'line']
// round shapes need a bigger outer box so the text box fits inside them
const grow = (sh?: CShape) => (sh === 'ellipse' ? 1.42 : sh === 'cloud' || sh === 'thought' ? 1.55 : 1)
export type Align = 'left' | 'center' | 'right'
export const FONTS = ['Arial', 'Segoe UI', 'Calibri', 'Verdana', 'Tahoma', 'Georgia', 'Times New Roman', 'Consolas', 'Comic Sans MS', 'Impact']
export type Dash = 'solid' | 'dash' | 'dot'
export type Fx = 'none' | 'outline' | 'shadow' | 'both'
export type Seq = 'num' | 'upper' | 'lower' | 'roman'
export const dashable = (k: Kind) => k === 'arrow' || k === 'rect' || k === 'ellipse' || k === 'line' || k === 'pen'
export const shadowable = dashable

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
export const canRotate = (k: Kind) => k === 'rect' || k === 'ellipse' || k === 'text' || k === 'stamp' || k === 'highlight' || k === 'image'
/** Kinds whose resize changes their size setting (text height) rather than their points. */
export const sized = (k: Kind) => k === 'text' || k === 'stamp' || k === 'step' || k === 'callout'
type Ctx = CanvasRenderingContext2D
export type Box = [number, number, number, number]

export function box(p: number[]): Box {
  const [x1, y1, x2, y2] = p
  return [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)]
}

const font = (size: number) => `bold ${size}px Arial, sans-serif`
/** The CSS font of a text or callout op at the given size. */
export const opFont = (op: Op, size: number) =>
  `${op.italic ? 'italic ' : ''}${op.bold === false ? '' : 'bold '}${size}px "${FONTS.includes(op.font ?? '') ? op.font : 'Arial'}", sans-serif`
const LH = 1.2 // line height, x font size
/** Lines of a text or callout op, their widest width, its font size, the text height and the box padding. */
function layout(ctx: Ctx, op: Op) {
  const size = textSize(op.width)
  const lines = (op.text ?? '').split('\n')
  ctx.save()
  ctx.font = opFont(op, size)
  const tw = Math.max(0, ...lines.map((l) => ctx.measureText(l).width))
  ctx.restore()
  const boxed = op.kind === 'callout' || !!op.bg || !!op.line
  const pad = boxed ? Math.round(size * (op.pad ?? (op.kind === 'callout' ? 0.55 : 0.3))) : 0
  return { size, lines, tw, pad, th: (lines.length - 1) * size * LH + size }
}
/** Writes the lines inside box b from `top`, aligned, with a white outline (text fx) and underline when asked. */
function writeLines(ctx: Ctx, op: Op, b: Box, size: number, lines: string[], pad: number, align: Align, top: number, outline: boolean) {
  ctx.font = opFont(op, size)
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  const x = align === 'left' ? b[0] + pad : align === 'right' ? b[0] + b[2] - pad : b[0] + b[2] / 2
  lines.forEach((l, i) => {
    const y = top + i * size * LH
    if (outline) ctx.strokeText(l, x, y)
    ctx.fillText(l, x, y)
    if (op.under && l) {
      const w = ctx.measureText(l).width
      const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
      ctx.fillRect(x0, y + size * 1.02, w, Math.max(1, size / 14))
    }
    if (op.strike && l) {
      const w = ctx.measureText(l).width
      const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
      ctx.fillRect(x0, y + size * 0.5, w, Math.max(1, size / 14))
    }
  })
}
/** A coordinate on the quadratic curve a -> (control c) -> b at t. */
const quad = (t: number, a: number, c: number, b: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b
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

/** The part of box p that lies on the canvas, in whole pixels, or null when under 2 px. */
function onCanvas(ctx: Ctx, p: number[]) {
  let [x, y, w, h] = box(p).map(Math.round)
  if (x < 0) (w += x), (x = 0)
  if (y < 0) (h += y), (y = 0)
  w = Math.min(w, ctx.canvas.width - x)
  h = Math.min(h, ctx.canvas.height - y)
  return w < 2 || h < 2 ? null : [x, y, w, h]
}
/** Pixel block size for a redaction: grows with the area (a 12 px grid over big text can be read back), shifted by the
 *  box position so two redactions of the same text don't line up. */
export const blockSize = (w: number, h: number, x = 0, y = 0) => Math.max(12, Math.round(Math.min(w, h) * 0.6)) + (((x + y) % 3) - 1)
/** Pixelates a region in place, in blocks that grow with the area. */
function pixelate(ctx: Ctx, p: number[]) {
  const r = onCanvas(ctx, p)
  if (!r) return
  const [x, y, w, h] = r
  const img = ctx.getImageData(x, y, w, h)
  const d = img.data
  const B = blockSize(w, h, x, y)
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

/** Strong blur in place: three box-blur passes each way (close to a Gaussian), radius a quarter of the box height. */
function blurArea(ctx: Ctx, p: number[]) {
  const r = onCanvas(ctx, p)
  if (!r) return
  const [x, y, w, h] = r
  const img = ctx.getImageData(x, y, w, h)
  const d = img.data
  const rad = Math.max(6, Math.round(Math.min(w, h) / 4))
  const tmp = new Float32Array(Math.max(w, h) * 4)
  const pass = (len: number, count: number, at: (line: number, i: number) => number) => {
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < len; i++) for (let c = 0; c < 4; c++) tmp[i * 4 + c] = d[at(line, i) + c]
      const sum = [0, 0, 0, 0]
      for (let i = -rad; i <= rad; i++) for (let c = 0; c < 4; c++) sum[c] += tmp[Math.min(len - 1, Math.max(0, i)) * 4 + c]
      for (let i = 0; i < len; i++) {
        for (let c = 0; c < 4; c++) d[at(line, i) + c] = sum[c] / (rad * 2 + 1)
        const out = Math.max(0, i - rad) * 4
        const inn = Math.min(len - 1, i + rad + 1) * 4
        for (let c = 0; c < 4; c++) sum[c] += tmp[inn + c] - tmp[out + c]
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    pass(w, h, (row, i) => (row * w + i) * 4)
    pass(h, w, (col, i) => (i * w + col) * 4)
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
  const { tw, pad, th } = layout(ctx, op)
  const k = grow(op.shape)
  return [op.pts[0], op.pts[1], Math.ceil((Math.ceil(tw) + pad * 2) * k), Math.ceil((Math.ceil(th) + pad * 2) * k)]
}

/** The outline of a callout's bubble in box x, y, w, h (size: the font size, for the cloud's bumps). */
function bubblePath(ctx: Ctx, sh: CShape, x: number, y: number, w: number, h: number, size: number) {
  const [cx, cy] = [x + w / 2, y + h / 2]
  ctx.beginPath()
  if (sh === 'rect' || sh === 'line') ctx.rect(x, y, w, h)
  else if (sh === 'ellipse') ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (sh === 'cloud' || sh === 'thought') {
    // bumps: curves between points on an ellipse, each bulging outwards up to about the box edge
    const n = Math.max(8, Math.round((w + h) / (size * 1.1)))
    const [rx, ry] = [(w / 2) * 0.86, (h / 2) * 0.86]
    ctx.moveTo(cx + rx, cy)
    for (let i = 1; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const m = ((i - 0.5) / n) * Math.PI * 2
      ctx.quadraticCurveTo(cx + rx * 1.32 * Math.cos(m), cy + ry * 1.32 * Math.sin(m), cx + rx * Math.cos(a), cy + ry * Math.sin(a))
    }
    ctx.closePath()
  } else {
    roundRect(ctx, x, y, w, h, Math.min(10, h / 3))
  }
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
  if (op.shadow && shadowable(kind)) {
    ctx.shadowColor = 'rgba(0,0,0,.4)'
    ctx.shadowBlur = Math.max(4, w * 1.5)
    ctx.shadowOffsetX = ctx.shadowOffsetY = Math.max(2, w * 0.6)
  }
  switch (kind) {
    case 'rect': {
      const [x, y, bw, bh] = box(p)
      if (op.poly) polyPath(ctx, op.poly, x, y, bw, bh)
      else if (op.round) roundRect(ctx, x, y, bw, bh, Math.min(bw, bh) / 4)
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
      const curve = op.curve && p.length >= 6
      const [cx, cy] = curve ? [p[4], p[5]] : [x1, y1]
      const a1 = Math.atan2(y2 - (curve ? cy : y1), x2 - (curve ? cx : x1)) // direction at the end tip
      const a0 = Math.atan2(y1 - (curve ? cy : y2), x1 - (curve ? cx : x2)) // direction at the start tip
      const base = Math.max(14, w * 4)
      const h1 = base * (op.s1 ?? 1)
      const h0 = base * (op.s0 ?? (op.heads === 'both' ? 1 : 0))
      ctx.beginPath()
      ctx.moveTo(x1 - h0 * 0.8 * Math.cos(a0), y1 - h0 * 0.8 * Math.sin(a0))
      if (curve) ctx.quadraticCurveTo(cx, cy, x2 - h1 * 0.8 * Math.cos(a1), y2 - h1 * 0.8 * Math.sin(a1))
      else ctx.lineTo(x2 - h1 * 0.8 * Math.cos(a1), y2 - h1 * 0.8 * Math.sin(a1))
      ctx.stroke()
      const tip = (x: number, y: number, a: number, head: number) => {
        if (head <= 0) return
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - head * Math.cos(a - 0.45), y - head * Math.sin(a - 0.45))
        ctx.lineTo(x - head * Math.cos(a + 0.45), y - head * Math.sin(a + 0.45))
        ctx.closePath()
        ctx.fill()
      }
      tip(x2, y2, a1, h1)
      tip(x1, y1, a0, h0)
      break
    }
    case 'text': {
      const { size, lines, pad } = layout(ctx, op)
      const b = bounds(ctx, op)
      if (op.fx === 'shadow' || op.fx === 'both') {
        ctx.shadowColor = 'rgba(0,0,0,.45)'
        ctx.shadowBlur = size / 6
        ctx.shadowOffsetY = size / 14
      }
      if (op.bg || op.line) {
        // a text box: its fill and outline carry the shadow, the words sit on top
        ctx.beginPath()
        ctx.rect(b[0], b[1], b[2], b[3])
        if (op.bg) (ctx.fillStyle = op.bg), ctx.fill()
        ctx.shadowColor = 'transparent'
        if (op.line) (ctx.strokeStyle = op.line), (ctx.lineWidth = Math.max(2, size / 10)), ctx.stroke()
        ctx.fillStyle = color
      }
      const outline = op.fx === 'outline' || op.fx === 'both'
      if (outline) {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = Math.max(2, size / 7)
      }
      writeLines(ctx, op, b, size, lines, pad, op.align ?? 'left', b[1] + pad, outline)
      break
    }
    case 'callout': {
      const [x, y, bw, bh] = calloutBox(ctx, op)
      const [tx, ty] = [p[2] ?? x, p[3] ?? y]
      const cx = x + bw / 2
      const cy = y + bh / 2
      const fillC = op.bg ?? (op.hollow ? '#ffffff' : color)
      const lineC = op.line ?? (op.hollow ? color : '')
      ctx.fillStyle = fillC
      if (lineC) {
        ctx.strokeStyle = lineC
        ctx.lineWidth = Math.max(2, textSize(w) / 8)
      }
      if (op.fx === 'shadow' || op.fx === 'both') {
        ctx.shadowColor = 'rgba(0,0,0,.4)'
        ctx.shadowBlur = textSize(w) / 4
        ctx.shadowOffsetY = textSize(w) / 10
      }
      const sh = op.shape ?? 'round'
      const { size, lines, pad, tw, th } = layout(ctx, op)
      // the pointer, drawn first so the bubble covers its base
      if (tx < x || tx > x + bw || ty < y || ty > y + bh) {
        const a = Math.atan2(ty - cy, tx - cx)
        if (sh === 'thought') {
          // three shrinking bubbles from the cloud's edge towards the spot
          const ex = cx + (bw / 2) * 0.9 * Math.cos(a)
          const ey = cy + (bh / 2) * 0.9 * Math.sin(a)
          for (const [t, r] of [[0.3, 0.32], [0.62, 0.22], [0.9, 0.13]]) {
            ctx.beginPath()
            ctx.arc(ex + (tx - ex) * t, ey + (ty - ey) * t, size * r, 0, Math.PI * 2)
            ctx.fill()
            if (lineC) ctx.stroke()
          }
        } else if (sh === 'line') {
          // a straight line from the box to the spot, with a dot on the spot
          ctx.save()
          ctx.strokeStyle = ctx.fillStyle = lineC || fillC
          ctx.lineWidth = Math.max(2, size / 9)
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.lineTo(tx, ty)
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(tx, ty, Math.max(3, size / 5), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        } else {
          const half = Math.min(bw, bh) / 3
          ctx.beginPath()
          ctx.moveTo(cx + half * Math.sin(a), cy - half * Math.cos(a))
          ctx.lineTo(tx, ty)
          ctx.lineTo(cx - half * Math.sin(a), cy + half * Math.cos(a))
          ctx.closePath()
          if (lineC) ctx.stroke()
          ctx.fill()
        }
      }
      bubblePath(ctx, sh, x, y, bw, bh, size)
      ctx.fill()
      ctx.shadowColor = 'transparent'
      if (lineC) ctx.stroke()
      ctx.fillStyle = op.tc ?? (op.hollow && !op.bg ? '#1b1f24' : ink(fillC))
      // the text box sits in the middle of the bubble (same as the bubble for the box shapes)
      const [iw, ih] = [Math.ceil(tw) + pad * 2, Math.ceil(th) + pad * 2]
      const ib: Box = [cx - iw / 2, cy - ih / 2, iw, ih]
      writeLines(ctx, op, ib, size, lines, pad, op.align ?? 'center', ib[1] + pad + 1, false)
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
      // solid: nothing of what was under it is left in the picture
      if (op.mode === 'solid') (ctx.globalAlpha = 1), (ctx.fillStyle = op.color), ctx.fillRect(...box(p))
      else if (op.mode === 'blur') blurArea(ctx, p)
      else pixelate(ctx, p)
      break
    case 'magnify': {
      magnify(ctx, p, op.zoom ?? 2)
      const [x, y, bw, bh] = box(p)
      ctx.beginPath()
      ctx.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    case 'image': {
      const pic = pictures.get(op.img ?? '')
      ctx.imageSmoothingQuality = 'high'
      if (pic) ctx.drawImage(pic, ...box(p))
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

/** One past the highest number in use, so deleting an earlier step never repeats a number. */
export const nextStep = (ops: Op[]) => ops.reduce((n, o) => (o.kind === 'step' ? Math.max(n, o.n ?? 1) : n), 0) + 1

/** The area an op covers (x, y, w, h), for the selection frame and hit testing. */
export function bounds(ctx: Ctx, op: Op): Box {
  const { kind, pts: p, width: w } = op
  if (kind === 'text') {
    const { tw, th, pad, size } = layout(ctx, op)
    // 0.15 x size under the last line leaves room for descenders, as before
    return [p[0], p[1], tw + pad * 2, th + size * 0.15 + pad * 2]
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
  const pad = kind === 'highlight' || kind === 'blur' || kind === 'magnify' || kind === 'spotlight' || kind === 'image' ? 0 : w / 2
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
  if (op.kind === 'arrow' && op.curve && p.length >= 6) {
    // the curve as 24 short segments
    let [px, py] = [p[0], p[1]]
    for (let i = 1; i <= 24; i++) {
      const t = i / 24
      const [qx, qy] = [quad(t, p[0], p[4], p[2]), quad(t, p[1], p[5], p[3])]
      if (nearSegment(x, y, px, py, qx, qy) <= op.width / 2 + slop) return true
      ;[px, py] = [qx, qy]
    }
    return false
  }
  if (op.kind === 'line' || op.kind === 'arrow' || op.kind === 'pen') {
    for (let i = 0; i + 3 < (op.kind === 'arrow' ? 4 : p.length); i += 2)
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
  const to = dragFrame(from, handle, dx, dy)
  if (op.kind === 'image' && handle.length === 2) {
    // a picture's corners keep its proportions; its sides stretch it
    const k = Math.max(to[2] / from[2], to[3] / from[3])
    ;[to[2], to[3]] = [from[2] * k, from[3] * k]
  }
  const next = resizeOp(op, from, to)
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
    const { kind, color, width, pts, text, n, opacity, fill, round, fx, hollow, rot, zoom, dash, heads, seq, shadow, s0, s1, curve, font, bold, italic, under, strike, align, poly, bg, line, tc, pad, shape, mode, img } = o as Record<string, unknown>
    const col = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v)
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
    if (!KINDS.includes(kind as Kind) || typeof color !== 'string' || !num(width) || !Array.isArray(pts) || !pts.length || !pts.every(num)) return []
    const pic = typeof img === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(img)
    if (kind === 'image' && (!pic || pts.length !== 4)) return []
    return [{
      kind: kind as Kind, color: color.slice(0, 32), width: width as number, pts: pts as number[],
      ...(typeof text === 'string' && { text: text.slice(0, 2000) }), ...(num(n) && { n: n as number }),
      ...(num(opacity) && { opacity: opacity as number }), ...(fill === true && { fill: true }), ...(round === true && { round: true }), ...(hollow === true && { hollow: true }), ...((fx === 'outline' || fx === 'shadow' || fx === 'both') && { fx }),
      ...(num(rot) && { rot: rot as number }), ...(num(zoom) && { zoom: zoom as number }),
      ...((dash === 'dash' || dash === 'dot') && { dash }), ...(heads === 'both' && { heads }),
      ...((seq === 'upper' || seq === 'lower' || seq === 'roman') && { seq }),
      ...(shadow === true && { shadow: true }), ...(curve === true && { curve: true }),
      ...(num(s0) && { s0: Math.min(4, Math.max(0, s0 as number)) }), ...(num(s1) && { s1: Math.min(4, Math.max(0, s1 as number)) }),
      ...(FONTS.includes(font as string) && { font: font as string }), ...(bold === false && { bold: false }),
      ...(italic === true && { italic: true }), ...(under === true && { under: true }), ...(strike === true && { strike: true }),
      ...(kind === 'rect' && POLYS.includes(poly as Poly) && { poly: poly as Poly }),
      ...((align === 'left' || align === 'center' || align === 'right') && { align }),
      ...(col(bg) && { bg: bg as string }), ...(col(line) && { line: line as string }), ...(col(tc) && { tc: tc as string }),
      ...(num(pad) && { pad: Math.min(2, Math.max(0, pad as number)) }),
      ...(CSHAPES.includes(shape as CShape) && shape !== 'round' && { shape: shape as CShape }),
      ...(kind === 'blur' && REDACTS.includes(mode as Redact) && { mode: mode as Redact }),
      ...(kind === 'image' && { img: img as string })
    }]
  })
}
// Whole-image operations for SnapForge. Each returns a new canvas and leaves its input alone.
// `make` creates canvases (the DOM by default; tests pass @napi-rs/canvas).
import { render, type Op } from './render'

type Canvas = HTMLCanvasElement
type Make = (w: number, h: number) => Canvas

const dom: Make = (w, h) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
const ctx2d = (c: Canvas) => c.getContext('2d')!

/** The image with its annotations drawn in. */
export function flatten(base: Canvas, ops: Op[], make = dom) {
  const c = make(base.width, base.height)
  render(ctx2d(c), base, ops)
  return c
}

/** A part of the image, clamped to its edges; null when nothing is left. */
export function crop(src: Canvas, x: number, y: number, w: number, h: number, make = dom) {
  const x0 = Math.max(0, Math.round(Math.min(x, x + w)))
  const y0 = Math.max(0, Math.round(Math.min(y, y + h)))
  const x1 = Math.min(src.width, Math.round(Math.max(x, x + w)))
  const y1 = Math.min(src.height, Math.round(Math.max(y, y + h)))
  if (x1 - x0 < 2 || y1 - y0 < 2) return null
  const c = make(x1 - x0, y1 - y0)
  ctx2d(c).drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0)
  return c
}

/** Windows OCR reads nothing from a small, tight crop: enlarge it (up to 4x, text about 100 px tall) and add a margin in its corner colour. */
export function forOcr(src: Canvas, make = dom) {
  const k = Math.max(1, Math.min(4, Math.round(100 / src.height), Math.floor(9000 / Math.max(src.width, src.height))))
  const m = 10 * k
  const c = make(src.width * k + 2 * m, src.height * k + 2 * m)
  const x = ctx2d(c)
  const [r, g, b] = ctx2d(src).getImageData(0, 0, 1, 1).data
  x.fillStyle = `rgb(${r},${g},${b})`
  x.fillRect(0, 0, c.width, c.height)
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, m, m, src.width * k, src.height * k)
  return c
}

export function rotate90(src: Canvas, clockwise: boolean, make = dom) {
  const c = make(src.height, src.width)
  const x = ctx2d(c)
  x.translate(clockwise ? c.width : 0, clockwise ? 0 : c.height)
  x.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2)
  x.drawImage(src, 0, 0)
  return c
}

export function flip(src: Canvas, horizontal: boolean, make = dom) {
  const c = make(src.width, src.height)
  const x = ctx2d(c)
  x.translate(horizontal ? c.width : 0, horizontal ? 0 : c.height)
  x.scale(horizontal ? -1 : 1, horizontal ? 1 : -1)
  x.drawImage(src, 0, 0)
  return c
}

export function resize(src: Canvas, w: number, h: number, make = dom) {
  const c = make(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  const x = ctx2d(c)
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** CSS filter for the live preview of `adjust` (same math, so what you see is what Apply gives). */
export const adjustFilter = (brightness: number, contrast: number) => `brightness(${1 + brightness / 100}) contrast(${1 + contrast / 100})`

/** Brightness and contrast, -100..100 each, 0 = unchanged; CSS brightness() then contrast() on each colour channel, alpha kept. */
export function adjust(src: Canvas, brightness: number, contrast: number, make = dom) {
  const c = make(src.width, src.height)
  const x = ctx2d(c)
  x.drawImage(src, 0, 0)
  const B = 1 + brightness / 100
  const C = 1 + contrast / 100
  const lut = new Uint8ClampedArray(256) // clamps and rounds, like CSS between filter steps
  for (let i = 0; i < 256; i++) lut[i] = (Math.min(255, i * B) - 127.5) * C + 127.5
  const img = x.getImageData(0, 0, c.width, c.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]]
    d[i + 1] = lut[d[i + 1]]
    d[i + 2] = lut[d[i + 2]]
  }
  x.putImageData(img, 0, 0)
  return c
}

/** A solid frame of `size` px around the image. */
/** Skew as in Paint: degrees -89..89 horizontally and vertically; the canvas grows to fit, new corners are white. */
export function skew(src: Canvas, degX: number, degY: number, make = dom) {
  const tx = Math.tan((degX * Math.PI) / 180), ty = Math.tan((degY * Math.PI) / 180)
  const w = src.width, h = src.height
  const c = make(Math.round(w + Math.abs(tx) * h), Math.round(h + Math.abs(ty) * w))
  const x = ctx2d(c)
  x.fillStyle = '#ffffff'
  x.fillRect(0, 0, c.width, c.height)
  x.setTransform(1, ty, tx, 1, tx < 0 ? -tx * h : 0, ty < 0 ? -ty * w : 0)
  x.drawImage(src, 0, 0)
  return c
}

/** Paint's Fill: the area of similar colour around x, y (4-connected, every channel within `tolerance`) takes `color`;
 *  an empty colour makes it transparent (keep it as PNG). */
export function floodFill(src: Canvas, px: number, py: number, color: string, tolerance = 24, make = dom) {
  const w = src.width, h = src.height
  const c = make(w, h)
  const x = ctx2d(c)
  x.drawImage(src, 0, 0)
  px = Math.floor(px); py = Math.floor(py)
  if (px < 0 || py < 0 || px >= w || py >= h) return c
  const img = x.getImageData(0, 0, w, h), d = img.data
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  const [r, g, b] = m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : [0, 0, 0]
  const a = color ? 255 : 0
  const at = (py * w + px) * 4, sr = d[at], sg = d[at + 1], sb = d[at + 2], sa = d[at + 3]
  const like = (i: number) => Math.abs(d[i] - sr) <= tolerance && Math.abs(d[i + 1] - sg) <= tolerance && Math.abs(d[i + 2] - sb) <= tolerance && Math.abs(d[i + 3] - sa) <= tolerance
  const seen = new Uint8Array(w * h)
  const stack = [py * w + px]
  seen[py * w + px] = 1
  while (stack.length) {
    const p = stack.pop()!
    const i = p * 4
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a
    const X = p % w
    for (const q of [X > 0 ? p - 1 : -1, X < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q]) { seen[q] = 1; if (like(q * 4)) stack.push(q) }
  }
  x.putImageData(img, 0, 0)
  return c
}

/** The transparent Eraser: a round-capped stroke through `pts` (x, y pairs) cut out of the picture. */
export function erase(src: Canvas, pts: number[], width: number, make = dom) {
  const c = make(src.width, src.height)
  const x = ctx2d(c)
  x.drawImage(src, 0, 0)
  x.globalCompositeOperation = 'destination-out'
  x.lineWidth = width
  x.lineCap = x.lineJoin = 'round'
  x.beginPath()
  x.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1])
  if (pts.length === 2 || (pts.length === 4 && pts[0] === pts[2] && pts[1] === pts[3])) x.lineTo(pts[0] + 0.01, pts[1]) // a click: one dot
  x.stroke()
  return c
}

export function border(src: Canvas, size: number, color: string, make = dom) {
  const c = make(src.width + size * 2, src.height + size * 2)
  const x = ctx2d(c)
  x.fillStyle = color
  x.fillRect(0, 0, c.width, c.height)
  x.drawImage(src, size, size)
  return c
}

/** A soft drop shadow on a transparent margin (keep it as PNG). */
export function shadow(src: Canvas, make = dom) {
  const m = { side: 24, top: 16, bottom: 36 }
  const c = make(src.width + m.side * 2, src.height + m.top + m.bottom)
  const x = ctx2d(c)
  x.save()
  x.shadowColor = 'rgba(0,0,0,0.38)'
  x.shadowBlur = 22
  x.shadowOffsetY = 8
  x.fillStyle = '#fff'
  x.fillRect(m.side, m.top, src.width, src.height)
  x.restore()
  x.drawImage(src, m.side, m.top)
  return c
}

/** The image with the strip between a and b removed: columns when vertical, rows otherwise; null if too little is left. */
export function cutOut(src: Canvas, a: number, b: number, vertical: boolean, make = dom) {
  const lim = vertical ? src.width : src.height
  const lo = Math.max(0, Math.round(Math.min(a, b)))
  const hi = Math.min(lim, Math.round(Math.max(a, b)))
  if (hi - lo < 1 || lim - (hi - lo) < 2) return null
  const { width: w, height: h } = src
  const c = vertical ? make(w - (hi - lo), h) : make(w, h - (hi - lo))
  const x = ctx2d(c)
  // zero-size source rects are skipped: some canvases throw on them
  if (vertical) {
    if (lo > 0) x.drawImage(src, 0, 0, lo, h, 0, 0, lo, h)
    if (w > hi) x.drawImage(src, hi, 0, w - hi, h, lo, 0, w - hi, h)
  } else {
    if (lo > 0) x.drawImage(src, 0, 0, w, lo, 0, 0, w, lo)
    if (h > hi) x.drawImage(src, 0, hi, w, h - hi, 0, lo, w, h - hi)
  }
  return c
}

/** Backgrounds for beautify: a colour, two colours (a 135° gradient), or none (transparent). */
export const BACKDROPS: { id: string; name: string; colors: string[] }[] = [
  { id: 'ocean', name: 'Ocean', colors: ['#4f8cff', '#7b5cff'] },
  { id: 'sunset', name: 'Sunset', colors: ['#ff8a5c', '#ff4f8b'] },
  { id: 'mint', name: 'Mint', colors: ['#34d399', '#0ea5e9'] },
  { id: 'peach', name: 'Peach', colors: ['#fde68a', '#fca5a5'] },
  { id: 'night', name: 'Night', colors: ['#1f2937', '#4b5563'] },
  { id: 'paper', name: 'Light gray', colors: ['#eef0f3'] },
  { id: 'white', name: 'White', colors: ['#ffffff'] },
  { id: 'none', name: 'Transparent', colors: [] }
]
export type Beautify = { pad: number; bg: string; radius: number; shadow: boolean; aspect: number | null }

/** The picture on a padded background with rounded corners and a soft shadow (CleanShot-style "background"). */
export function beautify(src: Canvas, o: Beautify, make = dom) {
  let w = src.width + o.pad * 2
  let h = src.height + o.pad * 2
  if (o.aspect) {
    // grow the shorter side so the whole picture has the ratio
    if (w / h < o.aspect) w = Math.round(h * o.aspect)
    else h = Math.round(w / o.aspect)
  }
  const c = make(w, h)
  const x = ctx2d(c)
  const bd = BACKDROPS.find((b) => b.id === o.bg) ?? BACKDROPS[0]
  if (bd.colors.length === 1) x.fillStyle = bd.colors[0]
  else if (bd.colors.length === 2) {
    const g = x.createLinearGradient(0, 0, w, h)
    g.addColorStop(0, bd.colors[0])
    g.addColorStop(1, bd.colors[1])
    x.fillStyle = g
  }
  if (bd.colors.length) x.fillRect(0, 0, w, h)
  const left = Math.round((w - src.width) / 2)
  const top = Math.round((h - src.height) / 2)
  const r = Math.min(o.radius, src.width / 2, src.height / 2)
  const shape = () => {
    x.beginPath()
    x.roundRect(left, top, src.width, src.height, r)
  }
  if (o.shadow) {
    x.save()
    x.shadowColor = 'rgba(0,0,0,0.35)'
    x.shadowBlur = Math.max(12, Math.min(48, o.pad * 0.6))
    x.shadowOffsetY = Math.max(4, Math.min(16, o.pad * 0.15))
    x.fillStyle = '#fff'
    shape()
    x.fill()
    x.restore()
  }
  x.save()
  shape()
  x.clip()
  x.drawImage(src, left, top)
  x.restore()
  return c
}

/** Remove background, step 1: the picture as the model's input, S×S RGB planes (ISNet: value/255 - 0.5). */
export function maskInput(src: Canvas, S: number, make = dom) {
  const c = make(S, S); const x = ctx2d(c)
  x.drawImage(src, 0, 0, S, S)
  const px = x.getImageData(0, 0, S, S).data, t = new Float32Array(3 * S * S)
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) t[k * S * S + i] = px[i * 4 + k] / 255 - 0.5
  return t
}

/** Remove background, step 2: the model's S×S confidence (0..1) as the picture's alpha; see-through parts stay so.
 *  Null when nothing is clearly a subject (a landscape): stretching an unsure mask only makes a haze. */
export function applyMask(src: Canvas, mask: ArrayLike<number>, S: number, make = dom) {
  let sure = 0
  for (let i = 0; i < S * S; i++) if (mask[i] > 0.5) sure++
  if (sure < S * S * 0.005) return null
  const m = make(S, S); const mx = ctx2d(m); const d = mx.createImageData(S, S)
  // below 0.1 fully gone, above 0.9 fully kept: no faint fog around the subject
  for (let i = 0; i < S * S; i++) d.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (mask[i] - 0.1) / 0.8)) * 255)
  mx.putImageData(d, 0, 0)
  const c = make(src.width, src.height); const x = ctx2d(c)
  x.drawImage(src, 0, 0)
  x.globalCompositeOperation = 'destination-in'
  x.drawImage(m, 0, 0, src.width, src.height)
  return c
}

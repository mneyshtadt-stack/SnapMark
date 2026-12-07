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

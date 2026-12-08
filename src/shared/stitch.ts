// Scrolling capture: joins screenshots of the same area taken between scroll steps into one tall picture.
// Pure (no Electron), so it is unit tested. Frames are 32-bit pixels, rows top to bottom, any channel order.

export type Frame = { data: Uint8Array; width: number; height: number }
export type Match = { same: true } | { same: false; top: number; bottom: number; shift: number }

const MIN_OVERLAP = 16 // rows the two frames must share
const px = (f: Frame) => new Uint32Array(f.data.buffer, f.data.byteOffset, f.width * f.height)

/** First and last column that differ between two frames of the same size, or null when they are identical. */
function changedColumns(a: Uint32Array, b: Uint32Array, w: number, h: number): [number, number] | null {
  let lo = w
  let hi = -1
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < lo; x++) if (a[row + x] !== b[row + x]) { lo = x; break }
    for (let x = w - 1; x > hi; x--) if (a[row + x] !== b[row + x]) { hi = x; break }
  }
  return hi < 0 ? null : [lo, hi]
}

/** One number per row (FNV-1a over the pixels in columns x0..x1, alpha ignored). */
export function rowHashes(p: Uint32Array, w: number, h: number, x0: number, x1: number): Uint32Array {
  const out = new Uint32Array(h)
  for (let y = 0; y < h; y++) {
    let v = 0x811c9dc5
    for (let i = y * w + x0, end = y * w + x1; i <= end; i++) v = Math.imul(v ^ (p[i] & 0xffffff), 16777619)
    out[y] = v >>> 0
  }
  return out
}

/** Row comparisons for one frame pair: `same(i, j)` = row i of a looks like row j of b, `flat(i)` = row i of a looks like the row above. */
type Rows = { same: (i: number, j: number) => boolean; flat: (i: number) => boolean }

/** Exact rows: a hash per row over columns x0..x1. */
function exactRows(pa: Uint32Array, pb: Uint32Array, w: number, h: number, x0: number, x1: number): Rows {
  const ha = rowHashes(pa, w, h, x0, x1)
  const hb = rowHashes(pb, w, h, x0, x1)
  return { same: (i, j) => ha[i] === hb[j], flat: (i) => ha[i] === ha[i - 1] }
}

/** Brightness of each row in `n` column blocks: survives text being redrawn with other anti-aliasing (a page that
 *  re-layers on scroll), which changes every glyph a little and defeats exact rows. */
function rowShades(p: Uint32Array, w: number, h: number, x0: number, x1: number, n: number): Float32Array {
  const cols = x1 - x0 + 1
  const out = new Float32Array(h * n)
  const count = new Float32Array(n)
  for (let x = 0; x < cols; x++) count[Math.floor((x * n) / cols)]++
  for (let y = 0; y < h; y++)
    for (let x = 0; x < cols; x++) {
      const v = p[y * w + x0 + x]
      out[y * n + Math.floor((x * n) / cols)] += ((v & 255) + ((v >> 8) & 255) * 2 + ((v >> 16) & 255)) / 4
    }
  for (let y = 0; y < h; y++) for (let k = 0; k < n; k++) if (count[k]) out[y * n + k] /= count[k]
  return out
}
/** Rows compared by shade: 64 blocks, or blocks at least `minBlock` px wide. */
function shadeRows(pa: Uint32Array, pb: Uint32Array, w: number, h: number, x0: number, x1: number, tol: number, minBlock = 1): Rows {
  const n = Math.max(1, Math.min(64, Math.floor((x1 - x0 + 1) / minBlock)))
  const sa = rowShades(pa, w, h, x0, x1, n)
  const sb = rowShades(pb, w, h, x0, x1, n)
  const near = (s: Float32Array, i: number, t: Float32Array, j: number) => {
    for (let k = 0; k < n; k++) if (Math.abs(s[i * n + k] - t[j * n + k]) > tol) return false
    return true
  }
  return { same: (i, j) => near(sa, i, sb, j), flat: (i) => near(sa, i, sa, i - 1) }
}

/**
 * How far the content moved up from frame a to frame b, plus how many rows stay put at the top (a sticky header) and
 * the bottom (a footer), which are left out of the search; columns that never change (a fixed sidebar) are ignored, and
 * so is a strip on the right (the scrollbar moves). `expect` breaks ties in repeating content. null = no overlap found.
 * Exact rows first; if they find nothing, rows compared by shade (text redrawn with other anti-aliasing), then by
 * shade loosely: an app that isn't DPI aware is stretched by Windows, so it scrolls by part of a pixel and no row is
 * ever repeated exactly. The loose pass only takes a shift that clearly beats every other.
 */
export function matchFrames(a: Frame, b: Frame, scrollbar: number, expect = 0): Match | null {
  const { width: w, height: h } = a
  const pa = px(a)
  const pb = px(b)
  const cols = changedColumns(pa, pb, w, h)
  if (!cols) return { same: true }
  const x1 = cols[1] - cols[0] > 4 * scrollbar ? cols[1] - scrollbar : cols[1]
  return (
    search(exactRows(pa, pb, w, h, cols[0], x1), h, expect) ??
    search(shadeRows(pa, pb, w, h, cols[0], x1, 6), h, expect) ??
    search(shadeRows(pa, pb, w, h, cols[0], x1, 20, 24), h, expect, true)
  )
}

function search(rows: Rows, h: number, expect: number, distinct = false): Match | null {
  const same = rows.same
  const flatRow = new Uint8Array(h) // worked out once: the search asks for every row many times
  for (let i = 1; i < h; i++) flatRow[i] = rows.flat(i) ? 1 : 0
  const flat = (i: number) => flatRow[i] === 1
  let top = 0
  while (top < h && same(top, top)) top++
  if (top === h) return { same: true } // only the scrollbar moved
  let bottom = 0
  while (bottom < h - top && same(h - 1 - bottom, h - 1 - bottom)) bottom++
  const end = h - bottom
  // Only rows that differ from the row above count (blank or flat rows match at any shift), and the change itself must
  // line up: the row and the one above it, or a flat band would match anywhere inside it. Half of them is enough, so an
  // animation, video or see-through bar in the area doesn't break the match; the shift with the most wins.
  const score = (s: number, from: number, to: number) => {
    let rows = 0
    let hits = 0
    for (let i = from; i < to; i++) {
      if (flat(i)) continue
      rows++
      if (same(i, i - s) && (distinct || same(i - 1, i - s - 1))) hits++ // loose: a part-pixel shift rarely keeps two rows
    }
    return hits >= (distinct ? 8 : 2) && hits >= rows * (distinct ? 0.15 : 0.5) ? hits : 0
  }
  let best: { shift: number; score: number } | null = null
  const scores: number[] = []
  // a flat band at an edge also looks static, which only narrows the search; a full screen has plenty of rows left
  for (let s = 1; s <= end - top - MIN_OVERLAP; s++) {
    const hits = (scores[s] = score(s, top + s + 1, end))
    if (!hits) continue
    const better = !best || hits > best.score || (hits === best.score && expect > 0 && Math.abs(s - expect) < Math.abs(best.shift - expect))
    if (better) best = { shift: s, score: hits }
  }
  // the loose pass: few rows survive a part-pixel shift, so it asks for fewer, but the shifts next to the best (half a
  // pixel either way) must be the only ones that score: any other shift must score under a third of the best
  if (best && distinct && scores.some((v, s) => Math.abs(s - best!.shift) > 3 && v * 3 > best!.score)) return null
  // nothing moved if the changes line up best where they were: only an animation changed (the end of the page)
  const still = score(0, 1, h)
  if (still && (!best || still >= best.score)) return { same: true }
  return best && { same: false, top, bottom, shift: best.shift }
}

/** Collects frames in scroll order and builds the tall picture. */
export class Stitcher {
  private parts: Uint8Array[] = []
  private last: Frame
  private end = -1 // in `last`'s rows: everything above has been added
  private rows = 0
  constructor(first: Frame, private scrollbar: number) {
    this.last = first
  }
  get height() {
    return this.rows + (this.end < 0 ? this.last.height : this.last.height - this.end)
  }
  /** 'same' = nothing moved (the end of the page), 'none' = no overlap (scrolled too far), else the rows it moved. */
  add(f: Frame, expect = 0): 'same' | 'none' | number {
    const m = matchFrames(this.last, f, this.scrollbar, expect)
    if (!m) return 'none'
    if (m.same) return 'same'
    const h = f.height
    if (this.end < 0) this.take(this.last, 0, (this.end = h - m.bottom)) // the first frame, footer left for the end
    const start = this.end - m.shift
    const stop = h - m.bottom
    if (stop > start) this.take(f, start, stop)
    this.end = Math.max(start, stop)
    this.last = f
    return m.shift
  }
  private take(f: Frame, y0: number, y1: number) {
    const row = f.width * 4
    this.parts.push(f.data.slice(y0 * row, y1 * row))
    this.rows += y1 - y0
  }
  /** The joined picture: everything added, then the rest of the last frame (a footer stays at the bottom). */
  result(): Frame {
    const f = this.last
    const row = f.width * 4
    const tail = this.end < 0 ? f.data : f.data.subarray(this.end * row)
    const out = new Uint8Array(this.rows * row + tail.length)
    let at = 0
    for (const p of this.parts) (out.set(p, at), (at += p.length))
    out.set(tail, at)
    return { data: out, width: f.width, height: out.length / row }
  }
}

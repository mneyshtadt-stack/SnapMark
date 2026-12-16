// SnapForge's print preview: where the picture (or its copies) goes on one page, in millimetres.
// The preview draws this layout and main prints the same numbers, so what you see is what prints.

export type Paper = 'A4' | 'Letter'
export const PAPERS: Record<Paper, [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4] }

export type PrintOptions = {
  paper: Paper
  landscape: boolean
  /** top, right, bottom, left */
  margins: [number, number, number, number]
  /** true: as large as fits; false: `scale` % of its size on screen (96 pixels per inch) */
  fit: boolean
  scale: number
  /** copies across and down the page */
  cols: number
  rows: number
  /** space between copies */
  gap: number
}
export const DEFAULT_PRINT: PrintOptions = { paper: 'A4', landscape: false, margins: [12, 12, 12, 12], fit: true, scale: 100, cols: 1, rows: 1, gap: 5 }

export type Box = { x: number; y: number; w: number; h: number }
export type PrintLayout = { page: [number, number]; area: Box; cells: Box[]; shrunk: boolean }

const num = (v: unknown, min: number, max: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : dflt)
const int = (v: unknown, min: number, max: number, dflt: number) => Math.round(num(v, min, max, dflt))

/** Options from storage or the renderer, made safe: unknown values fall back to the defaults. */
export function cleanPrint(o: unknown): PrintOptions {
  const p = (o && typeof o === 'object' ? o : {}) as Partial<Record<keyof PrintOptions, unknown>>
  const m = Array.isArray(p.margins) && p.margins.length === 4 ? p.margins : DEFAULT_PRINT.margins
  return {
    paper: p.paper === 'Letter' ? 'Letter' : 'A4',
    landscape: p.landscape === true,
    margins: m.map((v, i) => num(v, 0, 100, DEFAULT_PRINT.margins[i])) as PrintOptions['margins'],
    fit: p.fit !== false,
    scale: num(p.scale, 1, 1000, 100),
    cols: int(p.cols, 1, 10, 1),
    rows: int(p.rows, 1, 10, 1),
    gap: num(p.gap, 0, 50, DEFAULT_PRINT.gap)
  }
}

/** The page, its printable area and one box per copy for a picture of w x h pixels. No cells when the margins leave no room. */
export function printLayout(opts: PrintOptions, w: number, h: number): PrintLayout {
  const o = cleanPrint(opts)
  const [pw, ph] = PAPERS[o.paper]
  const page: [number, number] = o.landscape ? [ph, pw] : [pw, ph]
  const [mt, mr, mb, ml] = o.margins
  const area = { x: ml, y: mt, w: page[0] - ml - mr, h: page[1] - mt - mb }
  const cw = (area.w - o.gap * (o.cols - 1)) / o.cols
  const ch = (area.h - o.gap * (o.rows - 1)) / o.rows
  if (cw <= 0 || ch <= 0 || w <= 0 || h <= 0) return { page, area, cells: [], shrunk: false }
  const fit = Math.min(cw / w, ch / h) // mm per pixel that fills a cell
  const want = (25.4 / 96) * (o.scale / 100)
  const k = o.fit ? fit : Math.min(fit, want)
  const iw = w * k
  const ih = h * k
  const cells: Box[] = []
  for (let r = 0; r < o.rows; r++)
    for (let c = 0; c < o.cols; c++)
      cells.push({ x: area.x + c * (cw + o.gap) + (cw - iw) / 2, y: area.y + r * (ch + o.gap) + (ch - ih) / 2, w: iw, h: ih })
  return { page, area, cells, shrunk: !o.fit && want > fit }
}

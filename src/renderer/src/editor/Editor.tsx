import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  arrange, box, canRotate, CSHAPES, dashable, drawOp, FONTS, frame, ink, moveOp, nextStep, opFont, pictures, polyPath, POLYS, REDACTS, render, resizeBy, sanitizeOps, shadowable, sized, textSize, topHit,
  type Align, type Box, type CShape, type Dash, type Fx, type Kind, type Op, type Poly, type Redact, type Seq
} from './render'
import Logo from '../Logo'
import { FEATURES, findFeatures, POPULAR, type Feature } from './find'
import PrintPreview from './PrintPreview'
import { adjust, adjustFilter, BACKDROPS, beautify, border, crop, cutOut, erase, flatten, flip, floodFill, forOcr, resize, rotate90, shadow, skew, type Beautify } from './image'

// SnapForge: SnapMark's editor. Annotations stay editable objects until an image operation merges them in;
// a .snapforge project keeps them editable on disk.
type Tool =
  | 'select' | 'pan' | 'arrow' | 'text' | 'callout' | 'shape' | 'stamp' | 'highlight' | 'blur' | 'step' | 'pen'
  | 'magnify' | 'spotlight' | 'crop' | 'ocr' | 'measure' | 'fill' | 'eraser'
type Shape = 'rect' | 'round' | 'ellipse' | 'line' | Poly
type Style = {
  color: string; width: number; opacity: number; fill: boolean; dash: Dash; heads: 'end' | 'both'; seq: Seq; fx: Fx; hollow: boolean
  // rich properties: arrow shadow / head sizes / curve; text and callout font, alignment and box colours ('' = none or automatic)
  shadow: boolean; s0: number; s1: number; curve: boolean
  font: string; bold: boolean; italic: boolean; under: boolean; strike: boolean; align: Align | ''; bg: string; line: string; tc: string; pad: number // pad < 0: default
  cshape: CShape // callout bubble shape
  redact: Redact // Redact tool: solid box (default, safe), pixelate or blur
}
type Cut = 'crop' | 'cols' | 'rows' // crop tool: keep an area, or cut out a vertical / horizontal strip
type Snapshot = { base: HTMLCanvasElement; ops: Op[] }
type TextEdit = { x: number; y: number; value: string; tip?: number[]; replace?: number }
type Recent = { path: string; thumb: string }
type MenuItem = [label: string, run: () => void, disabled?: boolean, keys?: string] | null // null = separator
type Page = { y: number; h: number } // a PDF page in the picture (image px)
type Start = { dataUrl: string; path: string; ops?: unknown; auto?: boolean; pages?: Page[]; view?: boolean }
type Drag =
  | { mode: 'move'; x0: number; y0: number; start: Snapshot; moved: boolean }
  | { mode: 'resize'; handle: string; x0: number; y0: number; start: Snapshot; orig: Op; frame: Box; moved: boolean; lifted?: boolean }
  | { mode: 'bend'; start: Snapshot; orig: Op; moved: boolean }
  | { mode: 'rotate'; start: Snapshot; orig: Op; cx: number; cy: number; moved: boolean; lifted?: boolean }
  | { mode: 'marquee'; x0: number; y0: number; keep: number[] }

const I = (d: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: I(<path d="M5 3l10 6.5-4.5 1L8.5 15z" />) },
  { id: 'pan', label: 'Pan', key: 'Space', icon: I(<path d="M7 10.5V5a1.25 1.25 0 0 1 2.5 0v4.5m0-1V3.75a1.25 1.25 0 0 1 2.5 0V9m0-4a1.25 1.25 0 0 1 2.5 0v5m0-2.5a1.25 1.25 0 0 1 2.5 0V12a5.5 5.5 0 0 1-5.5 5.5H11c-2 0-3.3-.9-4.4-2.3L3.9 11.8a1.3 1.3 0 0 1 2-1.6L7 11.5" />) },
  { id: 'arrow', label: 'Arrow', key: 'A', icon: I(<><path d="M4 16L15 5" /><path d="M8 5h7v7" /></>) },
  { id: 'text', label: 'Text', key: 'T', icon: I(<path d="M4 5V3.5h12V5M10 3.5v13M7.5 16.5h5" />) },
  { id: 'callout', label: 'Callout', key: 'C', icon: I(<path d="M3.5 4h13v8.5H9l-4 3.5v-3.5H3.5z" />) },
  { id: 'shape', label: 'Shape', key: 'R', icon: I(<><rect x="2.5" y="4" width="9" height="8" rx="1" /><circle cx="13" cy="12.5" r="4.5" /></>) },
  { id: 'stamp', label: 'Stamp', key: 'K', icon: I(<path d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7z" />) },
  { id: 'step', label: 'Step', key: 'S', icon: I(<><circle cx="10" cy="10" r="7" /><path d="M9 7.5l1.5-1v7" /></>) },
  { id: 'fill', label: 'Fill', key: 'F', icon: I(<><path d="M4 9.5L9.5 4l6 6-5.5 5.5z" /><path d="M8 2.5L9.5 4" /><path d="M16.5 13.5c0 1.2.7 2.5 1.5 2.5s1-1.3 1-2.5l-1-2z" /></>) },
  { id: 'eraser', label: 'Eraser', key: 'E', icon: I(<><path d="M8 16.5L3.5 12a1.5 1.5 0 0 1 0-2.1L10 3.4a1.5 1.5 0 0 1 2.1 0l4.5 4.5a1.5 1.5 0 0 1 0 2.1L10 16.5z" /><path d="M6.5 7l6.5 6.5M8 16.5h9" /></>) },
  { id: 'pen', label: 'Pen', key: 'P', icon: I(<path d="M3 15c3-1 3-6 6-6s2 5 5 5 3-4 3-4" />) },
  { id: 'highlight', label: 'Highlight', key: 'H', icon: I(<><path d="M12.5 3l4.5 4.5-6.5 6.5-4.5-4.5z" /><path d="M6 9.5L3 16.5h5l2-2" /></>) },
  { id: 'blur', label: 'Redact', key: 'B', icon: I(<><rect x="3" y="5" width="14" height="10" rx="1.5" /><path d="M6 8.5h8M6 11.5h5" strokeWidth="2.6" /></>) },
  { id: 'magnify', label: 'Magnify', key: 'M', icon: I(<><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.5 12.5L17 17M6.5 8.5h4M8.5 6.5v4" /></>) },
  { id: 'spotlight', label: 'Spotlight', key: 'L', icon: I(<><rect x="2.5" y="2.5" width="15" height="15" rx="1.5" strokeDasharray="2 2" /><rect x="6.5" y="6.5" width="7" height="7" rx="1" /></>) },
  { id: 'crop', label: 'Crop', key: 'X', icon: I(<path d="M5.5 2v12.5H18M2 5.5h12.5V18" />) },
  { id: 'ocr', label: 'Grab text', key: 'G', icon: I(<><path d="M2.5 6V3.5H5M15 3.5h2.5V6M17.5 14v2.5H15M5 16.5H2.5V14" /><path d="M7 7h6M10 7v6.5" /></>) },
  { id: 'measure', label: 'Measure', key: 'U', icon: I(<><path d="M3 13.5L13.5 3l3.5 3.5L6.5 17z" /><path d="M6 10.5l1.5 1.5M8.5 8l1.5 1.5M11 5.5l1.5 1.5" /></>) }
]
// rail groups: pick | draw | hide or emphasize | edit (a line between groups)
const GROUP: Record<Tool, number> = {
  select: 0, pan: 0, arrow: 1, text: 1, callout: 1, shape: 1, stamp: 1, step: 1, pen: 1, fill: 1, eraser: 1,
  highlight: 2, blur: 2, magnify: 2, spotlight: 2, crop: 3, ocr: 3, measure: 3
}
// one line under the tool name in the panel
const TIPS: Record<Tool, string> = {
  select: 'Click an object to change it, Shift+click to add, drag an empty area to pick several.',
  arrow: 'Drag on the picture to draw an arrow.',
  text: 'Click where the text goes, then type. Shift+Enter starts a new line.',
  callout: 'Drag from the spot to point at to where the bubble goes, then type.',
  shape: 'Drag to draw a box, oval, line or one of the shapes below.',
  stamp: 'Click to place a stamp.',
  step: 'Click to number the steps 1, 2, 3…',
  pen: 'Draw freehand.',
  fill: 'Click an area to fill it, and the similar colours around it, with the colour, as in Paint. Transparent makes it see-through.',
  eraser: 'Drag to paint over the picture in white, as in Paint. Transparent makes it see-through.',
  highlight: 'Drag over text to mark it.',
  blur: 'Drag over private details to hide them. Solid is the safe choice for text.',
  magnify: 'Drag to enlarge an area.',
  spotlight: 'Drag to keep an area bright and dim the rest.',
  crop: 'Drag the area to keep.',
  ocr: 'Drag around text to copy it as text. A click reads the whole image.',
  measure: 'Drag to measure a distance in pixels. Nothing is drawn on the picture.',
  pan: 'Drag to move around the picture. Hold Space to pan with any tool.'
}
// the toolbar order before 2.8.0: a saved copy of it is dropped, so the rail shows the new groups
const OLD_ORDER = 'select,arrow,text,callout,shape,stamp,highlight,blur,step,pen,magnify,spotlight,crop,ocr'
/** "16:02", "Yesterday" or "5.12" for a capture's file name (capture_YYYYMMDD_HHMMSS or SnapMark YYYY-MM-DD HH.MM.SS), else the file name. */
export function captureLabel(path: string, now = new Date()) {
  const m = /capture_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/.exec(path) ?? /SnapMark (\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2})/.exec(path)
  if (!m) return basename(path)
  const d = new Date(+m[1], +m[2] - 1, +m[3])
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - d.getTime()) / 864e5)
  return days === 0 ? `${m[4]}:${m[5]}` : days === 1 ? 'Yesterday' : `${+m[3]}.${+m[2]}`
}
const SHAPES: [Shape, string][] = [['rect', 'Box'], ['round', 'Rounded'], ['ellipse', 'Ellipse'], ['line', 'Line']]
// Paint's shape gallery: drawn as rect ops with a poly outline
const POLY_NAMES: Record<Poly, string> = {
  triangle: 'Triangle', right: 'Right triangle', diamond: 'Diamond', pentagon: 'Pentagon', hexagon: 'Hexagon', arrowR: 'Right arrow', arrowL: 'Left arrow',
  arrowU: 'Up arrow', arrowD: 'Down arrow', star4: 'Four-point star', star5: 'Five-point star', star6: 'Six-point star', heart: 'Heart', lightning: 'Lightning'
}
const isPoly = (s: string): s is Poly => (POLYS as string[]).includes(s)
/** A small picture of a shape for its button. */
function PolyIcon({ poly }: { poly: Poly }) {
  const draw = (c: HTMLCanvasElement | null) => {
    const g = c?.getContext('2d')
    if (!c || !g) return
    g.clearRect(0, 0, 40, 40)
    g.lineWidth = 3
    g.lineJoin = 'round'
    g.strokeStyle = getComputedStyle(c).color
    polyPath(g, poly, 4, 4, 32, 32)
    g.stroke()
  }
  return <canvas width={40} height={40} className="h-5 w-5" ref={draw} />
}
/** The op fields a shape choice sets: a rounded-sm box is a rect with round corners. */
const shapeOp = (s: Shape) => ({ kind: (s === 'round' || isPoly(s) ? 'rect' : s) as Kind, round: s === 'round', poly: isPoly(s) ? s : undefined })
// Text tool quick styles: [colour, effect], each in a small and a large size
const TEXT_QUICK: [string, Fx][] = [['#e5322d', 'both'], ['#7048e8', 'both'], ['#2f9e44', 'both'], ['#f08c00', 'both'], ['#1b1f24', 'both'], ['#57606a', 'outline'], ['#1b1f24', 'none'], ['#868e96', 'shadow']]
const TEXT_QUICK_ALL = [4, 8].flatMap((width) => TEXT_QUICK.map(([color, fx]) => ({ color, fx, width })))
// Callout tool quick styles: solid and white bubbles, with and without a shadow
const CALLOUT_QUICK = (['shadow', 'none'] as Fx[]).flatMap((fx) => [false, true].flatMap((hollow) =>
  ['#e5322d', '#7048e8', '#2f9e44', '#f08c00'].map((color) => ({ color, hollow, fx, width: 4 }))))
// Arrow tool quick styles: rows of standard, bold, two-headed and dashed arrows
const ARROW_QUICK = ([[4, 'end', 'solid'], [8, 'end', 'solid'], [4, 'both', 'solid'], [4, 'end', 'dash']] as [number, Style['heads'], Dash][]).flatMap(([width, heads, dash]) =>
  ['#e5322d', '#f08c00', '#2f9e44', '#1f6feb'].map((color) => ({ color, width, heads, dash })))
/** A small picture of what the tool draws, for the generic quick-style tiles. */
function glyph(k: Kind | Tool, color: string, bold: boolean, stamp: string) {
  const w = bold ? 5 : 2.5
  if (k === 'pen') return <path d="M4 18c5-10 9-10 12-3s7 7 12-4 4-4 6-2" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" />
  if (k === 'highlight') return <rect x="3" y={bold ? 7 : 9} width="32" height={bold ? 12 : 8} rx="2" fill={color} opacity=".45" />
  if (k === 'step') return <><circle cx="19" cy="13" r={bold ? 11 : 9} fill={color} /><text x="19" y="17.5" textAnchor="middle" fontSize="12" fontWeight="bold" fontFamily="Arial" fill={ink(color)}>1</text></>
  if (k === 'stamp') return <text x="19" y={bold ? 22 : 20} textAnchor="middle" fontSize={bold ? 24 : 18} fill={color}>{stamp}</text>
  if (k === 'magnify') return <><circle cx="19" cy="13" r="10" fill="none" stroke={color} strokeWidth={bold ? 4 : 2.5} /><path d="M15 13h8M19 9v8" stroke={color} strokeWidth="2" /></>
  if (k === 'line') return <path d="M4 20L34 6" stroke={color} strokeWidth={w} strokeLinecap="round" />
  return <rect x="5" y="5" width="28" height="16" rx="2" fill={bold ? color : 'none'} stroke={color} strokeWidth={bold ? 0 : 3} />
}
// Shape tool quick styles: [shape, colour, solid]
const SHAPE_QUICK: [Shape, string, boolean][] = [
  ['rect', '#e5322d', false], ['rect', '#2f9e44', false], ['rect', '#7048e8', false], ['rect', '#f08c00', false],
  ['ellipse', '#e5322d', false], ['ellipse', '#7048e8', false], ['round', '#2f9e44', false], ['round', '#f08c00', false],
  ['rect', '#1b1f24', true], ['rect', '#ffffff', true], ['rect', '#1b1f24', false], ['rect', '#ffffff', false]
]
const COLORS = ['#e5322d', '#f08c00', '#f5c400', '#2f9e44', '#1f6feb', '#7048e8', '#d6336c', '#1b1f24', '#868e96', '#ffffff']
const STAMPS = ['✔', '✖', '★', '!', '?', '♥', '⚠', '➜', '☺', '✎', '☐', '☑']
// quick styles: each colour as an outline and as a bold/solid version
const QUICK: Partial<Style>[] = ['#e5322d', '#f08c00', '#f5c400', '#2f9e44', '#1f6feb', '#1b1f24'].flatMap((color) => [
  { color, width: 4, fill: false, opacity: 1 },
  { color, width: 8, fill: true, opacity: 1 }
])
const DASHES: [Dash, string][] = [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']]
const HEADS: [Style['heads'], string][] = [['end', 'One end'], ['both', 'Both ends']]
const SEQS: [Seq, string][] = [['num', '1 2 3'], ['upper', 'A B C'], ['lower', 'a b c'], ['roman', 'I II III']]
const DEFAULT_STYLE: Style = {
  color: '#e5322d', width: 4, opacity: 1, fill: false, dash: 'solid', heads: 'end', seq: 'num', fx: 'none', hollow: false,
  shadow: false, s0: 1, s1: 1, curve: false, font: 'Arial', bold: true, italic: false, under: false, strike: false, align: '', bg: '', line: '', tc: '', pad: -1, cshape: 'round',
  redact: 'solid'
}
const REDACT_NAMES: [Redact, string][] = [['solid', 'Solid'], ['pixel', 'Pixelate'], ['blur', 'Blur']]
// Redact text: what OCR words to hide
const SECRETS: [string, RegExp][] = [
  ['email', /[\w.+-]+@[\w-]+(\.[\w-]+)+/g],
  ['phone', /\+?\d[\d ().-]{6,}\d/g],
  ['IP address', /\b\d{1,3}(\.\d{1,3}){3}\b/g],
  ['card number', /\b(\d{4}[ -]?){3}\d{4}\b/g],
  ['key or token', /\b[A-Za-z0-9_\-]{24,}\b/g]
]
/** Word boxes from OCR rows ("x y w h text", an empty row after each line) whose text matches SECRETS, merged per match. */
export function secretBoxes(ocr: string): Box[] {
  const out: Box[] = []
  for (const block of ocr.split(/\n\s*\n/)) {
    const words = block.split('\n').map((l) => /^(-?\d+) (-?\d+) (\d+) (\d+) (.*)$/.exec(l.trim())).filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4], text: m[5] }))
    let line = ''
    const at: number[] = []
    for (const w of words) (at.push(line.length), (line += w.text + ' '))
    for (const [, re] of SECRETS)
      for (const m of line.matchAll(re)) {
        const hit = words.filter((_, i) => at[i] < m.index! + m[0].length && at[i] + words[i].text.length > m.index!)
        if (!hit.length) continue
        const x0 = Math.min(...hit.map((w) => w.x)) - 2
        const y0 = Math.min(...hit.map((w) => w.y)) - 2
        out.push([x0, y0, Math.max(...hit.map((w) => w.x + w.w)) + 2 - x0, Math.max(...hit.map((w) => w.y + w.h)) + 2 - y0])
      }
  }
  return out
}
// callout shape picker: id, name, a small picture of the bubble and its pointer
const CALLOUT_SHAPES: [CShape, string, ReactNode][] = [
  ['round', 'Rounded', <path d="M5 2h16a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H11l-6 5 1-5H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z" />],
  ['rect', 'Rectangle', <path d="M2 2h22v13H11l-6 5 1-5H2z" />],
  ['ellipse', 'Oval', <path d="M13 1.5c6 0 11 3 11 7s-5 7-11 7c-1.3 0-2.6-.1-3.7-.4L4 20l2-5.6C3.6 13 2 11 2 8.5c0-4 5-7 11-7z" />],
  ['cloud', 'Cloud', <path d="M6 14a3.5 3.5 0 0 1-1-6.8A4 4 0 0 1 11.5 4a4.5 4.5 0 0 1 8 1.5A3.6 3.6 0 0 1 21 13a3 3 0 0 1-3 2h-5l-6 5 1.5-6z" />],
  ['thought', 'Thought', <><path d="M7 13a3.5 3.5 0 0 1-1-6.8A4 4 0 0 1 12.5 3a4.5 4.5 0 0 1 8 1.5A3.6 3.6 0 0 1 22 12a3 3 0 0 1-3 2H8z" /><circle cx="6" cy="17" r="1.6" /><circle cx="3.5" cy="20" r="1" /></>],
  ['line', 'Line', <><rect x="9" y="2" width="15" height="10" /><path d="M13 12L4 19" /><circle cx="3.5" cy="19.5" r="1.2" fill="currentColor" /></>]
]
const ALIGNS: [Align, string][] = [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]
const HEX = /^#[0-9a-f]{6}$/i
/** The op fields the style's text settings give a new text or callout (defaults left out). */
function textFields(st: Style, kind: Kind): Partial<Op> {
  return {
    ...(st.font !== 'Arial' && { font: st.font }), ...(!st.bold && { bold: false }), ...(st.italic && { italic: true }), ...(st.under && { under: true }), ...(st.strike && { strike: true }),
    ...(st.align && { align: st.align }), ...(st.bg && { bg: st.bg }), ...(st.line && { line: st.line }),
    ...(kind === 'callout' && st.tc && { tc: st.tc }), ...(st.pad >= 0 && { pad: st.pad }),
    ...(kind === 'callout' && st.cshape !== 'round' && { shape: st.cshape })
  }
}
/** A Bezier control point for a straight arrow: a quarter of its length off its middle. */
const bend = (p: number[]) => {
  const [x1, y1, x2, y2] = p
  return [(x1 + x2) / 2 - (y2 - y1) * 0.25, (y1 + y2) / 2 + (x2 - x1) * 0.25]
}
const DEFAULT_OP: Op = { kind: 'text', color: '#000', width: 4, pts: [0, 0] }
const SETTINGS_KEY = 'snapforge-settings' // tool settings, kept between sessions

/** Tool settings from the last session; anything missing or invalid falls back to the default. */
function savedSettings() {
  let s: Record<string, unknown> = {}
  try {
    s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {}
  } catch {
    /* corrupt: use defaults */
  }
  const st = (s.style ?? {}) as Record<string, unknown>
  const style: Style = { ...DEFAULT_STYLE }
  for (const k of Object.keys(style) as (keyof Style)[]) if (typeof st[k] === typeof style[k]) (style as Record<string, unknown>)[k] = st[k]
  style.width = Math.min(30, Math.max(1, style.width))
  style.opacity = Math.min(1, Math.max(0.1, style.opacity))
  if (!DASHES.some(([d]) => d === style.dash)) style.dash = 'solid'
  if (!HEADS.some(([d]) => d === style.heads)) style.heads = 'end'
  if (!SEQS.some(([d]) => d === style.seq)) style.seq = 'num'
  if (!['none', 'outline', 'shadow', 'both'].includes(style.fx)) style.fx = 'none'
  style.s0 = Math.min(3, Math.max(0, style.s0))
  style.s1 = Math.min(3, Math.max(0, style.s1))
  if (!FONTS.includes(style.font)) style.font = 'Arial'
  if (!['', 'left', 'center', 'right'].includes(style.align)) style.align = ''
  for (const c of ['bg', 'line', 'tc'] as const) if (style[c] && !HEX.test(style[c])) style[c] = ''
  style.pad = style.pad < 0 ? -1 : Math.min(1.5, style.pad)
  if (!CSHAPES.includes(style.cshape)) style.cshape = 'round'
  if (!REDACTS.includes(style.redact)) style.redact = 'solid'
  const shape: Shape = SHAPES.find(([id]) => id === s.shape)?.[0] ?? (isPoly(String(s.shape)) ? (s.shape as Poly) : 'rect')
  const stamp = STAMPS.find((x) => x === s.stamp) ?? '✔'
  // toolbar order the user dragged; unknown ids dropped
  const ids = TOOLS.map((t) => t.id)
  const saved = Array.isArray(s.order) && s.order.join() !== OLD_ORDER ? (s.order as unknown[]).filter((id): id is Tool => ids.includes(id as Tool)) : []
  const order = [...new Set(saved)]
  // a tool added later goes after the tool it follows by default (Pan after Select)
  for (const id of ids) if (!order.includes(id)) order.splice(ids.indexOf(id) && order.indexOf(ids[ids.indexOf(id) - 1]) + 1, 0, id)
  return { style, shape, stamp, order }
}

const NAMES: Record<Kind, string> = {
  arrow: 'Arrow', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', pen: 'Pen', text: 'Text', highlight: 'Highlight',
  blur: 'Redaction', step: 'Step', callout: 'Callout', stamp: 'Stamp', magnify: 'Magnify', spotlight: 'Spotlight', image: 'Picture'
}
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CURSOR: Record<string, string> = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' }
const isShape = (o: Op) => o.kind === 'rect' || o.kind === 'ellipse' || o.kind === 'line'

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p
/** "Pictures\SnapMark" rather than the whole path. */
const folderOf = (p: string) => {
  const dir = p.replace(/[\\/][^\\/]*$/, '')
  const m = /[\\/](Pictures|Desktop|Documents|Downloads|OneDrive[^\\/]*)([\\/].*)?$/i.exec(dir)
  return m ? `${m[1]}${m[2] ?? ''}` : dir
}
const time = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function toCanvas(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(src, 0, 0)
  return c
}

/** Where a resize handle sits on the selection frame. */
function handleStyle(h: string): React.CSSProperties {
  return {
    left: h.includes('w') ? 0 : h.includes('e') ? '100%' : '50%',
    top: h.includes('n') ? 0 : h.includes('s') ? '100%' : '50%',
    transform: 'translate(-50%, -50%)',
    cursor: CURSOR[h]
  }
}

const H3 = 'mb-2 text-xs font-semibold uppercase tracking-[.06em] text-fg-2'
const LABEL = 'mb-1.5 text-xs text-fg-2'
const ICON_BTN = 'grid h-9 w-9 place-items-center rounded-lg text-fg-2 hover:bg-hover disabled:text-fg-3 disabled:hover:bg-transparent'
const BTN = 'flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm hover:bg-hover disabled:opacity-40 disabled:hover:bg-surface'
const SMALL = 'flex h-8 items-center justify-center rounded-lg border border-line-strong bg-surface px-2 text-xs hover:bg-hover'
const NUM = 'h-8 w-full rounded-lg border border-line-strong px-2 text-sm'
const SEG = (on: boolean) => `h-7 flex-1 rounded-lg text-xs ${on ? 'bg-surface font-semibold shadow-[0_1px_3px_rgba(0,0,0,.15)]' : 'hover:bg-hover'}`
const ZOOMS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]

/** All white: a new picture, or what is left after cutting the whole picture. */
const isBlank = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.every((v) => v === 255)

/** A white picture of the same size. */
function blankLike(c: HTMLCanvasElement) {
  const blank = toCanvas(c, c.width, c.height)
  const g = blank.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, blank.width, blank.height)
  return blank
}

/** Decodes the pictures inside the ops, so they can be drawn at once; drops ops whose picture is damaged. */
async function withPictures(ops: Op[]) {
  await Promise.all(ops.map(async ({ img }) => {
    if (!img || pictures.has(img)) return
    const pic = new Image()
    pic.src = img
    await pic.decode().then(() => pictures.set(img, pic), () => {})
  }))
  return ops.filter((o) => !o.img || pictures.has(o.img))
}

export default function Editor() {
  const [base, setBase] = useState<HTMLCanvasElement | null>(null)
  const [ops, setOps] = useState<Op[]>([])
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  const [tool, setTool] = useState<Tool>(() => savedSettings().order[0] ?? 'arrow') // starts with the rail's first (top-left) tool
  const [init] = useState(savedSettings)
  const [shape, setShape] = useState<Shape>(init.shape)
  const [stamp, setStamp] = useState(init.stamp)
  const [style, setStyle] = useState<Style>(init.style)
  const [cut, setCut] = useState<Cut>('crop')
  const [sel, setSel] = useState<number[]>([])
  const [path, setPath] = useState('')
  const [draft, setDraft] = useState<Op | null>(null) // shape being dragged
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [text, setText] = useState<TextEdit | null>(null)
  const [zoom, setZoom] = useState(1)
  const [recent, setRecent] = useState<Recent[]>([])
  const [showRecent, setShowRecent] = useState(true)
  const [note, setNote] = useState<{ text: string; undo?: boolean; error?: boolean } | null>(null)
  const [rev, setRev] = useState(0) // bumps on every change of the picture or its objects
  const [savedRev, setSavedRev] = useState(0)
  const [auto, setAuto] = useState(false) // a capture: edits save themselves
  const [savedAt, setSavedAt] = useState('')
  const [saving, setSaving] = useState(false)
  const [measure, setMeasure] = useState<number[] | null>(null)
  const [pretty, setPretty] = useState<Beautify>({ pad: 48, bg: 'ocean', radius: 12, shadow: true, aspect: null })
  const [zoomMenu, setZoomMenu] = useState(false)
  const [railH, setRailH] = useState(() => innerHeight - 160) // the tool rail's height: labels, icons only, or columns of icons
  const loading = useRef(true)
  const loadedBase = useRef<HTMLCanvasElement | null>(null)
  const cutBlank = useRef<HTMLCanvasElement | null>(null) // the blank left by cutting the whole picture
  const [ocr, setOcr] = useState<{ busy: boolean; text: string; error?: string } | null>(null)
  const [size, setSize] = useState({ w: '', h: '', lock: true, pct: true }) // Resize fields: percent or pixels, as in Paint
  const [borderPx, setBorderPx] = useState(8)
  const [skewDeg, setSkewDeg] = useState({ x: '0', y: '0' }) // Skew fields, degrees
  const [grid, setGrid] = useState(false) // View gridlines (Ctrl+G), as in Paint
  const [clear, setClear] = useState(false) // Fill and Eraser make the picture transparent (PNG) instead of colour / white
  const [bgBusy, setBgBusy] = useState('') // Remove background: what it is doing, '' = idle
  const [panel, setPanel] = useState<'tool' | 'image'>('tool') // right panel tab
  const rail = useRef<HTMLElement>(null)
  useEffect(() => setPanel('tool'), [tool]) // picking a tool shows its settings
  const [borderColor, setBorderColor] = useState('#1b1f24') // Image > Add border
  const [loupe, setLoupe] = useState<{ x: number; y: number; cx: number; cy: number } | null>(null) // eyedropper magnifier: image and screen position
  // the eyedropper of a colour row: on until a pixel is clicked (or Esc); the click sets that row's colour, the tool stays
  const [dropper, setDropper] = useState<{ label: string; set: (hex: string) => void } | null>(null)
  // added after the others: the e2e test reads earlier state by hook position (scripts/e2e-forge.mjs __st)
  const [stripFolder, setStripFolder] = useState('') // '' = the captures folder
  const [printing, setPrinting] = useState<{ src: string; w: number; h: number } | null>(null) // the print preview's picture
  // view mode (a picture opened from Explorer): no tool rail or panel, arrows step through the folder; double-click edits
  const [viewing, setViewing] = useState(false)
  const loupeCv = useRef<HTMLCanvasElement>(null)
  const [adj, setAdj] = useState({ b: 0, c: 0 }) // brightness / contrast being previewed, -100..100
  const [menu, setMenu] = useState<{ x: number; y: number; obj?: boolean; recent?: Recent; bar?: boolean; file?: boolean } | null>(null) // right-click menu
  const [order, setOrder] = useState<Tool[]>(init.order) // toolbar order, drag to change
  const [dropAt, setDropAt] = useState<{ id: Tool; after: boolean } | null>(null)
  const [whole, setWhole] = useState(false) // Ctrl+A marks the whole picture, as in Windows
  const [picked, setPicked] = useState<string[]>([]) // recent captures selected with Ctrl+A / Ctrl+click
  const dragTool = useRef<Tool | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const coalesce = useRef('') // the same edit repeated (slider, nudge) adds one undo step
  const pasteCount = useRef(0)
  // (after the hooks scripts/e2e-forge.mjs reads by position)
  const [pages, setPages] = useState<Page[] | null>(null) // an opened PDF's pages, for page zoom and the page counter
  const [page, setPage] = useState(0) // the PDF page in the middle of the view
  const [spacePan, setSpacePan] = useState(false) // Space held: pan with any tool
  const panning = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const scrollTo = useRef<number | null>(null) // image y to bring to the top once the new zoom is drawn
  const dpr = window.devicePixelRatio || 1

  const fitZoom = (w: number, h: number) => {
    const a = area.current
    if (!a) return 1
    return Math.min((a.clientWidth - 64) / (w / dpr), (a.clientHeight - 64 - 64) / (h / dpr)) // 48 px padding + shadow room, and the 64 px pb-16 kept free for the zoom bar
  }

  // a page-wide picture is taller than the view, so leave room for the scrollbar that is about to appear
  const fitWidth = (w: number) => (area.current ? (area.current.offsetWidth - (area.current.offsetWidth - area.current.clientWidth || 17) - 64) / (w / dpr) : 1)
  const load = ({ dataUrl, path, ops: saved, auto: isCapture, pages: pdf, view }: Start) => {
    if (view !== undefined) setViewing(view) // a strip click (open-recent) keeps the mode
    const img = new Image()
    newest.current = img
    loading.current = true
    const doc = Array.isArray(pdf) && pdf.length ? pdf : null
    img.onload = async () => {
      const marks = await withPictures(sanitizeOps(saved)) // before they show: auto-save must never write the file without them
      if (newest.current !== img) return // another picture was opened meanwhile: this one would land on it and auto-save over its file
      const c = toCanvas(img, img.naturalWidth, img.naturalHeight)
      loadedBase.current = c
      setBase(c)
      setOps(marks)
      // a PDF opens at its page width, like a PDF reader; a picture fits the window
      setZoom(doc ? fitWidth(img.naturalWidth) : Math.min(1, fitZoom(img.naturalWidth, img.naturalHeight)))
      scrollTo.current = 0
    }
    setPages(doc)
    setPage(0)
    setAuto(!!isCapture)
    setSavedAt('')
    setMeasure(null)
    setRev(0)
    setSavedRev(0)
    img.src = dataUrl
    setOps([])
    setPast([])
    setFuture([])
    setSel([])
    setWhole(false) // or Del would hit the next picture too
    setText(null)
    setOcr(null)
    setPath(path)
    pathRef.current = path
    setAdj({ b: 0, c: 0 })
  }

  // thumbnails by path and file time, so a refresh (every window focus) only asks for new or changed pictures
  const thumbs = useRef(new Map<string, string>())
  const thumbRun = useRef(0)
  const pathRef = useRef('') // the strip's refresh runs from listeners that would see an old path
  // slow work (OCR, Remove background, the clipboard) must not land on a picture opened or edited meanwhile: a capture would auto-save it over its file
  const newest = useRef<HTMLImageElement | null>(null) // the picture load() is waiting for
  const live = useRef({ base, ops })
  live.current = { base, ops }
  const unchanged = () => live.current.base === base && live.current.ops === ops
  const refreshRecent = async () => {
    const r = await window.snap.recent()
    const key = (f: { path: string; t: number }) => `${f.path}|${f.t}`
    setRecent(r.files.map((f) => ({ path: f.path, thumb: thumbs.current.get(key(f)) ?? '' })))
    setStripFolder(r.folder)
    // one at a time after the list shows, so the picture itself never waits; a newer refresh takes over
    const run = ++thumbRun.current
    const at = Math.max(0, r.files.findIndex((f) => f.path === pathRef.current))
    // shortcut: every thumbnail of the folder is fetched (nearest to the picture first); fetch only visible ones if huge folders get slow
    for (const f of r.files.map((f, i) => [Math.abs(i - at), f] as const).sort((a, b) => a[0] - b[0]).map(([, f]) => f)) {
      if (thumbs.current.has(key(f))) continue
      const thumb = await window.snap.stripThumb(f.path).catch(() => '')
      if (run !== thumbRun.current) return
      thumbs.current.set(key(f), thumb)
      setRecent((list) => list.map((x) => (x.path === f.path ? { ...x, thumb } : x)))
    }
  }
  // the strip keeps the open picture in view (arrow buttons, ← →, a new picture)
  useEffect(() => {
    document.querySelector(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) // braces: it returns a Promise, not a cleanup
  }, [path, recent.length])
  useEffect(() => {
    // the picture first, then the strip; a pre-loaded spare window gets its picture later, by onEditorOpen
    window.snap.init().then((d?: Start) => (d && load(d), refreshRecent()))
    window.snap.onEditorOpen((d) => (load(d), refreshRecent()))
    // the rail also shrinks when the recent strip opens, so watch the rail itself, not the window
    // offsetHeight, not clientHeight: a scrollbar must not change it, or columns and scrollbar flip every frame (the rail shook)
    const ro = new ResizeObserver(() => rail.current && setRailH(rail.current.offsetHeight))
    if (rail.current) ro.observe(rail.current)
    window.addEventListener('focus', refreshRecent)
    return () => (window.removeEventListener('focus', refreshRecent), ro.disconnect())
  }, [])
  // every change after the picture loaded counts as an edit
  useEffect(() => {
    // the picture and its saved objects arrive in separate renders: neither is an edit
    if (!base || loading.current) return void (base && base === loadedBase.current && (loading.current = false))
    setRev((r) => r + 1)
  }, [base, ops])
  const dirty = rev !== savedRev
  const typing = !!text?.value.trim()
  // after cutting the whole picture (Ctrl+A, Ctrl+X) the capture's file keeps the picture: the blank is never auto-saved
  const keepFile = () => auto && !!base && base === cutBlank.current && !ops.length
  useEffect(() => {
    window.snap.editorState({ dirty: (dirty && !keepFile()) || typing, auto: auto && !!path })
    document.title = `SnapForge – ${path ? basename(path) : 'Untitled'}${dirty && !auto ? ' •' : ''}`
  }, [dirty, auto, path, typing])
  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ style, shape, stamp, order })), [style, shape, stamp, order])
  useEffect(() => {
    if (base) setSize((s) => (s.pct ? { ...s, w: '100', h: '100' } : { ...s, w: String(base.width), h: String(base.height) }))
  }, [base])

  // Redraw: base + ops + the shape being dragged.
  useEffect(() => {
    const c = canvas.current
    if (!c || !base) return
    c.width = base.width
    c.height = base.height
    const ctx = c.getContext('2d')!
    render(ctx, base, ops)
    if (!draft) return
    if (draft.kind === 'blur' || draft.kind === 'callout' || tool === 'crop' || tool === 'ocr') {
      const [x1, y1, x2, y2] = draft.pts
      ctx.save()
      ctx.setLineDash([6, 4])
      ctx.lineWidth = 2 * dpr
      ctx.strokeStyle = '#1f6feb'
      if (tool === 'crop' && cut !== 'crop') {
        // the strip that will be cut out, across the whole image
        const band: Box = cut === 'cols' ? [Math.min(x1, x2), 0, Math.abs(x2 - x1), c.height] : [0, Math.min(y1, y2), c.width, Math.abs(y2 - y1)]
        ctx.fillStyle = 'rgba(229,50,45,.28)'
        ctx.fillRect(...band)
        ctx.strokeStyle = '#e5322d'
        ctx.strokeRect(...band)
      } else if (draft.kind === 'callout') {
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      } else ctx.strokeRect(...box([x1, y1, x2, y2]))
      ctx.restore()
    } else drawOp(ctx, draft)
  }, [base, ops, draft, tool, cut, dpr])

  // ---------- history ----------
  const snapshot = (): Snapshot => ({ base: base!, ops })
  const commit = (nextBase: HTMLCanvasElement, nextOps: Op[]) => {
    setPast((p) => [...p, snapshot()])
    setFuture([])
    setBase(nextBase)
    setOps(nextOps)
    coalesce.current = ''
  }
  /** Changes ops; repeating the same `key` right away merges into one undo step. */
  const mutate = (key: string, nextOps: Op[]) => {
    if (coalesce.current !== key) {
      setPast((p) => [...p, snapshot()])
      setFuture([])
      coalesce.current = key
    }
    setOps(nextOps)
  }
  const travel = (from: Snapshot[], to: (f: (s: Snapshot[]) => Snapshot[]) => void, setFrom: (s: Snapshot[]) => void) => {
    if (!from.length || !base) return
    const s = from[from.length - 1]
    to((x) => [...x, snapshot()])
    setFrom(from.slice(0, -1))
    // a picture of another size (pasted, cropped, resized) comes back fitted, not at the zoom of the one it replaces
    if (s.base.width !== base.width || s.base.height !== base.height) setZoom(Math.min(1, fitZoom(s.base.width, s.base.height)))
    setBase(s.base)
    setOps(s.ops)
    setSel([])
    coalesce.current = ''
  }
  const undo = () => travel(past, setFuture, setPast)
  const redo = () => travel(future, setPast, setFuture)

  const select = (next: number[]) => {
    setSel(next)
    setWhole(false)
    coalesce.current = ''
    const o = ops[next[0]]
    if (!o || o.kind === 'image') return // a pasted picture has no colour or size to pick up
    setStyle((st) => ({
      ...st, color: o.color, width: o.width, opacity: o.opacity ?? 1, fill: !!o.fill,
      ...(dashable(o.kind) && { dash: o.dash ?? 'solid' }), ...(o.kind === 'arrow' && { heads: o.heads ?? 'end' }),
      ...(o.kind === 'step' && { seq: o.seq ?? 'num' }), ...((o.kind === 'text' || o.kind === 'callout') && { fx: o.fx ?? 'none' }), ...(o.kind === 'callout' && { hollow: !!o.hollow }),
      ...(shadowable(o.kind) && { shadow: !!o.shadow }), ...(o.kind === 'arrow' && { s0: o.s0 ?? 1, s1: o.s1 ?? 1, curve: !!o.curve }),
      ...((o.kind === 'text' || o.kind === 'callout') && {
        font: o.font ?? 'Arial', bold: o.bold !== false, italic: !!o.italic, under: !!o.under, strike: !!o.strike, align: o.align ?? '',
        bg: o.bg ?? '', line: o.line ?? '', tc: o.tc ?? '', pad: o.pad ?? -1, ...(o.kind === 'callout' && { cshape: o.shape ?? 'round' })
      })
    }))
    if (isShape(o)) setShape(o.kind === 'rect' && o.poly ? o.poly : o.kind === 'rect' && o.round ? 'round' : (o.kind as Shape))
    if (o.kind === 'stamp' && o.text) setStamp(o.text)
  }
  const add = (...added: Op[]) => {
    commit(base!, [...ops, ...added])
    setSel(added.map((_, i) => ops.length + i))
  }
  const remove = () => {
    if (!sel.length) return
    commit(base!, ops.filter((_, i) => !sel.includes(i)))
    setSel([])
  }
  const reorder = (how: 'front' | 'back' | 'forward' | 'backward') => {
    if (!sel.length) return
    const r = arrange(ops, sel, how)
    commit(base!, r.ops)
    setSel(r.sel)
  }

  /** Changes the current style; restyles the selected objects too (`only` limits which ones a property suits). */
  const restyle = (patch: Partial<Style>, opPatch: Partial<Op> = patch as Partial<Op>, only: (o: Op) => boolean = () => true) => {
    setStyle((s) => ({ ...s, ...patch }))
    if (!sel.length) return
    mutate(`${sel.join()}:${Object.keys(opPatch).join()}`, ops.map((o, i) => (sel.includes(i) && only(o) ? { ...o, ...opPatch } : o)))
  }

  // ---------- clipboard ----------
  const flash = (text: string, opt: { undo?: boolean; error?: boolean } = {}) => {
    const n = { text, ...opt }
    setNote(n)
    setTimeout(() => setNote((x) => (x === n ? null : x)), opt.undo ? 5000 : 2500) // an older message's timer must not clear a newer one
  }
  /** The picture as shown: with a Brightness/Contrast preview that isn't applied yet. */
  const shown = () => (adj.b || adj.c ? adjust(canvas.current!, adj.b, adj.c) : canvas.current!)
  const copyImage = async () => {
    if (!canvas.current) return
    await window.snap.copy(shown().toDataURL('image/png'))
    flash('Image copied – paste it anywhere with Ctrl+V')
  }
  // Windows (Paint) cut: the marked picture goes to the clipboard and the canvas is left blank; Ctrl+Z brings it back
  const cutImage = async () => {
    if (!base) return
    await copyImage()
    if (!unchanged()) return
    const blank = blankLike(base)
    cutBlank.current = blank
    commit(blank, [])
    select([])
    flash('Picture cut and copied – paste it with Ctrl+V', { undo: true })
  }
  const copyObjects = async () => {
    pasteCount.current = 0
    // the annotated image goes to the Windows clipboard too, so Ctrl+V works in other apps
    if (canvas.current) await window.snap.copy(shown().toDataURL('image/png'), JSON.stringify(sel.map((i) => ops[i])))
    flash(`${sel.length} object${sel.length > 1 ? 's' : ''} copied (image on clipboard)`)
  }
  const cutObjects = async () => {
    if (!sel.length) return
    await copyObjects()
    if (unchanged()) remove()
  }
  const paste = async () => {
    const clip = await window.snap.clipboardImage()
    if (!unchanged() || !base) return
    if (!clip.image) return pasteObjects(clip.ops)
    const [pic] = await withPictures([{ kind: 'image', color: style.color, width: style.width, pts: [0, 0, 1, 1], img: clip.image }])
    if (!unchanged()) return
    if (!pic) return flash("Couldn't read the copied picture", { error: true })
    const img = pictures.get(clip.image) as HTMLImageElement
    const [w, h] = [img.naturalWidth, img.naturalHeight]
    setViewing(false)
    // an empty picture becomes the pasted one, and so does a selected one (Ctrl+A); otherwise it goes on top, as an object
    if (whole || (!ops.length && isBlank(base))) {
      commit(toCanvas(img, w, h), [])
      select([])
      setZoom(Math.min(1, fitZoom(w, h)))
      return flash('Picture pasted from the clipboard', { undo: true })
    }
    // too large, or just as large (it would hide the whole picture): a bit smaller than the picture
    const k = w > base.width || h > base.height || (w === base.width && h === base.height) ? Math.min((base.width * 0.8) / w, (base.height * 0.8) / h) : 1
    // in the middle of the part on screen, inside the picture
    const [a, c] = [area.current!.getBoundingClientRect(), canvas.current!.getBoundingClientRect()]
    const place = (a0: number, a1: number, c0: number, c1: number, full: number, size: number) =>
      Math.round(Math.max(0, Math.min(full - size, (((Math.max(a0, c0) + Math.min(a1, c1)) / 2 - c0) / (c1 - c0)) * full - size / 2)))
    const x = place(a.left, a.right, c.left, c.right, base.width, w * k)
    const y = place(a.top, a.bottom, c.top, c.bottom, base.height, h * k)
    add({ ...pic, pts: [x, y, x + w * k, y + h * k] })
    setTool('select')
    flash('Picture pasted on top – drag it to move, or a corner to resize', { undo: true })
  }
  const pasteObjects = async (json: string) => {
    const items = await withPictures(sanitizeOps(JSON.parse(json)))
    if (!base || !unchanged()) return
    if (!items.length) return flash('Nothing to paste')
    const d = 20 * ++pasteCount.current
    add(...items.map((o) => moveOp(o, d, d)))
    setTool('select')
  }
  const duplicate = () => {
    if (!sel.length) return
    add(...sel.map((i) => moveOp(ops[i], 20, 20)))
  }

  // ---------- files ----------
  /** The flattened picture in the file's own type (PNG, or JPEG on white). */
  const encoded = (p: string) => {
    const type = /\.(jpe?g|pdf)$/i.test(p) ? 'image/jpeg' : /\.webp$/i.test(p) ? 'image/webp' : 'image/png'
    let out = canvas.current!
    if (type === 'image/jpeg') {
      // JPEG (and PDF pages, which are JPEG) has no alpha: transparent parts would turn black, so put the picture on white first
      out = document.createElement('canvas')
      out.width = canvas.current!.width
      out.height = canvas.current!.height
      const g = out.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, out.width, out.height)
      g.drawImage(canvas.current!, 0, 0)
    }
    return out.toDataURL(type, 0.92)
  }
  const projectJson = () => JSON.stringify({ app: 'SnapForge', version: 1, image: base!.toDataURL('image/png'), ops })
  const saveFailed = (err: unknown) => {
    flash(`Couldn't save: ${(err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, { error: true })
    return false
  }
  /** Ctrl+S: save over the file (a capture also keeps its annotations editable); Untitled asks where. True when saved. */
  const save = async (): Promise<boolean> => {
    if (!canvas.current || !base) return false
    if (!path || !/\.(png|jpe?g|webp|snapforge)$/i.test(path)) return saveAs()
    const at = rev
    setSaving(true)
    try {
      const snapforge = /\.snapforge$/i.test(path)
      await window.snap.saveOver(snapforge ? '' : encoded(path), snapforge || auto ? projectJson() : null)
      setSavedRev(at)
      setSavedAt(time())
      return true
    } catch (err) {
      return saveFailed(err)
    } finally {
      setSaving(false)
    }
  }
  // a capture saves itself 1.5 s after the last change
  useEffect(() => {
    if (!auto || !path || !dirty || drag.current || text || keepFile()) return
    const t = setTimeout(save, 1500)
    return () => clearTimeout(t)
  })
  // closing with unsaved edits: a capture saves and then closes; anything else lets main ask Save / Don't save / Cancel
  const state = useRef({ dirty, auto, save })
  state.current = { dirty: dirty && !keepFile(), auto: auto && !!path, save }
  const forceClose = useRef(false)
  useEffect(() => {
    const saveAndClose = () => state.current.save().then(async (ok) => {
      if (!ok && !(await window.snap.ask({ message: 'Close without saving?', detail: 'Your changes couldn’t be saved, so they are lost if you close now.', ok: 'Close without saving' })))
        return window.snap.closeCancelled()
      forceClose.current = true
      setTimeout(() => window.close(), 50)
    })
    const before = (e: BeforeUnloadEvent) => {
      if (!state.current.dirty || forceClose.current) return
      e.preventDefault()
      e.returnValue = ''
      if (state.current.auto) saveAndClose()
    }
    window.addEventListener('beforeunload', before)
    window.snap.onSaveAndClose(saveAndClose)
    // the file was moved to the Recycle Bin: keep the picture, but never write the file back
    window.snap.onCaptureGone(() => (setPath(''), setAuto(false), flash('This capture was deleted. Use Save as to keep your edits.')))
    window.snap.onSaveNow(() => state.current.save())
    return () => window.removeEventListener('beforeunload', before)
  }, [])
  const saveAs = async (): Promise<boolean> => {
    if (!canvas.current || !base) return false
    // a GIF, BMP, TIFF… can't be written back: suggest the same name as PNG; a PDF is saved beside the original (its text stays there)
    const p = await window.snap.saveDialog(
      /\.pdf$/i.test(path) ? (/ \(marked up\)\.pdf$/i.test(path) ? path : path.replace(/\.pdf$/i, ' (marked up).pdf'))
        : path && !/\.(png|jpe?g|webp|snapforge)$/i.test(path) ? path.replace(/\.[^.\\/]+$/, '.png') : path)
    if (!p) return false
    try {
      if (/\.snapforge$/i.test(p)) await window.snap.writeProject(p, projectJson())
      else await window.snap.writeImage(p, encoded(p))
    } catch (err) {
      return saveFailed(err)
    }
    setPath(p)
    setAuto(false) // a file the user chose: Ctrl+S saves there, nothing saves by itself
    setSavedRev(rev)
    setSavedAt(time())
    flash(`Saved as ${basename(p)}`)
    return true
  }
  /** view mode: the previous or next picture of the strip (wraps around) */
  const step = (d: number) => {
    if (recent.length < 2) return
    const i = recent.findIndex((r) => r.path === path)
    openRecent(recent[(i + d + recent.length) % recent.length].path)
  }
  const openRecent = async (p: string) => {
    if (p === path) return
    if (dirty) {
      if (auto) { if (!keepFile() && !(await save())) return } // a capture keeps its edits; a failed save keeps it open
      else if (!(await ask('Open another picture?', 'Your changes to this picture aren’t saved.', 'Discard changes'))) return
    }
    const d = await window.snap.openRecent(p)
    if (d) load(d)
  }
  /** A Windows dialog with real verbs instead of OK / Cancel. */
  const ask = (message: string, detail: string, ok: string) => window.snap.ask({ message, detail, ok })

  // ---------- image operations (they merge annotations into the image) ----------
  const applyImage = (fn: (flat: HTMLCanvasElement) => HTMLCanvasElement | null) => {
    if (!base) return
    const out = fn(flatten(base, ops))
    if (!out) return
    commit(out, [])
    setSel([])
  }
  /** the Resize fields as a pixel size; NaN when a field isn't a number */
  const resizeTo = () => {
    if (!base) return { w: NaN, h: NaN }
    const a = Number(size.w.replace(',', '.')), b = Number(size.h.replace(',', '.'))
    return size.pct ? { w: Math.round((base.width * a) / 100), h: Math.round((base.height * b) / 100) } : { w: Math.round(a), h: Math.round(b) }
  }
  const applyResize = () => {
    const { w, h } = resizeTo()
    if (!(w >= 1 && h >= 1 && w <= 20000 && h <= 20000)) return flash('The new size must be 1 to 20000 px on each side')
    if (base && w === base.width && h === base.height) return
    applyImage((c) => resize(c, w, h))
  }
  const setSizeField = (field: 'w' | 'h', v: string) => {
    if (!base || !size.lock || !Number(v.replace(',', '.'))) return setSize({ ...size, [field]: v })
    if (size.pct) return setSize({ ...size, w: v, h: v })
    const r = base.height / base.width
    setSize(field === 'w' ? { ...size, w: v, h: String(Math.round(Number(v) * r)) } : { ...size, h: v, w: String(Math.round(Number(v) / r)) })
  }
  const applySkew = () => {
    const x = Number(skewDeg.x.replace(',', '.')), y = Number(skewDeg.y.replace(',', '.'))
    if (!(Math.abs(x) <= 89 && Math.abs(y) <= 89)) return flash('Skew from -89° to 89°')
    if (!x && !y) return
    const t = (d: number) => Math.abs(Math.tan((d * Math.PI) / 180))
    if (base && (base.width + t(x) * base.height > 20000 || base.height + t(y) * base.width > 20000)) return flash('That skew makes the picture too big')
    applyImage((c) => skew(c, x, y))
    setSkewDeg({ x: '0', y: '0' })
  }
  const setResizeMode = (pct: boolean) => {
    if (!base || pct === size.pct) return
    // carry the typed size over to the other unit
    const { w, h } = resizeTo()
    const ok = w >= 1 && h >= 1
    const pw = ok ? (w / base.width) * 100 : 100, ph = ok ? (h / base.height) * 100 : 100
    const r1 = (v: number) => String(Math.round(v * 10) / 10)
    setSize({ ...size, pct, ...(pct ? { w: r1(pw), h: r1(ph) } : { w: String(ok ? w : base.width), h: String(ok ? h : base.height) }) })
  }

  const grabText = async (region: Box | null) => {
    if (!base) return
    const flat = flatten(base, ops)
    const img = region ? crop(flat, ...region) : flat
    if (!img) return
    setOcr({ busy: true, text: '' })
    try {
      const found = await window.snap.ocr(forOcr(img).toDataURL('image/png'))
      setOcr({ busy: false, text: found })
      if (found) {
        await navigator.clipboard.writeText(found)
        flash('Text copied')
      }
    } catch (err) {
      setOcr({ busy: false, text: '', error: (err as Error).message.replace(/^Error invoking remote method 'ocr': (Error: )?/, '') })
    }
  }
  /** Finds emails, phone numbers, IP addresses, card numbers and keys with OCR and covers each with a solid box. */
  const redactText = async () => {
    if (!base) return
    flash('Looking for private details…')
    try {
      const found = secretBoxes(await window.snap.ocr(flatten(base, ops).toDataURL('image/png'), true))
      if (!unchanged()) return flash('The picture changed while it was being read, so nothing was hidden. Try again.', { error: true })
      if (!found.length) return flash('No emails, phone numbers, IP addresses or keys found')
      add(...found.map((b): Op => ({ kind: 'blur', color: '#1b1f24', width: 4, mode: 'solid', pts: [b[0], b[1], b[0] + b[2], b[1] + b[3]] })))
      setTool('select')
      flash(`${found.length} item${found.length > 1 ? 's' : ''} hidden – check the picture before you share it`, { undo: true })
    } catch (err) {
      flash(`Couldn't read the text: ${(err as Error).message.replace(/^Error invoking remote method 'ocr': (Error: )?/, '')}`, { error: true })
    }
  }
  /** Remove background (AI, on this computer): the subject stays, the rest turns see-through. One undo step. */
  const removeBg = async () => {
    if (!base || bgBusy) return
    const flat = flatten(base, ops)
    const why = (err: unknown) => (err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    let off = () => {}
    try {
      let files = await window.snap.aiFiles()
      if (!files) {
        const ok = await window.snap.ask({ message: 'Download the background remover?', ok: 'Download',
          detail: 'Remove background needs a one-time download of about 200 MB (an AI model). After that it works offline, and your pictures never leave this computer.' })
        if (!ok) return
        setBgBusy('Downloading… 0%')
        off = window.snap.onAiProgress((p) => setBgBusy(`Downloading… ${p}%`))
        files = await window.snap.aiFiles(true)
        off()
      }
      setBgBusy('Removing background…')
      const { removeBackground } = await import('./bgremove')
      const out = await removeBackground(flat, files!)
      if (!unchanged()) return flash('The picture changed meanwhile, so its background was kept. Try again.', { error: true })
      if (!out) return flash('No clear subject found – Remove background works best on a person, animal, product or logo, not a landscape', { error: true })
      commit(out, [])
      setSel([])
      flash('Background removed – save as PNG to keep it see-through', { undo: true })
    } catch (err) {
      flash(`Couldn't remove the background: ${why(err)}`, { error: true })
    } finally {
      off()
      setBgBusy('')
    }
  }
  /** Eyedropper: the pixel under the click, with annotations, copied as #RRGGBB and used as the colour it was opened for. */
  const LOUPE_N = 11, LOUPE_Z = 12
  const loupeHex = (() => {
    if (!loupe || !canvas.current) return ''
    const d = canvas.current.getContext('2d')!.getImageData(loupe.x, loupe.y, 1, 1).data
    return `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
  })()
  useEffect(() => {
    const c = loupeCv.current
    if (!c || !loupe || !canvas.current) return
    const g = c.getContext('2d')!
    const h = (LOUPE_N - 1) / 2
    g.imageSmoothingEnabled = false
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(canvas.current, loupe.x - h, loupe.y - h, LOUPE_N, LOUPE_N, 0, 0, c.width, c.height)
    g.strokeStyle = 'rgba(128,128,128,.35)'
    g.lineWidth = 1
    for (let i = 1; i < LOUPE_N; i++) {
      g.beginPath(); g.moveTo(i * LOUPE_Z + 0.5, 0); g.lineTo(i * LOUPE_Z + 0.5, c.height); g.stroke()
      g.beginPath(); g.moveTo(0, i * LOUPE_Z + 0.5); g.lineTo(c.width, i * LOUPE_Z + 0.5); g.stroke()
    }
    g.lineWidth = 2
    g.strokeStyle = '#000'
    g.strokeRect(h * LOUPE_Z, h * LOUPE_Z, LOUPE_Z, LOUPE_Z)
    g.strokeStyle = '#fff'
    g.strokeRect(h * LOUPE_Z - 2, h * LOUPE_Z - 2, LOUPE_Z + 4, LOUPE_Z + 4)
  }, [loupe, ops, base])
  useEffect(() => { if (!dropper) setLoupe(null) }, [dropper])
  useEffect(() => setDropper(null), [tool, sel])
  const pickColor = (x: number, y: number) => {
    if (!dropper) return
    const d = canvas.current!.getContext('2d')!.getImageData(x, y, 1, 1).data
    const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
    dropper.set(hex)
    setDropper(null)
    navigator.clipboard.writeText(hex.toUpperCase())
    flash(`${hex.toUpperCase()} copied and set as the ${dropper.label}`)
  }
  const mainDropper = () => setDropper({ label: 'colour', set: (c) => restyle({ color: c }) })
  /** the eyedropper button at the end of a colour row */
  const dropperBtn = (label: string, set: (hex: string) => void, size: string) => {
    const on = dropper?.label === label
    return (
      <button aria-label={`${label[0].toUpperCase()}${label.slice(1)}: pick from the picture`} aria-pressed={on} title={`Pick the ${label} from the picture${label === 'colour' ? ' (I)' : ''}. Esc cancels`}
        onClick={() => (on ? setDropper(null) : setDropper({ label, set }))}
        className={`grid ${size} place-items-center rounded-full border ${on ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent ring-offset-1 ring-offset-surface' : 'border-line-strong text-fg-2 hover:bg-hover'}`}>
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 3.5l4 4-1.5 1.5-4-4z" /><path d="M11.5 6.5l-7 7-1 3 3-1 7-7" /></svg>
      </button>
    )
  }
  const dragOut = (e: React.DragEvent) => {
    e.preventDefault()
    if (canvas.current) window.snap.editorDrag(shown().toDataURL('image/png'))
  }

  const setZoomClamped = (z: number) => setZoom(Math.min(8, Math.max(0.1, z)))
  const fit = () => base && setZoom(fitZoom(base.width, base.height))
  // PDF view: the page list holds only while the picture keeps the size it was opened at (crop, resize… make it one picture)
  const doc = pages && base && pages.at(-1)!.y + pages.at(-1)!.h === base.height ? pages : null
  const goPage = (i: number, z = zoom) => {
    if (!doc) return
    const n = Math.max(0, Math.min(doc.length - 1, i))
    scrollTo.current = doc[n].y
    if (z === zoom) applyScroll()
    else setZoom(z)
    setPage(n)
  }
  const fitPageWidth = () => base && (doc ? goPage(page, fitWidth(base.width)) : setZoom(fitWidth(base.width)))
  const fitPage = () => base && (doc ? goPage(page, fitZoom(base.width, doc[page].h)) : fit())
  // keep a scroll target (a page's top) once the zoom it was set for is on screen
  const applyScroll = () => {
    const a = area.current, c = canvas.current
    if (scrollTo.current === null || !a || !c) return
    a.scrollTop = c.getBoundingClientRect().top - a.getBoundingClientRect().top + a.scrollTop + scrollTo.current * (zoom / dpr) - 8
    scrollTo.current = null
  }
  useLayoutEffect(applyScroll, [zoom, base])
  const onAreaScroll = () => {
    const a = area.current, c = canvas.current
    if (!doc || !a || !c) return
    const mid = (a.getBoundingClientRect().top + a.clientHeight / 2 - c.getBoundingClientRect().top) / (zoom / dpr)
    const i = doc.findIndex((p) => mid < p.y + p.h + 12)
    if ((i < 0 ? doc.length - 1 : i) !== page) setPage(i < 0 ? doc.length - 1 : i)
  }

  // ---------- keyboard ----------
  // letters by physical key: on a Hebrew (or other) layout e.key is that layout's letter, so Ctrl+C would arrive as Ctrl+ב
  const keyOf = (e: { key: string; code: string }) => (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase())
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // only text fields keep their own keys; sliders, colour picker and checkboxes must not swallow the editor's shortcuts
      const typing = el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !['range', 'color', 'checkbox'].includes((el as HTMLInputElement).type))
      if (text || typing || printing) return
      if (el.tagName === 'INPUT') el.blur()
      const k = keyOf(e)
      if (viewing && !e.ctrlKey && !e.altKey && (k === 'arrowleft' || k === 'arrowright' || k === 'enter')) {
        e.preventDefault()
        return k === 'enter' ? setViewing(false) : step(k === 'arrowleft' ? -1 : 1)
      }
      if (k === ' ' && !e.ctrlKey) return void (e.preventDefault(), setSpacePan(true)) // held: pan, as in PDF readers and Photoshop
      if (doc && !e.ctrlKey && (k === 'pagedown' || k === 'pageup')) return void (e.preventDefault(), goPage(page + (k === 'pagedown' ? 1 : -1)))
      if (e.ctrlKey) {
        if (k === 'z' && e.shiftKey) redo()
        else if (k === 'z') undo()
        else if (k === 'y') redo()
        else if (k === 'c') sel.length ? copyObjects() : copyImage()
        // Ctrl+A then Ctrl+X cuts the whole picture (as in Paint); a partial selection cuts just those objects
        else if (k === 'x') sel.length && sel.length < ops.length ? cutObjects() : whole ? cutImage() : (copyImage(), select([]))
        else if (k === 'v') paste()
        else if (k === 'd') duplicate()
        else if (k === 'a') selectAll()
        else if (k === 's' && e.shiftKey) saveAs()
        else if (k === 'p') printPicture()
        else if (k === 'o') openPicture()
        else if (k === 'n') newPicture()
        else if (k === 'g') setGrid(!grid)
        else if (k === 'f' || k === 'k') (findInput.current?.focus(), findInput.current?.select())
        else if (k === 's') save()
        else if (k === '0') fit()
        else if (k === '1') setZoom(1)
        else if (k === '=' || k === '+') setZoomClamped(zoom * 1.25)
        else if (k === '-') setZoomClamped(zoom / 1.25)
        else if (k === ']' || k === '}') reorder(e.shiftKey ? 'front' : 'forward')
        else if (k === '[' || k === '{') reorder(e.shiftKey ? 'back' : 'backward')
        else return
      } else if (k === 'delete' && whole && canDelete) deleteOpen() // Ctrl+A, Del: the picture itself (it asks first)
      else if ((k === 'delete' || k === 'backspace') && sel.length) (remove(), flash(`${sel.length > 1 ? `${sel.length} objects` : 'Object'} deleted`, { undo: true }))
      else if (k === 'escape' && dropper) setDropper(null)
      else if (k === 'escape') (select([]), setMeasure(null), setZoomMenu(false))
      else if (k === 'i') mainDropper()
      else if (k === 'f1') help()
      else if (k.startsWith('arrow') && sel.length) {
        const step = e.shiftKey ? 10 : 1
        const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0
        const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0
        mutate(`nudge:${sel.join()}`, ops.map((o, i) => (sel.includes(i) ? moveOp(o, dx, dy) : o)))
      } else {
        const t = TOOLS.find((x) => x.key.toLowerCase() === k)
        if (!t) return
        setTool(t.id)
        setViewing(false) // a tool key starts editing
      }
      e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => e.key === ' ' && setSpacePan(false)
    const onBlur = () => setSpacePan(false) // Space let go in another window
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => (window.removeEventListener('keydown', onKey), window.removeEventListener('keyup', onKeyUp), window.removeEventListener('blur', onBlur))
  })

  // the wiki's button reference: the current tool's section, or the Image tab page (headings are "Arrow (A)" -> #arrow-a)
  const help = () => {
    const t = TOOLS.find((x) => x.id === tool)!
    window.snap.openLink('help', panel === 'image' ? 'SnapForge-Image-tab-buttons' : `SnapForge-tool-buttons#${t.label.toLowerCase().replace(/ /g, '-')}-${t.key.toLowerCase()}`)
  }
  // ---------- Find a feature (Ctrl+F, also Ctrl+K) ----------
  const [finder, setFinder] = useState<{ q: string; i: number } | null>(null) // open while the top bar's search field has focus
  const findInput = useRef<HTMLInputElement>(null)
  const found = finder ? (finder.q.trim() ? findFeatures(finder.q) : POPULAR.map((n) => FEATURES.find((f) => f.name === n)!)) : []
  // flash the control a feature lives on: found by its aria-label, else by its visible text
  const point = (t: string) => {
    const el = [...document.querySelectorAll<HTMLElement>('[aria-label]')].find((e) => e.getAttribute('aria-label') === t)
      ?? [...document.querySelectorAll<HTMLElement>('button, label')].find((e) => e.textContent?.trim() === t)
    if (!el) return
    const box = el.closest('label') ?? el
    box.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.focus({ preventScroll: true })
    box.classList.remove('find-flash')
    void box.offsetWidth // restart the animation when the same control is found twice
    box.classList.add('find-flash')
    setTimeout(() => box.classList.remove('find-flash'), 2000)
  }
  const goFeature = (f: Feature) => {
    setFinder(null)
    findInput.current?.blur()
    if (f.run) {
      const run: Record<NonNullable<Feature['run']>, () => unknown> = {
        open: openPicture, new: newPicture, save, saveAs, print: printPicture, copy: copyImage, paste,
        pin: () => canvas.current && window.snap.pinImage(shown().toDataURL('image/png')), wallpaper: setWallpaper,
        folder: () => window.snap.trayMenu('library'), settings: () => window.snap.trayMenu('settings'),
        grid: () => setGrid(!grid), fit, actual: () => setZoom(1), recent: () => setShowRecent(!showRecent), undo, redo, help,
        redactAuto: () => (setPanel('tool'), setTool('blur'), redactText()), grabAll: () => (setPanel('tool'), grabText(null))
      }
      return void run[f.run]()
    }
    if (f.tool) (setPanel('tool'), setTool(f.tool as Tool), select([]))
    if (f.panel) setPanel('image')
    if (f.target) setTimeout(() => point(f.target!), 150)
  }
  const printPicture = () => {
    if (!base) return
    const c = shown()
    setPrinting({ src: c.toDataURL('image/png'), w: c.width, h: c.height })
  }
  // File menu: both open in this window unless it has unsaved edits (then a new one, so nothing is lost)
  const openPicture = () => window.snap.trayMenu('editor-open')
  const newPicture = () => window.snap.trayMenu('new')
  const setWallpaper = async () => {
    if (!base) return
    flash((await window.snap.setWallpaper(shown().toDataURL('image/png'))) ? 'Set as your desktop background' : "Couldn't set the desktop background")
  }

  // ---------- right-click menus ----------
  const onContext = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    if (!base || text) return
    const [x, y] = pos(e)
    const i = topHit(ctx(), ops, x, y)
    const on = i >= 0 ? [i] : []
    if (i >= 0 && !sel.includes(i)) (setTool('select'), select([i]))
    if (i < 0 && sel.length && !whole) select([])
    setMenu({ x: e.clientX, y: e.clientY, obj: on.length > 0 })
  }
  const onRecentContext = (e: React.MouseEvent<HTMLButtonElement>, r: Recent) => {
    e.preventDefault()
    e.currentTarget.focus() // so its keyboard shortcuts work too
    if (!picked.includes(r.path)) setPicked([r.path])
    setMenu({ x: e.clientX, y: e.clientY, recent: r })
  }
  // recent captures: the same actions from the menu and from the keyboard (on a focused thumbnail)
  const items = stripFolder ? 'files' : 'captures'
  const copyCapture = (r: Recent) => window.snap.captureAction(r.path, 'copy').then(() => flash('Image copied'))
  const deleteCaptures = async (paths: string[]) => {
    if (!paths.length) return false
    const many = paths.length > 1
    if (!(await ask(many ? `Move ${paths.length} ${items} to the Recycle Bin?` : `Move ${basename(paths[0])} to the Recycle Bin?`, 'You can restore them from the Recycle Bin.', 'Move to Recycle Bin'))) return false
    for (const p of paths) await window.snap.captureAction(p, 'delete')
    setPicked([])
    flash('Moved to the Recycle Bin')
    refreshRecent()
    return true
  }
  /** Delete the open picture (zoom bar, right-click menu), then show its neighbour in the strip. */
  const canDelete = !!path && (auto || recent.some((r) => r.path === path))
  const deleteOpen = async () => {
    const i = recent.findIndex((r) => r.path === path)
    const next = recent[i + 1] ?? recent[i - 1]
    if (!(await deleteCaptures([path])) || !next || (dirty && !auto)) return // unsaved marks stay on screen for Save as
    // not openRecent(): it would first save the edits back to the deleted file
    const d = await window.snap.openRecent(next.path)
    if (d) load(d)
  }
  const pickedOr = (r: Recent) => (picked.length > 1 && picked.includes(r.path) ? picked : [r.path])
  // keys in the recent strip (a focused thumbnail or the strip itself); they never reach the editor's handler
  const onStripKey = (e: React.KeyboardEvent) => {
    const k = keyOf(e)
    const cur = recent.find((x) => x.path === (document.activeElement as HTMLElement | null)?.dataset.path)
    if (e.ctrlKey && k === 'a') (setPicked(recent.map((x) => x.path)), flash(`${recent.length} ${items} selected – Del moves them to the Recycle Bin`))
    else if (k === 'delete') deleteCaptures(picked.length ? picked : cur ? [cur.path] : [])
    else if (k === 'escape') setPicked([])
    else if (cur && e.ctrlKey && k === 'c') copyCapture(cur)
    else if (cur && e.ctrlKey && k === 'o') window.snap.captureAction(cur.path, 'window')
    else if (cur && e.ctrlKey && k === 'e') window.snap.captureAction(cur.path, 'folder')
    else if (['arrowleft', 'arrowright', 'home', 'end'].includes(k) && recent.length) {
      // step through the captures like a picture viewer: focus and open the next one
      const i = cur ? recent.indexOf(cur) : recent.findIndex((x) => x.path === path)
      const j = k === 'home' ? 0 : k === 'end' ? recent.length - 1 : Math.max(0, Math.min(recent.length - 1, i + (k === 'arrowleft' ? -1 : 1)))
      const next = recent[j]
      const el = e.currentTarget.querySelector<HTMLElement>(`[data-path="${CSS.escape(next.path)}"]`)
      el?.focus()
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      setPicked([next.path])
      openRecent(next.path)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const selectAll = () => (setTool('select'), select(ops.map((_, j) => j)), setWhole(true), flash(`Picture selected – drag a corner to resize it. Ctrl+C copies, Ctrl+X cuts, Ctrl+V replaces${canDelete ? ', Del deletes' : ''}`))
  // built at render time, so the actions see the selection the right-click made
  const menuItems: MenuItem[] = !menu
    ? []
    : menu.file
      ? [
          ['New', newPicture, false, 'Ctrl+N'], ['Open…', openPicture, false, 'Ctrl+O'], null,
          ['Save', save, !!path && !dirty, 'Ctrl+S'], ['Save as…', saveAs, false, 'Ctrl+Shift+S'], null,
          ['Print…', printPicture, false, 'Ctrl+P'], null,
          ['Open captures folder', () => window.snap.trayMenu('library')], ['Settings…', () => window.snap.trayMenu('settings')]
        ]
    : menu.bar
      ? [['Reset toolbar order', () => setOrder(TOOLS.map((t) => t.id)), order.every((id, i) => id === TOOLS[i].id)]]
    : menu.recent
      ? [
          ['Open here', () => openRecent(menu.recent!.path), menu.recent.path === path, 'Enter'],
          ['Open in new window', () => window.snap.captureAction(menu.recent!.path, 'window'), false, 'Ctrl+O'], null,
          ['Copy image', () => copyCapture(menu.recent!), false, 'Ctrl+C'],
          ['Show in folder', () => window.snap.captureAction(menu.recent!.path, 'folder'), false, 'Ctrl+E'], null,
          [pickedOr(menu.recent).length > 1 ? `Delete ${pickedOr(menu.recent).length} ${items}` : 'Delete', () => deleteCaptures(pickedOr(menu.recent!)), false, 'Del']
        ]
      : menu.obj
        ? [
            ['Cut', cutObjects, false, 'Ctrl+X'], ['Copy', copyObjects, false, 'Ctrl+C'], ['Duplicate', duplicate, false, 'Ctrl+D'], ['Delete', remove, false, 'Del'], null,
            ['Bring to front', () => reorder('front'), false, 'Ctrl+Shift+]'], ['Send to back', () => reorder('back'), false, 'Ctrl+Shift+['], null,
            ['Paste', paste, false, 'Ctrl+V'], ['Select all', selectAll, false, 'Ctrl+A']
          ]
        : [
            ['Cut', cutImage, false, 'Ctrl+X'], ['Copy image', copyImage, false, 'Ctrl+C'], ['Paste', paste, false, 'Ctrl+V'], ['Select all', selectAll, false, 'Ctrl+A'], null,
            ['Save', save, false, 'Ctrl+S'], ['Save as…', saveAs, false, 'Ctrl+Shift+S'], ['Print…', printPicture, false, 'Ctrl+P'], ['Pin to screen', () => window.snap.pinImage(shown().toDataURL('image/png'))],
            ['Set as desktop background', setWallpaper], null,
            ['Grab text from image', () => grabText(null)], ['Redact private details', redactText], null,
            ['Delete', deleteOpen, !canDelete, whole ? 'Del' : undefined]
          ]
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', close)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', key)
    return () => (window.removeEventListener('pointerdown', close), window.removeEventListener('blur', close), window.removeEventListener('keydown', key))
  }, [menu])

  // ---------- pointer ----------
  // Canvas pixels are image pixels; convert from CSS px.
  const pos = (e: React.PointerEvent | React.MouseEvent) => {
    const c = canvas.current!
    const r = c.getBoundingClientRect()
    const s = c.width / r.width
    return [Math.round((e.clientX - r.left) * s), Math.round((e.clientY - r.top) * s)]
  }
  const ctx = () => canvas.current!.getContext('2d')!

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !base || viewing) return
    if (tool === 'pan' || spacePan) {
      const a = area.current!
      e.currentTarget.setPointerCapture(e.pointerId)
      panning.current = { x: e.clientX, y: e.clientY, left: a.scrollLeft, top: a.scrollTop }
      return
    }
    if (text) return commitText()
    setWhole(false)
    setPicked([])
    ;(document.activeElement as HTMLElement | null)?.blur() // a focused thumbnail or button must not keep the editor's keys
    const [x, y] = pos(e)
    if (dropper) return pickColor(x, y)
    const s = { color: style.color, width: style.width, opacity: style.opacity }
    if (tool === 'select') {
      const i = topHit(ctx(), ops, x, y)
      if (e.shiftKey || e.ctrlKey) {
        if (i >= 0) return select(sel.includes(i) ? sel.filter((j) => j !== i) : [...sel, i])
      } else if (i >= 0) {
        if (!sel.includes(i)) select([i])
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { mode: 'move', x0: x, y0: y, start: snapshot(), moved: false }
        return
      } else select([])
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { mode: 'marquee', x0: x, y0: y, keep: e.shiftKey || e.ctrlKey ? sel : [] }
      return
    }
    if (tool === 'text') {
      e.preventDefault() // otherwise the click's focus change blurs (and closes) the new text box
      return setText({ x, y, value: '' })
    }
    if (tool === 'fill') return base && commit(floodFill(base, x, y, clear ? '' : style.color), ops) // the picture only: objects stay editable
    if (tool === 'step') return add({ kind: 'step', ...s, pts: [x, y], n: nextStep(ops), ...(style.seq !== 'num' && { seq: style.seq }) })
    if (tool === 'stamp') return add({ kind: 'stamp', ...s, pts: [x, y], text: stamp })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'measure') return setMeasure([x, y, x, y])
    if (tool === 'eraser') return setDraft({ kind: 'pen', color: '#ffffff', width: style.width * 3, opacity: 1, pts: [x, y, x, y] })
    const kind: Kind = tool === 'crop' || tool === 'ocr' ? 'rect' : tool === 'shape' ? shapeOp(shape).kind : (tool as Kind)
    setDraft({
      kind, ...s, fill: tool === 'shape' && shape !== 'line' && style.fill, pts: [x, y, x, y],
      ...(kind === 'blur' && { mode: style.redact, color: '#1b1f24' }),
      ...(tool === 'shape' && shape === 'round' && { round: true }),
      ...(tool === 'shape' && isPoly(shape) && { poly: shape }),
      ...(tool !== 'crop' && tool !== 'ocr' && dashable(kind) && style.dash !== 'solid' && { dash: style.dash }),
      ...(kind === 'arrow' && style.heads === 'both' && { heads: 'both' as const }),
      ...(kind === 'arrow' && style.heads === 'both' && style.s0 !== 1 && { s0: style.s0 }),
      ...(kind === 'arrow' && style.s1 !== 1 && { s1: style.s1 }),
      ...(tool !== 'crop' && tool !== 'ocr' && shadowable(kind) && style.shadow && { shadow: true })
    })
  }

  /** The selected whole picture (Ctrl+A), with its marks, becomes an object on a white picture of the same size, as in Paint. */
  const liftPicture = (): { start: Snapshot; orig: Op } => {
    const flat = flatten(base!, ops)
    const img = flat.toDataURL('image/png')
    pictures.set(img, flat)
    const orig: Op = { kind: 'image', color: style.color, width: style.width, pts: [0, 0, flat.width, flat.height], img }
    const blank = blankLike(flat)
    cutBlank.current = blank // deleting the object must not auto-save an empty picture over the capture
    commit(blank, [orig])
    setSel([0])
    setWhole(false)
    setViewing(false)
    return { start: { base: blank, ops: [orig] }, orig }
  }
  const startHandle = (e: React.PointerEvent, handle: string) => {
    if (e.button !== 0 || (!whole && sel.length !== 1)) return
    e.stopPropagation()
    ;(whole ? canvas.current! : e.currentTarget).setPointerCapture(e.pointerId) // the whole picture's handles are replaced by the object's
    const [x, y] = pos(e)
    const lifted = whole
    const { start, orig } = whole ? liftPicture() : { start: snapshot(), orig: ops[sel[0]] }
    if (handle === 'bend') drag.current = { mode: 'bend', start, orig, moved: false }
    else if (handle === 'rotate') {
      const [fx, fy, fw, fh] = frame(ctx(), orig)
      drag.current = { mode: 'rotate', start, orig, cx: fx + fw / 2, cy: fy + fh / 2, moved: false, lifted }
    } else drag.current = { mode: 'resize', handle, x0: x, y0: y, start, orig, frame: frame(ctx(), orig), moved: false, lifted }
  }

  const onMove = (e: React.PointerEvent) => {
    const p = panning.current
    if (p) return void area.current?.scrollTo(p.left - (e.clientX - p.x), p.top - (e.clientY - p.y))
    const d = drag.current
    if (dropper && !d) {
      const [x, y] = pos(e)
      setLoupe({ x, y, cx: e.clientX, cy: e.clientY })
    }
    const [x, y] = d || draft ? pos(e) : [0, 0]
    if (d?.mode === 'move') {
      if (!d.moved && Math.abs(x - d.x0) + Math.abs(y - d.y0) < 3) return
      d.moved = true
      setOps(d.start.ops.map((o, i) => (sel.includes(i) ? moveOp(o, x - d.x0, y - d.y0) : o)))
    } else if (d?.mode === 'resize') {
      let dx = x - d.x0
      let dy = y - d.y0
      const r = d.orig.rot ?? 0
      if (r) [dx, dy] = [dx * Math.cos(-r) - dy * Math.sin(-r), dx * Math.sin(-r) + dy * Math.cos(-r)]
      d.moved = true
      const next = resizeBy(ctx(), d.orig, d.frame, d.handle, dx, dy)
      setOps(d.start.ops.map((o, i) => (i === sel[0] ? next : o)))
    } else if (d?.mode === 'bend') {
      d.moved = true
      setOps(d.start.ops.map((o, i) => (i === sel[0] ? { ...d.orig, pts: [...d.orig.pts.slice(0, 4), x, y] } : o)))
    } else if (d?.mode === 'rotate') {
      let a = Math.atan2(y - d.cy, x - d.cx) + Math.PI / 2
      const step = Math.PI / 12 // 15 degrees with Shift
      if (e.shiftKey) a = Math.round(a / step) * step
      else if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.05) a = 0
      d.moved = true
      setOps(d.start.ops.map((o, i) => (i === sel[0] ? { ...d.orig, rot: a } : o)))
    } else if (d?.mode === 'marquee') setMarquee(box([d.x0, d.y0, x, y]))
    else if (tool === 'measure' && measure && e.buttons === 1) {
      const [mx, my] = pos(e)
      // Shift: straight across, down or at 45°
      if (e.shiftKey) {
        const dx = mx - measure[0], dy = my - measure[1]
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
        const l = Math.hypot(dx, dy)
        setMeasure([measure[0], measure[1], Math.round(measure[0] + l * Math.cos(a)), Math.round(measure[1] + l * Math.sin(a))])
      } else setMeasure([measure[0], measure[1], mx, my])
    }
    else if (draft) setDraft({ ...draft, pts: draft.kind === 'pen' ? [...draft.pts, x, y] : [draft.pts[0], draft.pts[1], x, y] })
  }

  const onUp = () => {
    if (panning.current) return void (panning.current = null)
    const d = drag.current
    if (d) {
      drag.current = null
      if (d.mode === 'marquee') {
        const m = marquee
        setMarquee(null)
        if (!m || (m[2] < 3 && m[3] < 3)) return
        const c = ctx()
        const inside = ops.flatMap((o, i) => {
          const [fx, fy, fw, fh] = frame(c, o)
          return fx < m[0] + m[2] && fx + fw > m[0] && fy < m[1] + m[3] && fy + fh > m[1] ? [i] : []
        })
        select([...new Set([...d.keep, ...inside])])
      } else if ('lifted' in d && d.lifted) {
        if (!d.moved) undo() // only clicked; else lifting it was the undo step
      } else if (d.moved) {
        setPast((p) => [...p, d.start])
        setFuture([])
        coalesce.current = ''
      }
      return
    }
    if (!draft || !base) return
    const op = draft
    setDraft(null)
    const [x1, y1, x2, y2] = op.pts
    const tiny = Math.abs(x2 - x1) < 8 && Math.abs(y2 - y1) < 8
    // callout: drag from the spot it points at to where the bubble goes; a click makes a bubble without a tail
    if (op.kind === 'callout') return setText({ x: x2, y: y2, value: '', tip: tiny ? undefined : [x1, y1] })
    if (tool === 'ocr') return grabText(tiny ? null : box(op.pts))
    if (op.kind !== 'pen' && Math.abs(x2 - x1) < 3 && Math.abs(y2 - y1) < 3) return
    if (op.kind === 'pen' && op.pts.length < 4) return
    if (tool === 'eraser' && clear) return commit(erase(base, op.pts, op.width), ops) // cut out of the picture, one undo step
    if (tool === 'crop' && cut !== 'crop') {
      const cols = cut === 'cols'
      if (Math.abs(cols ? x2 - x1 : y2 - y1) < 3) return
      applyImage((flat) => cutOut(flat, cols ? x1 : y1, cols ? x2 : y2, cols))
    } else if (tool === 'crop') applyImage((flat) => crop(flat, ...box(op.pts)))
    else add(op.kind === 'arrow' && style.curve ? { ...op, curve: true, pts: [...op.pts, ...bend(op.pts)] } : op)
  }

  // Select tool: double-click a text or callout to change its words.
  const onDouble = (e: React.MouseEvent) => {
    if (viewing) return setViewing(false)
    if (tool !== 'select') return
    const [x, y] = pos(e)
    const i = topHit(ctx(), ops, x, y)
    const o = ops[i]
    if (!o || (o.kind !== 'text' && o.kind !== 'callout')) return
    setText({ x: o.pts[0], y: o.pts[1], value: o.text ?? '', tip: o.kind === 'callout' ? o.pts.slice(2) : undefined, replace: i })
  }

  const commitText = () => {
    if (!text || !base) return setText(null)
    const value = text.value.replace(/^\s*\n|\s+$/g, '') // keep the inner line breaks
    const s = { color: style.color, width: style.width, opacity: style.opacity }
    const kind: Kind = text.tip !== undefined || (text.replace !== undefined && ops[text.replace].kind === 'callout') ? 'callout' : 'text'
    if (text.replace !== undefined) {
      const i = text.replace
      commit(base, value ? ops.map((o, j) => (j === i ? { ...o, text: value } : o)) : ops.filter((_, j) => j !== i))
      setSel(value ? [i] : [])
    } else if (value) add({ kind, ...s, pts: [text.x, text.y, ...(text.tip ?? [])], text: value, ...(style.fx !== 'none' && { fx: kind === 'callout' && style.fx === 'outline' ? 'none' : style.fx }), ...(kind === 'callout' && style.hollow && { hollow: true }), ...textFields(style, kind) })
    setText(null)
  }

  // ---------- view ----------
  const k = zoom / dpr // image px -> CSS px
  const status = !path ? 'Not saved yet' : saving ? 'Saving…' : dirty ? (auto ? 'Saving…' : '● Unsaved changes') : savedAt ? (auto ? `Edits saved ${savedAt}` : `Saved ${savedAt}`) : auto ? `Original saved in ${folderOf(path)}` : folderOf(path)
  const c2 = canvas.current?.getContext('2d')
  const selOps = sel.map((i) => ops[i]).filter(Boolean)
  const one = selOps.length === 1 ? selOps[0] : undefined
  const showShape = (tool === 'shape' && !selOps.length) || selOps.some(isShape)
  const showStamp = (tool === 'stamp' && !selOps.length) || selOps.some((o) => o.kind === 'stamp')
  const showZoom = (tool === 'magnify' && !selOps.length) || selOps.some((o) => o.kind === 'magnify')
  const heading = selOps.length > 1 ? `${selOps.length} objects selected` : one ? `Selected: ${NAMES[one.kind]}` : TOOLS.find((t) => t.id === tool)!.label
  const showDash = (['arrow', 'shape', 'pen'].includes(tool) && !selOps.length) || selOps.some((o) => dashable(o.kind))
  const showHeads = (tool === 'arrow' && !selOps.length) || selOps.some((o) => o.kind === 'arrow')
  // quick-style tiles follow the tool; with the Select tool, the selection
  const quickFor = (k: Tool, is: (o: Op) => boolean) => tool === k || (tool === 'select' && selOps.length > 0 && selOps.every(is))
  const showCallout = quickFor('callout', (o) => o.kind === 'callout')
  const showText = quickFor('text', (o) => o.kind === 'text')
  const quickShape = quickFor('shape', isShape)
  const quickArrow = quickFor('arrow', (o) => o.kind === 'arrow')
  // what the generic tiles picture: the tool, or under Select the selection's kind; none for tools without colour
  const quickKind: Kind | Tool | 'none' =
    tool !== 'select' ? (['blur', 'crop', 'ocr', 'spotlight', 'fill', 'eraser'].includes(tool) ? 'none' : tool)
    : selOps.length && selOps.every((o) => o.kind === selOps[0].kind) ? (['blur', 'spotlight', 'image'].includes(selOps[0].kind) ? 'none' : selOps[0].kind) : selOps.length ? 'rect' : 'none'
  // controls a tool ignores: blur, crop and grab text use no colour, size or opacity; spotlight only opacity
  const panelKinds: string[] = tool === 'select' ? [...new Set(selOps.map((o) => o.kind))] : [tool]
  const noColor = panelKinds.length > 0 && panelKinds.every((k) => ['blur', 'spotlight', 'image', 'crop', 'ocr', 'measure', 'eraser'].includes(k) || (k === 'fill' && clear))
  const noOpacity = panelKinds.length > 0 && panelKinds.every((k) => ['blur', 'crop', 'ocr', 'measure', 'fill', 'eraser'].includes(k))
  const showRedact = (tool === 'blur' && !selOps.length) || selOps.some((o) => o.kind === 'blur')
  const redactOf = selOps.find((o) => o.kind === 'blur')?.mode ?? (selOps.some((o) => o.kind === 'blur') ? 'pixel' : style.redact)
  const showSeq = (tool === 'step' && !selOps.length) || selOps.some((o) => o.kind === 'step')
  const seg = <T extends string>(items: [T, string][], on: T, pick: (v: T) => void) => (
    <div className="flex gap-1 rounded-lg bg-sunken p-1">
      {items.map(([id, label]) => (
        <button key={id} aria-pressed={on === id} className={SEG(on === id)} onClick={() => pick(id)}>{label}</button>
      ))}
    </div>
  )
  const magZoom = selOps.find((o) => o.kind === 'magnify')?.zoom ?? 2
  const isTextual = (o: Op) => o.kind === 'text' || o.kind === 'callout'
  const fontText = (tool === 'text' && !selOps.length) || selOps.some((o) => o.kind === 'text')
  const fontCallout = (tool === 'callout' && !selOps.length) || selOps.some((o) => o.kind === 'callout')
  const showFont = fontText || fontCallout
  const showShadow = (['arrow', 'shape', 'pen', 'text', 'callout'].includes(tool) && !selOps.length) || selOps.some((o) => shadowable(o.kind) || isTextual(o))
  // text and callout keep their shadow in fx (with the text outline); the other kinds in `shadow`
  const textShadow = (fx: Fx) => fx === 'shadow' || fx === 'both'
  // the checkbox shows the selected object (a new one is selected right after it is drawn), else the tool's setting
  const shadowOf = selOps.find((o) => shadowable(o.kind) || isTextual(o))
  const shadowOn = shadowOf ? (isTextual(shadowOf) ? textShadow(shadowOf.fx ?? 'none') : !!shadowOf.shadow) : ['text', 'callout'].includes(tool) ? textShadow(style.fx) : style.shadow
  const setShadow = (on: boolean) => {
    const fxWith = (fx: Fx): Fx => (on ? (fx === 'outline' || fx === 'both' ? 'both' : 'shadow') : fx === 'both' || fx === 'outline' ? 'outline' : 'none')
    setStyle((st) => ({ ...st, shadow: on, fx: ['text', 'callout'].includes(tool) || (shadowOf && isTextual(shadowOf)) ? fxWith(st.fx) : st.fx }))
    if (!sel.length) return
    mutate(`${sel.join()}:shadow`, ops.map((o, i) => {
      if (!sel.includes(i)) return o
      if (isTextual(o)) return { ...o, fx: fxWith(o.fx ?? 'none') }
      return shadowable(o.kind) ? { ...o, shadow: on || undefined } : o
    }))
  }
  const setCurve = (on: boolean) => {
    setStyle((st) => ({ ...st, curve: on }))
    if (!sel.length) return
    mutate(`${sel.join()}:curve`, ops.map((o, i) =>
      !sel.includes(i) || o.kind !== 'arrow' ? o
        : on ? { ...o, curve: true, pts: o.pts.length >= 6 ? o.pts : [...o.pts.slice(0, 4), ...bend(o.pts)] }
        : { ...o, curve: undefined, pts: o.pts.slice(0, 4) }))
  }
  const restyleText = (patch: Partial<Style>, opPatch: Partial<Op>, only: (o: Op) => boolean = isTextual) => restyle(patch, opPatch, only)
  const colorRow = (label: string, value: string, none: string, pick: (c: string) => void) => (
    <div>
      <div className={LABEL}>{label}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {none && (
          <button aria-label={`${label}: ${none}`} aria-pressed={!value} onClick={() => pick('')}
            className={`h-6 rounded-full border px-2 text-xs ${!value ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong hover:bg-hover'}`}>
            {none}
          </button>
        )}
        {['#ffffff', '#1b1f24', '#e5322d', '#f08c00', '#f5c400', '#2f9e44', '#1f6feb'].map((c) => (
          <button key={c} aria-label={`${label}: ${c}`} aria-pressed={value === c} onClick={() => pick(c)}
            className={`h-6 w-6 rounded-full border ${value === c ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface' : ''} ${c === '#ffffff' ? 'border-line-strong' : 'border-transparent dark:border-line-strong'}`}
            style={{ background: c }} />
        ))}
        <label title={`${label}: custom`} className="relative h-6 w-6 cursor-pointer rounded-full border border-line-strong bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]">
          <input type="color" aria-label={`${label}: custom`} value={value || '#ffffff'} onChange={(e) => pick(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
        {dropperBtn(label.toLowerCase(), pick, 'h-6 w-6')}
      </div>
    </div>
  )

  // tool rail: labels when they fit, else icons, else icons in columns (a small window), so no tool hides behind a scroll
  const seps = order.filter((id, i) => i > 0 && GROUP[order[i - 1]] !== GROUP[id]).length
  const railMode = order.length * 50 + seps * 9 + 16 <= railH ? 'labels' : order.length * 42 + seps * 9 + 16 <= railH ? 'icons' : 'columns'
  // as many 40 px rows (2 px gaps) as fit in the rail's height, then just enough columns for every tool
  const cols = Math.max(2, Math.ceil(order.length / Math.max(1, Math.floor((railH - 16 + 2) / 42))))
  const rows = railMode === 'columns' ? Math.max(4, Math.ceil(order.length / cols)) : 0

  return (
    <div className="flex h-full flex-col bg-surface-2/85 text-sm text-fg select-none">
      {/* header: file and its save state, undo/redo, save, drag out, pin and copy */}
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface/80 px-3 py-2">
        <Logo className="h-8 w-8 shrink-0" />
        <button className={`${BTN} !h-9 !px-3`} aria-haspopup="menu" aria-expanded={!!menu?.file} title="New, open, save and print"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu?.file ? null : { x: r.left, y: r.bottom + 4, file: true }) }}>
          File{I(<path d="M6 8l4 4 4-4" />)}
        </button>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold">{path ? basename(path) : 'Untitled'}</span>
          <span className={`truncate text-xs ${dirty && !auto ? 'text-accent-fg' : 'text-fg-2'}`} title={path} aria-live="polite">{status}</span>
        </div>
        <div className="ml-2 flex shrink-0 gap-1">
          <button aria-label="Undo" title="Undo · Ctrl+Z" className={ICON_BTN} onClick={undo} disabled={!past.length}>
            {I(<path d="M7.5 5.5L3.5 9.5l4 4M3.5 9.5h9a4 4 0 0 1 0 8h-2" />)}
          </button>
          <button aria-label="Redo" title="Redo · Ctrl+Y" className={ICON_BTN} onClick={redo} disabled={!future.length}>
            {I(<path d="M12.5 5.5l4 4-4 4M16.5 9.5h-9a4 4 0 0 0 0 8h2" />)}
          </button>
        </div>
        {/* Find a feature: type what you want to do (Ctrl+F) */}
        {/* invisible, not removed, in view mode: keeps the top bar's layout and can't take focus (Ctrl+F too) */}
        <div className={`${viewing ? 'invisible' : ''} relative mx-2 max-w-[340px] ${finder ? 'min-w-[80px]' : 'min-w-[42px]'} min-[950px]:min-w-[120px] min-[1150px]:min-w-[215px] flex-1`}>
          {/* a label: in a narrow window only the magnifier shows, and a click on it opens the field */}
          <label title="Find a feature · Ctrl+F" className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-fg-2 ${finder ? 'border-accent bg-surface' : 'max-[950px]:gap-0 border-line-strong bg-sunken hover:border-fg-3'}`}>
            {I(<><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.5 12.5L17 17" /></>)}
            <input ref={findInput} aria-label="Find a feature" placeholder="Find a feature…" value={finder?.q ?? ''}
              role="combobox" aria-expanded={!!finder && found.length > 0} aria-controls="find-list" aria-activedescendant={finder && found.length ? `find-${finder.i}` : undefined}
              title="Type what you want to do, for example background, text, blur or resize · Ctrl+F"
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3 focus-visible:outline-none"
              onFocus={() => !finder && setFinder({ q: '', i: 0 })}
              onBlur={() => setFinder(null)}
              onChange={(e) => setFinder({ q: e.target.value, i: 0 })}
              onKeyDown={(e) => {
                if (!finder) return
                if (e.key === 'Escape') (e.preventDefault(), setFinder(null), e.currentTarget.blur())
                else if (e.key === 'ArrowDown' && found.length) (e.preventDefault(), setFinder({ ...finder, i: (finder.i + 1) % found.length }))
                else if (e.key === 'ArrowUp' && found.length) (e.preventDefault(), setFinder({ ...finder, i: (finder.i - 1 + found.length) % found.length }))
                else if (e.key === 'Enter' && found[finder.i]) (e.preventDefault(), goFeature(found[finder.i]))
              }} />
            {!finder && <kbd className="hidden shrink-0 min-[1150px]:inline rounded-sm border border-line px-1 text-[11px] text-fg-3">Ctrl+F</kbd>}
          </label>
          {finder && (
            // pointerdown is cancelled so the field keeps focus (and the list stays) until a result is clicked
            <div className="pop-in absolute top-11 left-0 z-50 w-[420px] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-line-strong bg-surface text-fg shadow-[0_12px_40px_rgba(16,24,40,.25)]"
              onPointerDown={(e) => e.preventDefault()}>
              <div className="px-4 pt-2.5 pb-1 text-xs text-fg-2">{finder.q.trim() ? 'Features' : 'Popular · or type what you want to do'}</div>
              <div id="find-list" role="listbox" className="max-h-[360px] overflow-y-auto p-1.5 pt-0">
                {found.map((f, i) => (
                  <button key={f.name} id={`find-${i}`} role="option" aria-selected={i === finder.i} onClick={() => goFeature(f)} onPointerMove={() => i !== finder.i && setFinder({ ...finder, i })}
                    className={`flex w-full flex-col items-start rounded-lg px-3 py-2 text-left ${i === finder.i ? 'bg-accent-soft' : ''}`}>
                    <span className="text-sm font-semibold">{f.name}</span>
                    <span className="text-xs text-fg-2">{f.where}</span>
                  </button>
                ))}
                {finder.q.trim() && !found.length && (
                  <div className="px-3 py-3 text-sm text-fg-2">
                    Nothing found for “{finder.q.trim()}”. Try another word, or{' '}
                    <button className="text-accent-fg underline" onClick={() => (setFinder(null), findInput.current?.blur(), window.snap.openLink('help', 'Find-a-feature'))}>see every feature in the wiki</button>.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
          {viewing && (
            <button className={`${BTN} !h-9 !px-4 font-semibold`} onClick={() => setViewing(false)} title="Edit this picture · double-click or Enter">Edit</button>
          )}
          {!auto && !viewing && (
            <button className={`${BTN} !h-9 !px-4`} onClick={save} disabled={!!path && !dirty} title={path ? 'Save over the file · Ctrl+S' : 'Save · Ctrl+S'}>Save</button>
          )}
          <button className={`${BTN} !h-9 !px-4`} onClick={saveAs} title="Save as PNG, JPG, WebP or SnapForge project · Ctrl+Shift+S">Save as…</button>
          <button aria-label="Pin to screen" title="Pin to screen – keeps the picture above other windows" className={ICON_BTN}
            onClick={() => canvas.current && window.snap.pinImage(shown().toDataURL('image/png'))}>
            {I(<><path d="M12 3l5 5-2.5 1.2-3 3 .6 3.6-1.8 1.2-7.3-7.3 1.2-1.8 3.6.6 3-3z" /><path d="M6.5 13.5L3 17" /></>)}
          </button>
          <span
            draggable onDragStart={dragOut} role="button" tabIndex={-1} aria-label="Drag the picture into another app"
            title="Drag the picture into a chat, mail or folder"
            className="flex h-9 cursor-grab items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm hover:bg-hover active:cursor-grabbing"
          >
            {I(<path d="M7 4.5h.01M7 10h.01M7 15.5h.01M13 4.5h.01M13 10h.01M13 15.5h.01" strokeWidth="2.6" />)}
            <span className="max-[950px]:hidden">Drag</span>
          </span>
          <button className={`${BTN} !h-9 !border-accent !bg-accent !px-4 font-semibold text-white hover:!bg-accent-hover`} onClick={copyImage} title="Copy image · Ctrl+C">
            {I(<><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7" /></>)}
            Copy image
          </button>
          <button aria-label="Help" title={`Help: ${panel === 'image' ? 'the Image tab' : `the ${TOOLS.find((t) => t.id === tool)!.label} tool`}, every button explained (opens the SnapMark wiki) · F1`}
            className={ICON_BTN} onClick={help}>
            {I(<><circle cx="10" cy="10" r="7.5" /><path d="M7.8 7.8a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.4" /><path d="M10 14.6h.01" strokeWidth="2.4" /></>)}
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* tool rail */}
        <nav
          ref={rail}
          aria-label="Tools"
          className={`${viewing ? 'hidden' : ''} ${rows ? 'grid grid-flow-col justify-center gap-0.5 px-2' : 'flex flex-col items-center gap-0.5'} shrink-0 overflow-y-auto [scrollbar-width:thin] border-r border-line bg-surface/80 py-2 ${railMode === 'labels' ? 'w-[84px]' : rows ? '' : 'w-14'}`}
          style={rows ? { gridTemplateRows: `repeat(${rows}, 40px)`, alignContent: 'start' } : undefined}
          onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, bar: true }))}
        >
          {order.map((id) => TOOLS.find((t) => t.id === id)!).map((t, i, all) => (
            <span key={t.id} className="contents">
              {!rows && i > 0 && GROUP[all[i - 1].id] !== GROUP[t.id] && <span className="my-1 h-px w-10 shrink-0 bg-line" />}
              <button
                title={`${t.label} · ${t.key}\nDrag to reorder (right-click to reset)`}
                aria-label={`${t.label} (${t.key})`}
                aria-pressed={tool === t.id}
                onClick={() => (setTool(t.id), t.id !== 'select' && select([]))}
                draggable
                onDragStart={(e) => ((dragTool.current = t.id), (e.dataTransfer.effectAllowed = 'move'))}
                onDragOver={(e) => {
                  if (!dragTool.current) return
                  e.preventDefault()
                  const r = e.currentTarget.getBoundingClientRect()
                  setDropAt({ id: t.id, after: e.clientY > r.top + r.height / 2 })
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const from = dragTool.current
                  if (from && dropAt && from !== dropAt.id) {
                    const rest = order.filter((x) => x !== from)
                    const j = rest.indexOf(dropAt.id) + (dropAt.after ? 1 : 0)
                    setOrder([...rest.slice(0, j), from, ...rest.slice(j)])
                  }
                }}
                onDragEnd={() => ((dragTool.current = null), setDropAt(null))}
                className={`flex ${railMode === 'labels' ? 'h-12 w-[68px]' : 'h-10 w-10'} shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg text-xs whitespace-nowrap ${
                  tool === t.id ? 'bg-accent-soft font-semibold text-accent-fg' : 'text-fg-2 hover:bg-hover hover:text-fg'
                } ${dropAt?.id === t.id && dragTool.current !== t.id ? (dropAt.after ? 'shadow-[inset_0_-3px_0_var(--color-accent)]' : 'shadow-[inset_0_3px_0_var(--color-accent)]') : ''}`}
              >
                {t.icon}
                {railMode === 'labels' && t.label}
              </button>
            </span>
          ))}
        </nav>

        {/* canvas (a container: the zoom bar drops the picture size when it gets narrow) */}
        <div className="@container relative flex min-w-0 flex-1">
          {viewing && recent.length > 1 && ([[-1, 'Previous picture', 'M12.5 4l-6 6 6 6', 'left-3'], [1, 'Next picture', 'M7.5 4l6 6-6 6', 'right-3']] as const).map(([d, label, icon, side]) => (
            <button key={d} aria-label={label} title={`${label} · ${d < 0 ? '←' : '→'}`} onClick={() => step(d)}
              className={`absolute top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-line-strong bg-surface/90 text-fg shadow-md hover:bg-hover ${side}`}>
              <svg viewBox="0 0 20 20" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
            </button>
          ))}
        <div
          ref={area}
          className="flex min-w-0 flex-1 overflow-auto bg-canvas/90 pb-16"
          onScroll={onAreaScroll}
          onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
          onDrop={(e) => {
            const f = e.dataTransfer.files[0]
            if (!f) return
            e.preventDefault()
            window.snap.openFile(f).catch(() => flash(`SnapForge can’t open ${f.name}. Try a picture, a PDF or a .snapforge file.`, { error: true }))
          }}
          onWheel={(e) => e.ctrlKey && setZoomClamped(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))}
        >
          <div className="relative m-auto p-6">
            <div className="relative shadow-[0_1px_2px_rgba(16,24,40,.08),0_12px_32px_rgba(16,24,40,.12)]">
              <canvas
                ref={canvas}
                className={`block ${viewing ? 'cursor-default' : tool === 'pan' || spacePan ? 'cursor-grab active:cursor-grabbing' : tool === 'select' && !dropper ? 'cursor-default' : 'cursor-crosshair'}`}
                // the checkerboard shows through transparent parts of the picture (Fill/Eraser Transparent, Beautify shadow)
                style={base ? { width: base.width * k, height: base.height * k, filter: adj.b || adj.c ? adjustFilter(adj.b, adj.c) : undefined, background: 'repeating-conic-gradient(#e3e5e8 0 25%, #fff 0 50%) 0 0 / 16px 16px' } : undefined}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble} onContextMenu={onContext}
                onPointerLeave={() => setLoupe(null)}
              />
              {grid && base && (() => {
                // a line every 10, 20, 50… image pixels, whichever is at least 12 screen px apart
                const step = [10, 20, 50, 100, 200, 500, 1000].find((v) => v * k >= 12) ?? 1000
                const line = 'rgba(128,128,128,.45) 1px, transparent 1px'
                return <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: `linear-gradient(to right, ${line}), linear-gradient(to bottom, ${line})`, backgroundSize: `${step * k}px ${step * k}px` }} />
              })()}
              {whole && <div className="pointer-events-none absolute inset-0 bg-accent/10" />}
              {measure && (
                <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden="true">
                  <line x1={measure[0] * k} y1={measure[1] * k} x2={measure[2] * k} y2={measure[3] * k} stroke="#fff" strokeWidth="3" />
                  <line x1={measure[0] * k} y1={measure[1] * k} x2={measure[2] * k} y2={measure[3] * k} stroke="var(--color-accent)" strokeWidth="1.5" strokeDasharray="6 3" />
                  {[0, 2].map((i) => <circle key={i} cx={measure[i] * k} cy={measure[i + 1] * k} r="3.5" fill="var(--color-accent)" stroke="#fff" strokeWidth="1.5" />)}
                </svg>
              )}
              {measure && (
                <span className="pointer-events-none absolute rounded-sm bg-black/80 px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-white tabular-nums"
                  style={{ left: ((measure[0] + measure[2]) / 2) * k + 8, top: ((measure[1] + measure[3]) / 2) * k + 8 }}>
                  {Math.round(Math.hypot(measure[2] - measure[0], measure[3] - measure[1]))} px · {Math.abs(measure[2] - measure[0])} × {Math.abs(measure[3] - measure[1])}
                </span>
              )}
              {c2 && !text && (whole && base ? [-1, ...sel] : sel).map((i) => {
                const o: Op = i < 0 ? { ...DEFAULT_OP, kind: 'image', pts: [0, 0, base!.width, base!.height] } : ops[i] // -1: the whole picture
                if (!o) return null
                const f = frame(c2, o)
                const handles = whole ? i < 0 : selOps.length === 1
                return (
                  <div
                    key={i}
                    className="pointer-events-none absolute border border-dashed border-accent"
                    style={{
                      left: f[0] * k - 6, top: f[1] * k - 6, width: f[2] * k + 12, height: f[3] * k + 12,
                      transform: o.rot && canRotate(o.kind) ? `rotate(${o.rot}rad)` : undefined
                    }}
                  >
                    {handles && (sized(o.kind) ? ['nw', 'ne', 'se', 'sw'] : HANDLES).map((h) => (
                      <span
                        key={h}
                        className="pointer-events-auto absolute h-2.5 w-2.5 rounded-[2px] border border-accent bg-surface"
                        style={handleStyle(h)}
                        onPointerDown={(e) => startHandle(e, h)} onPointerMove={onMove} onPointerUp={onUp}
                      />
                    ))}
                    {handles && o.kind === 'arrow' && o.curve && o.pts.length >= 6 && (
                      <span
                        title="Drag to bend the arrow"
                        aria-label="Curve handle"
                        className="pointer-events-auto absolute h-3 w-3 cursor-move rounded-full border-2 border-accent bg-surface"
                        style={{ left: (o.pts[4] - f[0]) * k + 6 - 6, top: (o.pts[5] - f[1]) * k + 6 - 6 }}
                        onPointerDown={(e) => startHandle(e, 'bend')} onPointerMove={onMove} onPointerUp={onUp}
                      />
                    )}
                    {handles && canRotate(o.kind) && (
                      <>
                        <span className="absolute left-1/2 h-5 w-px bg-accent" style={{ top: -20 }} />
                        <span
                          title="Rotate (Shift: 15° steps)"
                          className="pointer-events-auto absolute left-1/2 h-3 w-3 -translate-x-1/2 cursor-grab rounded-full border border-accent bg-surface"
                          style={{ top: -26 }}
                          onPointerDown={(e) => startHandle(e, 'rotate')} onPointerMove={onMove} onPointerUp={onUp}
                        />
                      </>
                    )}
                  </div>
                )
              })}
              {marquee && (
                <div
                  className="pointer-events-none absolute border border-accent bg-accent/10"
                  style={{ left: marquee[0] * k, top: marquee[1] * k, width: marquee[2] * k, height: marquee[3] * k }}
                />
              )}
              {text && (
                <textarea
                  autoFocus value={text.value}
                  rows={Math.max(1, text.value.split('\n').length)}
                  title="Enter to finish · Shift+Enter for a new line · Esc to cancel"
                  placeholder="Type your text"
                  onChange={(e) => setText({ ...text, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), commitText())
                    if (e.key === 'Escape') setText(null)
                  }}
                  onBlur={commitText}
                  className="absolute resize-none overflow-hidden rounded-sm border border-dashed border-accent bg-surface/70 px-1 whitespace-pre outline-none"
                  style={{
                    left: text.x * k, top: text.y * k, color: style.color, font: opFont({ ...DEFAULT_OP, ...textFields(style, 'text') }, textSize(style.width) * k),
                    lineHeight: 1.2, textAlign: style.align || 'left', textDecoration: style.under ? 'underline' : undefined, minWidth: 160
                  }}
                />
              )}
            </div>
          </div>
        </div>
          {/* one place for every message: above the zoom bar, with Undo after something was removed */}
          {note && (
            // clicks go through it, and with the whole picture selected it sits on the zoom bar: it covered the corner to drag
            <div role="status" className={`pop-in pointer-events-none absolute ${whole ? 'bottom-4' : 'bottom-[72px]'} left-1/2 z-40 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-3 rounded-lg bg-[#1b1f24]/95 py-2 pr-2 pl-4 text-sm text-white shadow-lg`}>
              <span className={`truncate ${note.error ? 'text-[#ffb4ab]' : ''}`}>{note.text}</span>
              {note.undo && (
                <button className="pointer-events-auto h-7 shrink-0 rounded-lg px-2.5 font-semibold text-[#9cc2ff] hover:bg-white/10" onClick={() => (undo(), setNote(null))}>Undo</button>
              )}
              {!note.undo && <span className="w-2" />}
            </div>
          )}
          {/* floating zoom bar */}
          <div className="absolute bottom-4 left-1/2 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-surface px-1 py-1 text-xs text-fg-2 shadow-[0_4px_14px_rgba(16,24,40,.16)]">
            <button aria-label="Recent captures" aria-pressed={showRecent} title={showRecent ? 'Hide recent captures' : 'Show recent captures'}
              className={`grid h-8 w-8 place-items-center rounded-lg ${showRecent ? 'bg-accent-soft text-accent-fg' : 'hover:bg-hover'}`} onClick={() => setShowRecent(!showRecent)}>
              {I(<><rect x="2.5" y="12" width="4" height="4.5" rx="1" /><rect x="8" y="12" width="4" height="4.5" rx="1" /><rect x="13.5" y="12" width="4" height="4.5" rx="1" /><rect x="2.5" y="3.5" width="15" height="6" rx="1.2" /></>)}
            </button>
            <span className="mx-1 h-4 w-px bg-line" />
            <button aria-label="Zoom out" title="Zoom out · Ctrl+−" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-hover" onClick={() => setZoomClamped(zoom / 1.25)}>
              {I(<path d="M5 10h10" />)}
            </button>
            <div className="relative">
              <button aria-haspopup="menu" aria-expanded={zoomMenu} title="Zoom presets · Ctrl+1 actual size" className="h-8 w-14 rounded-lg font-semibold tabular-nums hover:bg-hover" onClick={() => setZoomMenu(!zoomMenu)}>
                {Math.round(zoom * 100)}%
              </button>
              {zoomMenu && (
                <div role="menu" className="absolute bottom-10 left-1/2 z-50 flex w-48 -translate-x-1/2 flex-col rounded-lg border border-line-strong bg-surface py-1 text-sm text-fg shadow-lg">
                  {ZOOMS.map((z) => (
                    <button key={z} role="menuitem" className={`px-3 py-1 text-left hover:bg-hover ${Math.abs(zoom - z) < 0.01 ? 'font-semibold text-accent-fg' : ''}`} onClick={() => (setZoom(z), setZoomMenu(false))}>
                      {z * 100}%
                    </button>
                  ))}
                  <div className="my-1 h-px bg-line" />
                  <button role="menuitem" className="px-3 py-1 text-left hover:bg-hover" onClick={() => (fitPageWidth(), setZoomMenu(false))}>Fit width</button>
                  {doc && <button role="menuitem" className="px-3 py-1 text-left hover:bg-hover" onClick={() => (fitPage(), setZoomMenu(false))}>Fit page</button>}
                  <button role="menuitem" className="px-3 py-1 text-left hover:bg-hover" onClick={() => (setZoom(1), setZoomMenu(false))}>Actual size · Ctrl+1</button>
                  <button role="menuitem" className="px-3 py-1 text-left hover:bg-hover" onClick={() => (fit(), setZoomMenu(false))}>{doc ? 'Whole document' : 'Fit'} · Ctrl+0</button>
                </div>
              )}
            </div>
            <button aria-label="Zoom in" title="Zoom in · Ctrl+=" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-hover" onClick={() => setZoomClamped(zoom * 1.25)}>
              {I(<path d="M5 10h10M10 5v10" />)}
            </button>
            {doc ? (
              // a PDF: page by page, and Fit means its page width (the whole document would be a thin strip)
              <>
                <button title="Fit the page width" className="h-8 rounded-lg px-2.5 hover:bg-hover" onClick={fitPageWidth}>Fit width</button>
                <span className="mx-1 h-4 w-px bg-line" />
                <button aria-label="Previous page" title="Previous page · Page Up" className="grid h-8 w-7 place-items-center rounded-lg hover:bg-hover disabled:opacity-40" disabled={page === 0} onClick={() => goPage(page - 1)}>
                  {I(<path d="M12 5l-5 5 5 5" />)}
                </button>
                <span className="px-1 whitespace-nowrap tabular-nums" aria-live="polite">Page {page + 1} of {doc.length}</span>
                <button aria-label="Next page" title="Next page · Page Down" className="grid h-8 w-7 place-items-center rounded-lg hover:bg-hover disabled:opacity-40" disabled={page === doc.length - 1} onClick={() => goPage(page + 1)}>
                  {I(<path d="M8 5l5 5-5 5" />)}
                </button>
              </>
            ) : (
              <button title="Fit to window · Ctrl+0" className="h-8 rounded-lg px-2.5 hover:bg-hover" onClick={fit}>Fit</button>
            )}
            <button aria-label="Gridlines" aria-pressed={grid} title={`${grid ? 'Hide' : 'Show'} gridlines · Ctrl+G`} onClick={() => setGrid(!grid)}
              className={`grid h-8 w-8 place-items-center rounded-lg ${grid ? 'bg-accent-soft text-accent' : 'hover:bg-hover'}`}>
              {I(<path d="M3 7h14M3 13h14M7 3v14M13 3v14" />)}
            </button>
            <span className="mx-1 hidden h-4 w-px bg-line @min-[400px]:block" />
            <span className="hidden px-1.5 whitespace-nowrap tabular-nums text-fg-2 @min-[400px]:block">{base ? `${base.width} × ${base.height} px` : ''}</span>
            <span className="mx-1 h-4 w-px bg-line" />
            <button aria-label="Delete this picture" title="Delete this picture (moves it to the Recycle Bin) · Ctrl+A, Del" disabled={!canDelete} onClick={deleteOpen}
              className="grid h-8 w-8 place-items-center rounded-lg hover:bg-hover hover:text-danger disabled:opacity-40">
              {I(<path d="M4 6h12M8 6V4h4v2M5.5 6l.7 10h7.6l.7-10M8.5 9v4.5M11.5 9v4.5" />)}
            </button>
          </div>
        </div>

        {/* properties */}
        <aside className={`${viewing ? 'hidden' : 'flex'} w-[300px] shrink-0 flex-col gap-6 overflow-y-auto scroll-pt-20 border-l border-line bg-surface/80 px-5 pb-5`}>
          {/* stays at the top while the panel scrolls */}
          <div className="sticky -top-px z-10 -mx-5 -mt-px -mb-3 bg-surface px-5 pt-[21px] pb-3">
            <div role="tablist" aria-label="Panel" className="flex gap-1 rounded-lg bg-sunken p-1">
              {([['tool', 'Tool', 'Tool settings'], ['image', 'Image', 'Image tools']] as const).map(([v, label, aria]) => (
                <button key={v} role="tab" aria-selected={panel === v} aria-label={aria} className={`flex-1 ${SEG(panel === v)}`}
                  onClick={(e) => (setPanel(v), (e.currentTarget.closest('aside')!.scrollTop = 0))}>{label}</button>
              ))}
            </div>
          </div>
          {panel === 'tool' && (<>
          <div>
            <h2 className="m-0 text-xl font-semibold">{TOOLS.find((t) => t.id === tool)!.label}</h2>
            <p className="mt-1 mb-0 text-xs leading-snug text-fg-2">
              {tool === 'crop' && cut !== 'crop' ? 'Drag across the strip to remove; the two sides join up.' : TIPS[tool]}
            </p>
          </div>
          {ocr && (
            <section className="rounded-lg border border-line-strong bg-surface-2 p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className={`${H3} !mb-0`}>Grabbed text</h3>
                <button aria-label="Close grabbed text" className="grid h-6 w-6 place-items-center rounded-sm hover:bg-hover" onClick={() => setOcr(null)}>{I(<path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />)}</button>
              </div>
              {ocr.busy ? (
                <p className="m-0 text-xs text-fg-2">Reading text…</p>
              ) : ocr.error ? (
                <p className="m-0 text-xs text-danger">Couldn't read text: {ocr.error}</p>
              ) : ocr.text ? (
                <>
                  <textarea
                    aria-label="Grabbed text"
                    value={ocr.text}
                    onChange={(e) => setOcr({ ...ocr, text: e.target.value })}
                    className="h-32 w-full resize-y rounded-lg border border-line-strong bg-surface p-2 text-xs select-text"
                  />
                  <button className={`${SMALL} mt-2 w-full`} onClick={() => navigator.clipboard.writeText(ocr.text).then(() => flash('Text copied'))}>
                    Copy text
                  </button>
                </>
              ) : (
                <p className="m-0 text-xs text-fg-2">No text found in that area.</p>
              )}
            </section>
          )}

          {quickKind !== 'none' && (
          <section>
            <h3 className={H3}>Quick styles</h3>
            {quickArrow ? (
              <div className="grid grid-cols-4 gap-1.5">
                {ARROW_QUICK.map((q, i) => {
                  const on = style.color === q.color && style.width === q.width && style.heads === q.heads && style.dash === q.dash
                  const sw = q.width === 8 ? 4 : 2.5
                  const head = (x: number, y: number, a: number) => {
                    const l = q.width === 8 ? 10 : 8
                    return <path d={`M${x} ${y}L${x - l * Math.cos(a - 0.5)} ${y - l * Math.sin(a - 0.5)}L${x - l * Math.cos(a + 0.5)} ${y - l * Math.sin(a + 0.5)}Z`} fill={q.color} />
                  }
                  const a = Math.atan2(-16, 26)
                  return (
                    <button
                      key={i}
                      aria-pressed={on}
                      title={`Arrow, ${q.color}, ${q.width === 8 ? 'bold' : q.heads === 'both' ? 'two heads' : q.dash === 'dash' ? 'dashed' : 'standard'}`}
                      onClick={() => restyle(q, q, (o) => o.kind === 'arrow')}
                      className={`grid h-12 place-items-center rounded-lg border ${on ? 'border-accent bg-accent-soft' : 'border-line hover:border-accent hover:bg-surface-2'}`}
                    >
                      <svg width="40" height="28" viewBox="0 0 40 28">
                        <path d="M7 23L31 8" stroke={q.color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={q.dash === 'dash' ? '5 4' : undefined} />
                        {head(35, 6, a)}
                        {q.heads === 'both' && head(5, 24, a + Math.PI)}
                      </svg>
                    </button>
                  )
                })}
              </div>
            ) : showCallout ? (
              <div className="grid grid-cols-4 gap-1.5">
                {CALLOUT_QUICK.map((q, i) => {
                  const on = style.color === q.color && style.hollow === q.hollow && style.fx === q.fx
                  const f = q.hollow ? '#ffffff' : q.color
                  return (
                    <button
                      key={i}
                      aria-pressed={on}
                      title={`Callout, ${q.color}, ${q.hollow ? 'white bubble' : 'solid'}${q.fx === 'shadow' ? ', shadow' : ''}`}
                      onClick={() => restyle({ ...q, bg: '', line: '', tc: '' }, { ...q, bg: undefined, line: undefined, tc: undefined }, (o) => o.kind === 'callout')}
                      className={`grid h-12 place-items-center rounded-lg border ${on ? 'border-accent bg-accent-soft' : 'border-line hover:border-accent hover:bg-surface-2'}`}
                    >
                      <svg width="40" height="32" viewBox="0 0 40 32" style={q.fx === 'shadow' ? { filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.4))' } : undefined}>
                        <path d="M12 21 L7 30 L19 21Z" fill={f} stroke={q.color} strokeWidth={q.hollow ? 2 : 0} strokeLinejoin="round" />
                        <rect x="4" y="3" width="32" height="19" rx="4" fill={f} stroke={q.color} strokeWidth={q.hollow ? 2.5 : 0} />
                        <text x="20" y="17" textAnchor="middle" fontSize="11" fontWeight="bold" fontFamily="Arial" fill={q.hollow ? '#1b1f24' : '#ffffff'}>A</text>
                      </svg>
                    </button>
                  )
                })}
              </div>
            ) : showText ? (
              <div className="grid grid-cols-4 gap-1.5">
                {TEXT_QUICK_ALL.map((q, i) => {
                  const on = style.color === q.color && style.fx === q.fx && style.width === q.width
                  const halo = q.fx === 'outline' || q.fx === 'both' ? '-1.5px -1.5px 0 #fff, 1.5px -1.5px 0 #fff, -1.5px 1.5px 0 #fff, 1.5px 1.5px 0 #fff' : ''
                  const drop = q.fx === 'shadow' || q.fx === 'both' ? '0 2px 4px rgba(0,0,0,.5)' : ''
                  return (
                    <button
                      key={i}
                      aria-pressed={on}
                      title={`Text, ${q.color}, ${q.fx === 'none' ? 'plain' : q.fx === 'both' ? 'outline and shadow' : q.fx}, ${q.width === 4 ? 'small' : 'large'}`}
                      onClick={() => restyle(q, q, (o) => o.kind === 'text')}
                      className={`grid h-12 place-items-center rounded-lg border ${on ? 'border-accent bg-accent-soft' : 'border-line bg-canvas hover:border-accent'}`}
                    >
                      <span style={{ color: q.color, font: `bold ${q.width === 4 ? 17 : 25}px Arial, sans-serif`, textShadow: [halo, drop].filter(Boolean).join(', ') || undefined }}>A</span>
                    </button>
                  )
                })}
              </div>
            ) : quickShape ? (
              <div className="grid grid-cols-4 gap-1.5">
                {SHAPE_QUICK.map(([sh, color, fill], i) => {
                  const on = shape === sh && style.color === color && style.fill === fill
                  const paint = fill ? { fill: color, stroke: color === '#ffffff' ? '#c4c9d0' : color, strokeWidth: 1 } : { fill: 'none', stroke: color, strokeWidth: 3 }
                  return (
                    <button
                      key={i}
                      aria-pressed={on}
                      title={`${SHAPES.find(([id]) => id === sh)?.[1]}, ${color}, ${fill ? 'solid' : 'outline'}`}
                      onClick={() => (setShape(sh), restyle({ color, fill, width: 4 }, { ...shapeOp(sh), color, fill, width: 4 }, isShape))}
                      className={`grid h-12 place-items-center rounded-lg border ${on ? 'border-accent bg-accent-soft' : 'border-line hover:border-accent hover:bg-surface-2'} ${color === '#ffffff' ? 'bg-canvas' : ''}`}
                    >
                      <svg width="38" height="26" viewBox="0 0 38 26">
                        {sh === 'ellipse' ? <ellipse cx="19" cy="13" rx="15" ry="10" {...paint} /> : <rect x="3" y="4" width="32" height="18" rx={sh === 'round' ? 5 : 0} {...paint} />}
                      </svg>
                    </button>
                  )
                })}
              </div>
            ) : (
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK.map((q, i) => (
                <button
                  key={i}
                  title={`${q.color}, ${q.fill ? 'bold' : 'outline'}`}
                  onClick={() => restyle(q)}
                  className="grid h-12 place-items-center rounded-lg border border-line hover:border-accent hover:bg-surface-2"
                >
                  <svg width="38" height="26" viewBox="0 0 38 26">{glyph(quickKind, q.color!, !!q.fill, stamp)}</svg>
                </button>
              ))}
            </div>
            )}
          </section>
          )}

          <section>
            <h3 className={H3}>{heading}</h3>
            <div className="flex flex-col gap-4">
              {(tool === 'fill' || tool === 'eraser') && (
                <div className="flex flex-col gap-2">
                  <div className={LABEL}>{tool === 'fill' ? 'Fill with' : 'Erase to'}</div>
                  {seg<'paint' | 'clear'>([['paint', tool === 'fill' ? 'Colour' : 'White'], ['clear', 'Transparent']], clear ? 'clear' : 'paint', (v) => setClear(v === 'clear'))}
                  {clear && <p className="m-0 text-xs text-fg-2">See-through parts show as a checkerboard. Save as PNG to keep them; JPG turns them white.</p>}
                </div>
              )}
              {!noColor && (
              <div>
                <div className={LABEL}>Color</div>
                <div className="grid grid-cols-6 gap-1.5">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      aria-label={c}
                      aria-pressed={style.color === c}
                      onClick={() => restyle({ color: c })}
                      className={`h-7 w-7 rounded-full border ${style.color === c ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''} ${c === '#ffffff' ? 'border-line-strong' : 'border-transparent dark:border-line-strong'}`}
                      style={{ background: c }}
                    />
                  ))}
                  <label title="Custom color" className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-line-strong bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]">
                    <input type="color" value={style.color} onChange={(e) => restyle({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                  </label>
                  {dropperBtn('colour', (c) => restyle({ color: c }), 'h-7 w-7')}
                </div>
              </div>
              )}

              {!noColor && (
              <label className="block">
                <div className={`${LABEL} flex justify-between`}><span>Size</span><span>{style.width}</span></div>
                <input type="range" aria-label="Size" min={1} max={30} value={style.width} onChange={(e) => restyle({ width: Number(e.target.value) })} className="w-full accent-accent" />
              </label>
              )}

              {!noOpacity && (
              <label className="block">
                <div className={`${LABEL} flex justify-between`}><span>Opacity</span><span>{Math.round(style.opacity * 100)}%</span></div>
                <input type="range" aria-label="Opacity" min={10} max={100} step={5} value={Math.round(style.opacity * 100)} onChange={(e) => restyle({ opacity: Number(e.target.value) / 100 })} className="w-full accent-accent" />
              </label>
              )}

              {showShape && (
                <div>
                  <div className={LABEL}>Shape</div>
                  <div className="flex gap-1 rounded-lg bg-sunken p-1">
                    {SHAPES.map(([id, label]) => (
                      <button key={id} aria-pressed={shape === id} className={SEG(shape === id)} onClick={() => (setShape(id), restyle({}, shapeOp(id), isShape))}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 grid grid-cols-7 gap-1">
                    {POLYS.map((id) => (
                      <button key={id} aria-label={`Shape: ${POLY_NAMES[id]}`} title={POLY_NAMES[id]} aria-pressed={shape === id}
                        onClick={() => (setShape(id), restyle({}, shapeOp(id), isShape))}
                        className={`grid h-9 place-items-center rounded-lg border ${shape === id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-fg-2 hover:border-accent'}`}>
                        <PolyIcon poly={id} />
                      </button>
                    ))}
                  </div>
                  {shape !== 'line' && (
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={style.fill} onChange={(e) => restyle({ fill: e.target.checked }, { fill: e.target.checked }, isShape)} className="h-4 w-4 accent-accent" />
                      Solid fill
                    </label>
                  )}
                </div>
              )}

              {showDash && (
                <div>
                  <div className={LABEL}>Line style</div>
                  {seg(DASHES, style.dash, (dash) => restyle({ dash }, { dash }, (o) => dashable(o.kind)))}
                </div>
              )}

              {showHeads && (
                <div>
                  <div className={LABEL}>Arrowheads</div>
                  {seg(HEADS, style.heads, (heads) => restyle({ heads }, { heads }, (o) => o.kind === 'arrow'))}
                </div>
              )}

              {showHeads && (
                <>
                  {style.heads === 'both' && (
                    <label className="block">
                      <div className={`${LABEL} flex justify-between`}><span>Start size</span><span>{Math.round(style.s0 * 100)}%</span></div>
                      <input type="range" aria-label="Start size" min={0} max={300} step={10} value={Math.round(style.s0 * 100)}
                        onChange={(e) => restyle({ s0: Number(e.target.value) / 100 }, { s0: Number(e.target.value) / 100 }, (o) => o.kind === 'arrow')} className="w-full accent-accent" />
                    </label>
                  )}
                  <label className="block">
                    <div className={`${LABEL} flex justify-between`}><span>End size</span><span>{Math.round(style.s1 * 100)}%</span></div>
                    <input type="range" aria-label="End size" min={0} max={300} step={10} value={Math.round(style.s1 * 100)}
                      onChange={(e) => restyle({ s1: Number(e.target.value) / 100 }, { s1: Number(e.target.value) / 100 }, (o) => o.kind === 'arrow')} className="w-full accent-accent" />
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" aria-label="Bezier curve" checked={style.curve} onChange={(e) => setCurve(e.target.checked)} className="h-4 w-4 accent-accent" />
                    Bezier curve
                  </label>
                </>
              )}

              {showShadow && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" aria-label="Shadow" checked={shadowOn} onChange={(e) => setShadow(e.target.checked)} className="h-4 w-4 accent-accent" />
                  Shadow
                </label>
              )}

              {showFont && (
                <div className="flex flex-col gap-3">
                  {fontCallout && (
                    <div>
                      <div className={LABEL}>Callout shape</div>
                      <div className="grid grid-cols-6 gap-1">
                        {CALLOUT_SHAPES.map(([id, name, icon]) => (
                          <button key={id} aria-label={`Callout shape: ${name}`} title={name} aria-pressed={style.cshape === id}
                            onClick={() => restyle({ cshape: id }, { shape: id === 'round' ? undefined : id }, (o) => o.kind === 'callout')}
                            className={`grid h-9 place-items-center rounded-lg border ${style.cshape === id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-fg-2 hover:border-accent'}`}>
                            <svg width="26" height="22" viewBox="0 0 26 22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">{icon}</svg>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <label className="block">
                    <div className={LABEL}>Font</div>
                    <select aria-label="Font" value={style.font} onChange={(e) => restyleText({ font: e.target.value }, { font: e.target.value === 'Arial' ? undefined : e.target.value })}
                      className="h-8 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm" style={{ fontFamily: style.font }}>
                      {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                    </select>
                  </label>
                  <div className="flex gap-1.5">
                    {([['bold', 'B', 'Bold', 'font-bold'], ['italic', 'I', 'Italic', 'italic'], ['under', 'U', 'Underline', 'underline'], ['strike', 'S', 'Strikethrough', 'line-through']] as const).map(([key, l, name, cls]) => (
                      <button key={key} aria-label={name} title={name} aria-pressed={style[key]}
                        onClick={() => restyleText({ [key]: !style[key] }, { [key]: key === 'bold' ? (style.bold ? false : undefined) : !style[key] || undefined })}
                        className={`h-8 w-9 rounded-lg border text-sm ${cls} ${style[key] ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong hover:bg-hover'}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className={LABEL}>Alignment</div>
                    {seg(ALIGNS, style.align || (fontCallout && !fontText ? 'center' : 'left'), (align) => restyleText({ align }, { align }))}
                  </div>
                  {colorRow(fontCallout && !fontText ? 'Fill' : 'Fill (box)', style.bg, fontCallout && !fontText ? 'Auto' : 'None', (bg) => restyleText({ bg }, { bg: bg || undefined }))}
                  {colorRow('Outline', style.line, fontCallout && !fontText ? 'Auto' : 'None', (line) => restyleText({ line }, { line: line || undefined }))}
                  {fontCallout && colorRow('Text color', style.tc, 'Auto', (tc) => restyleText({ tc }, { tc: tc || undefined }, (o) => o.kind === 'callout'))}
                  {(fontCallout || style.bg || style.line) && (
                    <label className="block">
                      <div className={`${LABEL} flex justify-between`}><span>Padding</span><span>{style.pad < 0 ? 'Auto' : `${Math.round(style.pad * 100)}%`}</span></div>
                      <input type="range" aria-label="Padding" min={0} max={150} step={5} value={style.pad < 0 ? (fontCallout ? 55 : 30) : Math.round(style.pad * 100)}
                        onChange={(e) => restyleText({ pad: Number(e.target.value) / 100 }, { pad: Number(e.target.value) / 100 })} className="w-full accent-accent" />
                    </label>
                  )}
                </div>
              )}

              {showRedact && (
                <div className="flex flex-col gap-2">
                  <div className={LABEL}>Hide with</div>
                  {seg(REDACT_NAMES, redactOf, (mode) => restyle({ redact: mode }, { mode }, (o) => o.kind === 'blur'))}
                  {redactOf !== 'solid' && <p className="m-0 text-xs text-fg-2">Large pixelated or blurred text can sometimes be read back. Use Solid for passwords and personal details.</p>}
                  <button className={`${SMALL} w-full`} onClick={redactText} title="Finds emails, phone numbers, IP addresses, card numbers and keys with OCR and covers them">
                    Redact private details automatically
                  </button>
                </div>
              )}

              {tool === 'measure' && measure && (
                <p className="m-0 font-mono text-xs text-fg-2">
                  {Math.round(Math.hypot(measure[2] - measure[0], measure[3] - measure[1]))} px long, {Math.abs(measure[2] - measure[0])} × {Math.abs(measure[3] - measure[1])} px. Shift keeps it straight.
                </p>
              )}

              {showSeq && (
                <div>
                  <div className={LABEL}>Numbering</div>
                  {seg(SEQS, style.seq, (seq) => restyle({ seq }, { seq }, (o) => o.kind === 'step'))}
                </div>
              )}

              {tool === 'crop' && (
                <div className="flex flex-col gap-1.5">
                  <div className={LABEL}>Crop or cut out</div>
                  {seg<'crop' | 'cut'>([['crop', 'Crop'], ['cut', 'Cut out']], cut === 'crop' ? 'crop' : 'cut', (v) => setCut(v === 'crop' ? 'crop' : 'cols'))}
                  {cut !== 'crop' && seg<Cut>([['cols', 'Vertical strip'], ['rows', 'Horizontal strip']], cut, setCut)}
                </div>
              )}

              {showStamp && (
                <div>
                  <div className={LABEL}>Stamp</div>
                  <div className="grid grid-cols-6 gap-1">
                    {STAMPS.map((s) => (
                      <button
                        key={s}
                        aria-pressed={stamp === s}
                        onClick={() => (setStamp(s), restyle({}, { text: s }, (o) => o.kind === 'stamp'))}
                        className={`grid h-8 place-items-center rounded-lg font-['Segoe_UI_Symbol'] text-[17px] ${stamp === s ? 'bg-accent-soft text-accent' : 'hover:bg-sunken'}`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showZoom && selOps.length > 0 && (
                <div>
                  <div className={LABEL}>Magnification</div>
                  <div className="flex gap-1 rounded-lg bg-sunken p-1">
                    {[1.5, 2, 3].map((z) => (
                      <button key={z} aria-pressed={magZoom === z} className={SEG(magZoom === z)} onClick={() => restyle({}, { zoom: z }, (o) => o.kind === 'magnify')}>
                        {z}×
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selOps.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className={LABEL}>Arrange</div>
                  <div className="grid grid-cols-4 gap-1">
                    <button className={SMALL} title="Bring to front (Ctrl+Shift+])" onClick={() => reorder('front')}>Front</button>
                    <button className={SMALL} title="Bring forward (Ctrl+])" onClick={() => reorder('forward')}>Up</button>
                    <button className={SMALL} title="Send backward (Ctrl+[)" onClick={() => reorder('backward')}>Down</button>
                    <button className={SMALL} title="Send to back (Ctrl+Shift+[)" onClick={() => reorder('back')}>Back</button>
                  </div>
                  {one && canRotate(one.kind) && !!one.rot && (
                    <div className="flex items-center justify-between text-xs text-fg-2">
                      <span>Rotation {Math.round((((one.rot * 180) / Math.PI) % 360 + 360) % 360)}°</span>
                      <button className={SMALL} onClick={() => restyle({}, { rot: 0 })}>Straighten</button>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1">
                    <button className={SMALL} title="Copy (Ctrl+C), paste with Ctrl+V" onClick={copyObjects}>Copy</button>
                    <button className={SMALL} title="Duplicate (Ctrl+D)" onClick={duplicate}>Duplicate</button>
                    <button className={`${SMALL} text-danger`} title="Delete" onClick={remove}>Delete</button>
                  </div>
                </div>
              )}
            </div>
          </section>

          </>)}
          {panel === 'image' && (
          <section>
            <h2 className="mt-0 mb-1 text-xl font-semibold">Image</h2>
            <p className="mt-0 mb-4 text-xs leading-snug text-fg-2">Changes to the whole picture. Each is one undo step.</p>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-5 gap-1">
                <button className={SMALL} title="Rotate left" aria-label="Rotate left" onClick={() => applyImage((c) => rotate90(c, false))}>{I(<><path d="M4 8.5A6.5 6.5 0 1 1 6 14" /><path d="M4 4v4.5h4.5" /></>)}</button>
                <button className={SMALL} title="Rotate right" aria-label="Rotate right" onClick={() => applyImage((c) => rotate90(c, true))}>{I(<><path d="M16 8.5A6.5 6.5 0 1 0 14 14" /><path d="M16 4v4.5h-4.5" /></>)}</button>
                <button className={SMALL} title="Rotate 180°" aria-label="Rotate 180°" onClick={() => applyImage((c) => rotate90(rotate90(c, true), true))}>{I(<><path d="M5 10a5 5 0 1 0 5-5H7" /><path d="M9 2.5L6.5 5 9 7.5" /></>)}</button>
                <button className={SMALL} title="Flip horizontally" aria-label="Flip horizontally" onClick={() => applyImage((c) => flip(c, true))}>{I(<><path d="M10 3v14" strokeDasharray="2 2" /><path d="M7.5 6L3 10l4.5 4zM12.5 6l4.5 4-4.5 4z" /></>)}</button>
                <button className={SMALL} title="Flip vertically" aria-label="Flip vertically" onClick={() => applyImage((c) => flip(c, false))}>{I(<><path d="M3 10h14" strokeDasharray="2 2" /><path d="M6 7.5L10 3l4 4.5zM6 12.5l4 4.5 4-4.5z" /></>)}</button>
              </div>
              <div>
                <div className={LABEL}>Resize</div>
                <div className="mb-2">{seg([['pct', 'Percentage'], ['px', 'Pixels']], size.pct ? 'pct' : 'px', (v) => setResizeMode(v === 'pct'))}</div>
                <div className="flex items-end gap-1.5">
                  <label className="min-w-0 flex-1 text-xs text-fg-2">
                    Horizontal
                    <input aria-label="Horizontal" className={`${NUM} mt-1 text-fg`} inputMode="decimal" value={size.w}
                      onChange={(e) => setSizeField('w', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyResize()} />
                  </label>
                  <button aria-label="Keep proportions" title={size.lock ? 'Proportions kept: click to set each side on its own' : 'Keep proportions'} aria-pressed={size.lock}
                    onClick={() => setSize({ ...size, lock: !size.lock, ...(size.lock || !base ? {} : size.pct ? { h: size.w } : { h: String(Math.round((Number(size.w) * base.height) / base.width)) }) })}
                    className={`grid h-8 w-9 shrink-0 place-items-center rounded-lg border ${size.lock ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-fg-2 hover:bg-hover'}`}>
                    {I(size.lock ? <><path d="M8.5 11.5l3-3" /><path d="M9.5 6.5l1.5-1.5a3 3 0 0 1 4 4L13.5 10.5" /><path d="M10.5 13.5L9 15a3 3 0 0 1-4-4l1.5-1.5" /></>
                      : <><path d="M9.5 6.5l1.5-1.5a3 3 0 0 1 4 4L13.5 10.5" /><path d="M10.5 13.5L9 15a3 3 0 0 1-4-4l1.5-1.5" /></>)}
                  </button>
                  <label className="min-w-0 flex-1 text-xs text-fg-2">
                    Vertical
                    <input aria-label="Vertical" className={`${NUM} mt-1 text-fg`} inputMode="decimal" value={size.h}
                      onChange={(e) => setSizeField('h', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyResize()} />
                  </label>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-fg-2">
                  <span>{(() => { const { w, h } = resizeTo(); return w >= 1 && h >= 1 ? `New size ${w} × ${h} px` : 'Enter a size' })()}</span>
                  <button className={SMALL} onClick={applyResize}>Resize</button>
                </div>
              </div>
              <div>
                <div className={LABEL}>Skew (degrees)</div>
                <div className="flex items-end gap-1.5">
                  {(['x', 'y'] as const).map((f) => (
                    <label key={f} className="min-w-0 flex-1 text-xs text-fg-2">
                      {f === 'x' ? 'Horizontal' : 'Vertical'}
                      <input aria-label={`Skew ${f === 'x' ? 'horizontal' : 'vertical'}`} className={`${NUM} mt-1 text-fg`} inputMode="decimal" value={skewDeg[f]}
                        onChange={(e) => setSkewDeg({ ...skewDeg, [f]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && applySkew()} />
                    </label>
                  ))}
                  <button className={`${SMALL} shrink-0`} onClick={applySkew}>Skew</button>
                </div>
              </div>
              <div>
                <div className={LABEL}>Adjust</div>
                {([['b', 'Brightness'], ['c', 'Contrast']] as const).map(([f, label]) => (
                  <label key={f} className="block">
                    <div className="flex justify-between text-xs text-fg-2"><span>{label}</span><span>{adj[f] > 0 ? '+' : ''}{adj[f]}</span></div>
                    <input type="range" aria-label={label} min={-100} max={100} step={1} value={adj[f]} onChange={(e) => setAdj({ ...adj, [f]: Number(e.target.value) })} onDoubleClick={() => setAdj({ ...adj, [f]: 0 })} className="w-full accent-accent" />
                  </label>
                ))}
                {(adj.b !== 0 || adj.c !== 0) && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="flex-1 text-xs text-fg-2">Preview</span>
                    <button className={SMALL} onClick={() => setAdj({ b: 0, c: 0 })}>Reset</button>
                    <button className={SMALL} onClick={() => (applyImage((c) => adjust(c, adj.b, adj.c)), setAdj({ b: 0, c: 0 }))}>Apply</button>
                  </div>
                )}
              </div>
              <div>
                <div className={LABEL}>Background</div>
                <button className={`${SMALL} w-full`} disabled={!!bgBusy} onClick={removeBg} title="AI finds the subject and makes the rest see-through. Runs on this computer.">
                  {bgBusy || 'Remove background'}
                </button>
              </div>
              <div>
                <div className={LABEL}>Border and shadow</div>
                <div className="mb-2">{colorRow('Border color', borderColor, '', setBorderColor)}</div>
                <div className="flex items-center gap-1.5">
                  <input aria-label="Border size in pixels" className={`${NUM} !w-16`} type="number" min={1} max={200} value={borderPx} onChange={(e) => setBorderPx(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} />
                  <button className={`${SMALL} flex-1`} title="Border in the color above" onClick={() => applyImage((c) => border(c, borderPx, borderColor))}>
                    <span className="mr-1.5 inline-block h-3 w-3 rounded-sm border border-line-strong" style={{ background: borderColor }} />Add border
                  </button>
                </div>
                <button className={`${SMALL} mt-1.5 w-full`} onClick={() => applyImage((c) => shadow(c))}>Add shadow</button>
              </div>
              <div>
                <div className={LABEL}>Beautify</div>
                <div className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
                  <div className="grid grid-cols-8 gap-1">
                    {BACKDROPS.map((b) => (
                      <button key={b.id} aria-label={`Background: ${b.name}`} aria-pressed={pretty.bg === b.id} title={b.name} onClick={() => setPretty({ ...pretty, bg: b.id })}
                        className={`h-6 rounded-sm border ${pretty.bg === b.id ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface' : ''} border-line-strong`}
                        style={{ background: b.colors.length === 2 ? `linear-gradient(135deg, ${b.colors[0]}, ${b.colors[1]})` : b.colors[0] ?? 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px' }} />
                    ))}
                  </div>
                  {([['pad', 'Padding', 0, 128], ['radius', 'Corners', 0, 32]] as const).map(([f, label, min, max]) => (
                    <label key={f} className="block">
                      <div className="flex justify-between text-xs text-fg-2"><span>{label}</span><span>{pretty[f]} px</span></div>
                      <input type="range" aria-label={label} min={min} max={max} step={4} value={pretty[f]} onChange={(e) => setPretty({ ...pretty, [f]: Number(e.target.value) })} className="w-full accent-[var(--color-accent)]" />
                    </label>
                  ))}
                  <div className="flex items-center gap-2">
                    <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs">
                      <input type="checkbox" checked={pretty.shadow} onChange={(e) => setPretty({ ...pretty, shadow: e.target.checked })} className="h-4 w-4 accent-[var(--color-accent)]" />
                      Picture shadow
                    </label>
                    <div className="flex gap-1 rounded-lg bg-sunken p-1">
                      {([[null, 'Auto'], [16 / 9, '16:9'], [1, '1:1']] as const).map(([r, label]) => (
                        <button key={label} aria-pressed={pretty.aspect === r} className={`h-6 rounded-sm px-1.5 text-xs ${pretty.aspect === r ? 'bg-surface font-semibold shadow-sm' : 'hover:bg-hover'}`} onClick={() => setPretty({ ...pretty, aspect: r })}>{label}</button>
                      ))}
                    </div>
                  </div>
                  <button className={`${SMALL} w-full !border-accent !bg-accent font-semibold text-white hover:!bg-accent-hover`} onClick={() => applyImage((c) => beautify(c, pretty))}>Apply background</button>
                </div>
              </div>
              <button className={`${SMALL} w-full`} onClick={() => grabText(null)}>Grab text from the whole image</button>
              <p className="m-0 text-xs text-fg-2">Image changes merge annotations into the picture (Undo brings them back).</p>
            </div>
          </section>
          )}

          <p className="mt-auto text-xs leading-relaxed text-fg-3">
            {auto ? 'Edits to a capture save by themselves and stay editable.' : 'Save as .snapforge to keep annotations editable.'} Ctrl+wheel zooms.
          </p>
        </aside>
      </div>

      {printing && (
        <PrintPreview {...printing} onClose={() => setPrinting(null)}
          onPrint={async (o) => (await window.snap.printImage(printing.src, o)) || (flash('Not printed'), false)} />
      )}
      {loupe && dropper && (() => {
        const w = LOUPE_N * LOUPE_Z
        const left = loupe.cx + 24 + w > innerWidth ? loupe.cx - 24 - w : loupe.cx + 24
        const top = loupe.cy + 24 + w + 28 > innerHeight ? loupe.cy - 24 - w - 28 : loupe.cy + 24
        return (
          <div aria-hidden="true" className="pointer-events-none fixed z-50 overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg" style={{ left, top }}>
            <canvas ref={loupeCv} width={w} height={w} className="block" />
            <div className="flex items-center gap-1.5 px-2 py-1 font-mono text-xs">
              <span className="inline-block h-3 w-3 rounded-sm border border-line-strong" style={{ background: loupeHex }} />
              {loupeHex}<span className="ml-auto text-fg-3">{loupe.x}, {loupe.y}</span>
            </div>
          </div>
        )
      })()}
      {menu && (
        <div
          role="menu"
          className="fixed z-50 min-w-[220px] rounded-lg border border-line-strong bg-surface py-1 text-sm shadow-[0_6px_20px_rgba(16,24,40,.18)]"
          style={{ left: Math.min(menu.x, innerWidth - 230), top: Math.min(menu.y, innerHeight - 24 - menuItems.length * 30) }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {menuItems.map((m, i) =>
            m ? (
              <button
                key={i} role="menuitem" disabled={m[2]}
                onClick={() => (setMenu(null), m[1]())}
                className="flex w-full justify-between gap-6 px-3.5 py-1.5 text-left hover:bg-accent-soft disabled:text-fg-3 disabled:hover:bg-transparent"
              >
                <span>{m[0]}</span>
                {m[3] && <span className="text-fg-3">{m[3]}</span>}
              </button>
            ) : (
              <div key={i} className="my-1 h-px bg-line" />
            )
          )}
        </div>
      )}

      {/* recent captures */}
      {showRecent && (
        <div
          tabIndex={-1} onKeyDown={onStripKey}
          onPointerDown={(e) => e.target === e.currentTarget && e.currentTarget.focus()}
          className="flex h-[104px] shrink-0 items-center gap-3 overflow-x-auto border-t border-line bg-surface px-4 outline-none"
        >
          {stripFolder && (
            <span className="max-w-28 shrink-0 truncate text-xs font-semibold text-fg-2" title={`Pictures in ${stripFolder}`}>{stripFolder.split('\\').pop()}</span>
          )}
          {recent.length === 0 && <span className="text-xs text-fg-2">{stripFolder ? 'No PNG or JPG pictures here.' : 'Your captures will show here.'}</span>}
          {recent.map((r) => (
            <div key={r.path} className="group relative shrink-0">
            <button
              title={basename(r.path)}
              data-path={r.path}
              // stays focused for Del / Ctrl keys until the picture is clicked; Ctrl+click adds to the selection, as in Windows
              onClick={(e) => (e.ctrlKey ? setPicked(picked.includes(r.path) ? picked.filter((x) => x !== r.path) : [...picked, r.path]) : (setPicked([r.path]), openRecent(r.path)))}
              onDoubleClick={(e) => !e.ctrlKey && setViewing(false)} // the click already opened it; a double-click also starts editing
              onContextMenu={(e) => onRecentContext(e, r)}
              className="flex flex-col items-start gap-1"
            >
              <span className={`block h-[64px] overflow-hidden rounded-lg border-2 ${picked.length > 1 && picked.includes(r.path) ? 'border-accent opacity-80 ring-2 ring-accent/40' : r.path === path ? 'border-accent' : 'border-transparent hover:border-line-strong'}`}>
                {r.thumb ? <img src={r.thumb} alt="" className="h-full w-auto" /> : <span className="block h-full w-24 animate-pulse bg-hover" />}
              </span>
              <span className={`max-w-28 truncate text-xs ${r.path === path ? 'font-semibold text-accent' : 'text-fg-2'}`}>{captureLabel(r.path)}</span>
            </button>
            {/* a sibling, not inside the thumbnail button: buttons can't nest */}
            <button aria-label={`Delete ${basename(r.path)}`} title="Delete (moves it to the Recycle Bin)" tabIndex={-1}
              onClick={() => deleteCaptures(pickedOr(r))}
              className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-line bg-surface text-fg-2 opacity-0 shadow-sm hover:bg-danger hover:text-white focus-visible:opacity-100 group-hover:opacity-100">
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
            </div>
          ))}
        </div>
      )}

    </div>
  )
}

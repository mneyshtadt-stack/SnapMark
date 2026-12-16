// SnapForge Print… (Ctrl+P): a preview of the page with paper, orientation, size, margins and copies (tiles).
// The page is drawn from the same layout main prints (src/shared/print.ts).
import { useEffect, useRef, useState } from 'react'
import { cleanPrint, DEFAULT_PRINT, printLayout, type Paper, type PrintOptions } from '../../../shared/print'

const KEY = 'snapforge-print' // the last options, kept between sessions
const LABEL = 'mb-1.5 text-xs text-fg-2'
const NUM = 'h-8 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm'
const SEG = (on: boolean) => `h-7 flex-1 rounded-lg text-xs ${on ? 'bg-surface font-semibold shadow-[0_1px_3px_rgba(0,0,0,.15)]' : 'hover:bg-hover'}`
const BTN = 'flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm hover:bg-hover'
const MARGINS: [string, number][] = [['None', 0], ['Narrow', 6], ['Normal', 12], ['Wide', 25]]
const TILES: [number, number][] = [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 4]]

function load(): PrintOptions {
  try {
    return cleanPrint(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return DEFAULT_PRINT
  }
}

export default function PrintPreview({ src, w, h, onPrint, onClose }: { src: string; w: number; h: number; onPrint: (o: PrintOptions) => Promise<boolean>; onClose: () => void }) {
  const [o, setO] = useState(load)
  const [busy, setBusy] = useState(false)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const area = useRef<HTMLDivElement>(null)
  const set = (p: Partial<PrintOptions>) => setO((v) => cleanPrint({ ...v, ...p }))
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(o)), [o])
  useEffect(() => {
    const ro = new ResizeObserver(() => area.current && setBox({ w: area.current.clientWidth, h: area.current.clientHeight }))
    if (area.current) ro.observe(area.current)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    addEventListener('keydown', key, true)
    return () => (ro.disconnect(), removeEventListener('keydown', key, true))
  }, [])

  const l = printLayout(o, w, h)
  const k = Math.min((box.w - 48) / l.page[0], (box.h - 48) / l.page[1]) // screen px per mm
  const px = (v: number) => Math.max(0, v * k)
  const field = (label: string, value: number, change: (v: number) => void, step = 1) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input type="number" aria-label={label} className={NUM} value={Math.round(value * 10) / 10} step={step} min={0}
        onChange={(e) => e.target.value !== '' && Number.isFinite(+e.target.value) && change(+e.target.value)} />
    </label>
  )
  const seg = <T,>(items: [T, string][], on: T, pick: (v: T) => void) => (
    <div className="flex gap-1 rounded-lg bg-sunken p-1">
      {items.map(([id, label]) => <button key={label} aria-pressed={on === id} className={SEG(on === id)} onClick={() => pick(id)}>{label}</button>)}
    </div>
  )
  const margin = (i: number, v: number) => set({ margins: o.margins.map((m, j) => (j === i ? v : m)) as PrintOptions['margins'] })
  const print = async () => {
    setBusy(true)
    const ok = await onPrint(o)
    setBusy(false)
    if (ok) onClose()
  }
  const copies = l.cells.length
  const c0 = l.cells[0]

  return (
    <div role="dialog" aria-modal="true" aria-label="Print preview" className="fixed inset-0 z-50 grid place-items-center bg-black/40" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-[min(760px,94vh)] w-[min(1080px,96vw)] overflow-hidden rounded-xl border border-line-strong bg-surface shadow-2xl">
        <div ref={area} className="relative grid flex-1 place-items-center bg-sunken">
          {k > 0 && (
            <div aria-label="Page" className="relative bg-white shadow-[0_2px_12px_rgba(0,0,0,.25)]" style={{ width: px(l.page[0]), height: px(l.page[1]) }}>
              <div className="pointer-events-none absolute border border-dashed border-sky-400/70" style={{ left: px(l.area.x), top: px(l.area.y), width: px(l.area.w), height: px(l.area.h) }} />
              {l.cells.map((c, i) => <img key={i} src={src} alt="" className="absolute" style={{ left: px(c.x), top: px(c.y), width: px(c.w), height: px(c.h) }} />)}
              {!copies && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-red-600">No room on the page: make the margins or the gap smaller, or print fewer copies.</p>}
            </div>
          )}
        </div>
        <aside className="flex w-72 shrink-0 flex-col border-l border-line">
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <h2 className="m-0 text-base font-semibold">Print</h2>
          <div><div className={LABEL}>Paper</div>{seg<Paper>([['A4', 'A4'], ['Letter', 'Letter']], o.paper, (paper) => set({ paper }))}</div>
          <div><div className={LABEL}>Orientation</div>{seg<boolean>([[false, 'Portrait'], [true, 'Landscape']], o.landscape, (landscape) => set({ landscape }))}</div>
          <div>
            <div className={LABEL}>Size</div>
            {seg<boolean>([[true, 'Fit to page'], [false, 'Scale']], o.fit, (fit) => set({ fit }))}
            {!o.fit && <div className="mt-2">{field('Scale (% of its size on screen)', o.scale, (scale) => set({ scale }), 5)}</div>}
            {l.shrunk && <p className="m-0 mt-1.5 text-xs text-fg-2">Too large at this scale: shrunk to fit.</p>}
          </div>
          <div>
            <div className={LABEL}>Margins (mm)</div>
            {seg<number>(MARGINS.map(([n, v]) => [v, n]), o.margins.every((m) => m === o.margins[0]) ? o.margins[0] : -1, (v) => set({ margins: [v, v, v, v] }))}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {['Top', 'Right', 'Bottom', 'Left'].map((n, i) => <div key={n}>{field(n, o.margins[i], (v) => margin(i, v))}</div>)}
            </div>
          </div>
          <div>
            <div className={LABEL}>Copies on the page</div>
            <div className="flex flex-wrap gap-1">
              {TILES.map(([c, r]) => (
                <button key={`${c}x${r}`} aria-pressed={o.cols === c && o.rows === r} onClick={() => set({ cols: c, rows: r })}
                  className={`h-7 rounded-lg border px-2 text-xs ${o.cols === c && o.rows === r ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong hover:bg-hover'}`}>
                  {c * r}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {field('Across', o.cols, (cols) => set({ cols }))}
              {field('Down', o.rows, (rows) => set({ rows }))}
              {field('Gap (mm)', o.gap, (gap) => set({ gap }))}
            </div>
          </div>
          </div>
          <div className="flex flex-col gap-3 border-t border-line p-5">
          <p className="m-0 text-xs text-fg-2">
            {copies ? `${copies} ${copies > 1 ? 'copies' : 'copy'}, each ${Math.round(c0.w)} × ${Math.round(c0.h)} mm` : 'Nothing fits'} on {o.paper}. Pick the printer in the next window.
          </p>
          <div className="flex gap-2">
            <button className={`${BTN} flex-1`} onClick={onClose}>Cancel</button>
            <button className="flex h-9 flex-1 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50" disabled={!copies || busy} onClick={print}>{busy ? 'Printing…' : 'Print…'}</button>
          </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { bounds, drawOp, moveOp, nextStep, render, textSize, topHit, type Kind, type Op } from './render'

// SnapForge: SnapMark's editor. Annotations stay editable objects until the image is cropped or saved.
type Tool = 'select' | 'arrow' | 'text' | 'callout' | 'shape' | 'stamp' | 'highlight' | 'blur' | 'step' | 'pen' | 'crop'
type Shape = 'rect' | 'ellipse' | 'line'
type Style = { color: string; width: number; opacity: number; fill: boolean }
type Snapshot = { base: HTMLCanvasElement; ops: Op[] }
type TextEdit = { x: number; y: number; value: string; tip?: number[]; replace?: number }
type Recent = { path: string; thumb: string }

const I = (d: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: I(<path d="M5 3l10 6.5-4.5 1L8.5 15z" />) },
  { id: 'arrow', label: 'Arrow', key: 'A', icon: I(<><path d="M4 16L15 5" /><path d="M8 5h7v7" /></>) },
  { id: 'text', label: 'Text', key: 'T', icon: I(<path d="M4 5V3.5h12V5M10 3.5v13M7.5 16.5h5" />) },
  { id: 'callout', label: 'Callout', key: 'C', icon: I(<path d="M3.5 4h13v8.5H9l-4 3.5v-3.5H3.5z" />) },
  { id: 'shape', label: 'Shape', key: 'R', icon: I(<><rect x="2.5" y="4" width="9" height="8" rx="1" /><circle cx="13" cy="12.5" r="4.5" /></>) },
  { id: 'stamp', label: 'Stamp', key: 'K', icon: I(<path d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7z" />) },
  { id: 'highlight', label: 'Highlight', key: 'H', icon: I(<><path d="M12.5 3l4.5 4.5-6.5 6.5-4.5-4.5z" /><path d="M6 9.5L3 16.5h5l2-2" /></>) },
  { id: 'blur', label: 'Blur', key: 'B', icon: I(<><rect x="3" y="3" width="14" height="14" rx="1.5" /><path d="M3 8h14M3 12.5h14M8 3v14M12.5 3v14" /></>) },
  { id: 'step', label: 'Step', key: 'S', icon: I(<><circle cx="10" cy="10" r="7" /><path d="M9 7.5l1.5-1v7" /></>) },
  { id: 'pen', label: 'Pen', key: 'P', icon: I(<path d="M3 15c3-1 3-6 6-6s2 5 5 5 3-4 3-4" />) },
  { id: 'crop', label: 'Crop', key: 'X', icon: I(<path d="M5.5 2v12.5H18M2 5.5h12.5V18" />) }
]
const SHAPES: [Shape, string][] = [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line']]
const COLORS = ['#e5322d', '#f08c00', '#f5c400', '#2f9e44', '#1f6feb', '#7048e8', '#d6336c', '#1b1f24', '#868e96', '#ffffff']
const STAMPS = ['✔', '✖', '★', '!', '?', '♥', '⚠', '➜', '☺', '✎', '☐', '☑']
// quick styles: each colour as an outline and as a bold/solid version
const QUICK: Partial<Style>[] = ['#e5322d', '#f08c00', '#f5c400', '#2f9e44', '#1f6feb', '#1b1f24'].flatMap((color) => [
  { color, width: 4, fill: false, opacity: 1 },
  { color, width: 8, fill: true, opacity: 1 }
])
const NAMES: Record<Kind, string> = {
  arrow: 'Arrow', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', pen: 'Pen', text: 'Text', highlight: 'Highlight',
  blur: 'Blur', step: 'Step', callout: 'Callout', stamp: 'Stamp'
}

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p

function toCanvas(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(src, 0, 0)
  return c
}

const H3 = 'mb-2 text-[11.5px] font-semibold uppercase tracking-[.06em] text-[#57606a]'
const BTN = 'flex h-8 items-center gap-1.5 rounded-md border border-[#c4c9d0] bg-white px-3 text-[13px] hover:bg-[#f3f4f6] disabled:opacity-40 disabled:hover:bg-white'
const SEG = (on: boolean) => `h-7 flex-1 rounded-md text-[12.5px] ${on ? 'bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,.15)]' : 'hover:bg-[#e3e7ed]'}`

export default function Editor() {
  const [base, setBase] = useState<HTMLCanvasElement | null>(null)
  const [ops, setOps] = useState<Op[]>([])
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  const [tool, setTool] = useState<Tool>('arrow')
  const [shape, setShape] = useState<Shape>('rect')
  const [stamp, setStamp] = useState('✔')
  const [style, setStyle] = useState<Style>({ color: '#e5322d', width: 4, opacity: 1, fill: false })
  const [sel, setSel] = useState<number | null>(null)
  const [path, setPath] = useState('')
  const [draft, setDraft] = useState<Op | null>(null) // shape being dragged
  const [text, setText] = useState<TextEdit | null>(null)
  const [zoom, setZoom] = useState(1)
  const [recent, setRecent] = useState<Recent[]>([])
  const [showRecent, setShowRecent] = useState(true)
  const [note, setNote] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ i: number; x0: number; y0: number; orig: Op; start: Snapshot; moved: boolean } | null>(null)
  const coalesce = useRef('') // restyling the same op/property again adds no extra undo step
  const dpr = window.devicePixelRatio || 1

  const fitZoom = (w: number, h: number) => {
    const a = area.current
    if (!a) return 1
    return Math.min((a.clientWidth - 64) / (w / dpr), (a.clientHeight - 64) / (h / dpr)) // 48 px padding + room for the shadow
  }

  const load = ({ dataUrl, path }: { dataUrl: string; path: string }) => {
    const img = new Image()
    img.onload = () => {
      setBase(toCanvas(img, img.naturalWidth, img.naturalHeight))
      setZoom(Math.min(1, fitZoom(img.naturalWidth, img.naturalHeight)))
    }
    img.src = dataUrl
    setOps([])
    setPast([])
    setFuture([])
    setSel(null)
    setText(null)
    setPath(path)
    document.title = `SnapForge - ${basename(path)}`
  }

  const refreshRecent = () => window.snap.recent().then(setRecent)
  useEffect(() => {
    window.snap.init().then(load)
    refreshRecent()
    window.addEventListener('focus', refreshRecent)
    return () => window.removeEventListener('focus', refreshRecent)
  }, [])

  // Redraw: base + ops + the shape being dragged.
  useEffect(() => {
    const c = canvas.current
    if (!c || !base) return
    c.width = base.width
    c.height = base.height
    const ctx = c.getContext('2d')!
    render(ctx, base, ops)
    if (!draft) return
    if (draft.kind === 'blur' || draft.kind === 'callout' || tool === 'crop') {
      const [x1, y1, x2, y2] = draft.pts
      ctx.save()
      ctx.setLineDash([6, 4])
      ctx.lineWidth = 2 * dpr
      ctx.strokeStyle = '#1f6feb'
      if (draft.kind === 'callout') {
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      } else ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
      ctx.restore()
    } else drawOp(ctx, draft)
  }, [base, ops, draft, tool, dpr])

  // ---------- history ----------
  const snapshot = (): Snapshot => ({ base: base!, ops })
  const commit = (nextBase: HTMLCanvasElement, nextOps: Op[]) => {
    setPast((p) => [...p, snapshot()])
    setFuture([])
    setBase(nextBase)
    setOps(nextOps)
    coalesce.current = ''
  }
  const undo = () => {
    if (!past.length || !base) return
    const prev = past[past.length - 1]
    setFuture((f) => [...f, snapshot()])
    setPast(past.slice(0, -1))
    setBase(prev.base)
    setOps(prev.ops)
    setSel(null)
    coalesce.current = ''
  }
  const redo = () => {
    if (!future.length || !base) return
    const next = future[future.length - 1]
    setPast((p) => [...p, snapshot()])
    setFuture(future.slice(0, -1))
    setBase(next.base)
    setOps(next.ops)
    setSel(null)
    coalesce.current = ''
  }
  const add = (op: Op) => {
    commit(base!, [...ops, op])
    setSel(ops.length)
  }
  const remove = () => {
    if (sel === null) return
    commit(base!, ops.filter((_, i) => i !== sel))
    setSel(null)
  }

  /** Changes the current style; with an object selected, restyles it too. */
  const restyle = (patch: Partial<Style>, opPatch: Partial<Op> = patch) => {
    setStyle((s) => ({ ...s, ...patch }))
    if (sel === null || !ops[sel]) return
    const key = `${sel}:${Object.keys(opPatch).join()}`
    if (coalesce.current !== key) {
      setPast((p) => [...p, snapshot()])
      setFuture([])
      coalesce.current = key
    }
    setOps(ops.map((o, i) => (i === sel ? { ...o, ...opPatch } : o)))
  }

  const select = (i: number | null) => {
    setSel(i)
    coalesce.current = ''
    const o = i === null ? null : ops[i]
    if (!o) return
    setStyle({ color: o.color, width: o.width, opacity: o.opacity ?? 1, fill: !!o.fill })
    if (o.kind === 'rect' || o.kind === 'ellipse' || o.kind === 'line') setShape(o.kind)
    if (o.kind === 'stamp' && o.text) setStamp(o.text)
  }

  // ---------- output ----------
  const flash = (s: string) => {
    setNote(s)
    setTimeout(() => setNote(''), 1800)
  }
  const copy = async () => {
    if (!canvas.current) return
    await window.snap.copy(canvas.current.toDataURL('image/png'))
    flash('Copied to clipboard')
  }
  const saveAs = async () => {
    if (!canvas.current) return
    const p = await window.snap.saveDialog(path)
    if (!p) return
    const jpg = /\.jpe?g$/i.test(p)
    await window.snap.writeImage(p, canvas.current.toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.92))
    setPath(p)
    document.title = `SnapForge - ${basename(p)}`
    flash('Saved')
  }
  const openRecent = async (p: string) => {
    if (p === path) return
    if (past.length && !confirm('Open another capture? Your changes to this one are not saved.')) return
    load(await window.snap.openRecent(p))
  }

  const setZoomClamped = (z: number) => setZoom(Math.min(8, Math.max(0.1, z)))
  const fit = () => base && setZoom(fitZoom(base.width, base.height))

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (text || (e.target as HTMLElement).tagName === 'INPUT') return
      const k = e.key.toLowerCase()
      if (e.ctrlKey) {
        if (k === 'z' && e.shiftKey) redo()
        else if (k === 'z') undo()
        else if (k === 'y') redo()
        else if (k === 'c') copy()
        else if (k === 's') saveAs()
        else if (k === '0') fit()
        else if (k === '1') setZoom(1)
        else if (k === '=' || k === '+') setZoomClamped(zoom * 1.25)
        else if (k === '-') setZoomClamped(zoom / 1.25)
        else return
      } else if ((k === 'delete' || k === 'backspace') && sel !== null) remove()
      else if (k === 'escape') select(null)
      else {
        const t = TOOLS.find((x) => x.key.toLowerCase() === k)
        if (!t) return
        setTool(t.id)
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---------- pointer ----------
  // Canvas pixels are image pixels; convert from CSS px.
  const pos = (e: React.PointerEvent | React.MouseEvent) => {
    const c = canvas.current!
    const r = c.getBoundingClientRect()
    const k = c.width / r.width
    return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)]
  }
  const ctx = () => canvas.current!.getContext('2d')!

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !base) return
    if (text) return commitText()
    const [x, y] = pos(e)
    const s = { color: style.color, width: style.width, opacity: style.opacity }
    if (tool === 'select') {
      const i = topHit(ctx(), ops, x, y)
      select(i >= 0 ? i : null)
      if (i < 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { i, x0: x, y0: y, orig: ops[i], start: snapshot(), moved: false }
      return
    }
    if (tool === 'text') return setText({ x, y, value: '' })
    if (tool === 'step') return add({ kind: 'step', ...s, pts: [x, y], n: nextStep(ops) })
    if (tool === 'stamp') return add({ kind: 'stamp', ...s, pts: [x, y], text: stamp })
    e.currentTarget.setPointerCapture(e.pointerId)
    const kind: Kind = tool === 'crop' ? 'rect' : tool === 'shape' ? shape : tool
    setDraft({ kind, ...s, fill: tool === 'shape' && shape !== 'line' && style.fill, pts: [x, y, x, y] })
  }

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (d) {
      const [x, y] = pos(e)
      if (!d.moved && Math.abs(x - d.x0) + Math.abs(y - d.y0) < 3) return
      d.moved = true
      setOps(d.start.ops.map((o, i) => (i === d.i ? moveOp(d.orig, x - d.x0, y - d.y0) : o)))
      return
    }
    if (!draft) return
    const [x, y] = pos(e)
    setDraft({ ...draft, pts: draft.kind === 'pen' ? [...draft.pts, x, y] : [draft.pts[0], draft.pts[1], x, y] })
  }

  const onUp = () => {
    const d = drag.current
    if (d) {
      drag.current = null
      if (d.moved) {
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
    if (op.kind !== 'pen' && Math.abs(x2 - x1) < 3 && Math.abs(y2 - y1) < 3) return
    if (op.kind === 'pen' && op.pts.length < 4) return
    if (tool === 'crop') {
      const x = Math.max(0, Math.min(x1, x2))
      const y = Math.max(0, Math.min(y1, y2))
      const w = Math.min(base.width, Math.max(x1, x2)) - x
      const h = Math.min(base.height, Math.max(y1, y2)) - y
      if (w < 2 || h < 2) return
      const flat = toCanvas(base, base.width, base.height)
      render(flat.getContext('2d')!, base, ops)
      const cropped = document.createElement('canvas')
      cropped.width = w
      cropped.height = h
      cropped.getContext('2d')!.drawImage(flat, x, y, w, h, 0, 0, w, h)
      commit(cropped, [])
      setSel(null)
    } else add(op)
  }

  // Select tool: double-click a text or callout to change its words.
  const onDouble = (e: React.MouseEvent) => {
    if (tool !== 'select') return
    const [x, y] = pos(e)
    const i = topHit(ctx(), ops, x, y)
    const o = ops[i]
    if (!o || (o.kind !== 'text' && o.kind !== 'callout')) return
    setText({ x: o.pts[0], y: o.pts[1], value: o.text ?? '', tip: o.kind === 'callout' ? o.pts.slice(2) : undefined, replace: i })
  }

  const commitText = () => {
    if (!text || !base) return setText(null)
    const value = text.value.trim()
    const s = { color: style.color, width: style.width, opacity: style.opacity }
    const kind: Kind = text.tip !== undefined || (text.replace !== undefined && ops[text.replace].kind === 'callout') ? 'callout' : 'text'
    const op: Op = { kind, ...s, pts: [text.x, text.y, ...(text.tip ?? [])], text: value }
    if (text.replace !== undefined) {
      const i = text.replace
      commit(base, value ? ops.map((o, j) => (j === i ? { ...o, text: value } : o)) : ops.filter((_, j) => j !== i))
      setSel(value ? i : null)
    } else if (value) add(op)
    setText(null)
  }

  // ---------- view ----------
  const k = zoom / dpr // image px -> CSS px
  const selBox = sel !== null && ops[sel] && canvas.current ? bounds(ctx(), ops[sel]) : null
  const selOp = sel !== null ? ops[sel] : undefined
  const showShape = (tool === 'shape' && !selOp) || selOp?.kind === 'rect' || selOp?.kind === 'ellipse' || selOp?.kind === 'line'
  const showStamp = (tool === 'stamp' && !selOp) || selOp?.kind === 'stamp'
  const heading = selOp ? `Selected: ${NAMES[selOp.kind]}` : TOOLS.find((t) => t.id === tool)!.label

  return (
    <div className="flex h-full flex-col bg-[#f6f7f9] font-['Segoe_UI_Variable_Text','Segoe_UI',system-ui,sans-serif] text-[13px] text-[#1b1f24] select-none">
      {/* toolbar */}
      <div className="flex items-center gap-0.5 border-b border-[#d8dce1] bg-white px-2 py-1.5">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            title={`${t.label} (${t.key})`}
            aria-pressed={tool === t.id}
            onClick={() => (setTool(t.id), t.id !== 'select' && select(null))}
            className={`flex h-[50px] w-[62px] flex-col items-center justify-center gap-1 rounded-md text-[11.5px] ${
              tool === t.id ? 'bg-[#e7f0fe] font-semibold text-[#1f6feb]' : 'text-[#3d444d] hover:bg-[#f0f2f5]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1.5">
          <button className={BTN} onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">Undo</button>
          <button className={BTN} onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)">Redo</button>
          <button className={BTN} onClick={saveAs} title="Save as (Ctrl+S)">Save as</button>
          <button className={`${BTN} !border-[#1f6feb] !bg-[#1f6feb] font-semibold text-white hover:!bg-[#1a5fd0]`} onClick={copy} title="Copy all (Ctrl+C)">
            Copy all
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* canvas */}
        <div
          ref={area}
          className="flex min-w-0 flex-1 overflow-auto bg-[#e4e7eb]"
          onWheel={(e) => e.ctrlKey && setZoomClamped(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))}
        >
          <div className="relative m-auto p-6">
            <div className="relative shadow-[0_2px_12px_rgba(16,24,40,.18)]">
              <canvas
                ref={canvas}
                className={`block ${tool === 'select' ? 'cursor-default' : 'cursor-crosshair'}`}
                style={base ? { width: base.width * k, height: base.height * k } : undefined}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble}
              />
              {selBox && !text && (
                <div
                  className="pointer-events-none absolute border-2 border-dashed border-[#1f6feb]"
                  style={{ left: selBox[0] * k - 4, top: selBox[1] * k - 4, width: selBox[2] * k + 8, height: selBox[3] * k + 8 }}
                />
              )}
              {text && (
                <input
                  autoFocus value={text.value}
                  placeholder={text.tip || (text.replace !== undefined && ops[text.replace]?.kind === 'callout') ? 'Callout text' : 'Type text'}
                  onChange={(e) => setText({ ...text, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitText()
                    if (e.key === 'Escape') setText(null)
                  }}
                  onBlur={commitText}
                  className="absolute rounded border border-dashed border-[#1f6feb] bg-white/70 px-1 outline-none"
                  style={{ left: text.x * k, top: text.y * k, color: style.color, font: `bold ${textSize(style.width) * k}px Arial, sans-serif`, minWidth: 160 }}
                />
              )}
            </div>
          </div>
        </div>

        {/* properties */}
        <aside className="flex w-[252px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-[#d8dce1] bg-white p-4">
          <section>
            <h3 className={H3}>Quick styles</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK.map((q, i) => (
                <button
                  key={i}
                  title={`${q.color}, ${q.fill ? 'bold' : 'outline'}`}
                  onClick={() => restyle(q)}
                  className="grid h-12 place-items-center rounded-md border border-[#e1e4e8] hover:border-[#1f6feb] hover:bg-[#f6f8fb]"
                >
                  <span
                    className="block h-6 w-8 rounded"
                    style={q.fill ? { background: q.color, boxShadow: q.color === '#ffffff' ? 'inset 0 0 0 1px #c4c9d0' : undefined } : { border: `3px solid ${q.color}` }}
                  />
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className={H3}>{heading}</h3>
            <div className="flex flex-col gap-4">
              <div>
                <div className="mb-1.5 text-[12.5px] text-[#57606a]">Color</div>
                <div className="grid grid-cols-6 gap-1.5">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      aria-label={c}
                      aria-pressed={style.color === c}
                      onClick={() => restyle({ color: c })}
                      className={`h-7 w-7 rounded-full border ${style.color === c ? 'ring-2 ring-[#1f6feb] ring-offset-2' : ''} ${c === '#ffffff' ? 'border-[#c4c9d0]' : 'border-transparent'}`}
                      style={{ background: c }}
                    />
                  ))}
                  <label title="Custom color" className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-[#c4c9d0] bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]">
                    <input type="color" value={style.color} onChange={(e) => restyle({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                  </label>
                </div>
              </div>

              <label className="block">
                <div className="mb-1 flex justify-between text-[12.5px] text-[#57606a]"><span>Size</span><span>{style.width}</span></div>
                <input type="range" min={1} max={20} value={style.width} onChange={(e) => restyle({ width: Number(e.target.value) })} className="w-full accent-[#1f6feb]" />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between text-[12.5px] text-[#57606a]"><span>Opacity</span><span>{Math.round(style.opacity * 100)}%</span></div>
                <input type="range" min={10} max={100} step={5} value={Math.round(style.opacity * 100)} onChange={(e) => restyle({ opacity: Number(e.target.value) / 100 })} className="w-full accent-[#1f6feb]" />
              </label>

              {showShape && (
                <div>
                  <div className="mb-1.5 text-[12.5px] text-[#57606a]">Shape</div>
                  <div className="flex gap-1 rounded-lg bg-[#f0f2f5] p-[3px]">
                    {SHAPES.map(([id, label]) => (
                      <button key={id} aria-pressed={shape === id} className={SEG(shape === id)} onClick={() => (setShape(id), selOp && restyle({}, { kind: id }))}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {shape !== 'line' && (
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={style.fill} onChange={(e) => restyle({ fill: e.target.checked })} className="h-4 w-4 accent-[#1f6feb]" />
                      Solid fill
                    </label>
                  )}
                </div>
              )}

              {showStamp && (
                <div>
                  <div className="mb-1.5 text-[12.5px] text-[#57606a]">Stamp</div>
                  <div className="grid grid-cols-6 gap-1">
                    {STAMPS.map((s) => (
                      <button
                        key={s}
                        aria-pressed={stamp === s}
                        onClick={() => (setStamp(s), selOp && restyle({}, { text: s }))}
                        className={`grid h-8 place-items-center rounded-md font-['Segoe_UI_Symbol'] text-[17px] ${stamp === s ? 'bg-[#e7f0fe] text-[#1f6feb]' : 'hover:bg-[#f0f2f5]'}`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selOp && (
                <div className="flex gap-1.5">
                  <button className={`${BTN} flex-1 justify-center text-[#b42318]`} onClick={remove}>Delete</button>
                  <button className={`${BTN} flex-1 justify-center`} onClick={() => select(null)}>Deselect</button>
                </div>
              )}
            </div>
          </section>

          <p className="mt-auto text-[12px] leading-relaxed text-[#57606a]">
            {tool === 'select'
              ? 'Click an object to select it, drag to move, Delete to remove. Double-click text or a callout to edit it.'
              : tool === 'callout'
                ? 'Drag from the spot to point at to where the bubble goes, then type.'
                : 'Tool keys: V A T C R K H B S P X. Ctrl+wheel zooms.'}
          </p>
        </aside>
      </div>

      {/* recent captures */}
      {showRecent && (
        <div className="flex h-[92px] shrink-0 items-center gap-2 overflow-x-auto border-t border-[#d8dce1] bg-white px-3">
          {recent.length === 0 && <span className="text-[12.5px] text-[#57606a]">Your captures will show here.</span>}
          {recent.map((r) => (
            <button
              key={r.path}
              title={basename(r.path)}
              onClick={() => openRecent(r.path)}
              className={`h-[72px] shrink-0 overflow-hidden rounded-md border-2 ${r.path === path ? 'border-[#1f6feb]' : 'border-transparent hover:border-[#c4c9d0]'}`}
            >
              <img src={r.thumb} alt="" className="h-full w-auto" />
            </button>
          ))}
        </div>
      )}

      {/* status bar */}
      <div className="flex h-9 shrink-0 items-center gap-2 border-t border-[#d8dce1] bg-[#f6f7f9] px-3 text-[12.5px] text-[#3d444d]">
        <button className="rounded px-2 py-1 hover:bg-[#e3e7ed]" onClick={() => setShowRecent(!showRecent)}>
          {showRecent ? 'Hide recent' : 'Show recent'}
        </button>
        <span className="text-[#1f6feb]">{note}</span>
        <div className="ml-auto flex items-center gap-1">
          <button aria-label="Zoom out" className="h-6 w-6 rounded hover:bg-[#e3e7ed]" onClick={() => setZoomClamped(zoom / 1.25)}>−</button>
          <button title="Actual size (Ctrl+1)" className="w-12 rounded py-0.5 hover:bg-[#e3e7ed]" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button aria-label="Zoom in" className="h-6 w-6 rounded hover:bg-[#e3e7ed]" onClick={() => setZoomClamped(zoom * 1.25)}>+</button>
          <button title="Fit (Ctrl+0)" className="rounded px-2 py-0.5 hover:bg-[#e3e7ed]" onClick={fit}>Fit</button>
        </div>
        <span className="ml-3 w-[120px] text-right text-[#57606a]">{base ? `${base.width} × ${base.height} px` : ''}</span>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { drawOp, nextStep, render, type Kind, type Op } from './render'

// Same toolbar as SnapMark v1 (Python), plus Pen.
const TOOLS = ['arrow', 'rect', 'ellipse', 'line', 'pen', 'text', 'highlight', 'blur', 'step', 'crop'] as const
type Tool = (typeof TOOLS)[number]
type Snapshot = { base: HTMLCanvasElement; ops: Op[] }

const basename = (p: string) => p.split(/[\\/]/).pop() ?? p
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

function toCanvas(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(src, 0, 0)
  return c
}

export default function Editor() {
  const [base, setBase] = useState<HTMLCanvasElement | null>(null)
  const [ops, setOps] = useState<Op[]>([])
  const [history, setHistory] = useState<Snapshot[]>([])
  const [tool, setTool] = useState<Tool>('arrow')
  const [color, setColor] = useState('#ff3b30')
  const [size, setSize] = useState(4)
  const [path, setPath] = useState('')
  const [draft, setDraft] = useState<Op | null>(null) // shape being dragged
  const [text, setText] = useState<{ x: number; y: number; value: string } | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const colorInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    window.snap.init().then(({ dataUrl, path }: { dataUrl: string; path: string }) => {
      const img = new Image()
      img.onload = () => setBase(toCanvas(img, img.naturalWidth, img.naturalHeight))
      img.src = dataUrl
      setPath(path)
      document.title = `SnapMark - ${basename(path)}`
    })
  }, [])

  // Redraw: base + committed ops + the shape being dragged.
  useEffect(() => {
    const c = canvas.current
    if (!c || !base) return
    c.width = base.width
    c.height = base.height
    const ctx = c.getContext('2d')!
    render(ctx, base, ops)
    if (!draft) return
    if (draft.kind === 'blur' || tool === 'crop') {
      const [x1, y1, x2, y2] = draft.pts
      ctx.save()
      ctx.setLineDash([4, 2])
      ctx.strokeStyle = '#00a2ff'
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
      ctx.restore()
    } else drawOp(ctx, draft)
  }, [base, ops, draft, tool])

  const push = (op: Op) => {
    if (!base) return
    setHistory((h) => [...h, { base, ops }])
    setOps((o) => [...o, op])
  }

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h
      const last = h[h.length - 1]
      setBase(last.base)
      setOps(last.ops)
      return h.slice(0, -1)
    })
  }, [])

  const copy = useCallback(async () => {
    if (!canvas.current) return
    await window.snap.copy(canvas.current.toDataURL('image/png'))
    document.title = `SnapMark - ${basename(path)} (copied)`
  }, [path])

  const saveAs = useCallback(async () => {
    if (!canvas.current) return
    const p = await window.snap.saveDialog(path)
    if (!p) return
    const jpg = /\.jpe?g$/i.test(p)
    await window.snap.writeImage(p, canvas.current.toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.92))
    setPath(p)
    document.title = `SnapMark - ${basename(p)}`
  }, [path])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || text) return
      const k = e.key.toLowerCase()
      if (k === 'z') undo()
      else if (k === 'c') copy()
      else if (k === 's') saveAs()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, copy, saveAs, text])

  // Canvas is shown at physical-pixel size (1 image px = 1 screen px), so convert CSS px to image px.
  const dpr = window.devicePixelRatio || 1
  const pos = (e: React.PointerEvent) => {
    const c = canvas.current!
    const r = c.getBoundingClientRect()
    const k = c.width / r.width
    return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)]
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    const [x, y] = pos(e)
    if (text) return commitText()
    if (tool === 'text') return setText({ x, y, value: '' })
    if (tool === 'step') return push({ kind: 'step', color, width: size, pts: [x, y], n: nextStep(ops) })
    e.currentTarget.setPointerCapture(e.pointerId)
    const kind: Kind = tool === 'crop' ? 'rect' : tool
    setDraft({ kind, color, width: size, pts: [x, y, x, y] })
  }

  const onMove = (e: React.PointerEvent) => {
    if (!draft) return
    const [x, y] = pos(e)
    setDraft({ ...draft, pts: draft.kind === 'pen' ? [...draft.pts, x, y] : [draft.pts[0], draft.pts[1], x, y] })
  }

  const onUp = () => {
    if (!draft || !base) return
    const op = draft
    setDraft(null)
    const [x1, y1, x2, y2] = op.pts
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
      setHistory((hs) => [...hs, { base, ops }])
      setBase(cropped)
      setOps([])
    } else push(op)
  }

  const commitText = () => {
    if (text?.value.trim()) push({ kind: 'text', color, width: size, pts: [text.x, text.y], text: text.value })
    setText(null)
  }

  const btn = 'border border-[#adadad] bg-[#e1e1e1] px-2 py-1 text-[13px] hover:bg-[#e5f1fb] hover:border-[#0078d7]'
  return (
    <div className="flex h-full flex-col bg-[#f0f0f0]">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-[#d0d0d0] px-1 py-1">
        {TOOLS.map((t) => (
          <button key={t} className={`${btn} ${tool === t ? '!bg-[#cce4f7] !border-[#005499]' : ''}`} onClick={() => setTool(t)}>
            {cap(t)}
          </button>
        ))}
        <button className={`${btn} ml-1.5 px-3`} style={{ background: color }} onClick={() => colorInput.current?.click()}>
          <span className="rounded bg-white/80 px-1">Color</span>
        </button>
        <input ref={colorInput} type="color" value={color} onChange={(e) => setColor(e.target.value)} className="invisible w-0" />
        <label className="ml-1 text-[13px]">Size</label>
        <input
          type="number" min={1} max={20} value={size}
          onChange={(e) => setSize(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
          className="ml-1 w-12 border border-[#adadad] bg-white px-1 py-0.5 text-[13px]"
        />
        <button className={`${btn} ml-1`} onClick={undo}>Undo</button>
        <button className={btn} onClick={copy}>Copy</button>
        <button className={btn} onClick={saveAs}>Save as</button>
        <span className="ml-auto whitespace-nowrap pr-1.5 text-[13px] text-gray-500">Ctrl+Z  Ctrl+C  Ctrl+S</span>
      </div>
      <div className="relative flex-1 overflow-auto bg-[#3a3a3a]">
        <div className="relative inline-block">
          <canvas
            ref={canvas} className="block cursor-crosshair"
            style={base ? { width: base.width / dpr, height: base.height / dpr } : undefined}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
          />
          {text && (
            <input
              autoFocus value={text.value}
              onChange={(e) => setText({ ...text, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText()
                if (e.key === 'Escape') setText(null)
              }}
              onBlur={commitText}
              className="absolute border border-dashed border-[#00a2ff] bg-transparent outline-none"
              style={{ left: text.x / dpr, top: text.y / dpr, color, font: `bold ${Math.max(14, size * 5) / dpr}px Arial, sans-serif`, minWidth: 120 }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'

type Sel = { x1: number; y1: number; x2: number; y2: number }
type Rect = { x: number; y: number; width: number; height: number }
type Mode = 'region' | 'window'

const HINTS: Record<Mode, string> = {
  region: 'Drag to select, or click a window · F full screen · Esc cancels',
  window: 'Click a window to capture it · F full screen · Esc cancels'
}

/** Full-screen picker over a frozen screenshot of one display.
 *  Drag = region, click = window under cursor (outlined while you point), F/Enter = whole screen, Esc = cancel.
 *  The bar at the top switches Region / Window mode (R / W) or takes the full screen. */
export default function Overlay() {
  const [shot, setShot] = useState<{ dataUrl: string; scale: number }>()
  const [sel, setSel] = useState<Sel | null>(null)
  const [mode, setMode] = useState<Mode>('region')
  const [hover, setHover] = useState<Rect | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const modeRef = useRef<Mode>('region')
  modeRef.current = mode
  // one window-at request at a time; the latest pointer position waits for the reply
  const busy = useRef(false)
  const want = useRef<[number, number] | null>(null)

  useEffect(() => {
    // decode first, show after paint: main shows the window on overlayReady
    const take = async (s?: { dataUrl: string; scale: number }) => {
      if (!s) return
      const img = new Image()
      img.src = s.dataUrl
      await img.decode().catch(() => {})
      start.current = null
      setSel(null)
      setHover(null)
      setMode('region')
      setShot(s)
      requestAnimationFrame(() => requestAnimationFrame(() => window.snap.overlayReady()))
    }
    window.snap.onShot(take) // listen before init, so a shot can't slip between them
    window.snap.init().then(take)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.snap.pickCancel()
      else if (e.code === 'KeyF' || e.key === 'Enter') window.snap.pickFull()
      else if (e.code === 'KeyW') setMode('window')
      else if (e.code === 'KeyR') setMode('region')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const look = async () => {
    if (busy.current || !want.current) return
    const [px, py] = want.current
    want.current = null
    busy.current = true
    const r = await window.snap.windowAt(px, py).catch(() => null)
    busy.current = false
    if (!start.current || modeRef.current === 'window') setHover(r)
    look()
  }

  if (!shot) return null
  const x = sel ? Math.min(sel.x1, sel.x2) : 0
  const y = sel ? Math.min(sel.y1, sel.y2) : 0
  const w = sel ? Math.abs(sel.x2 - sel.x1) : 0
  const h = sel ? Math.abs(sel.y2 - sel.y1) : 0
  const dragging = sel && (w > 1 || h > 1)
  const px = (v: number) => Math.round(v * shot.scale)

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none overflow-hidden"
      style={{ background: `url(${shot.dataUrl}) 0 0 / 100% 100% no-repeat` }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, y: e.clientY }
        if (mode === 'region') setSel({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY })
      }}
      onPointerMove={(e) => {
        if (start.current && mode === 'region') {
          const s = start.current
          setSel({ x1: s.x, y1: s.y, x2: e.clientX, y2: e.clientY })
          if (Math.abs(e.clientX - s.x) > 1 || Math.abs(e.clientY - s.y) > 1) setHover(null)
          return
        }
        want.current = [e.clientX, e.clientY]
        look()
      }}
      onPointerLeave={() => !start.current && setHover(null)}
      onPointerUp={(e) => {
        if (!start.current) return
        start.current = null
        if (mode === 'window' || (w < 5 && h < 5)) window.snap.pickWindow(e.clientX, e.clientY)
        else window.snap.pickRegion({ x, y, width: w, height: h })
      }}
    >
      {dragging ? (
        <div
          className="absolute outline-2 outline-[#ff3b30]"
          style={{ left: x, top: y, width: w, height: h, boxShadow: '0 0 0 100vmax rgba(0,0,0,.4)' }}
        >
          <span className="absolute -top-6 left-0 rounded bg-black/75 px-1.5 text-xs text-white">
            {px(w)} × {px(h)}
          </span>
        </div>
      ) : hover ? (
        <div
          className="absolute outline-[3px] outline-[#1f6feb] -outline-offset-[3px]"
          style={{ left: hover.x, top: hover.y, width: hover.width, height: hover.height, boxShadow: '0 0 0 100vmax rgba(0,0,0,.4)' }}
        >
          <span className={`absolute left-0 rounded bg-[#1f6feb] px-1.5 text-xs text-white ${hover.y >= 24 ? '-top-6' : 'top-1 left-1'}`}>
            Window · {px(hover.width)} × {px(hover.height)}
          </span>
        </div>
      ) : (
        <div className="absolute inset-0 bg-black/40" />
      )}

      {/* mode bar: out of the way while dragging */}
      <div
        className={`absolute top-5 left-1/2 flex -translate-x-1/2 cursor-default items-center gap-1 rounded-xl bg-[#161b22]/90 p-[5px] font-['Segoe_UI_Variable_Text','Segoe_UI',system-ui,sans-serif] text-[13px] text-[#e6edf3] shadow-[0_6px_20px_rgba(0,0,0,.35)] transition-opacity ${dragging ? 'pointer-events-none opacity-0' : ''}`}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => (e.stopPropagation(), setHover(null))}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <div role="group" aria-label="Capture mode" className="flex gap-0.5">
          {(
            [
              ['region', 'Region', 'R'],
              ['window', 'Window', 'W']
            ] as const
          ).map(([id, label, key]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              title={`${label} (${key})`}
              onClick={() => setMode(id)}
              className={`h-8 cursor-pointer rounded-lg px-3 text-white ${mode === id ? 'bg-[#1f6feb] font-semibold' : 'hover:bg-white/10'}`}
            >
              {label}
            </button>
          ))}
          <button title="Full screen (F)" onClick={() => window.snap.pickFull()} className="h-8 cursor-pointer rounded-lg px-3 text-white hover:bg-white/10">
            Full screen
          </button>
        </div>
        <span className="mx-1.5 h-[22px] w-px bg-white/20" />
        <span className="whitespace-nowrap pr-2 text-[#c9d1d9]">{HINTS[mode]}</span>
        <button aria-label="Cancel (Esc)" title="Cancel (Esc)" onClick={() => window.snap.pickCancel()} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg hover:bg-white/10">
          <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  )
}

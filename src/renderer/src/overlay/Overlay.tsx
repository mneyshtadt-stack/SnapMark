import { useEffect, useRef, useState } from 'react'

type Sel = { x1: number; y1: number; x2: number; y2: number }

/** Full-screen picker over a frozen screenshot of one display: no bar, no prompts.
 *  Drag = region (captured on release), click = window under the cursor, F/Enter = whole screen, Esc = cancel. */
export default function Overlay() {
  const [shot, setShot] = useState<{ dataUrl: string; scale: number }>()
  const [sel, setSel] = useState<Sel | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    // decode first, show after paint: main shows the window on overlayReady
    const take = async (s?: { dataUrl: string; scale: number }) => {
      if (!s) return
      const img = new Image()
      img.src = s.dataUrl
      await img.decode().catch(() => {})
      start.current = null
      setSel(null)
      setShot(s)
      requestAnimationFrame(() => requestAnimationFrame(() => window.snap.overlayReady()))
    }
    window.snap.onShot(take) // listen before init, so a shot can't slip between them
    window.snap.init().then(take)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.snap.pickCancel()
      else if (e.code === 'KeyF' || e.key === 'Enter') window.snap.pickFull()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!shot) return null
  const x = sel ? Math.min(sel.x1, sel.x2) : 0
  const y = sel ? Math.min(sel.y1, sel.y2) : 0
  const w = sel ? Math.abs(sel.x2 - sel.x1) : 0
  const h = sel ? Math.abs(sel.y2 - sel.y1) : 0
  const px = (v: number) => Math.round(v * shot.scale)

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none overflow-hidden"
      style={{ background: `url(${shot.dataUrl}) 0 0 / 100% 100% no-repeat` }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, y: e.clientY }
        setSel({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY })
      }}
      onPointerMove={(e) => start.current && setSel({ x1: start.current.x, y1: start.current.y, x2: e.clientX, y2: e.clientY })}
      onPointerUp={(e) => {
        if (!start.current) return
        start.current = null
        if (w < 5 && h < 5) window.snap.pickWindow(e.clientX, e.clientY)
        else window.snap.pickRegion({ x, y, width: w, height: h })
      }}
    >
      {sel && (w > 1 || h > 1) ? (
        <div
          className="absolute outline-2 outline-[#ff3b30]"
          style={{ left: x, top: y, width: w, height: h, boxShadow: '0 0 0 100vmax rgba(0,0,0,.4)' }}
        >
          <span className="absolute -top-6 left-0 rounded bg-black/75 px-1.5 text-xs text-white">
            {px(w)} × {px(h)}
          </span>
        </div>
      ) : (
        <div className="absolute inset-0 bg-black/40" />
      )}
    </div>
  )
}

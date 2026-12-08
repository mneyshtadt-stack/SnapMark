import { useEffect, useRef, useState } from 'react'

type Shot = { dataUrl: string; scale: number; loupe: boolean; last: boolean; scroll?: boolean }
type Rect = { x: number; y: number; width: number; height: number }
type Drag = { ax: number; ay: number; cx: number; cy: number; lx: number; ly: number }

// 1-4 while selecting: lock the shape ("fixed ratio")
const RATIOS: Record<string, { label: string; r: number } | null> = {
  Digit1: { label: '16:9', r: 16 / 9 }, Digit2: { label: '4:3', r: 4 / 3 }, Digit3: { label: '1:1', r: 1 }, Digit4: null
}
const LOUPE = 120 // px on screen
const ZOOM = 8

/** The selection for a drag: Shift = square, Alt = from the centre, a locked ratio wins over Shift. */
export function selRect(d: Drag, shift: boolean, alt: boolean, ratio: number | null): Rect {
  let w = d.cx - d.ax
  let h = d.cy - d.ay
  const r = ratio ?? (shift ? 1 : null)
  if (r) {
    const big = Math.max(Math.abs(w), Math.abs(h) * r)
    w = Math.sign(w || 1) * big
    h = Math.sign(h || 1) * (big / r)
  }
  if (alt) return { x: d.ax - Math.abs(w), y: d.ay - Math.abs(h), width: Math.abs(w) * 2, height: Math.abs(h) * 2 }
  return { x: Math.min(d.ax, d.ax + w), y: Math.min(d.ay, d.ay + h), width: Math.abs(w), height: Math.abs(h) }
}

/** Full-screen picker over a frozen screenshot of one display. Drag = region (captured on release), click = window under
 *  the cursor, F/Enter = whole screen, R = last region again, D = in 3 s, S = scrolling capture on/off, Esc or right-click = cancel.
 *  While dragging: Shift square, Alt from the centre, Space moves the selection, 1-4 lock a ratio. */
export default function Overlay() {
  const [shot, setShot] = useState<Shot>()
  const [sel, setSel] = useState<Rect | null>(null)
  const [mirror, setMirror] = useState<Rect | null>(null) // a selection from the display next door
  const [ptr, setPtr] = useState<{ x: number; y: number } | null>(null)
  const [ratio, setRatio] = useState<{ label: string; r: number } | null>(null)
  const [hideLoupe, setHideLoupe] = useState(false)
  const [scroll, setScroll] = useState(false) // the picked area or window is scrolled and joined into one tall picture
  const drag = useRef<Drag | null>(null)
  const keys = useRef({ shift: false, alt: false, space: false })
  const img = useRef<HTMLImageElement | null>(null)
  const loupe = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    // decode first, show after paint: main shows the window on overlayReady
    const take = async (s?: Shot) => {
      if (!s) return
      const i = new Image()
      i.src = s.dataUrl
      await i.decode().catch(() => {})
      img.current = i
      drag.current = null
      setSel(null)
      setMirror(null)
      setPtr(null)
      setRatio(null)
      setScroll(!!s.scroll)
      setShot(s)
      requestAnimationFrame(() => requestAnimationFrame(() => window.snap.overlayReady()))
    }
    window.snap.onShot(take) // listen before init, so a shot can't slip between them
    window.snap.init().then(take)
    window.snap.onOverlaySel(setMirror)
  }, [])

  const update = () => {
    const d = drag.current
    if (!d) return
    const r = selRect(d, keys.current.shift, keys.current.alt, ratio?.r ?? null)
    setSel(r)
    window.snap.overlaySel(r.x < 0 || r.y < 0 || r.x + r.width > innerWidth || r.y + r.height > innerHeight ? r : null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown'
      keys.current = { shift: e.shiftKey, alt: e.altKey, space: e.code === 'Space' ? down : keys.current.space }
      if (e.key === 'Alt') (e.preventDefault(), setHideLoupe(down))
      if (!down) return update()
      if (e.key === 'Escape') window.snap.pickCancel()
      else if (e.code === 'KeyF' || e.key === 'Enter') window.snap.pickFull()
      else if (e.code === 'KeyR' && !drag.current && shot?.last) window.snap.pickLast()
      else if (e.code === 'KeyD' && !drag.current) window.snap.pickDelay()
      else if (e.code === 'KeyS' && !e.repeat) setScroll((v) => !v)
      else if (e.code in RATIOS) setRatio(RATIOS[e.code])
      update()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => (window.removeEventListener('keydown', onKey), window.removeEventListener('keyup', onKey))
  })
  useEffect(update, [ratio])

  // magnifier: 15 x 15 source pixels around the pointer, 8x, with the centre pixel marked
  useEffect(() => {
    const c = loupe.current
    if (!c || !ptr || !shot || !img.current) return
    const g = c.getContext('2d')!
    const dpr = devicePixelRatio || 1
    c.width = LOUPE * dpr
    c.height = LOUPE * dpr
    g.imageSmoothingEnabled = false
    const n = LOUPE / ZOOM
    const px = ptr.x * shot.scale
    const py = ptr.y * shot.scale
    g.fillStyle = '#000'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img.current, Math.floor(px) - Math.floor(n / 2), Math.floor(py) - Math.floor(n / 2), n, n, 0, 0, c.width, c.height)
    const cell = (ZOOM * dpr)
    const mid = Math.floor(n / 2) * cell
    g.strokeStyle = 'rgba(255,255,255,.9)'
    g.lineWidth = dpr
    g.strokeRect(mid + 0.5, mid + 0.5, cell - 1, cell - 1)
    g.strokeStyle = 'rgba(0,0,0,.5)'
    g.strokeRect(mid - 0.5, mid - 0.5, cell + 1, cell + 1)
  }, [ptr, shot])

  if (!shot) return null
  const px = (v: number) => Math.round(v * shot.scale)
  const pixel = (() => {
    // shortcut: colour from the overlay's JPEG preview, so it can be off by a few units; exact needs the PNG
    if (!ptr || !img.current || !loupe.current) return ''
    const g = loupe.current.getContext('2d')!
    const m = (Math.floor(LOUPE / ZOOM / 2) + 0.5) * ZOOM * (devicePixelRatio || 1)
    const [r, gg, b] = g.getImageData(m, m, 1, 1).data
    return `#${[r, gg, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`
  })()
  const showLoupe = shot.loupe && !hideLoupe && ptr
  const lx = ptr && ptr.x + 24 + LOUPE > innerWidth ? ptr.x - 24 - LOUPE : (ptr?.x ?? 0) + 24
  const ly = ptr && ptr.y + 24 + LOUPE + 28 > innerHeight ? ptr.y - 24 - LOUPE - 28 : (ptr?.y ?? 0) + 24
  const box = sel && (sel.width > 1 || sel.height > 1) ? sel : mirror
  // size label above the selection, or below / inside it when there is no room (top of the screen)
  const labelTop = box ? (box.y >= 28 ? -26 : box.y + box.height + 30 <= innerHeight ? box.height + 6 : 6) : 0
  const labelLeft = box ? Math.max(-box.x + 4, Math.min(0, innerWidth - box.x - 150)) : 0

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none overflow-hidden"
      style={{ background: `url(${shot.dataUrl}) 0 0 / 100% 100% no-repeat` }}
      onContextMenu={(e) => (e.preventDefault(), window.snap.pickCancel())}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { ax: e.clientX, ay: e.clientY, cx: e.clientX, cy: e.clientY, lx: e.clientX, ly: e.clientY }
        keys.current = { ...keys.current, shift: e.shiftKey, alt: e.altKey }
        update()
      }}
      onPointerMove={(e) => {
        setPtr({ x: e.clientX, y: e.clientY })
        const d = drag.current
        if (!d) return
        if (keys.current.space) {
          // Space held: move the whole selection
          d.ax += e.clientX - d.lx
          d.ay += e.clientY - d.ly
        }
        d.cx = e.clientX
        d.cy = e.clientY
        d.lx = e.clientX
        d.ly = e.clientY
        keys.current = { ...keys.current, shift: e.shiftKey, alt: e.altKey }
        update()
      }}
      onPointerLeave={() => !drag.current && setPtr(null)}
      onPointerUp={(e) => {
        const d = drag.current
        if (!d) return
        drag.current = null
        window.snap.overlaySel(null)
        const r = selRect(d, e.shiftKey, e.altKey, ratio?.r ?? null)
        if (r.width < 5 && r.height < 5) window.snap.pickWindow(e.clientX, e.clientY, scroll)
        else window.snap.pickRegion(r, scroll)
      }}
    >
      {box ? (
        <div
          className="absolute border border-white"
          style={{ left: box.x, top: box.y, width: box.width, height: box.height, boxShadow: '0 0 0 1px rgba(0,0,0,.35), 0 0 0 100vmax rgba(0,0,0,.25)' }}
        >
          {sel && (
            <span
              className="absolute rounded-sm bg-black/75 px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-white tabular-nums"
              style={{ top: labelTop, left: labelLeft }}
            >
              {px(box.width)} × {px(box.height)}{ratio ? ` · ${ratio.label}` : ''}{scroll ? ' · scrolling' : ''}
            </span>
          )}
        </div>
      ) : (
        <div className="fade-in absolute inset-0 bg-black/25" />
      )}
      {showLoupe && (
        <div className="pointer-events-none absolute flex flex-col items-center gap-1" style={{ left: lx, top: ly }}>
          <canvas ref={loupe} className="rounded-lg border border-white/80 shadow-[0_4px_16px_rgba(0,0,0,.45)]" style={{ width: LOUPE, height: LOUPE }} />
          <span className="rounded-sm bg-black/75 px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-white tabular-nums">
            {px(ptr!.x)}, {px(ptr!.y)} · {pixel}
          </span>
        </div>
      )}
      {!box && (
        // the overlay is never in the picture (captures are cut from the screenshot), so the hint can sit on top
        <div className="fade-in pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-lg bg-black/75 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow-[0_2px_8px_rgba(0,0,0,.35)]">
          {scroll ? (
            <>Scrolling capture: drag the area that scrolls, or click a window · <b>S</b> normal capture · <b>Esc</b> cancel</>
          ) : (
            <>Drag an area or click a window · <b>F</b> full screen{shot.last && <> · <b>R</b> last area</>} · <b>D</b> in 3 s · <b>S</b> scrolling · <b>Esc</b> cancel</>
          )}
        </div>
      )}
      {/* keeps the loupe canvas mounted for the colour readout when hidden */}
      {!showLoupe && <canvas ref={loupe} className="hidden" />}
    </div>
  )
}

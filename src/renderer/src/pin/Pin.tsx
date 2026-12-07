import { useEffect, useRef, useState } from 'react'

/** A picture pinned above other windows. Drag to move, wheel = opacity, double-click or Esc closes, right-click for more. */
export default function Pin() {
  const [src, setSrc] = useState('')
  const [opacity, setOpacity] = useState(1)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const grab = useRef<[number, number] | null>(null)
  useEffect(() => void window.snap.init().then((d: { dataUrl: string }) => setSrc(d.dataUrl)), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') menu ? setMenu(null) : window.snap.pin('close')
      if (e.ctrlKey && e.code === 'KeyC') window.snap.pin('copy')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const item = 'flex w-full justify-between gap-6 px-3 py-1.5 text-left hover:bg-hover'
  return (
    <div
      // dragged by hand, not with -webkit-app-region: a drag region eats right-click, double-click and the wheel on Windows
      className="relative h-screen w-screen cursor-move overflow-hidden border border-black/30 bg-surface"
      onDoubleClick={() => window.snap.pin('close')}
      onWheel={(e) => {
        const o = Math.min(1, Math.max(0.2, opacity + (e.deltaY < 0 ? 0.1 : -0.1)))
        setOpacity(o)
        window.snap.pin('opacity', o)
      }}
      onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY }))}
      onPointerDown={(e) => {
        setMenu(null)
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.current = [e.clientX, e.clientY]
      }}
      onPointerMove={() => grab.current && window.snap.pin('drag', grab.current)}
      onPointerUp={() => (grab.current = null)}
      onLostPointerCapture={() => (grab.current = null)}
      title="Pinned picture: drag to move, scroll for opacity, double-click to close"
    >
      {src && <img src={src} alt="Pinned capture" className="h-full w-full object-contain" draggable={false} />}
      {menu && (
        <div role="menu" className="fixed z-10 cursor-default min-w-[180px] rounded-lg border border-line-strong bg-surface py-1 text-sm text-fg shadow-lg"
          style={{ left: Math.min(menu.x, innerWidth - 190), top: Math.min(menu.y, innerHeight - 120) }}
          onPointerDown={(e) => e.stopPropagation()}>
          <button role="menuitem" className={item} onClick={() => (setMenu(null), window.snap.pin('copy'))}><span>Copy</span><span className="text-fg-3">Ctrl+C</span></button>
          <button role="menuitem" className={item} onClick={() => (setMenu(null), window.snap.pin('edit'))}><span>Edit in SnapForge</span></button>
          <button role="menuitem" className={item} onClick={() => window.snap.pin('close')}><span>Close</span><span className="text-fg-3">Esc</span></button>
        </div>
      )}
    </div>
  )
}

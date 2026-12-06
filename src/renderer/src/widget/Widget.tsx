import { useEffect, useRef, useState, type ReactNode } from 'react'

const ITEMS = [
  { action: 'edit', label: 'Region', hint: 'Select a region or window, then edit' },
  { action: 'full', label: 'Full screen', hint: 'Whole screen, then edit' },
  { action: 'quick', label: 'Quick', hint: 'Region to clipboard, no editor' },
  { action: 'settings', label: 'Settings', hint: 'Hotkeys and options' },
  { action: 'hide', label: 'Hide', hint: 'Show again from the tray icon' }
] as const

export default function Widget() {
  const style = new URLSearchParams(location.search).get('style')
  return style === 'bar' ? <Bar /> : style === 'edge' ? <Edge /> : <Round />
}

/** Thin tab docked at the top edge; slides out into the bar while the mouse is on it. */
function Edge() {
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const set = (v: boolean, ms: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      await window.snap.widgetExpand(v)
      setOpen(v)
    }, ms)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <div
      className="flex h-full flex-col justify-end"
      onMouseEnter={() => set(true, 120)}
      onMouseLeave={() => !held.current && set(false, 600)}
      // while the handle is held (dragging), stay open even if the pointer strays below the bar
      onPointerDownCapture={() => (held.current = true)}
      onPointerUpCapture={(e) => {
        held.current = false
        const inside = e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight
        if (!inside) set(false, 600)
      }}
    >
      {open ? (
        <Bar onAct={() => set(false, 0)} />
      ) : (
        // the window pokes above the screen; only its bottom 14 px (this tab, = TAB.height in main) are on screen
        <div className="grid h-[14px] place-items-center rounded-b-lg bg-[#1f6feb] shadow-[0_1px_4px_rgba(0,0,0,.45)]" title="SnapMark: point here">
          <div className="h-[3px] w-8 rounded-full bg-white/70" />
        </div>
      )}
    </div>
  )
}

const svg = (d: ReactNode, color = 'currentColor') => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
// design option B: dark pill, icons only, names as tooltips
const BAR_ITEMS = [
  { action: 'edit', label: 'Region', hint: 'Region or window, then edit', icon: svg(<path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" />) },
  { action: 'full', label: 'Full screen', hint: 'Full screen, then edit', icon: svg(<><rect x="1.5" y="2.5" width="13" height="9" rx="1" /><path d="M5.5 14h5M8 11.5V14" /></>) },
  { action: 'quick', label: 'Quick capture', hint: 'Quick capture to clipboard', icon: svg(<><rect x="4" y="3" width="9" height="11" rx="1.5" /><path d="M6 1.5h5" /></>) },
  { action: 'forge', label: 'Open SnapForge', hint: 'Open last capture in SnapForge', icon: svg(<><path d="M10.5 2.5l3 3L6 13H3v-3z" /><path d="M9 4l3 3" /></>) },
  { action: 'settings', label: 'Settings', hint: 'Settings', sep: true, icon: svg(<><circle cx="8" cy="8" r="2.2" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" /></>, '#8b949e') },
  { action: 'hide', label: 'Hide widget', hint: 'Hide (show again from the tray menu)', icon: svg(<path d="M4 4l8 8M12 4l-8 8" />, '#8b949e') }
] as const

/** Floating always-on-top capture bar. The grip on the left drags it. */
function Bar({ onAct }: { onAct?: () => void }) {
  const dragging = useRef(false)
  return (
    <div className="flex h-full items-center gap-0.5 rounded-[22px] bg-[#1f2328] px-1.5 text-[#e6edf3] select-none">
      {/* same cursor-tracking drag as the round button (main keeps it on screen) */}
      <span
        className="grid cursor-grab grid-cols-[3px_3px] gap-[3px] px-1.5 py-1"
        title="Drag to move"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragging.current = true
          window.snap.widgetDrag('start', e.clientX, e.clientY) // the bar sits at the window's top-left
        }}
        onPointerMove={(e) => dragging.current && window.snap.widgetDrag('move')}
        onPointerUp={() => {
          if (dragging.current) window.snap.widgetDrag('end')
          dragging.current = false
        }}
        onLostPointerCapture={() => {
          if (dragging.current) window.snap.widgetDrag('end')
          dragging.current = false
        }}
      >
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} className="h-[3px] w-[3px] rounded-full bg-[#6e7681]" />
        ))}
      </span>
      {BAR_ITEMS.map((i) => (
        <span key={i.action} className="contents">
          {'sep' in i && <span className="mx-0.5 h-5 w-px bg-[#30363d]" />}
          <button
            aria-label={i.label}
            title={i.hint}
            onClick={() => (onAct?.(), window.snap.widget(i.action))}
            className={`grid h-8 w-8 place-items-center rounded-2xl ${
              i.action === 'edit' ? 'bg-[#1f6feb] text-white hover:bg-[#3b82f6]' : 'hover:bg-[#30363d] active:bg-[#3d444d]'
            } focus-visible:outline-2 focus-visible:outline-[#58a6ff]`}
          >
            {i.icon}
          </button>
        </span>
      ))}
    </div>
  )
}

/** Round floating button: click = region capture, drag = move, hover = menu. */
function Round() {
  const [open, setOpen] = useState(false)
  const [dir, setDir] = useState({ up: false, left: false })
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const openRef = useRef(false)

  const expand = async (v: boolean) => {
    if (openRef.current === v) return
    openRef.current = v
    const d = await window.snap.widgetExpand(v)
    setDir(d)
    setOpen(v)
  }
  const later = (v: boolean, ms: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => expand(v), ms)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const act = (a: (typeof ITEMS)[number]['action']) => {
    window.clearTimeout(timer.current)
    expand(false)
    window.snap.widget(a)
  }

  const endDrag = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) window.snap.widgetDrag('end')
  }

  const button = (
    <button
      title="SnapMark: click to capture, drag to move"
      className="grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full bg-[#1f6feb] shadow-[0_2px_8px_rgba(0,0,0,.45)] ring-2 ring-white/80 transition-transform hover:scale-105 active:scale-95"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.screenX, y: e.screenY, moved: false }
        window.clearTimeout(timer.current)
        // grab offset from the button's collapsed top-left (6 px padding): exact, unlike a late cursor read in main
        const r = e.currentTarget.getBoundingClientRect()
        window.snap.widgetDrag('start', e.clientX - r.left + 6, e.clientY - r.top + 6)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        if (e.buttons === 0) return endDrag() // the release was missed (capture lost)
        const dx = e.screenX - d.x
        const dy = e.screenY - d.y
        if (!d.moved && Math.hypot(dx, dy) < 4) return
        if (!d.moved) {
          d.moved = true
          expand(false)
        }
        window.snap.widgetDrag('move')
      }}
      onPointerUp={() => {
        const d = drag.current
        if (d && !d.moved) {
          drag.current = null
          act('edit')
        } else endDrag()
      }}
      onLostPointerCapture={endDrag}
    >
      {/* the app icon: selection corners around a red dot */}
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round">
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
        <circle cx="12" cy="12" r="2.6" fill="#ff3b30" stroke="none" />
      </svg>
    </button>
  )

  const menu = open && (
    <div className="flex w-[138px] flex-col gap-0.5 rounded-xl bg-[#1f2328]/95 p-1.5 shadow-[0_4px_16px_rgba(0,0,0,.5)]">
      {ITEMS.map((i) => (
        <button
          key={i.action}
          title={i.hint}
          onClick={() => act(i.action)}
          className="h-8 rounded-md px-2.5 text-left text-[13px] text-white hover:bg-white/15"
        >
          {i.label}
        </button>
      ))}
    </div>
  )

  return (
    <div
      className={`flex h-full select-none gap-0 p-1.5 ${dir.up ? 'flex-col-reverse justify-start' : 'flex-col'} ${dir.left ? 'items-end' : 'items-start'}`}
      onMouseEnter={() => !drag.current && later(true, 250)}
      onMouseLeave={() => !drag.current && later(false, 400)}
    >
      {button}
      {menu}
    </div>
  )
}

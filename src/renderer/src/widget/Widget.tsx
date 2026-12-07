import { useEffect, useRef, useState, type ReactNode } from 'react'
import Logo from '../Logo'
import { Icon, ICONS } from '../ui'
import { WIDGET_ACTIONS, widgetOrder, type WidgetAction } from '../../../shared/keys'

const params = new URLSearchParams(location.search)
// Capture buttons in the user's order; the first is the default. Module-level so every Bar mount
// (the edge tab remounts it on each slide-out) starts from the latest order.
let savedOrder = widgetOrder((params.get('order') ?? '').split(','))
// hotkeys for the tooltips ("Capture & edit · PrtSc"); main sends new ones when they change
let savedKeys: Record<string, string> = Object.fromEntries((params.get('keys') ?? '').split(',').map((kv) => kv.split('=')))
function useOrder() {
  const [order, setOrder] = useState(savedOrder)
  /** Drag and drop: `from` takes `to`'s place. */
  const move = (from: string, to: WidgetAction) => {
    if (from === to || !WIDGET_ACTIONS.includes(from as WidgetAction)) return
    const next = order.filter((a) => a !== from)
    next.splice(order.indexOf(to), 0, from as WidgetAction)
    savedOrder = next
    setOrder(next)
    window.snap.widgetOrder(next)
  }
  const dnd = (a: WidgetAction) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('text/plain', a)
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      move(e.dataTransfer.getData('text/plain'), a)
    }
  })
  return { order, dnd }
}

// the same names as the tray menu and Settings
const META: Record<WidgetAction, { label: string; hint: string; key?: string; icon: ReactNode }> = {
  edit: { label: 'Capture & edit', hint: 'Capture an area or window, then annotate', key: 'edit', icon: ICONS.region },
  full: { label: 'Full screen', hint: 'Capture this screen, then annotate', key: 'full', icon: ICONS.full },
  quick: { label: 'Capture & copy', hint: 'Capture an area or window and copy it, no editor', key: 'quick', icon: ICONS.copy },
  forge: { label: 'Last capture', hint: 'Open the last capture in SnapForge', icon: ICONS.forge }
}
const tip = (a: WidgetAction) => {
  const k = META[a].key && savedKeys[META[a].key!]
  return `${META[a].label}${k && k !== 'Not set' ? ` · ${k}` : ''}\n${META[a].hint}`
}
const FIXED = [
  { action: 'settings', label: 'Settings', icon: ICONS.settings },
  { action: 'hide', label: 'Hide widget (show it again from the tray menu)', icon: ICONS.close }
] as const

// a short soft "shutter" click for the Capture sound setting
function shutter() {
  const ctx = new AudioContext()
  const len = Math.floor(ctx.sampleRate * 0.09)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * (i < len / 3 ? 1 : 0.5)
  const src = ctx.createBufferSource()
  const gain = ctx.createGain()
  gain.gain.value = 0.25
  src.buffer = buf
  src.connect(gain).connect(ctx.destination)
  src.start()
  src.onended = () => ctx.close()
}

export default function Widget() {
  const [, redraw] = useState(0)
  useEffect(() => {
    window.snap.onSound(shutter)
    window.snap.onWidgetKeys((k) => ((savedKeys = k), redraw((n) => n + 1)))
  }, [])
  const style = params.get('style')
  return style === 'bar' ? <Bar /> : style === 'edge' ? <Edge /> : <Round />
}

/** Thin tab docked at the top edge. Clicks pass through it to the app below until the pointer rests on it for 150 ms;
 *  then it slides out into the bar. */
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
      onMouseEnter={() => set(true, 150)}
      onMouseLeave={() => !held.current && set(false, open ? 600 : 0)}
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
        <div className="grid h-[14px] place-items-center rounded-b-lg bg-accent shadow-[0_1px_4px_rgba(0,0,0,.45)]">
          <div className="h-[3px] w-8 rounded-full bg-white/70" />
        </div>
      )}
    </div>
  )
}

const BTN = 'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-fg-2 hover:bg-hover hover:text-fg active:scale-95'

/** Floating always-on-top capture bar. The grip on the left drags it. */
function Bar({ onAct }: { onAct?: () => void }) {
  const dragging = useRef(false)
  const { order, dnd } = useOrder()
  return (
    <div className="flex h-full items-center gap-0.5 rounded-full border border-line-strong bg-surface px-1.5 text-fg select-none">
      {/* same cursor-tracking drag as the round button (main keeps it on screen) */}
      <span
        className="grid cursor-grab grid-cols-[3px_3px] gap-[3px] px-1.5 py-1 active:cursor-grabbing"
        title={'Drag to move the bar\nDrag a capture button to reorder: the leftmost one is the default'}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragging.current = true
          window.snap.widgetDrag('start', e.clientX, e.clientY) // the bar sits at the window's top-left
        }}
        onPointerMove={() => dragging.current && window.snap.widgetDrag('move')}
        onPointerUp={() => {
          if (dragging.current) window.snap.widgetDrag('end')
          dragging.current = false
        }}
        onLostPointerCapture={() => {
          if (dragging.current) window.snap.widgetDrag('end')
          dragging.current = false
        }}
      >
        {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="h-[3px] w-[3px] rounded-full bg-fg-3" />)}
      </span>
      {order.map((a, n) => (
        <button
          key={a}
          {...dnd(a)}
          aria-label={n === 0 ? `${META[a].label} (default)` : META[a].label}
          title={tip(a)}
          onClick={() => (onAct?.(), window.snap.widget(a))}
          className={
            n === 0
              ? 'mr-1 flex h-8 w-[132px] shrink-0 cursor-pointer items-center gap-2 rounded-full bg-accent pr-3 pl-3 text-xs font-semibold whitespace-nowrap text-white shadow-sm hover:bg-accent-hover active:scale-[.98]'
              : BTN
          }
        >
          <Icon d={META[a].icon} />
          {n === 0 && <span>{META[a].label}</span>}
        </button>
      ))}
      <span className="mx-1 h-5 w-px bg-line" />
      {FIXED.map((i) => (
        <button key={i.action} aria-label={i.label} title={i.label} onClick={() => (onAct?.(), window.snap.widget(i.action))} className={BTN}>
          <Icon d={i.icon} />
        </button>
      ))}
    </div>
  )
}

/** Round floating button: click = the default capture, drag = move, point at it, right-click or long-press = menu. */
function Round() {
  const [open, setOpen] = useState(false)
  const [dir, setDir] = useState({ up: false, left: false })
  const drag = useRef<{ x: number; y: number; moved: boolean; long: boolean } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const press = useRef<number | undefined>(undefined)
  const openRef = useRef(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const expand = async (v: boolean, focus = false) => {
    if (openRef.current === v) return
    openRef.current = v
    const d = await window.snap.widgetExpand(v)
    setDir(d)
    setOpen(v)
    if (v && focus) requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus())
  }
  const later = (v: boolean, ms: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => expand(v), ms)
  }
  useEffect(() => () => (window.clearTimeout(timer.current), window.clearTimeout(press.current)), [])

  const { order, dnd } = useOrder()
  const act = (a: WidgetAction | 'settings' | 'hide') => {
    window.clearTimeout(timer.current)
    expand(false)
    window.snap.widget(a)
  }

  const endDrag = () => {
    window.clearTimeout(press.current)
    const d = drag.current
    drag.current = null
    if (d?.moved) window.snap.widgetDrag('end')
  }

  const button = (
    <button
      aria-label={`SnapMark: click for ${META[order[0]].label}, drag to move, right-click for more`}
      aria-haspopup="menu"
      aria-expanded={open}
      title={tip(order[0])}
      className="grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full bg-[#141a22] shadow-[0_2px_8px_rgba(0,0,0,.45)] ring-2 ring-white/80 transition-transform hover:scale-105 active:scale-95"
      onContextMenu={(e) => (e.preventDefault(), expand(true, true))}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') (e.preventDefault(), expand(true, true))
        else if (e.key === 'Escape') expand(false)
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.screenX, y: e.screenY, moved: false, long: false }
        window.clearTimeout(timer.current)
        // long press (touch, pen) opens the menu
        press.current = window.setTimeout(() => drag.current && !drag.current.moved && ((drag.current.long = true), expand(true, true)), 500)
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
          window.clearTimeout(press.current)
          expand(false)
        }
        window.snap.widgetDrag('move')
      }}
      onPointerUp={() => {
        window.clearTimeout(press.current)
        const d = drag.current
        if (d && !d.moved && !d.long) {
          drag.current = null
          act(order[0])
        } else endDrag()
      }}
      onLostPointerCapture={endDrag}
    >
      <Logo className="h-12 w-12" />
    </button>
  )

  const MI = 'flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-accent-fg'
  const menu = open && (
    <div
      ref={menuRef}
      role="menu"
      className="pop-in flex w-[138px] flex-col gap-0.5 rounded-xl border border-line-strong bg-surface p-1 text-fg shadow-[0_4px_16px_rgba(0,0,0,.35)]"
      onKeyDown={(e) => {
        const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLElement)
        if (e.key === 'ArrowDown') (e.preventDefault(), items[(i + 1) % items.length]?.focus())
        else if (e.key === 'ArrowUp') (e.preventDefault(), items[(i - 1 + items.length) % items.length]?.focus())
        else if (e.key === 'Escape') expand(false)
      }}
    >
      {order.map((a, n) => (
        <button key={a} role="menuitem" {...dnd(a)} title={tip(a)} onClick={() => act(a)}
          className={`${MI} ${n === 0 ? 'bg-accent font-semibold text-white hover:bg-accent-hover' : 'hover:bg-hover'}`}>
          {META[a].label}
        </button>
      ))}
      <span className="mx-1 my-0.5 h-px bg-line" />
      {FIXED.map((i) => (
        <button key={i.action} role="menuitem" onClick={() => act(i.action)} className={`${MI} hover:bg-hover`}>
          {i.action === 'hide' ? 'Hide widget' : i.label}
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

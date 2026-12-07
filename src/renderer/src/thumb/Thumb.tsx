import { useEffect, useRef, useState, type ReactNode } from 'react'

type Data = { path: string; thumb: string; size: { width: number; height: number } }

const I = (d: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const ACTIONS = [
  { id: 'edit', label: 'Edit', key: 'E', icon: I(<><path d="M10.5 2.5l3 3L6 13H3v-3z" /><path d="M9 4l3 3" /></>) },
  { id: 'copy', label: 'Copy', key: 'C', icon: I(<><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" /></>) },
  { id: 'pin', label: 'Pin to screen', key: 'P', icon: I(<><path d="M9.5 2.5l4 4-2 1-2.5 2.5.5 3-1.5 1-6-6 1-1.5 3 .5L8.5 4.5z" /><path d="M5 11l-2.5 2.5" /></>) },
  { id: 'folder', label: 'Show in folder', key: 'F', icon: I(<path d="M1.5 4.5v8h13v-7H8L6.5 3.5h-5z" />) }
] as const
const LIFE = 6000 // ms on screen, unless the pointer is on it

/** The floating thumbnail after a capture: drag it into a chat, mail or folder, or pick an action. Closes by itself. */
export default function Thumb() {
  const [d, setD] = useState<Data>()
  const [hover, setHover] = useState(false)
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => void window.snap.init().then(setD), [])
  useEffect(() => {
    window.clearTimeout(timer.current)
    if (!hover) timer.current = window.setTimeout(() => window.snap.thumb('close'), LIFE)
    return () => window.clearTimeout(timer.current)
  }, [hover])
  const act = (id: (typeof ACTIONS)[number]['id'] | 'close') => {
    if (id === 'copy') (setCopied(true), setTimeout(() => setCopied(false), 1500))
    window.snap.thumb(id)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return act('close')
      const a = ACTIONS.find((x) => x.key === e.code.replace('Key', ''))
      if (a) act(a.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!d) return null
  const name = d.path.split(/[\\/]/).pop()

  return (
    <div
      className="pop-in group relative h-full w-full overflow-hidden rounded-xl border border-line-strong bg-surface shadow-[0_8px_24px_rgba(0,0,0,.28)]"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <img
        src={d.thumb}
        alt={`Capture ${name}, ${d.size.width} × ${d.size.height}. Drag it into another app.`}
        draggable
        onDragStart={(e) => (e.preventDefault(), window.snap.thumbDrag())}
        onDoubleClick={() => act('edit')}
        className="h-full w-full cursor-grab object-cover active:cursor-grabbing"
      />
      <div className={`absolute inset-0 flex flex-col justify-between bg-black/45 p-2 transition-opacity duration-150 ${hover ? 'opacity-100' : 'opacity-0'}`}>
        <div className="flex items-start justify-between gap-2">
          <span className="truncate rounded-sm bg-black/50 px-1.5 py-0.5 text-xs text-white">{copied ? 'Copied' : `${d.size.width} × ${d.size.height}`}</span>
          <button aria-label="Close (Esc)" title="Close · Esc" onClick={() => act('close')}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70">
            {I(<path d="M4 4l8 8M12 4l-8 8" />)}
          </button>
        </div>
        <div className="flex items-center justify-center gap-1.5">
          {ACTIONS.map((a) => (
            <button key={a.id} aria-label={`${a.label} (${a.key})`} title={`${a.label} · ${a.key}`} onClick={() => act(a.id)}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-[#1b1f24] shadow-sm hover:bg-white">
              {a.icon}
            </button>
          ))}
        </div>
        <span className="text-center text-xs text-white/90">Drag into any app</span>
      </div>
    </div>
  )
}

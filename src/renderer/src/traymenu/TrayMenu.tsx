import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Logo from '../Logo'
import { Icon, ICONS, Switch } from '../ui'

type Data = { version: string; edit: string; quick: string; full: string; widget: boolean; paused: boolean; newer: string; recent: { path: string; thumb: string }[] }

const ITEM = 'flex h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-fg hover:bg-hover focus-visible:bg-hover focus-visible:outline-none'
const KBD = 'font-mono text-xs text-fg-2'
const Sep = () => <div role="separator" className="mx-1 my-1 h-px bg-line" />

/** The tray icon's right-click menu (its own window; main closes it when it loses focus). ↑/↓ move, Enter picks, Esc closes. */
export default function TrayMenu() {
  const [d, setD] = useState<Data>()
  const [upd, setUpd] = useState<{ text: string; newer?: boolean; busy?: boolean }>()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // a version found by an earlier check shows at once, with Update now
    const show = (nd: Data) => (setD(nd), setUpd(nd.newer ? { text: `Version ${nd.newer} is available`, newer: true } : undefined))
    window.snap.init().then((nd) => nd && show(nd as Data))
    window.snap.onTrayData((nd) => show(nd as Data)) // the window is reused: fresh data on every open
  }, [])
  // main sizes the window to the menu
  useLayoutEffect(() => {
    if (box.current) window.snap.traySize(box.current.getBoundingClientRect().height + 16)
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return window.snap.trayMenu('close')
      const items = [...(box.current?.querySelectorAll<HTMLElement>('[data-item]') ?? [])]
      const i = items.indexOf(document.activeElement as HTMLElement)
      const go = (n: number) => (e.preventDefault(), items[(n + items.length) % items.length]?.focus())
      if (e.key === 'ArrowDown') go(i + 1)
      else if (e.key === 'ArrowUp') go(i < 0 ? items.length - 1 : i - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(items.length - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  if (!d) return null
  const send = window.snap.trayMenu

  const check = async () => {
    setUpd({ text: 'Checking for updates…', busy: true })
    const r = await window.snap.checkUpdate()
    setUpd(r.error ? { text: "Couldn't check for updates" } : r.newer ? { text: `Version ${r.latest} is available`, newer: true } : { text: `Up to date (${d.version})` })
  }
  const install = async () => {
    setUpd({ text: 'Downloading…', newer: true, busy: true })
    window.snap.onUpdateProgress((pct) => setUpd({ text: pct < 100 ? `Downloading… ${pct}%` : 'Installing – SnapMark will restart', newer: true, busy: true }))
    const err = await window.snap.installUpdate()
    if (err) setUpd({ text: err, newer: true })
  }
  const item = (label: ReactNode, icon: ReactNode, onClick: () => void, key?: string, strong = false) => (
    <button data-item role="menuitem" className={ITEM} onClick={onClick}>
      <span className={strong ? 'text-accent-fg' : 'text-fg-2'}><Icon d={icon} /></span>
      <span className={`flex-1 ${strong ? 'font-semibold' : ''}`}>{label}</span>
      {key && key !== 'Not set' && <kbd className={KBD}>{key}</kbd>}
    </button>
  )

  return (
    // bottom-aligned: the window opens above the tray icon; p-2 leaves room for the shadow
    <div className="flex h-full flex-col justify-end p-2 text-sm text-fg select-none">
      <div ref={box} role="menu" aria-label="SnapMark" className="flex w-[300px] flex-col rounded-xl border border-line-strong bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,.24)]">
        <div className="flex items-center gap-3 px-3 pt-2 pb-2">
          <Logo className="h-7 w-7 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">SnapMark</span>
            <span className="text-xs leading-snug break-words text-fg-2" role="status">{upd?.text ?? `Version ${d.version}`}</span>
          </div>
          {/* the install runs in the main process, so it carries on if the menu closes */}
          <button
            data-item
            className="h-8 cursor-pointer rounded-lg px-2 text-xs font-semibold whitespace-nowrap text-accent-fg hover:bg-hover disabled:cursor-default disabled:text-fg-3 disabled:hover:bg-transparent"
            disabled={upd?.busy}
            onClick={upd?.newer ? install : check}
          >
            {upd?.newer ? 'Update now' : 'Check for updates'}
          </button>
        </div>
        <Sep />
        {item('Capture & edit', ICONS.region, () => send('edit'), d.edit, true)}
        {item('Capture & copy', ICONS.copy, () => send('quick'), d.quick)}
        {item('Full screen', ICONS.full, () => send('full'), d.full)}
        {item('Scrolling capture', ICONS.scroll, () => send('scroll'))}
        {item('Capture in 5 seconds', ICONS.timer, () => send('delay', 5))}
        {d.recent.length > 0 && (
          <>
            <Sep />
            <div className="px-3 pt-1 pb-1 text-xs text-fg-2">Recent captures</div>
            <div className="flex gap-1.5 px-2 pb-1.5">
              {d.recent.map((r) => (
                <button key={r.path} data-item title={r.path.split(/[\\/]/).pop()} onClick={() => send('recent', r.path)}
                  className="h-12 min-w-0 flex-1 cursor-pointer overflow-hidden rounded-lg border border-line hover:border-accent focus-visible:border-accent">
                  <img src={r.thumb} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </>
        )}
        <Sep />
        {item('Open SnapForge', ICONS.forge, () => send('forge'))}
        {item('Open image in SnapForge…', ICONS.image, () => send('editor-open'))}
        {item('Open captures folder', ICONS.folder, () => send('library'))}
        {item('Settings…', ICONS.settings, () => send('settings'))}
        <Sep />
        <div className="flex h-9 items-center gap-3 px-3">
          <span className="flex-1">Floating widget</span>
          <Switch size="sm" on={d.widget} label="Show the floating widget" onChange={(v) => (setD({ ...d, widget: v }), send('widget', v))} />
        </div>
        <div className="flex h-9 items-center gap-3 px-3">
          <span className="flex-1">Pause hotkeys</span>
          <Switch size="sm" on={d.paused} label="Pause hotkeys" onChange={(v) => (setD({ ...d, paused: v }), send('pause', v))} />
        </div>
        <Sep />
        {item('Quit SnapMark', ICONS.quit, () => send('quit'))}
      </div>
    </div>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import type { WidgetStyle } from '../../../shared/keys'
import Logo from '../Logo'

type Data = { version: string; edit: string; quick: string; widget: boolean; style: WidgetStyle; login: boolean }

const ITEM = 'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-[#eef1f5] focus-visible:bg-[#eef1f5] focus-visible:outline-none'
const KBD = "font-['Cascadia_Mono',Consolas,monospace] text-[12px] text-[#57606a]"
const Sep = () => <div className="mx-1 my-1 h-px bg-[#eceef1]" />
const short = (k: string) => k.replace('PrintScreen', 'PrtSc')

function Icon({ d, color = '#57606a' }: { d: ReactNode; color?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {d}
    </svg>
  )
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`flex h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 ${on ? 'justify-end bg-[#1f6feb]' : 'justify-start bg-[#8b949e]'}`}
    >
      <span className="h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.3)]" />
    </button>
  )
}

/** The tray icon's right-click menu (its own window; main closes it when it loses focus). */
export default function TrayMenu() {
  const [d, setD] = useState<Data>()
  const [upd, setUpd] = useState<{ text: string; newer?: boolean; busy?: boolean }>()
  useEffect(() => {
    window.snap.init().then(setD)
    window.snap.onTrayData((nd) => (setD(nd as Data), setUpd(undefined))) // the window is reused: fresh data on every open
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && window.snap.trayMenu('close')
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  if (!d) return null
  const send = window.snap.trayMenu

  const check = async () => {
    setUpd({ text: 'Checking…', busy: true })
    const r = await window.snap.checkUpdate()
    setUpd(r.error ? { text: r.error } : r.newer ? { text: `${r.latest} is available`, newer: true } : { text: `Up to date (${d.version})` })
  }
  const install = async () => {
    setUpd({ text: 'Downloading…', newer: true, busy: true })
    window.snap.onUpdateProgress((pct) => setUpd({ text: pct < 100 ? `Downloading ${pct}%…` : 'Installing…', newer: true, busy: true }))
    const err = await window.snap.installUpdate()
    if (err) setUpd({ text: err, newer: true })
  }

  return (
    // bottom-aligned: the window opens above the tray icon; p-2 leaves room for the shadow
    <div className="flex h-full flex-col justify-end p-2 font-['Segoe_UI_Variable_Text','Segoe_UI',system-ui,sans-serif] text-[13.5px] text-[#1b1f24] select-none">
      <div className="flex w-[300px] flex-col rounded-[10px] border border-[#d0d4da] bg-white p-1.5 shadow-[0_6px_16px_rgba(16,24,40,.22)]">
        <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5">
          <Logo className="h-7 w-7 shrink-0" />
          <div className="flex flex-1 flex-col">
            <span className="font-semibold">SnapMark</span>
            <span className="text-[12px] text-[#57606a]">{upd?.text ?? `Version ${d.version}`}</span>
          </div>
          {/* the install runs in the main process, so it carries on if the menu closes */}
          <button
            className="cursor-pointer whitespace-nowrap rounded px-1.5 py-1 text-[12px] font-semibold text-[#1f6feb] hover:bg-[#eef4ff] disabled:cursor-default disabled:text-[#8c959f] disabled:hover:bg-transparent"
            disabled={upd?.busy}
            onClick={upd?.newer ? install : check}
          >
            {upd?.newer ? 'Update now' : 'Check for updates'}
          </button>
        </div>
        <Sep />

        <button className={ITEM} onClick={() => send('edit')}>
          <Icon color="#1f6feb" d={<path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" />} />
          <span className="flex-1 font-semibold">Capture + edit in SnapForge</span>
          <kbd className={KBD}>{short(d.edit)}</kbd>
        </button>
        <button className={ITEM} onClick={() => send('quick')}>
          <Icon d={<><rect x="4" y="3" width="9" height="11" rx="1.5" /><path d="M6 1.5h5" /></>} />
          <span className="flex-1">Quick capture to clipboard</span>
          <kbd className={KBD}>{short(d.quick)}</kbd>
        </button>
        <button className={ITEM} onClick={() => send('full')}>
          <Icon d={<><rect x="1.5" y="2.5" width="13" height="9" rx="1" /><path d="M5.5 14h5M8 11.5V14" /></>} />
          <span className="flex-1">Full screen</span>
        </button>
        <Sep />

        <button className={ITEM} onClick={() => send('editor-last')}>
          <Icon d={<><path d="M10.5 2.5l3 3L6 13H3v-3z" /><path d="M9 4l3 3" /></>} />
          <span className="flex-1">Open last capture in SnapForge</span>
        </button>
        <button className={ITEM} onClick={() => send('editor-open')}>
          <Icon d={<><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><circle cx="5.5" cy="6" r="1.2" /><path d="M14.5 11l-4-4-6 6.5" /></>} />
          <span className="flex-1">Open image in SnapForge…</span>
        </button>
        <Sep />

        <div className="flex h-9 items-center gap-2.5 px-2.5">
          <span className="flex-1">Floating widget</span>
          <Switch on={d.widget} label="Show floating widget" onChange={(v) => (setD({ ...d, widget: v }), send('widget', v))} />
        </div>
        <div role="group" aria-label="Widget style" className="mx-2.5 mt-0.5 mb-1.5 grid grid-cols-3 gap-1 rounded-lg bg-[#f0f2f5] p-[3px]">
          {([['round', 'Round'], ['bar', 'Bar'], ['edge', 'Auto-hide']] as const).map(([id, label]) => {
            const on = d.style === id
            return (
              <button
                key={id}
                aria-pressed={on}
                onClick={() => (setD({ ...d, style: id, widget: true }), send('style', id))}
                className={`h-[30px] cursor-pointer rounded-md text-[12.5px] ${on ? 'bg-white font-semibold shadow-[0_1px_3px_rgba(0,0,0,.15)]' : 'hover:bg-[#e3e7ed]'}`}
              >
                {label}
              </button>
            )
          })}
        </div>
        <button className={ITEM} onClick={() => send('reset')}>
          <Icon d={<><circle cx="8" cy="8" r="2.5" /><path d="M8 1v3M8 12v3M1 8h3M12 8h3" /></>} />
          <span className="flex-1">Bring widget back to screen</span>
        </button>
        <Sep />

        <button className={ITEM} onClick={() => send('library')}>
          <Icon d={<path d="M1.5 4.5v8h13v-7H8L6.5 3.5h-5z" />} />
          <span className="flex-1">Open captures folder</span>
        </button>
        <button className={ITEM} onClick={() => send('settings')}>
          <Icon d={<><circle cx="8" cy="8" r="2.2" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" /></>} />
          <span className="flex-1">Settings…</span>
        </button>
        <div className="flex h-9 items-center gap-2.5 px-2.5">
          <span className="flex-1">Start at sign-in</span>
          <Switch on={d.login} label="Start SnapMark at sign-in" onChange={(v) => (setD({ ...d, login: v }), send('login', v))} />
        </div>
        <Sep />

        <button className={`${ITEM} text-[#b42318]`} onClick={() => send('quit')}>
          <Icon color="currentColor" d={<><path d="M8 1.5v6" /><path d="M4.5 3.8a5.5 5.5 0 1 0 7 0" /></>} />
          <span className="flex-1">Quit SnapMark</span>
        </button>
      </div>
    </div>
  )
}

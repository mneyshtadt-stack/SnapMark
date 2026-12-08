import { useEffect, useRef, useState, type ReactNode } from 'react'
import { hotkeyProblem, keyName, shortKey, type After, type Capture, type Hotkey, type HotkeyName, type WidgetStyle } from '../../../shared/keys'
import Logo from '../Logo'
import { Icon, ICONS, Switch } from '../ui'

type Data = Record<HotkeyName, Hotkey> & { capture: Capture; login: boolean; widgetStyle: WidgetStyle; version: string; library: string; libraryLabel: string }
const MODIFIERS = new Set([16, 17, 18, 91, 92, 93])

const KEYS: { id: HotkeyName; label: string; hint: string }[] = [
  { id: 'edit', label: 'Capture & edit', hint: 'Area or window, then SnapForge' },
  { id: 'quick', label: 'Capture & copy', hint: 'Area or window, no editor' },
  { id: 'full', label: 'Full screen', hint: 'This screen, then SnapForge' }
]
const STYLES: { id: WidgetStyle; label: string; hint: string }[] = [
  { id: 'bar', label: 'Button bar', hint: 'Every capture button in one floating row.' },
  { id: 'round', label: 'Round button', hint: 'Click to capture, point at it for the menu.' },
  { id: 'edge', label: 'Auto-hide bar', hint: 'A thin tab at the top edge. Rest the pointer on it to open.' }
]
// [id, button, hint]; Capture & edit always opens SnapForge, this is for every other capture
const AFTER: [After, string, string][] = [
  ['thumb', 'Show thumbnail', 'A preview pops up in the corner for 6 s: drag it into a chat, or click to edit'],
  ['editor', 'Open SnapForge', 'Every capture opens in SnapForge for editing'],
  ['copy', 'Copy only', 'Just copied to the clipboard, nothing pops up'],
]

const H2 = 'm-0 text-sm font-semibold text-fg'
const CARD = 'flex flex-col divide-y divide-line rounded-xl border border-line bg-surface'
const ROW = 'flex min-h-14 items-center gap-3 px-4 py-2'
const BTN = 'h-8 shrink-0 cursor-pointer rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg hover:bg-hover disabled:cursor-default disabled:opacity-50'
const LINK = 'flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-accent-fg hover:bg-hover'

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className={ROW}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm text-fg">{title}</span>
        {hint && <span className="text-xs text-fg-2">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

/** Mini picture of a widget style, as on its card. */
function Preview({ id }: { id: WidgetStyle }) {
  return (
    <div className="relative h-16 overflow-hidden rounded-lg bg-sunken" aria-hidden="true">
      {id === 'round' && <Logo className="absolute top-3.5 right-3.5 h-[34px] w-[34px] rounded-full shadow-[0_2px_6px_rgba(0,0,0,.3),0_0_0_2px_#fff]" />}
      {id === 'bar' && (
        <div className="absolute inset-x-2.5 top-5 flex h-6 items-center gap-1 rounded-full border border-line-strong bg-surface px-1.5">
          <span className="h-4 w-10 rounded-full bg-accent" />
          {[0, 1, 2].map((i) => <span key={i} className="h-1.5 flex-1 rounded-full bg-fg-3" />)}
        </div>
      )}
      {id === 'edge' && (
        <>
          <div className="absolute top-0 left-1/2 -ml-6 h-2 w-12 rounded-b-[5px] bg-accent" />
          <svg viewBox="0 0 16 16" className="absolute top-6 left-1/2 -ml-[7px] h-3.5 w-3.5 fill-fg">
            <path d="M3 1l10 6-4.5 1.2L11 14l-2 1-2.4-5.6L3 12z" />
          </svg>
        </>
      )}
    </div>
  )
}

/** SnapMark settings. Every change applies at once; hotkeys are checked first. */
export default function Settings() {
  const [d, setD] = useState<Data>()
  const [recording, setRecording] = useState<HotkeyName | null>(null)
  const [errors, setErrors] = useState<Partial<Record<HotkeyName, string>>>({})
  const [update, setUpdate] = useState<{ text: string; newer?: boolean; busy?: boolean }>()
  const [confirmReset, setConfirmReset] = useState(false)
  const before = useRef<Hotkey | null>(null)
  const winKey = useRef<(k: Hotkey) => void>(undefined) // set each render: it needs the current state

  useEffect(() => {
    // a quiet check each time Settings opens, so Update now is there without clicking Check for updates first
    const quietCheck = () => window.snap.checkUpdate().then((r) => r.newer && setUpdate((u) => (u?.busy ? u : { text: `Version ${r.latest} is available`, newer: true })))
    window.snap.init().then(setD)
    window.snap.onSettingsOpen((v) => (setD(v as Data), quietCheck())) // this window was loaded hidden, ahead of time
    window.snap.onHotkeyKey((k) => winKey.current?.(k))
  }, [])
  if (!d) return null // every hook goes above this line (React error 310 blanked Settings in 2.13.1/2.13.2)

  const set = async <K extends keyof Data>(key: K, value: Data[K], apply: string = key) => {
    setD({ ...d, [key]: value })
    return window.snap.setSetting(apply, value)
  }
  const setCapture = (patch: Partial<Capture>) => set('capture', { ...d.capture, ...patch })

  // Click a box, press the shortcut. Tab moves on, Esc cancels, Backspace/Delete clears. PrintScreen only arrives as key-up.
  const record = (name: HotkeyName) => async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return
    e.preventDefault()
    if (e.key === 'Escape') {
      if (before.current) setD({ ...d, [name]: before.current })
      setErrors({ ...errors, [name]: '' })
      return e.currentTarget.blur()
    }
    if (MODIFIERS.has(e.keyCode) || (e.type === 'keyup' && e.keyCode !== 44)) return
    if (e.type === 'keydown' && e.keyCode === 44) return
    const clear = (e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    const k: Hotkey = clear ? [0, 0] : [(e.ctrlKey ? 2 : 0) | (e.altKey ? 1 : 0) | (e.shiftKey ? 4 : 0) | (e.metaKey ? 8 : 0), e.keyCode]
    await apply(name, k, e.currentTarget) // React clears currentTarget once the handler yields
  }
  const apply = async (name: HotkeyName, k: Hotkey, box: HTMLInputElement) => {
    const problem = hotkeyProblem(k)
    if (problem) return setErrors({ ...errors, [name]: problem })
    const err = await set(name, k)
    setErrors({ ...errors, [name]: err })
    if (err) setD((x) => x && { ...x, [name]: before.current ?? x[name] })
    else box.blur()
  }

  // Win+key never reaches the page (Windows keeps Win+Shift+S and the like): the helper reports it instead
  winKey.current = (k) => {
    const box = document.activeElement
    if (recording && box instanceof HTMLInputElement) apply(recording, k, box)
  }

  const check = async () => {
    setUpdate({ text: 'Checking for updates…', busy: true })
    const r = await window.snap.checkUpdate()
    if (r.error) setUpdate({ text: "Couldn't check for updates. Check your connection and try again." })
    else setUpdate(r.newer ? { text: `Version ${r.latest} is available`, newer: true } : { text: 'SnapMark is up to date' })
  }
  const install = async () => {
    setUpdate({ text: 'Downloading…', newer: true, busy: true })
    window.snap.onUpdateProgress((pct) => setUpdate({ text: pct < 100 ? `Downloading… ${pct}%` : 'Installing – SnapMark will restart', newer: true, busy: true }))
    const err = await window.snap.installUpdate()
    if (err) setUpdate({ text: err, newer: true })
  }
  const restore = async () => {
    setConfirmReset(false)
    await window.snap.setSetting('defaults', true)
    setD({ ...(await window.snap.settingsData()) })
    setErrors({})
  }

  return (
    <div className="flex h-screen flex-col bg-surface-2/80 text-sm text-fg select-none">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
        <section className="flex flex-col gap-2">
          <h2 className={H2}>Hotkeys</h2>
          <div className="grid grid-cols-3 gap-3">
            {KEYS.map(({ id, label, hint }) => (
              <label key={id} className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-semibold">{label}</span>
                <input
                  readOnly
                  value={recording === id ? '' : shortKey(d[id]).replaceAll('+', ' + ')}
                  placeholder="Press a shortcut…"
                  aria-describedby={`${id}-hint`}
                  aria-invalid={!!errors[id]}
                  onFocus={() => ((before.current = d[id]), setRecording(id), window.snap.hotkeysPause(true))}
                  onBlur={() => (setRecording(null), window.snap.hotkeysPause(false))}
                  onKeyDown={record(id)}
                  onKeyUp={record(id)}
                  className={`h-10 min-w-0 cursor-pointer rounded-lg border bg-surface text-center text-sm font-semibold placeholder:font-sans placeholder:font-normal placeholder:text-accent-fg focus:outline-none ${
                    errors[id] ? 'border-danger' : recording === id ? 'border-accent ring-[3px] ring-accent/20' : 'border-line-strong hover:border-fg-3'
                  }`}
                />
                <span id={`${id}-hint`} className={`text-xs ${errors[id] ? 'text-danger' : 'text-fg-2'}`}>{errors[id] || hint}</span>
              </label>
            ))}
          </div>
          <p className="m-0 text-xs text-fg-2">Click a box, then press the new shortcut. Esc cancels, Backspace clears. Use Ctrl, Alt or Win with letters and numbers.</p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={H2}>Capture</h2>
          <div className={CARD}>
            <Row title="After each capture" hint={AFTER.find(([id]) => id === d.capture.after)?.[2]}>
              <div role="group" aria-label="After each capture" className="flex gap-1 rounded-lg bg-sunken p-1">
                {AFTER.map(([id, label]) => (
                  <button key={id} aria-pressed={d.capture.after === id} onClick={() => setCapture({ after: id })}
                    className={`h-8 cursor-pointer rounded-lg px-2.5 text-xs whitespace-nowrap ${d.capture.after === id ? 'bg-surface font-semibold shadow-sm' : 'text-fg-2 hover:bg-hover'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </Row>
            <Row title="Save every capture" hint={d.capture.save ? d.libraryLabel : 'Captures go to the clipboard only'}>
              {d.capture.save && (
                <button className={BTN} onClick={() => window.snap.chooseLibrary().then((r) => r && setD({ ...d, ...r }))} title={d.library}>
                  Change folder…
                </button>
              )}
              <Switch on={d.capture.save} label="Save every capture" onChange={(v) => setCapture({ save: v })} />
            </Row>
            <Row title="File type">
              <div role="group" aria-label="File type" className="flex gap-1 rounded-lg bg-sunken p-1">
                {(['png', 'jpg'] as const).map((f) => (
                  <button key={f} aria-pressed={d.capture.format === f} onClick={() => setCapture({ format: f })}
                    className={`h-8 w-14 cursor-pointer rounded-lg text-xs ${d.capture.format === f ? 'bg-surface font-semibold shadow-sm' : 'text-fg-2 hover:bg-hover'}`}>
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
            </Row>
            <Row title="Magnifier while selecting" hint="Hold Alt to hide it for one capture">
              <Switch on={d.capture.loupe} label="Magnifier while selecting" onChange={(v) => setCapture({ loupe: v })} />
            </Row>
            <Row title="Include the mouse pointer">
              <Switch on={d.capture.cursor} label="Include the mouse pointer" onChange={(v) => setCapture({ cursor: v })} />
            </Row>
            <Row title="Capture sound">
              <Switch on={d.capture.sound} label="Capture sound" onChange={(v) => setCapture({ sound: v })} />
            </Row>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className={H2}>Floating widget</h2>
            <button className={LINK} onClick={() => window.snap.trayMenu('reset')}>Reset widget position</button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {STYLES.map((s) => {
              const on = d.widgetStyle === s.id
              return (
                <button key={s.id} aria-pressed={on} onClick={() => set('widgetStyle', s.id)}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border bg-surface p-2 pb-3 text-left ${
                    on ? 'border-accent shadow-[0_0_0_2px_var(--color-accent)]' : 'border-line hover:border-fg-3'
                  }`}>
                  <Preview id={s.id} />
                  <span className="text-sm font-semibold">{s.label}</span>
                  <span className="text-xs leading-snug text-fg-2">{s.hint}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={H2}>General</h2>
          <div className={CARD}>
            <Row title="Start SnapMark when I sign in">
              <Switch on={d.login} label="Start SnapMark when I sign in" onChange={(v) => set('login', v)} />
            </Row>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className={H2}>About</h2>
          <div className={CARD}>
            <div className={ROW}>
              <Logo className="h-10 w-10 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">SnapMark {d.version}</span>
                <span className="truncate text-xs text-fg-2" role="status">{update?.text ?? 'Free and open source (MIT)'}</span>
              </div>
              {update?.newer ? (
                <button className={`${BTN} border-accent bg-accent font-semibold text-white hover:bg-accent-hover`} disabled={update.busy} onClick={install}>Update now</button>
              ) : (
                <button className={BTN} disabled={update?.busy} onClick={check}>Check for updates</button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1 p-2">
              <button className={LINK} onClick={() => window.snap.openLink('notes')}><Icon d={ICONS.news} />What's new in {d.version}</button>
              <button className={LINK} onClick={() => window.snap.openLink('issues')}><Icon d={ICONS.bug} />Report a problem</button>
              <button className={LINK} onClick={() => window.snap.openLink('idea')}><Icon d={ICONS.idea} />Suggest a feature</button>
              <button className={LINK} onClick={() => window.snap.openLink('repo')}><Icon d={ICONS.github} />SnapMark on GitHub</button>
            </div>
          </div>
        </section>
      </div>

      <div className="flex items-center gap-2 border-t border-line bg-surface-2 px-6 py-3">
        {confirmReset ? (
          <>
            <span className="text-sm">Reset hotkeys, capture options and widget style?</span>
            <button className={BTN} onClick={restore}>Reset</button>
            <button className={BTN} onClick={() => setConfirmReset(false)}>Cancel</button>
          </>
        ) : (
          <button className="h-8 cursor-pointer rounded-lg px-3 text-sm text-fg-2 hover:bg-hover" onClick={() => setConfirmReset(true)}>Restore defaults</button>
        )}
        <div className="flex-1" />
        <span className="text-xs text-fg-3">Changes apply right away</span>
        <button className="h-8 min-w-20 cursor-pointer rounded-lg border border-accent bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover" onClick={() => window.close()}>
          Done
        </button>
      </div>
    </div>
  )
}


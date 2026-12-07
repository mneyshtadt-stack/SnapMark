import { useEffect, useState } from 'react'
import { DEFAULT_KEYS, keyName, type Hotkey, type WidgetStyle } from '../../../shared/keys'
import Logo from '../Logo'

type Keys = { edit: Hotkey; quick: Hotkey }
const MODIFIERS = new Set([16, 17, 18, 91, 92, 93])

const STYLES: { id: WidgetStyle; label: string; hint: string }[] = [
  { id: 'bar', label: 'Button bar', hint: 'All capture buttons in one floating row (default).' },
  { id: 'round', label: 'Round button', hint: 'Drag anywhere. Click to capture, point for the menu.' },
  { id: 'edge', label: 'Button bar, auto-hide', hint: 'A small tab at the top edge. Point to open.' }
]

const H2 = 'm-0 text-[12px] font-semibold uppercase tracking-[.06em] text-[#57606a]'
const SECONDARY = 'h-9 rounded-md border border-[#c4c9d0] bg-white px-4 text-[13px] text-[#1b1f24] hover:bg-[#f3f4f6]'

/** Mini picture of a widget style, as on its card. */
function Preview({ id }: { id: WidgetStyle }) {
  return (
    <div className="relative h-16 overflow-hidden rounded-md bg-[#eef1f5]" aria-hidden="true">
      {id === 'round' && (
        <Logo className="absolute top-3.5 right-3.5 h-[34px] w-[34px] rounded-full shadow-[0_2px_6px_rgba(0,0,0,.3),0_0_0_2px_#fff]" />
      )}
      {id === 'bar' && (
        <div className="absolute inset-x-2.5 top-[21px] flex h-[22px] items-center gap-1 rounded-md bg-[#1f2328] px-1.5">
          <span className="h-2.5 w-1.5 border-l-2 border-dotted border-[#8b949e]" />
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1.5 flex-1 rounded-full bg-[#57606a]" />
          ))}
        </div>
      )}
      {id === 'edge' && (
        <>
          <div className="absolute top-0 left-1/2 -ml-6 h-2 w-12 rounded-b-[5px] bg-[#1f6feb]" />
          <div className="absolute top-[18px] left-1/2 -ml-px h-[22px] w-0.5 bg-[#8b949e]" />
          <svg viewBox="0 0 16 16" className="absolute top-[38px] left-1/2 -ml-[7px] h-3.5 w-3.5" fill="#1b1f24">
            <path d="M3 1l10 6-4.5 1.2L11 14l-2 1-2.4-5.6L3 12z" />
          </svg>
        </>
      )}
    </div>
  )
}

/** Click a box, press the new combination. Main pauses the global hotkeys while this window is open. */
export default function Settings() {
  const [keys, setKeys] = useState<Keys>()
  const [login, setLogin] = useState(true)
  const [library, setLibrary] = useState('')
  const [style, setStyle] = useState<WidgetStyle>('bar')
  const [error, setError] = useState('')
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<{ text: string; newer?: boolean; busy?: boolean }>()

  useEffect(() => {
    window.snap.init().then((s: Keys & { login: boolean; widgetStyle: WidgetStyle; version: string; library: string }) => {
      setLibrary(s.library)
      setKeys({ edit: s.edit, quick: s.quick })
      setLogin(s.login)
      setStyle(s.widgetStyle)
      setVersion(s.version)
    })
  }, [])
  if (!keys) return null

  // keyCode is the Windows virtual-key code; PrintScreen only arrives as key-up.
  const record = (name: keyof Keys) => (e: React.KeyboardEvent) => {
    e.preventDefault()
    if (MODIFIERS.has(e.keyCode) || (e.type === 'keyup' && e.keyCode !== 44)) return
    const mods = (e.ctrlKey ? 2 : 0) | (e.altKey ? 1 : 0) | (e.shiftKey ? 4 : 0)
    setKeys({ ...keys, [name]: [mods, e.keyCode] })
    setError('')
  }

  const save = () => {
    if (keys.edit.join() === keys.quick.join()) return setError('The two hotkeys must be different.')
    window.snap.saveSettings({ ...keys, login, widgetStyle: style })
  }

  const check = async () => {
    setUpdate({ text: 'Checking GitHub…' })
    const r = await window.snap.checkUpdate()
    if (r.error) setUpdate({ text: r.error })
    else setUpdate(r.newer ? { text: `Version ${r.latest} is available`, newer: true } : { text: 'You have the latest version' })
  }

  const install = async () => {
    setUpdate({ text: 'Downloading…', newer: true, busy: true })
    window.snap.onUpdateProgress((pct) => setUpdate({ text: pct < 100 ? `Downloading ${pct}%…` : 'Installing - SnapMark restarts by itself', newer: true, busy: true }))
    const err = await window.snap.installUpdate()
    if (err) setUpdate({ text: err, newer: true })
  }

  return (
    <div className="flex h-screen flex-col bg-white font-['Segoe_UI_Variable_Text','Segoe_UI',system-ui,sans-serif] text-[14px] text-[#1b1f24] select-none">
      <div className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-6 py-5"> {/* scrolls on small screens; the buttons stay */}
        <section className="flex flex-col gap-2.5">
          <h2 className={H2}>Hotkeys</h2>
          <div className="grid grid-cols-2 gap-3">
            {(['edit', 'quick'] as const).map((name) => (
              <label key={name} className="flex flex-col gap-1.5">
                <span className="font-semibold">{name === 'edit' ? 'Capture + edit' : 'Quick capture'}</span>
                <input
                  readOnly
                  value={keyName(keys[name]).replaceAll('+', ' + ')}
                  onKeyDown={record(name)}
                  onKeyUp={record(name)}
                  className="h-10 rounded-md border border-[#c4c9d0] bg-[#f6f8fa] text-center font-['Cascadia_Mono',Consolas,monospace] text-[14px] font-semibold focus:border-[#1f6feb] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#1f6feb]/15"
                />
              </label>
            ))}
          </div>
          <p className="m-0 text-[12.5px] text-[#57606a]">Click a box, then press the new keys. Works even for keys other apps use.</p>
          {error && <p className="m-0 text-[12.5px] font-semibold text-[#c62828]">{error}</p>}
        </section>

        <section className="flex flex-col gap-2.5">
          <h2 className={H2}>Floating widget</h2>
          <div className="grid grid-cols-3 gap-2.5">
            {STYLES.map((s) => {
              const on = style === s.id
              return (
                <button
                  key={s.id}
                  aria-pressed={on}
                  onClick={() => setStyle(s.id)}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-lg bg-white px-2 pt-2 pb-2.5 text-left ${
                    on ? 'border-2 border-[#1f6feb] shadow-[0_0_0_3px_rgba(31,111,235,.15)]' : 'm-px border border-[#d0d4da] hover:border-[#8b949e]'
                  }`}
                >
                  <Preview id={s.id} />
                  <span className="text-[13px] font-semibold">{s.label}</span>
                  <span className="text-[12px] leading-[1.35] text-[#57606a]">{s.hint}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2.5">
          <h2 className={H2}>General</h2>
          <div className="flex min-h-11 items-center gap-3">
            <button
              role="switch"
              aria-checked={login}
              aria-label="Start SnapMark when I sign in"
              onClick={() => setLogin(!login)}
              className={`flex h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 ${login ? 'justify-end bg-[#1f6feb]' : 'justify-start bg-[#8b949e]'}`}
            >
              <span className="h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.3)]" />
            </button>
            <span>Start SnapMark when I sign in</span>
          </div>
          <div className="flex min-h-11 items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <span>Save captures to</span>
              <span className="truncate text-[12.5px] text-[#57606a]" title={library}>{library}</span>
            </div>
            <button
              className="shrink-0 rounded-md border border-[#d0d7de] bg-white px-3 py-1.5 hover:bg-[#f3f4f6]"
              onClick={() => window.snap.chooseLibrary().then((d) => d && setLibrary(d))}
            >
              Change…
            </button>
          </div>
        </section>

        <section className="flex items-center gap-3 rounded-lg bg-[#f6f8fa] px-3.5 py-3">
          <Logo className="h-10 w-10 shrink-0" />
          <div className="flex flex-1 flex-col gap-0.5">
            <span className="font-semibold">SnapMark {version}</span>
            <span className="text-[12.5px] text-[#57606a]">{update?.text ?? 'Installed version'}</span>
          </div>
          {update?.newer ? (
            <button className={SECONDARY} disabled={update.busy} onClick={install}>Update now</button>
          ) : (
            <button className={SECONDARY} onClick={check}>Check for updates</button>
          )}
        </section>
      </div>

      <div className="flex items-center gap-2 border-t border-[#eceef1] bg-[#fafbfc] px-6 py-3.5">
        <button
          className="h-9 cursor-pointer rounded-md px-3 text-[13px] text-[#57606a] hover:bg-[#eef1f5]"
          onClick={() => {
            setKeys({ ...DEFAULT_KEYS })
            setStyle('bar')
            setError('')
          }}
        >
          Restore defaults
        </button>
        <div className="flex-1" />
        <button className={`${SECONDARY} min-w-[88px]`} onClick={() => window.close()}>Cancel</button>
        <button className="h-9 min-w-[88px] cursor-pointer rounded-md border border-[#1f6feb] bg-[#1f6feb] px-4 text-[13px] font-semibold text-white hover:bg-[#1a5fd0]" onClick={save}>
          Save
        </button>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { DEFAULT_KEYS, keyName, type Hotkey } from '../../../shared/keys'

type Keys = { edit: Hotkey; quick: Hotkey }
const MODIFIERS = new Set([16, 17, 18, 91, 92, 93])

/** Click a box, press the new combination. Main pauses the global hotkeys while this window is open. */
export default function Settings() {
  const [keys, setKeys] = useState<Keys>()
  const [login, setLogin] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    window.snap.init().then((s: Keys & { login: boolean }) => {
      setKeys({ edit: s.edit, quick: s.quick })
      setLogin(s.login)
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
    window.snap.saveSettings({ ...keys, login })
  }

  const btn = 'w-24 border border-[#adadad] bg-[#e1e1e1] py-1 text-[13px] hover:bg-[#e5f1fb] hover:border-[#0078d7]'
  return (
    <div className="flex h-full flex-col gap-2 bg-[#f0f0f0] p-3 text-[13px]">
      {(['edit', 'quick'] as const).map((name) => (
        <div key={name} className="flex items-center justify-between gap-3">
          <span>{name === 'edit' ? 'Capture + edit' : 'Quick capture'}</span>
          <input
            readOnly value={keyName(keys[name])} onKeyDown={record(name)} onKeyUp={record(name)}
            className="w-56 border border-[#adadad] bg-white px-2 py-1 text-center focus:border-[#0078d7] focus:outline-none"
          />
        </div>
      ))}
      <p className="text-gray-500">Click a box, then press the keys (e.g. Ctrl+Shift+S).</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={login} onChange={(e) => setLogin(e.target.checked)} />
        Start SnapMark when I sign in
      </label>
      {error && <p className="text-red-600">{error}</p>}
      <div className="mt-auto flex justify-center gap-2">
        <button className={btn} onClick={save}>Save</button>
        <button className={btn} onClick={() => setKeys({ ...DEFAULT_KEYS })}>Defaults</button>
        <button className={btn} onClick={() => window.close()}>Cancel</button>
      </div>
    </div>
  )
}

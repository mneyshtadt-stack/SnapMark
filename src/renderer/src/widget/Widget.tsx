/** Floating always-on-top capture bar. The empty strip on the left drags it. */
export default function Widget() {
  const b = 'no-drag rounded px-2.5 py-1 text-[13px] text-white hover:bg-white/20'
  return (
    <div className="drag flex h-full items-center gap-0.5 rounded-lg bg-[#1f2328]/90 px-1.5 shadow-lg select-none">
      <span className="mr-1 text-white/40" title="Drag to move">⋮⋮</span>
      <button className={b} title="Select a region or window, then edit" onClick={() => window.snap.widget('edit')}>Region</button>
      <button className={b} title="Whole screen, then edit" onClick={() => window.snap.widget('full')}>Full</button>
      <button className={b} title="Region to clipboard, no editor" onClick={() => window.snap.widget('quick')}>Quick</button>
      <button className={b} title="Hotkeys and options" onClick={() => window.snap.widget('settings')}>⚙</button>
      <button className={b} title="Hide (show again from the tray icon)" onClick={() => window.snap.widget('hide')}>✕</button>
    </div>
  )
}

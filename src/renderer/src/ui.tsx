import type { ReactNode } from 'react'

/** On/off switch (Windows 11 style), with a focus ring and hover state. */
export function Switch({ on, label, onChange, size = 'md' }: { on: boolean; label: string; onChange: (v: boolean) => void; size?: 'sm' | 'md' }) {
  const s = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const k = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`flex ${s} shrink-0 cursor-pointer items-center rounded-full border px-[3px] transition-colors ${
        on ? 'justify-end border-accent bg-accent hover:bg-accent-hover' : 'justify-start border-fg-3 bg-transparent hover:bg-hover'
      }`}
    >
      <span className={`${k} rounded-full transition-transform ${on ? 'bg-white' : 'bg-fg-2'}`} />
    </button>
  )
}

/** 16 px line icon on the 16-unit grid, 1.5 stroke (Fluent weight). */
export const Icon = ({ d, className = 'h-4 w-4 shrink-0' }: { d: ReactNode; className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
)

// shared icon drawings, so the widget, tray menu and thumbnail show the same picture for the same action
export const ICONS = {
  region: <path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" />,
  full: <><rect x="1.5" y="2.5" width="13" height="9" rx="1" /><path d="M5.5 14h5M8 11.5V14" /></>,
  copy: <><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" /></>,
  forge: <><path d="M10.5 2.5l3 3L6 13H3v-3z" /><path d="M9 4l3 3" /></>,
  image: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><circle cx="5.5" cy="6" r="1.2" /><path d="M14.5 11l-4-4-6 6.5" /></>,
  timer: <><circle cx="8" cy="9" r="5.5" /><path d="M8 6v3l2 1.5M6.5 1.5h3" /></>,
  scroll: <><rect x="3.5" y="1.5" width="9" height="13" rx="1.5" /><path d="M8 4.5v6.5M5.5 8.5L8 11l2.5-2.5" /></>,
  folder: <path d="M1.5 4.5v8h13v-7H8L6.5 3.5h-5z" />,
  settings: <><circle cx="8" cy="8" r="2.2" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" /></>,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  quit: <><path d="M8 1.5v6" /><path d="M4.5 3.8a5.5 5.5 0 1 0 7 0" /></>,
  bug: <><rect x="4.5" y="5" width="7" height="8.5" rx="3.5" /><path d="M8 5v8.5M2 8h2.5M11.5 8H14M2.5 12l2-1M13.5 12l-2-1M6 3.5L5 2M10 3.5l1-1.5" /></>,
  idea: <><path d="M6 12.5h4M6.5 14.5h3M8 1.5a4.5 4.5 0 0 0-2.5 8.2V11h5V9.7A4.5 4.5 0 0 0 8 1.5z" /></>,
  news: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M4.5 6h7M4.5 8.5h7M4.5 11h4" /></>,
  github: <path d="M6 13.5c-3 .9-3-1.5-4-2M10 15v-2.2c0-.6-.1-1.1-.5-1.5 1.9-.2 3.5-.9 3.5-3.8a3 3 0 0 0-.8-2 2.8 2.8 0 0 0-.1-2s-.7-.2-2.1.8a7.3 7.3 0 0 0-3.9 0C4.7 3.3 4 3.5 4 3.5a2.8 2.8 0 0 0-.1 2 3 3 0 0 0-.8 2c0 2.9 1.6 3.6 3.5 3.8-.4.4-.5.9-.5 1.5V15" />,
  pause: <><rect x="4" y="3" width="2.5" height="10" rx=".8" /><rect x="9.5" y="3" width="2.5" height="10" rx=".8" /></>
}

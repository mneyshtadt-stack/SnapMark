// Hotkeys are [mods, vk]: mods Alt=1 Ctrl=2 Shift=4 Win=8, vk = Windows virtual-key code (same format as v1 config.json).
// [0, 0] = not set.
export type Hotkey = [number, number]
export type HotkeyName = 'edit' | 'quick' | 'full'
export const HOTKEYS: HotkeyName[] = ['edit', 'quick', 'full']
/** What happens after a capture (it is always copied to the clipboard). */
export type After = 'editor' | 'thumb' | 'copy'
export interface Capture {
  after: After // hotkey/tray "Capture & edit" always opens SnapForge; this is for "Capture & copy"
  save: boolean // also save to the captures folder
  format: 'png' | 'jpg'
  cursor: boolean // draw the mouse pointer into the capture
  sound: boolean
  loupe: boolean // magnifier while selecting
}
export const DEFAULT_CAPTURE: Capture = { after: 'thumb', save: true, format: 'png', cursor: false, sound: false, loupe: true }
export interface Config {
  edit: Hotkey
  quick: Hotkey
  full: Hotkey
  capture: Capture
  widget: { visible: boolean; style: WidgetStyle; order: WidgetAction[]; x?: number; y?: number }
  /** captures folder; unset = Pictures\SnapMark */
  library?: string
}

/** round = floating button with hover menu; bar = row of buttons with a drag handle;
 *  edge = that bar hidden as a thin tab at the top of the screen, sliding out on hover. */
export type WidgetStyle = 'round' | 'bar' | 'edge'
export const isWidgetStyle = (v: unknown): v is WidgetStyle => v === 'round' || v === 'bar' || v === 'edge'

/** The widget's capture buttons, left to right; the first is the default (blue in the bar, the round button's click). */
export type WidgetAction = 'edit' | 'full' | 'quick' | 'forge'
export const WIDGET_ACTIONS: WidgetAction[] = ['edit', 'full', 'quick', 'forge']
/** A saved order: known actions once each, in the saved order, then any missing ones in the default order. */
export function widgetOrder(v: unknown): WidgetAction[] {
  const saved = (Array.isArray(v) ? v : []).filter((a, i, all): a is WidgetAction => WIDGET_ACTIONS.includes(a) && all.indexOf(a) === i)
  return [...saved, ...WIDGET_ACTIONS.filter((a) => !saved.includes(a))]
}

export const DEFAULT_KEYS: Record<HotkeyName, Hotkey> = { edit: [0, 44], quick: [2, 44], full: [4, 44] }

// keys that may be a hotkey on their own: PrintScreen, Pause, ScrollLock, F1-F24. Anything else needs Ctrl, Alt or Win,
// or the global hook would swallow it in every app (a plain Tab or letter would stop working everywhere).
const BARE = (vk: number) => vk === 44 || vk === 19 || vk === 145 || (vk >= 0x70 && vk <= 0x87)
const MODIFIER_VK = new Set([16, 17, 18, 91, 92, 93, 160, 161, 162, 163, 164, 165])
/** Why a hotkey can't be used, or '' when it can. [0, 0] (not set) is fine. */
export function hotkeyProblem([mods, vk]: Hotkey): string {
  if (mods === 0 && vk === 0) return ''
  if (MODIFIER_VK.has(vk) || vk <= 0) return 'Press a key, not only Ctrl, Alt, Shift or Win'
  if (!(mods & 0b1011) && !BARE(vk)) return 'Use Ctrl, Alt or Win with that key'
  return ''
}
const isKey = (v: unknown): v is Hotkey =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0 && n < 256) && v[0] < 16 && !hotkeyProblem(v as Hotkey)

/** Parses config.json text; anything missing or broken falls back to defaults. */
export function parseConfig(text: string | null): Config {
  let d: Record<string, unknown> = {}
  try {
    const parsed = text ? JSON.parse(text) : {}
    if (parsed && typeof parsed === 'object') d = parsed
  } catch {
    /* corrupt file: defaults */
  }
  const w = (d.widget ?? {}) as Config['widget']
  const c = (d.capture ?? {}) as Partial<Capture>
  return {
    edit: isKey(d.edit) ? d.edit : DEFAULT_KEYS.edit,
    quick: isKey(d.quick) ? d.quick : DEFAULT_KEYS.quick,
    full: isKey(d.full) ? d.full : DEFAULT_KEYS.full,
    capture: {
      after: c.after === 'editor' || c.after === 'copy' || c.after === 'thumb' ? c.after : DEFAULT_CAPTURE.after,
      save: c.save !== false,
      format: c.format === 'jpg' ? 'jpg' : 'png',
      cursor: c.cursor === true,
      sound: c.sound === true,
      loupe: c.loupe !== false
    },
    widget: {
      visible: w.visible !== false,
      style: isWidgetStyle(w.style) ? w.style : 'bar',
      order: widgetOrder(w.order),
      x: Number.isFinite(w.x) ? w.x : undefined,
      y: Number.isFinite(w.y) ? w.y : undefined
    },
    library: typeof d.library === 'string' && d.library.trim() ? d.library.trim() : undefined
  }
}

/** True when version a ("2.10.0") is later than b ("2.9.1"). */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}

const NAMES: Record<number, string> = {
  44: 'PrintScreen', 32: 'Space', 13: 'Enter', 9: 'Tab', 27: 'Esc', 8: 'Backspace', 45: 'Insert', 46: 'Delete',
  36: 'Home', 35: 'End', 33: 'PageUp', 34: 'PageDown', 19: 'Pause', 145: 'ScrollLock',
  37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 192: '`', 189: '-', 187: '=', 219: '[', 221: ']',
  220: '\\', 186: ';', 222: "'", 188: ',', 190: '.', 191: '/'
}

export function keyName([mods, vk]: Hotkey): string {
  if (!mods && !vk) return 'Not set'
  const parts = ([[8, 'Win'], [2, 'Ctrl'], [1, 'Alt'], [4, 'Shift']] as const).filter(([b]) => mods & b).map(([, n]) => n)
  let k = NAMES[vk]
  if (!k && vk >= 0x70 && vk <= 0x87) k = `F${vk - 0x6f}`
  if (!k && ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a))) k = String.fromCharCode(vk)
  if (!k && vk >= 96 && vk <= 105) k = `Num${vk - 96}`
  return [...parts, k ?? `Key${vk}`].join('+')
}

/** Short form for menus and tooltips: PrtSc instead of PrintScreen. */
export const shortKey = (k: Hotkey) => keyName(k).replace('PrintScreen', 'PrtSc')

/** capture name for a time: "SnapMark 2026-12-07 10.15.00", plus " – <app>" when known. */
export function captureName(d: Date, app = '') {
  const p = (v: number) => String(v).padStart(2, '0')
  const safe = app.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  return `SnapMark ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}${safe ? ` – ${safe}` : ''}`
}
/** The first of name.ext, name 2.ext, name 3.ext ... that `exists` says is free. */
export function freeName(name: string, ext: string, exists: (f: string) => boolean) {
  for (let i = 1; ; i++) {
    const f = `${name}${i > 1 ? ` ${i}` : ''}.${ext}`
    if (!exists(f)) return f
  }
}

// Hotkeys are [mods, vk]: mods Alt=1 Ctrl=2 Shift=4, vk = Windows virtual-key code (same format as v1 config.json).
export type Hotkey = [number, number]
export interface Config {
  edit: Hotkey
  quick: Hotkey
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

export const DEFAULT_KEYS: { edit: Hotkey; quick: Hotkey } = { edit: [0, 44], quick: [2, 44] }

const isKey = (v: unknown): v is Hotkey =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0 && n < 256)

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
  return {
    edit: isKey(d.edit) ? d.edit : DEFAULT_KEYS.edit,
    quick: isKey(d.quick) ? d.quick : DEFAULT_KEYS.quick,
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
  const parts = ([[2, 'Ctrl'], [1, 'Alt'], [4, 'Shift']] as const).filter(([b]) => mods & b).map(([, n]) => n)
  let k = NAMES[vk]
  if (!k && vk >= 0x70 && vk <= 0x87) k = `F${vk - 0x6f}`
  if (!k && ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a))) k = String.fromCharCode(vk)
  if (!k && vk >= 96 && vk <= 105) k = `Num${vk - 96}`
  return [...parts, k ?? `Key${vk}`].join('+')
}

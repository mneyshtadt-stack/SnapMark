import { describe, expect, it } from 'vitest'
import { cleanPrint, DEFAULT_PRINT, printLayout } from './print'

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6

describe('print layout', () => {
  it('fits one picture inside the margins, centred', () => {
    const l = printLayout(DEFAULT_PRINT, 1000, 500)
    expect(l.page).toEqual([210, 297])
    expect(l.cells).toHaveLength(1)
    const c = l.cells[0]
    expect(close(c.w, 186)).toBe(true) // 210 - 2 x 12
    expect(close(c.h, 93)).toBe(true)
    expect(close(c.x, 12)).toBe(true)
    expect(close(c.y + c.h / 2, 297 / 2)).toBe(true)
  })
  it('turns the page for landscape', () => expect(printLayout({ ...DEFAULT_PRINT, landscape: true }, 10, 10).page).toEqual([297, 210]))
  it('tiles copies in a grid with gaps, each inside its own cell', () => {
    const l = printLayout({ ...DEFAULT_PRINT, cols: 2, rows: 3, gap: 6, margins: [10, 10, 10, 10] }, 400, 300)
    expect(l.cells).toHaveLength(6)
    const cw = (190 - 6) / 2
    expect(close(l.cells[1].x - l.cells[0].x, cw + 6)).toBe(true)
    for (const c of l.cells) {
      expect(c.x).toBeGreaterThanOrEqual(10 - 1e-9)
      expect(c.x + c.w).toBeLessThanOrEqual(200 + 1e-9)
      expect(c.y + c.h).toBeLessThanOrEqual(287 + 1e-9)
    }
  })
  it('prints at a scale of its screen size, and shrinks only when it would not fit', () => {
    const small = printLayout({ ...DEFAULT_PRINT, fit: false, scale: 100 }, 96, 96)
    expect(close(small.cells[0].w, 25.4)).toBe(true) // 96 px = one inch
    expect(small.shrunk).toBe(false)
    const big = printLayout({ ...DEFAULT_PRINT, fit: false, scale: 100 }, 4000, 1000)
    expect(close(big.cells[0].w, 186)).toBe(true)
    expect(big.shrunk).toBe(true)
  })
  it('has no cells when margins and gaps leave no room', () => expect(printLayout({ ...DEFAULT_PRINT, cols: 10, gap: 50 }, 10, 10).cells).toEqual([]))
  it('cleans options from outside', () => {
    expect(cleanPrint({ paper: 'X', cols: 99, rows: -3, margins: [1, 2], scale: 'big', gap: NaN })).toEqual({ ...DEFAULT_PRINT, cols: 10, rows: 1 })
    expect(cleanPrint(null)).toEqual(DEFAULT_PRINT)
  })
})

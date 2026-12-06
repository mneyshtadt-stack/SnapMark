import { describe, expect, it } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { drawOp, nextStep, render, type Op } from './render'
import { isNewer, keyName, parseConfig, DEFAULT_KEYS } from '../../../shared/keys'

const blank = () => {
  const c = createCanvas(200, 200)
  const ctx = c.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 200, 200)
  return { c, ctx, pixels: () => Buffer.from(ctx.getImageData(0, 0, 200, 200).data) }
}
const op = (kind: Op['kind'], pts: number[], extra: Partial<Op> = {}): Op => ({ kind, color: '#ff0000', width: 4, pts, ...extra })

describe('render', () => {
  it.each([
    op('arrow', [10, 10, 150, 150]), op('rect', [20, 20, 80, 80]), op('ellipse', [20, 20, 80, 80]),
    op('line', [0, 0, 199, 199]), op('pen', [5, 5, 50, 80, 120, 30]), op('text', [30, 30], { text: 'Hi' }),
    op('highlight', [50, 50, 10, 10]), op('step', [100, 100], { n: 1 })
  ])('$kind changes pixels', (o) => {
    const b = blank()
    const before = b.pixels()
    drawOp(b.ctx, o)
    expect(b.pixels().equals(before)).toBe(false)
  })

  it('blur pixelates detail and ignores an empty box', () => {
    const b = blank()
    drawOp(b.ctx, op('line', [0, 0, 199, 199], { color: 'black', width: 3 }))
    const lined = b.pixels()
    drawOp(b.ctx, op('blur', [5, 5, 5, 5]))
    expect(b.pixels().equals(lined)).toBe(true)
    drawOp(b.ctx, op('blur', [0, 0, 100, 100]))
    expect(b.pixels().equals(lined)).toBe(false)
  })

  it('render with no ops reproduces the base', () => {
    const src = blank()
    const out = blank()
    render(out.ctx, src.c as unknown as CanvasImageSource, [])
    expect(out.pixels().equals(src.pixels())).toBe(true)
  })

  it('numbers steps in order', () => {
    expect(nextStep([])).toBe(1)
    expect(nextStep([op('step', [1, 1], { n: 1 }), op('rect', [0, 0, 1, 1]), op('step', [2, 2], { n: 2 })])).toBe(3)
  })
})

describe('keys', () => {
  it('names hotkeys', () => {
    expect(keyName(DEFAULT_KEYS.quick)).toBe('Ctrl+PrintScreen')
    expect(keyName([1, 0x53])).toBe('Alt+S')
    expect(keyName([0, 0x7b])).toBe('F12')
  })
  it('parses config with fallbacks', () => {
    expect(parseConfig(null).edit).toEqual(DEFAULT_KEYS.edit)
    expect(parseConfig('{broken').quick).toEqual(DEFAULT_KEYS.quick)
    const c = parseConfig('{"edit":[0,44],"quick":[6,44]}') // v1 file keeps working
    expect(c.edit).toEqual([0, 44])
    expect(c.widget.visible).toBe(true)
    expect(parseConfig('{"edit":[0,999]}').edit).toEqual(DEFAULT_KEYS.edit)
    expect(parseConfig(null).widget.style).toBe('round')
    expect(parseConfig('{"widget":{"style":"bar"}}').widget.style).toBe('bar')
    expect(parseConfig('{"widget":{"style":"huge"}}').widget.style).toBe('round')
  })
  it('compares versions', () => {
    expect(isNewer('2.10.0', '2.9.1')).toBe(true)
    expect(isNewer('2.2.0', '2.2.0')).toBe(false)
    expect(isNewer('2.1.1', '2.2.0')).toBe(false)
  })
})

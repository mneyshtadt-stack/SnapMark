import { describe, expect, it } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { arrange, blockSize, bounds, dragFrame, drawOp, frame, hit, ink, moveOp, nextStep, pictures, POLYS, render, resizeBy, resizeOp, sanitizeOps, stepLabel, topHit, type Op } from './render'
import { adjust, applyMask, beautify, border, crop, cutOut, erase, forOcr, maskInput, flip, floodFill, resize, rotate90, shadow, skew } from './image'
import { captureName, freeName, hotkeyProblem, isNewer, keyName, parseConfig, widgetOrder, DEFAULT_CAPTURE, DEFAULT_KEYS } from '../../../shared/keys'
import { selRect } from '../overlay/Overlay'
import { matchFrames, Stitcher, type Frame } from '../../../shared/stitch'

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
    op('highlight', [50, 50, 10, 10]), op('step', [100, 100], { n: 1 }),
    op('callout', [20, 20, 150, 150], { text: 'Note' }), op('stamp', [100, 100], { text: '★' }),
    op('rect', [20, 20, 80, 80], { fill: true, opacity: 0.5 }), op('spotlight', [50, 50, 120, 120]), op('rect', [20, 20, 120, 60], { rot: 0.6 })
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
    expect(nextStep([op('step', [1, 1], { n: 2 }), op('step', [2, 2], { n: 3 })])).toBe(4) // step 1 was deleted
  })
})

describe('selection', () => {
  const { ctx } = blank()
  const ops = [op('rect', [10, 10, 100, 100], { fill: true }), op('line', [0, 150, 190, 150]), op('callout', [120, 10, 60, 190], { text: 'Hi' })]
  it('finds the topmost op under a point', () => {
    expect(topHit(ctx, ops, 50, 50)).toBe(0)
    expect(topHit(ctx, ops, 100, 152)).toBe(1) // on the line, within its width
    expect(topHit(ctx, ops, 100, 170)).toBe(-1)
    expect(topHit(ctx, ops, 125, 15)).toBe(2) // callout bubble
  })
  it('moves every point', () => {
    expect(moveOp(op('pen', [1, 2, 3, 4]), 10, 20).pts).toEqual([11, 22, 13, 24])
  })
  it('picks readable text colour', () => {
    expect(ink('#ffcc00')).toBe('#000')
    expect(ink('#1f6feb')).toBe('#fff')
  })
})

describe('object editing', () => {
  const { ctx } = blank()
  it('resizes points from one frame to another', () => {
    const r = op('rect', [10, 10, 30, 50])
    const f = frame(ctx, r)
    expect(f).toEqual([10, 10, 20, 40])
    const to = dragFrame(f, 'se', 20, -20)
    expect(to).toEqual([10, 10, 40, 20])
    expect(resizeOp(r, f, to).pts).toEqual([10, 10, 50, 30])
  })
  it('scales text size instead of stretching it', () => {
    const t = op('text', [5, 5], { text: 'Hello', width: 4 })
    const f = frame(ctx, t)
    expect(resizeOp(t, f, [5, 5, f[2] * 2, f[3] * 2]).width).toBe(8)
  })
  it('hit-tests rotated shapes in their own frame', () => {
    const r = op('rect', [50, 95, 150, 105], { fill: true, rot: Math.PI / 2 }) // a wide bar turned upright
    expect(hit(ctx, r, 100, 60)).toBe(true)
    expect(hit(ctx, r, 60, 100)).toBe(false)
  })
  it('arranges the selection', () => {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((text) => op('text', [0, 0], { text }))
    const names = (r: { ops: Op[] }) => r.ops.map((o) => o.text).join('')
    expect(names(arrange([a, b, c, d], [1], 'front'))).toBe('acdb')
    expect(arrange([a, b, c, d], [1], 'front').sel).toEqual([3])
    expect(names(arrange([a, b, c, d], [2, 3], 'back'))).toBe('cdab')
    expect(names(arrange([a, b, c, d], [0], 'forward'))).toBe('bacd')
    expect(names(arrange([a, b, c, d], [0, 3], 'backward'))).toBe('abdc')
  })
  it('keeps only well-formed ops from files', () => {
    const ok = sanitizeOps([op('rect', [1, 2, 3, 4], { rot: 1 }), { kind: 'evil', color: 'x', width: 1, pts: [1, 2] }, { kind: 'rect', color: '#000', width: 'x', pts: [] }, null])
    expect(ok).toHaveLength(1)
    expect(ok[0].rot).toBe(1)
    expect(sanitizeOps('nope')).toEqual([])
  })
  it('draws a pasted picture in its box, keeps its proportions from a corner and only accepts picture data', () => {
    const red = createCanvas(10, 5)
    const g = red.getContext('2d')
    g.fillStyle = '#ff0000'
    g.fillRect(0, 0, 10, 5)
    const img = 'data:image/png;base64,AAAA'
    pictures.set(img, red as unknown as CanvasImageSource)
    const p = op('image', [50, 50, 90, 70], { img })
    const b = blank()
    drawOp(b.ctx, p)
    expect([...b.ctx.getImageData(70, 60, 1, 1).data]).toEqual([255, 0, 0, 255])
    expect([...b.ctx.getImageData(45, 60, 1, 1).data]).toEqual([255, 255, 255, 255])
    expect(topHit(b.ctx, [p], 70, 60)).toBe(0)
    expect(resizeBy(b.ctx, p, frame(b.ctx, p), 'se', 40, 0).pts).toEqual([50, 50, 130, 90])
    expect(resizeBy(b.ctx, p, frame(b.ctx, p), 'nw', -40, 0).pts).toEqual([10, 30, 90, 70])
    expect(resizeBy(b.ctx, p, frame(b.ctx, p), 'e', 40, 0).pts).toEqual([50, 50, 130, 70])
    expect(sanitizeOps([p])[0].img).toBe(img)
    expect(sanitizeOps([{ ...p, img: 'https://example.com/a.png' }, { ...p, img: undefined }])).toEqual([])
  })
  it('keeps the opposite side in place when resizing a rotated shape', () => {
    const r = op('rect', [50, 90, 150, 110], { rot: Math.PI / 2 }) // upright bar, centre (100, 100)
    const f = frame(ctx, r)
    // the w side of the bar sits at the top on screen once turned; dragging e (the bottom) must not move it
    const next = resizeBy(ctx, r, f, 'e', 40, 0)
    const top = (o: Op) => {
      const g = frame(ctx, o)
      const [cx, cy] = [g[0] + g[2] / 2, g[1] + g[3] / 2]
      return [Math.round(cx - (g[1] + g[3] / 2 - cy)), Math.round(cy + (g[0] - cx))] // w-edge midpoint rotated 90 deg
    }
    expect(top(next)).toEqual(top(r))
    expect(frame(ctx, next)[2]).toBe(140)
  })
  it('dashes lines and draws arrowheads at both ends', () => {
    const solid = blank()
    drawOp(solid.ctx, op('line', [10, 100, 190, 100]))
    const dashed = blank()
    drawOp(dashed.ctx, op('line', [10, 100, 190, 100], { dash: 'dash' }))
    const row = (b: ReturnType<typeof blank>) => Array.from({ length: 180 }, (_, i) => b.ctx.getImageData(10 + i, 100, 1, 1).data[1] < 128).filter(Boolean).length
    expect(row(dashed)).toBeLessThan(row(solid) * 0.8)
    const one = blank()
    drawOp(one.ctx, op('arrow', [20, 100, 180, 100], { width: 3 }))
    const two = blank()
    drawOp(two.ctx, op('arrow', [20, 100, 180, 100], { width: 3, heads: 'both' }))
    const at = (b: ReturnType<typeof blank>) => b.ctx.getImageData(30, 103, 1, 1).data[1] // below the shaft, inside a start head
    expect(at(one)).toBe(255)
    expect(at(two)).toBeLessThan(128)
  })
  it('writes step numbers as letters and Roman numerals', () => {
    expect([1, 3, 26, 27, 28].map((n) => stepLabel(n, 'upper'))).toEqual(['A', 'C', 'Z', 'AA', 'AB'])
    expect(stepLabel(14, 'lower')).toBe('n')
    expect([4, 9, 14, 1994].map((n) => stepLabel(n, 'roman'))).toEqual(['IV', 'IX', 'XIV', 'MCMXCIV'])
    expect(stepLabel(7)).toBe('7')
  })
  it('keeps new style fields from files and drops bad ones', () => {
    const [a, b] = sanitizeOps([op('arrow', [0, 0, 9, 9], { dash: 'dot', heads: 'both' }), { ...op('step', [1, 1]), seq: 'evil', dash: 5 }])
    expect([a.dash, a.heads]).toEqual(['dot', 'both'])
    expect([b.seq, b.dash]).toEqual([undefined, undefined])
  })
  it('rounds box corners, outlines text and draws white callouts', () => {
    const sq = blank()
    drawOp(sq.ctx, op('rect', [20, 20, 120, 120], { fill: true }))
    const rd = blank()
    drawOp(rd.ctx, op('rect', [20, 20, 120, 120], { fill: true, round: true }))
    expect(sq.ctx.getImageData(21, 21, 1, 1).data[1]).toBe(0)
    expect(rd.ctx.getImageData(21, 21, 1, 1).data[1]).toBe(255) // the corner is cut off
    const plain = blank()
    drawOp(plain.ctx, op('text', [30, 30], { text: 'Hi', width: 8 }))
    const fx = blank()
    drawOp(fx.ctx, op('text', [30, 30], { text: 'Hi', width: 8, fx: 'both' }))
    expect(fx.pixels().equals(plain.pixels())).toBe(false)
    const hollow = blank()
    drawOp(hollow.ctx, op('callout', [20, 20, 150, 150], { text: 'Note', hollow: true }))
    const px = hollow.ctx.getImageData(25, 40, 1, 1).data // inside the bubble, left of the text
    expect([px[0], px[1], px[2]]).toEqual([255, 255, 255])
    const [r, t, c] = sanitizeOps([op('rect', [0, 0, 1, 1], { round: true }), op('text', [0, 0], { fx: 'both' }), { ...op('callout', [0, 0]), hollow: 'yes', fx: 'evil' }])
    expect([r.round, t.fx, c.hollow, c.fx]).toEqual([true, 'both', undefined, undefined])
  })
  it('magnify enlarges the middle', () => {
    const b = blank()
    drawOp(b.ctx, op('rect', [98, 98, 102, 102], { fill: true, color: '#000000' }))
    const before = b.pixels()
    drawOp(b.ctx, op('magnify', [60, 60, 140, 140], { width: 1 }))
    expect(b.pixels().equals(before)).toBe(false)
  })
})

describe('image operations', () => {
  const make = (w: number, h: number) => createCanvas(w, h) as unknown as HTMLCanvasElement
  const src = make(40, 20)
  it('changes size and shape', () => {
    expect([rotate90(src, true, make).width, rotate90(src, true, make).height]).toEqual([20, 40])
    expect(flip(src, true, make).width).toBe(40)
    expect(resize(src, 80, 40, make).height).toBe(40)
    expect(border(src, 5, '#000', make).width).toBe(50)
    expect(shadow(src, make).width).toBe(88)
    expect(crop(src, 30, 10, 50, 50, make)!.width).toBe(10)
    expect(crop(src, 39, 0, 5, 5, make)).toBeNull()
    // a small crop is enlarged 4x with a margin; a big image only gets the margin
    expect([forOcr(make(44, 16), make).width, forOcr(make(44, 16), make).height]).toEqual([256, 144])
    expect(forOcr(make(800, 600), make).width).toBe(820)
  })
  it('adjusts brightness and contrast like CSS, keeping alpha', () => {
    const c = make(2, 1)
    const g = c.getContext('2d')!
    g.fillStyle = 'rgb(100, 200, 0)'
    g.fillRect(0, 0, 1, 1)
    const px = (k: HTMLCanvasElement) => Array.from(k.getContext('2d')!.getImageData(0, 0, 2, 1).data)
    expect(px(adjust(c, 0, 0, make))).toEqual(px(c))
    expect(px(adjust(c, 50, 0, make)).slice(0, 3)).toEqual([150, 255, 0]) // x1.5, clamped
    expect(px(adjust(c, 0, 100, make)).slice(0, 3)).toEqual([72, 255, 0]) // (v - 127.5) x 2 + 127.5 = 72.5, rounded to even
    expect(px(adjust(c, -100, 0, make)).slice(0, 3)).toEqual([0, 0, 0])
    expect(px(adjust(c, 50, 0, make))[7]).toBe(0) // the transparent pixel stays transparent
  })
  it('cuts out a strip and joins the sides', () => {
    const c = make(100, 50)
    const x = c.getContext('2d')!
    x.fillStyle = '#ff0000'
    x.fillRect(0, 0, 100, 50)
    x.fillStyle = '#0000ff'
    x.fillRect(40, 0, 60, 50) // blue from column 40
    const out = cutOut(c, 20, 40, true, make)!
    expect([out.width, out.height]).toEqual([80, 50])
    expect(Array.from(out.getContext('2d')!.getImageData(20, 10, 1, 1).data.slice(0, 3))).toEqual([0, 0, 255])
    expect(cutOut(c, 0, 30, false, make)!.height).toBe(20)
    expect(cutOut(c, 0, 99, true, make)).toBeNull() // too little left
    expect(cutOut(c, 5, 5, true, make)).toBeNull()
  })
  it('fills an area of similar colour like Paint, and stops at its edges', () => {
    const c = make(20, 10)
    const x = c.getContext('2d')!
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 20, 10)
    x.fillStyle = '#000000'; x.fillRect(10, 0, 1, 10) // a wall at column 10
    x.fillStyle = '#fafafa'; x.fillRect(2, 2, 2, 2) // within tolerance: filled too
    const out = floodFill(c, 1, 1, '#ff0000', 24, make)
    const px = (X: number, Y: number) => Array.from(out.getContext('2d')!.getImageData(X, Y, 1, 1).data)
    expect(px(0, 0)).toEqual([255, 0, 0, 255])
    expect(px(3, 3)).toEqual([255, 0, 0, 255])
    expect(px(9, 9)).toEqual([255, 0, 0, 255])
    expect(px(10, 5)).toEqual([0, 0, 0, 255]) // the wall
    expect(px(15, 5)).toEqual([255, 255, 255, 255]) // behind the wall
    expect(Array.from(c.getContext('2d')!.getImageData(0, 0, 1, 1).data)).toEqual([255, 255, 255, 255]) // input untouched
    expect(Array.from(floodFill(c, 1, 1, '#ff0000', 0, make).getContext('2d')!.getImageData(3, 3, 1, 1).data)).toEqual([250, 250, 250, 255]) // tolerance 0
  })
  it('fills with transparency and erases to transparent', () => {
    const c = make(20, 10)
    const x = c.getContext('2d')!
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 20, 10)
    x.fillStyle = '#000000'; x.fillRect(10, 0, 1, 10)
    const out = floodFill(c, 1, 1, '', 24, make)
    const px = (k: typeof c, X: number, Y: number) => Array.from(k.getContext('2d')!.getImageData(X, Y, 1, 1).data)
    expect(px(out, 5, 5)[3]).toBe(0) // see-through
    expect(px(out, 15, 5)).toEqual([255, 255, 255, 255]) // behind the wall: kept
    expect(px(floodFill(out, 2, 2, '#ff0000', 24, make), 5, 5)).toEqual([255, 0, 0, 255]) // a transparent area fills again
    const e = erase(c, [2, 5, 8, 5], 4, make)
    expect(px(e, 5, 5)[3]).toBe(0)
    expect(px(e, 5, 0)).toEqual([255, 255, 255, 255]) // outside the stroke
    expect(px(erase(c, [15, 5], 4, make), 15, 5)[3]).toBe(0) // a click erases a dot
    expect(px(c, 5, 5)).toEqual([255, 255, 255, 255]) // input untouched
  })
  it('remove background: model input planes and the mask as alpha', () => {
    const c = make(40, 20)
    const x = c.getContext('2d')!
    x.fillStyle = '#ff0000'; x.fillRect(0, 0, 40, 20)
    const t = maskInput(c, 4, make)
    expect([t.length, t[0], t[16], t[32]]).toEqual([48, 0.5, -0.5, -0.5]) // R plane, then G, then B
    expect(applyMask(c, new Array(16).fill(0.4), 4, make)).toBeNull() // unsure everywhere (a landscape): nothing applied
    const mask = [0, 0.05, 1, 0.95, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1] // right half = subject
    const out = applyMask(c, mask, 4, make)!
    const px = (X: number, Y: number) => Array.from(out.getContext('2d')!.getImageData(X, Y, 1, 1).data)
    expect([out.width, out.height]).toEqual([40, 20])
    expect(px(2, 10)[3]).toBe(0) // background gone
    expect(px(37, 10)).toEqual([255, 0, 0, 255]) // subject kept as is
  })
  it('skews like Paint: the canvas grows by tan(angle) x the other side', () => {
    const c = make(100, 50)
    const k = skew(c, 45, 0, make)
    expect([k.width, k.height]).toEqual([150, 50])
    const k2 = skew(c, 0, -30, make)
    expect([k2.width, k2.height]).toEqual([100, Math.round(50 + Math.tan(Math.PI / 6) * 100)])
    expect([skew(c, 0, 0, make).width, skew(c, 0, 0, make).height]).toEqual([100, 50])
  })
})

describe('Paint shapes and strikethrough', () => {
  it('draws every outline inside its box and keeps it in projects', () => {
    for (const poly of POLYS) {
      const b = blank()
      drawOp(b.ctx, op('rect', [40, 40, 160, 160], { poly, fill: true }))
      const px = (X: number, Y: number) => Array.from(b.ctx.getImageData(X, Y, 1, 1).data)
      expect(px(10, 10), poly).toEqual([255, 255, 255, 255]) // outside the box
      expect(px(190, 190), poly).toEqual([255, 255, 255, 255])
      expect(Buffer.compare(b.pixels(), blank().pixels()), poly).not.toBe(0) // something was drawn
    }
    expect(sanitizeOps([op('rect', [0, 0, 9, 9], { poly: 'star5' }), op('rect', [0, 0, 9, 9], { poly: 'nope' as never }), op('ellipse', [0, 0, 9, 9], { poly: 'heart' })]).map((o) => o.poly)).toEqual(['star5', undefined, undefined])
  })
  it('strikes text through and keeps the flag', () => {
    const a = blank(), b = blank()
    drawOp(a.ctx, op('text', [20, 20], { text: 'Hello' }))
    drawOp(b.ctx, op('text', [20, 20], { text: 'Hello', strike: true }))
    expect(Buffer.compare(a.pixels(), b.pixels())).not.toBe(0)
    expect(sanitizeOps([op('text', [0, 0], { text: 'x', strike: true })])[0].strike).toBe(true)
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
    expect(parseConfig(null).widget.style).toBe('bar')
    expect(parseConfig('{"widget":{"style":"round"}}').widget.style).toBe('round')
    expect(parseConfig('{"widget":{"style":"huge"}}').widget.style).toBe('bar')
    expect(parseConfig('{"library":"D:/Shots"}').library).toBe('D:/Shots')
    expect(parseConfig(null).widget.order).toEqual(['edit', 'full', 'quick', 'forge'])
    expect(parseConfig('{"widget":{"order":["quick","edit"]}}').widget.order).toEqual(['quick', 'edit', 'full', 'forge'])
    expect(widgetOrder(['forge', 'forge', 'bogus', 7, 'full'])).toEqual(['forge', 'full', 'edit', 'quick'])
    expect(widgetOrder('quick')).toEqual(['edit', 'full', 'quick', 'forge'])
    expect(parseConfig('{"library":5}').library).toBeUndefined()
  })
  it('compares versions', () => {
    expect(isNewer('2.10.0', '2.9.1')).toBe(true)
    expect(isNewer('2.2.0', '2.2.0')).toBe(false)
    expect(isNewer('2.1.1', '2.2.0')).toBe(false)
  })
  it('arrow properties: head sizes, curve and shadow', () => {
    const b = blank()
    const pix = (o: Op) => {
      const t = blank()
      drawOp(t.ctx, o)
      return t.pixels()
    }
    // a zero end size draws no head, a bigger one draws more
    const plain = pix(op('arrow', [20, 100, 180, 100]))
    expect(pix(op('arrow', [20, 100, 180, 100], { s1: 0 })).equals(plain)).toBe(false)
    expect(pix(op('arrow', [20, 100, 180, 100], { s1: 2 })).equals(plain)).toBe(false)
    expect(pix(op('arrow', [20, 100, 180, 100], { shadow: true })).equals(plain)).toBe(false)
    // a curve through (100, 20): hit near its middle, not on the straight line it replaced
    const curved = op('arrow', [20, 100, 180, 100, 100, 20], { curve: true })
    expect(hit(b.ctx, curved, 100, 60)).toBe(true)
    expect(hit(b.ctx, curved, 100, 100)).toBe(false)
    expect(hit(b.ctx, op('arrow', [20, 100, 180, 100, 100, 20]), 100, 100)).toBe(true) // without `curve` the extra point is ignored
  })
  it('text: several lines, font, box and padding', () => {
    const b = blank()
    const one = bounds(b.ctx, op('text', [10, 10], { text: 'Hello' }))
    const two = bounds(b.ctx, op('text', [10, 10], { text: 'Hello\nworld' }))
    expect(two[3]).toBeGreaterThan(one[3] * 1.8)
    const boxed = bounds(b.ctx, op('text', [10, 10], { text: 'Hello', bg: '#ffff00', pad: 0.5 }))
    expect(boxed[2]).toBeGreaterThan(one[2] + 10)
    const before = b.pixels()
    drawOp(b.ctx, op('text', [10, 10], { text: 'Hi\nthere', bg: '#ffff00', line: '#0000ff', font: 'Georgia', italic: true, under: true, align: 'center' }))
    const d = b.ctx.getImageData(12, 12, 1, 1).data
    expect([d[0], d[1], d[2]]).toEqual([255, 255, 0]) // box fill in the padding
    expect(b.pixels().equals(before)).toBe(false)
  })
  it('callout: fill, outline and text colours', () => {
    const b = blank()
    drawOp(b.ctx, op('callout', [20, 20], { text: 'Note', bg: '#00ff00', line: '#0000ff', tc: '#ff0000' }))
    const d = b.ctx.getImageData(30, 40, 1, 1).data
    expect([d[0], d[1], d[2]]).toEqual([0, 255, 0])
  })
  it('keeps the rich property fields from a project and drops bad ones', () => {
    const [o] = sanitizeOps([{ kind: 'text', color: '#000', width: 4, pts: [1, 2], text: 'a', font: 'Georgia', bold: false, italic: true, under: true, align: 'right', bg: '#ffff00', line: '#000000', tc: '#fff', pad: 9, shadow: true, s0: -1, s1: 2, curve: true }])
    expect(o).toMatchObject({ font: 'Georgia', bold: false, italic: true, under: true, align: 'right', bg: '#ffff00', line: '#000000', tc: '#fff', pad: 2, shadow: true, s0: 0, s1: 2, curve: true })
    const [bad] = sanitizeOps([{ kind: 'text', color: '#000', width: 4, pts: [1, 2], font: 'Evil;font', align: 'middle', bg: 'url(x)' }])
    expect(bad.font).toBeUndefined()
    expect(bad.align).toBeUndefined()
    expect(bad.bg).toBeUndefined()
  })
  it('callout shapes each draw their own bubble and keep the text inside', () => {
    const shapes = ['round', 'rect', 'ellipse', 'cloud', 'thought', 'line'] as const
    const seen = new Set<string>()
    for (const shape of shapes) {
      const b = blank()
      const o = op('callout', [30, 30, 180, 190], { text: 'Hi', shape })
      drawOp(b.ctx, o)
      seen.add(b.pixels().toString('base64'))
      const [x, y, w, h] = bounds(b.ctx, o)
      expect(w).toBeGreaterThan(20)
      // the bubble is filled
      const d = b.ctx.getImageData(Math.round(x + w * 0.22), Math.round(y + h / 2), 1, 1).data // left of the words
      expect(d[0]).toBeGreaterThan(200)
      expect(d[1]).toBeLessThan(80)
    }
    expect(seen.size).toBe(shapes.length)
    const plain = bounds(blank().ctx, op('callout', [0, 0], { text: 'Hi' }))
    expect(bounds(blank().ctx, op('callout', [0, 0], { text: 'Hi', shape: 'cloud' }))[2]).toBeGreaterThan(plain[2] * 1.4)
    expect(sanitizeOps([{ kind: 'callout', color: '#000', width: 4, pts: [0, 0], shape: 'cloud' }])[0].shape).toBe('cloud')
    expect(sanitizeOps([{ kind: 'callout', color: '#000', width: 4, pts: [0, 0], shape: 'star' }])[0].shape).toBeUndefined()
  })
})

describe('recent strip labels', () => {
  it('shows the time today, Yesterday, else day.month', async () => {
    const { captureLabel } = await import('./Editor')
    const now = new Date(2026, 11, 7, 18, 0)
    expect(captureLabel('C:/x/capture_20261207_160256.png', now)).toBe('16:02')
    expect(captureLabel('C:/x/capture_20261206_090000.png', now)).toBe('Yesterday')
    expect(captureLabel('C:/x/capture_20261105_090000.png', now)).toBe('5.11')
    expect(captureLabel(String.raw`D:\shots\other.png`, now)).toBe('other.png')
    expect(captureLabel('C:/x/SnapMark 2026-12-07 16.02.56 – Chrome.png', now)).toBe('16:02')
  })
  it('finds private details in OCR word boxes', async () => {
    const { secretBoxes } = await import('./Editor')
    const rows = ['10 5 40 12 Mail:', '55 5 120 12 dana@example.com', '180 5 30 12 now', '', '10 30 30 12 IP', '45 30 70 12 10.0.0.12', '']
    const found = secretBoxes(rows.join(String.fromCharCode(10)))
    expect(found).toContainEqual([53, 3, 124, 16])
    expect(found).toContainEqual([43, 28, 74, 16])
    expect(secretBoxes('10 5 40 12 Hello')).toEqual([])
  })
})

describe('2.11', () => {
  it('validates hotkeys', () => {
    expect(hotkeyProblem([0, 44])).toBe('')
    expect(hotkeyProblem([0, 0x7b])).toBe('') // bare F12
    expect(hotkeyProblem([0, 0x53])).not.toBe('') // bare S would eat typing
    expect(hotkeyProblem([2, 0x11])).not.toBe('') // modifier alone
    expect(hotkeyProblem([8, 0x53])).toBe('') // Win+S
    expect(keyName([0, 0])).toBe('Not set')
    expect(parseConfig(null).full).toEqual(DEFAULT_KEYS.full)
    expect(parseConfig(null).capture).toEqual(DEFAULT_CAPTURE)
    expect(parseConfig('{"capture":{"after":"copy","format":"jpg"}}').capture).toMatchObject({ after: 'copy', format: 'jpg', save: true })
  })
  it('names captures uniquely', () => {
    const d = new Date(2026, 11, 7, 16, 2, 56)
    expect(captureName(d, 'Chrome: a/b')).toBe('SnapMark 2026-12-07 16.02.56 – Chrome a b')
    expect(freeName('x', 'png', (n) => n === 'x.png')).toBe('x 2.png')
  })
  it('shapes the selection', () => {
    const d = { ax: 100, ay: 100, cx: 160, cy: 120, lx: 0, ly: 0 }
    expect(selRect(d, false, false, null)).toEqual({ x: 100, y: 100, width: 60, height: 20 })
    expect(selRect(d, true, false, null)).toEqual({ x: 100, y: 100, width: 60, height: 60 })
    expect(selRect(d, false, true, null)).toEqual({ x: 40, y: 80, width: 120, height: 40 })
    expect(selRect(d, false, false, 16 / 9).width / selRect(d, false, false, 16 / 9).height).toBeCloseTo(16 / 9)
  })
  it('redacts with a solid box, pixels or blur', () => {
    expect(blockSize(200, 40)).toBeGreaterThanOrEqual(23)
    for (const mode of ['solid', 'pixel', 'blur'] as const) {
      const b = blank()
      b.ctx.fillStyle = 'black'
      b.ctx.fillRect(40, 40, 4, 40)
      const before = b.pixels()
      drawOp(b.ctx, op('blur', [20, 20, 100, 100], { mode, color: '#1b1f24' }))
      expect(b.pixels().equals(before)).toBe(false)
      if (mode === 'solid') expect([...b.ctx.getImageData(60, 60, 1, 1).data]).toEqual([27, 31, 36, 255])
    }
    expect(sanitizeOps([{ kind: 'blur', color: '#000', width: 4, pts: [0, 0, 9, 9], mode: 'solid' }])[0].mode).toBe('solid')
  })
  it('beautifies with padding and a background', () => {
    const src = blank().c as unknown as HTMLCanvasElement
    const make = (w: number, h: number) => createCanvas(w, h) as unknown as HTMLCanvasElement
    const out = beautify(src, { pad: 40, bg: 'ocean', radius: 12, shadow: true, aspect: null }, make)
    expect([out.width, out.height]).toEqual([280, 280])
    expect(beautify(src, { pad: 0, bg: 'none', radius: 0, shadow: false, aspect: 16 / 9 }, make).width).toBeGreaterThan(200)
  })
})

describe('scrolling capture', () => {
  // a page of W x PAGE pixels: text-like rows with blank gaps; the view shows HEADER + VIEW + FOOTER rows
  const W = 60, PAGE = 900, VIEW = 150, HEADER = 24, FOOTER = 12, BAR = 6
  const page = new Uint32Array(W * PAGE)
  let seed = 7
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8)
  for (let y = 0; y < PAGE; y++) for (let x = 0; x < W; x++) page[y * W + x] = y % 9 < 3 ? 0xffffffff : 0xff000000 | rnd()
  const frame = (scroll: number): Frame => {
    const h = HEADER + VIEW + FOOTER
    const p = new Uint32Array(W * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < W; x++) {
        const v = y < HEADER ? 0xff3366aa : y >= HEADER + VIEW ? 0xff222222 : page[(scroll + y - HEADER) * W + x]
        // scrollbar: the thumb moves with the scroll position
        const thumb = Math.round((scroll / (PAGE - VIEW)) * (h - 20))
        p[y * W + x] = x >= W - BAR ? (y >= thumb && y < thumb + 20 ? 0xff888888 : 0xffeeeeee) : v
      }
    return { data: new Uint8Array(p.buffer), width: W, height: h }
  }
  const run = (steps: number[]) => {
    const s = new Stitcher(frame(0), BAR)
    let at = 0
    for (const step of steps) {
      at = Math.min(at + step, PAGE - VIEW) // the page stops at its end
      const r = s.add(frame(at))
      if (r === 'same') break
      expect(typeof r).toBe('number')
    }
    return s.result()
  }
  const contentOk = (f: Frame) => {
    const p = new Uint32Array(f.data.buffer, f.data.byteOffset, f.width * f.height)
    expect(f.height).toBe(HEADER + PAGE + FOOTER)
    for (let y = 0; y < PAGE; y++) for (let x = 0; x < W - BAR; x++) if (p[(y + HEADER) * W + x] !== page[y * W + x]) throw new Error(`row ${y} differs`)
    expect(p[0]).toBe(0xff3366aa) // header once at the top
    expect(p[(f.height - 1) * W]).toBe(0xff222222) // footer once at the bottom
  }

  it('joins frames with a sticky header, footer and moving scrollbar', () => {
    contentOk(run([90, 90, 90, 90, 90, 90, 90, 90, 90, 90]))
  })
  it('handles uneven steps and stops when nothing moves', () => {
    contentOk(run([40, 110, 7, 75, 120, 33, 99, 120, 120, 120, 120]))
  })
  it('finds the exact shift in flat colour bands (every row inside a band is the same)', () => {
    const band = 45
    const flat = (scroll: number): Frame => {
      const p = new Uint32Array(W * 600) // a screen-tall area: a flat band at its edge narrows the search
      for (let y = 0; y < 600; y++) p.fill(0xff000000 | (Math.floor((scroll + y) / band) * 40503), y * W, (y + 1) * W)
      return { data: new Uint8Array(p.buffer), width: W, height: 600 }
    }
    for (const real of [13, 44, 60, 97, 300]) {
      const m = matchFrames(flat(100), flat(100 + real), BAR)
      expect(m && !m.same && m.shift).toBe(real)
    }
  })
  // the same page with an animated box (like a GIF) at a fixed place in the view, changing every frame
  const animated = (scroll: number, tick: number): Frame => {
    const f = frame(scroll)
    const p = new Uint32Array(f.data.buffer)
    for (let y = HEADER + 40; y < HEADER + 70; y++) for (let x = 10; x < 40; x++) p[y * W + x] = 0xff000000 | Math.imul(tick + 1, x * 7919 + y * 104729)
    return f
  }
  it('still matches with an animation in the area, and sees the end of the page despite it', () => {
    const m = matchFrames(animated(100, 1), animated(160, 2), BAR)
    expect(m && !m.same && m.shift).toBe(60)
    expect(matchFrames(animated(PAGE - VIEW, 3), animated(PAGE - VIEW, 4), BAR)).toEqual({ same: true })
  })
  it('falls back to shades when the text is redrawn with slightly different pixels', () => {
    const b = frame(170)
    const p = new Uint32Array(b.data.buffer)
    // nudge every non-white pixel by up to 3 levels per channel, as other anti-aliasing would
    for (let i = 0; i < p.length; i++) if (p[i] !== 0xffffffff) p[i] = (p[i] & 0xfffcfcfc) | ((i % 4) * 0x010101)
    const m = matchFrames(frame(100), b, BAR)
    expect(m && !m.same && m.shift).toBe(70)
  })
  it('matches an app Windows stretches 1.5x, which scrolls by half pixels (no row repeats exactly)', () => {
    // logical page: lines of "words" (dark runs) on white, 15 rows a line; frames are a 1.5x stretch with blending
    const LW = 160
    const word = (line: number, k: number) => (Math.imul(line * 31 + k, 2654435761) >>> 28) < 11 // words of a line, not repeating
    // glyph-like strokes: half the pixels of a word, chosen per pixel so no row pattern repeats
    const ink = (x: number, y: number) =>
      y % 15 < 10 && word(Math.floor(y / 15), Math.floor(x / 9)) && x % 9 < 7 && Math.imul(Math.imul(x, 73856093) ^ Math.imul(y, 19349663), 2246822519) >>> 30 < 2 ? 40 : 255
    const shot = (scroll: number): Frame => {
      const w = LW * 1.5, h = 300
      const p = new Uint32Array(w * h)
      for (let y = 0; y < h; y++) {
        const ly = scroll + y / 1.5, y0 = Math.floor(ly), t = ly - y0
        for (let x = 0; x < w; x++) {
          const lx = Math.floor(x / 1.5)
          const v = Math.round(ink(lx, y0) * (1 - t) + ink(lx, y0 + 1) * t)
          p[y * w + x] = 0xff000000 | (v * 0x010101)
        }
      }
      return { data: new Uint8Array(p.buffer), width: w, height: h }
    }
    const m = matchFrames(shot(40), shot(85), BAR) // 45 logical rows = 67.5 px
    expect(m && !m.same && Math.abs(m.shift - 67.5)).toBeLessThan(1)
  })
  it('reports no overlap when the step was bigger than the view', () => {
    const s = new Stitcher(frame(0), BAR)
    expect(s.add(frame(VIEW + 30))).toBe('none')
    expect(s.add(frame(0))).toBe('same')
    expect(matchFrames(frame(10), frame(10), BAR)).toEqual({ same: true })
  })
})

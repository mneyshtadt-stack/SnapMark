import { describe, expect, it } from 'vitest'
import { jpegPdf, pagesFor, parseLayout } from './pdf'

describe('PDF pages', () => {
  const layout = parseLayout('0 2264 595 842\r\n2288 1131 842 595\r\nof 2\r\n', 1600, 3419)!
  it('reads the page lines', () => {
    expect(layout.pages).toEqual([{ y: 0, h: 2264, ptW: 595, ptH: 842 }, { y: 2288, h: 1131, ptW: 842, ptH: 595 }])
    expect(parseLayout('of 0', 10, 10)).toBeNull()
  })
  it('keeps the pages only while the picture keeps its size', () => {
    expect(pagesFor(layout, 1600, 3419)).toHaveLength(2)
    expect(pagesFor(layout, 1500, 3419)).toEqual([{ y: 0, h: 3419, ptW: 1125, ptH: 2564.25 }])
  })
  it('writes a PDF whose cross-reference table points at its objects', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const pdf = jpegPdf([{ jpeg, w: 2, h: 3, ptW: 595, ptH: 842 }, { jpeg, w: 3, h: 2, ptW: 842, ptH: 595 }])
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/Count 2')
    const xref = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const rows = text.slice(xref).split('\n').slice(3, 11)
    rows.forEach((r, i) => expect(text.slice(Number(r.slice(0, 10)), Number(r.slice(0, 10)) + 7)).toBe(`${i + 1} 0 obj`))
  })
})

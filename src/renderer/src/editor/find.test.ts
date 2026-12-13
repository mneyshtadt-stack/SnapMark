import { describe, expect, it } from 'vitest'
import { FEATURES, findFeatures } from './find'

const names = (q: string) => findFeatures(q).map((f) => f.name)

describe('find a feature', () => {
  it('finds remove background first', () => expect(names('background')[0]).toBe('Remove background'))
  it('finds both OCR features for "text"', () => {
    const n = names('grab text')
    expect(n).toContain('Grab text from part of the picture (OCR)')
    expect(n).toContain('Grab all text in the picture (OCR)')
  })
  it('matches keywords and word starts', () => {
    expect(names('blur')[0]).toBe('Redact: black out, pixelate or blur')
    expect(names('eyedrop')).toContain('Color picker (eyedropper)')
    expect(names('wallpaper')).toEqual(['Set as desktop background'])
  })
  it('finds PDF mark-up and PDF saving', () => expect(names('pdf').slice(0, 2)).toEqual(['Mark up a PDF', 'Save as PNG, JPG, WebP, PDF or project']))
  it('needs every word to match', () => expect(names('arrow zzz')).toEqual([]))
  it('returns nothing for an empty query', () => expect(findFeatures('  ')).toEqual([]))
  it('caps the list', () => expect(findFeatures('a', FEATURES, 5).length).toBeLessThanOrEqual(5))
  it('every feature either runs or goes somewhere', () =>
    FEATURES.forEach((f) => expect(!!f.run || !!f.tool || !!f.panel, f.name).toBe(true)))
})

describe('popular features', () => {
  it('are all real features', async () => {
    const { POPULAR } = await import('./find')
    POPULAR.forEach((n) => expect(FEATURES.some((f) => f.name === n), n).toBe(true))
  })
})

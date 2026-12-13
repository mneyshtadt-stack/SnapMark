// SnapForge's PDF pages: an opened PDF is one picture of its pages under each other; Save as PDF cuts it back into pages.
// Pure (no Electron), so it is unit tested.

/** Where each page sits in the opened picture (pixels) and its size on paper (points). */
export type PdfPage = { y: number; h: number; ptW: number; ptH: number }
export type PdfLayout = { width: number; height: number; pages: PdfPage[] }

/** The pages to save: the opened layout while the picture keeps its size, else the whole picture as one page (96 dpi). */
export function pagesFor(layout: PdfLayout | undefined, width: number, height: number): PdfPage[] {
  if (layout && layout.width === width && layout.height === height) return layout.pages
  return [{ y: 0, h: height, ptW: width * 0.75, ptH: height * 0.75 }]
}

/** The PowerShell script's page lines ("y h ptW ptH") as a layout, or null when there is none. */
export function parseLayout(out: string, width: number, height: number): PdfLayout | null {
  const pages = out.split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number))
    .filter((n) => n.length === 4 && n.every((x) => Number.isFinite(x) && x >= 0))
    .map(([y, h, ptW, ptH]) => ({ y, h, ptW, ptH }))
  return pages.length ? { width, height, pages } : null
}

/** A PDF with one JPEG picture filling each page. */
export function jpegPdf(pages: { jpeg: Uint8Array; w: number; h: number; ptW: number; ptH: number }[]): Uint8Array {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const put = (p: string | Uint8Array) => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); size += b.length }
  const obj = (n: number, body: (string | Uint8Array)[]) => { offsets[n] = size; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n') }
  const num = (x: number) => +x.toFixed(2)
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  // objects: 1 catalog, 2 page tree, then for page i: 3+3i page, 4+3i picture, 5+3i drawing
  const kids = pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  obj(2, [`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`])
  pages.forEach((p, i) => {
    const [page, img, draw] = [3 + 3 * i, 4 + 3 * i, 5 + 3 * i]
    obj(page, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.ptW)} ${num(p.ptH)}] /Resources << /XObject << /Im ${img} 0 R >> >> /Contents ${draw} 0 R >>`])
    obj(img, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream'])
    const s = `q ${num(p.ptW)} 0 0 ${num(p.ptH)} 0 0 cm /Im Do Q`
    obj(draw, [`<< /Length ${s.length} >>\nstream\n${s}\nendstream`])
  })
  const count = 3 + 3 * pages.length
  const xref = size
  put(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) (out.set(p, at), (at += p.length))
  return out
}

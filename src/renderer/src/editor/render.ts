// Pure drawing of annotation ops (port of v1 Python render()). Works on any 2D canvas context.
export type Kind = 'arrow' | 'rect' | 'ellipse' | 'line' | 'pen' | 'text' | 'highlight' | 'blur' | 'step'
export interface Op {
  kind: Kind
  color: string
  width: number
  pts: number[] // x1,y1,x2,y2 for shapes; x,y for text/step; x,y,x,y,... for pen
  text?: string
  n?: number // step number
}
type Ctx = CanvasRenderingContext2D

export function box(p: number[]): [number, number, number, number] {
  const [x1, y1, x2, y2] = p
  return [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)]
}

const font = (size: number) => `bold ${size}px Arial, sans-serif`

/** Pixelates a region in place (12 px blocks), so the text under it can't be recovered. */
function pixelate(ctx: Ctx, p: number[]) {
  let [x, y, w, h] = box(p).map(Math.round)
  x = Math.max(0, x)
  y = Math.max(0, y)
  w = Math.min(w, ctx.canvas.width - x)
  h = Math.min(h, ctx.canvas.height - y)
  if (w < 2 || h < 2) return
  const img = ctx.getImageData(x, y, w, h)
  const d = img.data
  const B = 12
  for (let by = 0; by < h; by += B)
    for (let bx = 0; bx < w; bx += B) {
      const sum = [0, 0, 0, 0]
      let n = 0
      for (let yy = by; yy < Math.min(by + B, h); yy++)
        for (let xx = bx; xx < Math.min(bx + B, w); xx++, n++) {
          const i = (yy * w + xx) * 4
          for (let c = 0; c < 4; c++) sum[c] += d[i + c]
        }
      for (let yy = by; yy < Math.min(by + B, h); yy++)
        for (let xx = bx; xx < Math.min(bx + B, w); xx++) {
          const i = (yy * w + xx) * 4
          for (let c = 0; c < 4; c++) d[i + c] = sum[c] / n
        }
    }
  ctx.putImageData(img, x, y)
}

export function drawOp(ctx: Ctx, op: Op) {
  const { kind, color, width: w, pts: p } = op
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = w
  ctx.lineCap = ctx.lineJoin = 'round'
  switch (kind) {
    case 'rect':
      ctx.strokeRect(...box(p))
      break
    case 'ellipse': {
      const [x, y, bw, bh] = box(p)
      ctx.beginPath()
      ctx.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    case 'line':
    case 'pen':
      ctx.beginPath()
      ctx.moveTo(p[0], p[1])
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
      ctx.stroke()
      break
    case 'arrow': {
      const [x1, y1, x2, y2] = p
      const a = Math.atan2(y2 - y1, x2 - x1)
      const head = Math.max(14, w * 4)
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2 - head * 0.8 * Math.cos(a), y2 - head * 0.8 * Math.sin(a))
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - head * Math.cos(a - 0.45), y2 - head * Math.sin(a - 0.45))
      ctx.lineTo(x2 - head * Math.cos(a + 0.45), y2 - head * Math.sin(a + 0.45))
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'text':
      ctx.font = font(Math.max(14, w * 5))
      ctx.textBaseline = 'top'
      ctx.fillText(op.text ?? '', p[0], p[1])
      break
    case 'step': {
      const r = Math.max(14, w * 4)
      ctx.beginPath()
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'white'
      ctx.font = font(r)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(op.n ?? 1), p[0], p[1] + 1)
      break
    }
    case 'highlight':
      ctx.globalAlpha = 90 / 255
      ctx.fillRect(...box(p))
      break
    case 'blur':
      pixelate(ctx, p)
      break
  }
  ctx.restore()
}

/** Draws base and then every op, in order, onto ctx (whose canvas is sized to the base). */
export function render(ctx: Ctx, base: CanvasImageSource, ops: Op[]) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.drawImage(base, 0, 0)
  for (const op of ops) drawOp(ctx, op)
}

export const nextStep = (ops: Op[]) => ops.filter((o) => o.kind === 'step').length + 1

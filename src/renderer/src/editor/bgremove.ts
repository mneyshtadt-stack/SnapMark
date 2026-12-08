// Remove background: ISNet run with onnxruntime-web, on the GPU (WebGPU) or else the CPU. Loaded only when used.
import type { InferenceSession } from 'onnxruntime-web'
import { applyMask, maskInput } from './image'

const S = 1024 // ISNet's input size
let session: Promise<{ ort: typeof import('onnxruntime-web'); s: InferenceSession }> | null = null

async function load(files: { wasm: Uint8Array; model: Uint8Array }) {
  const ort = await import('onnxruntime-web/webgpu')
  ort.env.wasm.wasmBinary = files.wasm // from userData, so nothing is fetched
  ort.env.wasm.numThreads = 1 // threads need cross-origin isolation, which file:// pages don't have
  try {
    return { ort, s: await ort.InferenceSession.create(files.model, { executionProviders: ['webgpu'] }) }
  } catch {
    return { ort, s: await ort.InferenceSession.create(files.model, { executionProviders: ['wasm'] }) } // no usable GPU: about 10 s
  }
}

/** The picture with its background made see-through; null when it has no clear subject. */
export async function removeBackground(src: HTMLCanvasElement, files: { wasm: Uint8Array; model: Uint8Array }) {
  session ??= load(files).catch((e) => ((session = null), Promise.reject(e)))
  const { ort, s } = await session
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', maskInput(src, S), [1, 3, S, S]) })
  return applyMask(src, (await r[s.outputNames[0]].getData()) as Float32Array, S)
}

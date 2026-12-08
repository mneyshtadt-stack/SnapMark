import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// onnxruntime-web's bundle names its 29 MB wasm, so Vite would ship it in app.asar (and in every small update).
// Remove background passes the wasm it downloads into userData (env.wasm.wasmBinary), so the copy is never loaded.
const noOrtWasm = {
  name: 'no-ort-wasm',
  generateBundle(_: unknown, bundle: Record<string, unknown>) {
    for (const f of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(f)) delete bundle[f]
  }
}

// Default source layout (src/main, src/preload, src/renderer). Output goes to bundle/ (a real folder:
// electron-builder does not follow the junctions used for node_modules/dist).
export default defineConfig({
  main: { build: { outDir: 'bundle/main' } },
  preload: { build: { outDir: 'bundle/preload' } },
  renderer: { plugins: [react(), tailwindcss(), noOrtWasm], build: { outDir: 'bundle/renderer' } }
})

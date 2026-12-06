import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Default source layout (src/main, src/preload, src/renderer). Output goes to bundle/ (a real folder:
// electron-builder does not follow the junctions used for node_modules/dist).
export default defineConfig({
  main: { build: { outDir: 'bundle/main' } },
  preload: { build: { outDir: 'bundle/preload' } },
  renderer: { plugins: [react(), tailwindcss()], build: { outDir: 'bundle/renderer' } }
})

import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
// `npm run build` makes the site in dist/, `npm run build:single` the whole game as one file, single/index.html, which the tools play
export default defineConfig(({ mode }) => mode === 'single'
  ? { base: './', publicDir: false, plugins: [viteSingleFile()], assetsInclude: ['**/*.glb'], build: { outDir: 'single', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 5000 } }
  : { assetsInclude: ['**/*.glb'], build: { chunkSizeWarningLimit: 1500 } })

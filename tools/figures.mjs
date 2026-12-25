// node tools/figures.mjs <outdir> <name> [agent.glb]   writes <name>-close.png, <name>-sheet.png, <name>-game.png
import { chromium } from 'playwright-core'; import { createServer } from 'vite'; import { resolve } from 'node:path'
const [out, name, glb] = process.argv.slice(2)
const v = await createServer({ server: { port: 0, fs: { strict: false } }, logLevel: 'error' }); await v.listen(); const port = v.httpServer.address().port
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage()
p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text()))
for (const [view, w, h, x] of [['close', 1280, 620, ''], ['sheet', 1400, 760, ''], ['game', 1100, 480, ''], ['inverted', 1100, 480, '&inv']]) {
  await p.setViewportSize({ width: w, height: h })
  await p.goto(`http://localhost:${port}/tools/figures.html?view=${view === 'inverted' ? 'game' : view}${x}${glb ? '&glb=/@fs' + resolve(glb) : ''}`); await p.waitForFunction(() => window.ready, null, { timeout: 20000 })
  await p.screenshot({ path: `${out}/${name}-${view}.png` })
}
await b.close(); await v.close(); console.log('wrote', name)

// node tools/motion.mjs <out.png> <rows> [az] [who] [n]     e.g. run,walk,case,casewalk
import { chromium } from 'playwright-core'; import { createServer } from 'vite'
const [out, rows, az = 0, who = 'agent', n = 10] = process.argv.slice(2)
const v = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await v.listen(); const port = v.httpServer.address().port
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1600, height: 220 * rows.split(',').length } })
p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => (m.type() === 'error' || m.text().startsWith('SLIP')) && console.log(m.text()))
await p.goto(`http://localhost:${port}/tools/motion.html?rows=${rows}&az=${az}&who=${who}&n=${n}`); await p.waitForFunction(() => window.ready, null, { timeout: 20000 })
await p.screenshot({ path: out }); await b.close(); await v.close()

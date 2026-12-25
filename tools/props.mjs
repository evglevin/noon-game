// node tools/props.mjs <outdir> <name> [props.glb] [watchman.glb]
//   writes <name>-objects.png, <name>-architecture.png and the same two in negative
import { chromium } from 'playwright-core'; import { createServer } from 'vite'; import { resolve } from 'node:path'
const [out, name, glb, man] = process.argv.slice(2), fs = p => '/@fs' + resolve(p)
const v = await createServer({ server: { port: 0, hmr: false, fs: { strict: false } }, logLevel: 'error' }); await v.listen(); const port = v.httpServer.address().port
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1400, height: 760 } })
p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text()))
for (const view of ['objects', 'architecture']) for (const inv of ['', '&inv']) {
  await p.goto(`http://localhost:${port}/tools/props.html?view=${view}${inv}${glb && glb !== '-' ? '&glb=' + fs(glb) : ''}${man ? '&watchman=' + fs(man) : ''}`); await p.waitForFunction(() => window.ready, null, { timeout: 20000 })
  await p.screenshot({ path: `${out}/${name}-${view}${inv ? '-negative' : ''}.png` })
}
await b.close(); await v.close(); console.log('wrote', name)

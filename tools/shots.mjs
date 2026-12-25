// node tools/shots.mjs <outdir> [names...]   takes screenshots of the built game
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'
const out = process.argv[2], only = process.argv.slice(3)
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync('single/index.html')) }).listen(0)
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1440, height: 860 } })
p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 600)) }); p.on('pageerror', e => console.log('PAGEERR', e.message, e.stack?.slice(0, 400)))
await p.goto(`http://localhost:${srv.address().port}/?dev`); await p.waitForFunction(() => window.noon); await p.waitForTimeout(3200)
const S = {
  menu: async () => {},
  // play level l with the bot up to command n, then show it live
  ...Object.fromEntries([['l1', 1, 3], ['l1b', 1, 5, 40], ['l2', 2, 0], ['l2inv', 2, 1, 40], ['l3', 3, 7], ['l4', 4, 5], ['l4inv', 4, 6], ['l5', 5, 9], ['l6', 6, 1, 60], ['l6inv', 6, 3, 150], ['l7', 7, 6], ['l8', 8, 5, -30], ['l8inv', 8, 10], ['l9inv', 9, 4], ['l9', 9, 8], ['l10', 10, 13], ['l11', 11, 12], ['l12', 12, 9], ['l12b', 12, 10, 60]].map(([n, l, c, back = 0]) => [n, async () => {
    await p.evaluate(([l, c, back]) => { const g = window.noon; g.play(l - 1); const L = g.LEVELS[l - 1]; if (c) { const s = g.runBot(L, L.solution.slice(0, c), L.handoff ? g.firstRun() : undefined); if (s.status === 'win') s.undo(30); if (back > 0) s.undo(back); g.setSim(s); g.view.polarity(s.dir === -1) } }, [l, c, back]); await p.waitForTimeout(1600)
  }])),
  fail: async () => { await S.l3(); await p.evaluate(() => { const g = window.noon; g.sim.fail = 'contact'; g.sim.status = 'fail'; g.started = true }); await p.waitForTimeout(900) },
  win: async () => { await p.evaluate(() => { const g = window.noon; g.play(9); g.setSim(g.runBot(g.LEVELS[9])); g.win() }); await p.waitForTimeout(6000) },
}
for (const n of only.length ? only : Object.keys(S)) { await S[n](); await p.screenshot({ path: `${out}/${n}.png` }); console.log(n) }
console.log(await p.evaluate(async () => { let n = 0; const t = performance.now(); await new Promise(r => { const f = () => { n++; performance.now() - t > 1500 ? r() : requestAnimationFrame(f) }; f() }); return 'fps ' + (n / 1.5).toFixed(0) + ', draw calls ' + window.noon.view.calls }))
await b.close(); srv.close()

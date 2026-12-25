// node tools/walkthrough.mjs <outdir>   one picture of every mission's start, of each step of its solution, and of its ending, as a player sees them
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'
const out = process.argv[2]
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync('single/index.html')) }).listen(0)
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1280, height: 760 } })
p.on('pageerror', e => console.log('PAGEERR', e.message))
await p.goto(`http://localhost:${srv.address().port}/?dev`); await p.waitForFunction(() => window.noon); await p.waitForTimeout(3000)
const shot = n => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 }), id2 = n => String(n).padStart(2, '0')
await shot('00-menu')
const L = await p.evaluate(() => window.noon.LEVELS.map(l => l.solution))
for (let i = 0; i < 12; i++) {
  await p.evaluate(i => window.noon.play(i), i); await p.waitForTimeout(1300); await shot(`${id2(i + 1)}-a-start`)
  for (let c = 1; c < L[i].length; c++) {
    if (!['act', 'turn', 'until'].includes(L[i][c - 1][0])) continue
    await p.evaluate(([i, c]) => { const g = window.noon, l = g.LEVELS[i]; g.play(i); const s = g.runBot(l, l.solution.slice(0, c), l.handoff ? g.firstRun() : undefined); g.setSim(s); g.view.polarity(s.dir === -1) }, [i, c]); await p.waitForTimeout(1100); await shot(`${id2(i + 1)}-b${id2(c)}-after-${L[i][c - 1].join('-')}`)
  }
  await p.evaluate(i => { const g = window.noon, l = g.LEVELS[i]; g.play(i); g.setSim(g.runBot(l, undefined, l.handoff ? g.firstRun() : undefined)); g.win() }, i); await p.waitForTimeout(3500); await shot(`${id2(i + 1)}-c-win`)
}
await b.close(); srv.close()

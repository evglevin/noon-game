// node tools/music.mjs   plays missions in the built game and checks the music never repeats itself, and that no menu or card is silent
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync('single/index.html')) }).listen(0)
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1000, height: 640 } }); let bad = 0
const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, x); if (!c) bad++ }
p.on('pageerror', e => ok('no errors', false, e.message))
// every time the recording is (re)started: when, and from which second of the mission
await p.addInitScript(() => { window.starts = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, o, ...r) { if (this.buffer.duration > 10 && !this.loop) window.starts.push(+(o ?? 0).toFixed(2)); return s.call(this, w, o, ...r) } })
await p.goto(`http://localhost:${srv.address().port}/?dev`); await p.waitForFunction(() => window.noon); 
const starts = () => p.evaluate(() => window.starts.splice(0)), loud = (what = 'music') => p.evaluate(async what => { const S = window.noon.sound, a = S.ctx.createAnalyser(); a.fftSize = 32768; S[what].connect(a); await new Promise(r => setTimeout(r, 1200)); const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); S[what].disconnect(a); return +Math.max(...d.map(Math.abs)).toFixed(4) }, what)
const clock = () => p.evaluate(() => document.querySelector('#clock').firstChild.textContent)
const rest = async () => { for (let last = '', same = 0; same < 4;) { await p.waitForTimeout(250); const c = await clock(); same = c === last ? same + 1 : 0; last = c } }

await p.waitForFunction(() => window.noon.sound.bed, null, { timeout: 30000 }); await p.waitForTimeout(2500); ok('music in the menu', await loud() > .02, await loud())
const seam = await p.evaluate(async () => { const d = (await window.noon.sound.calm).getChannelData(0), n = d.length, jump = i => Math.abs(d[(i + 1) % n] - d[i]); let most = 0; for (let i = 1000; i < 60000; i++) most = Math.max(most, jump(i)); const rms = (a, b) => { let q = 0; for (let i = a; i < b; i++) q += d[i] ** 2; return Math.sqrt(q / (b - a)) }, w = 16000, parts = []; for (let i = 0; i + w <= n; i += w) parts.push(rms(i, i + w)); return { len: n / 32000, join: jump(n - 1), most, quietest: Math.min(...parts), loudest: Math.max(...parts) } })
ok('the menu loop joins without a click', seam.join <= seam.most, JSON.stringify(seam)); ok('and never falls silent', seam.quietest > .02)
await p.keyboard.press('m'); await p.waitForTimeout(400); ok('M turns it off in the menu', await p.evaluate(() => window.noon.sound.master.gain.value) < .01 && await p.getAttribute('#o-sound', 'aria-label') === 'Turn sound on'); await p.click('#o-sound'); await p.waitForTimeout(400); ok('the icon turns it on again', await p.evaluate(() => window.noon.sound.master.gain.value) > .7)
await p.click('#go'); await p.waitForTimeout(1500); ok('music under the mission card', await loud('bed') > .02)

for (const id of (process.argv[2] ?? '1,4').split(',').map(Number)) {
  await p.evaluate(id => { const n = window.noon; n.play(id - 1); }, id); await p.waitForFunction(() => window.noon.sound.score, null, { timeout: 30000 }); await starts()
  await p.evaluate(id => { const n = window.noon; n.setSim(n.runBot(n.LEVELS[id - 1], undefined, n.LEVELS[id - 1].handoff ? n.firstRun() : undefined)); n.win() }, id)
  await p.waitForTimeout(1500); ok(`mission ${id}: replay has music`, await loud() > .01); ok(`mission ${id}: only its own`, await loud('bed') < .01)
  await rest(); let s = await starts(); ok(`mission ${id}: replay plays the recording once`, s.length === 1, s.join(' '))
  await p.waitForTimeout(5000); s = await starts(); ok(`mission ${id}: nothing restarts after the end`, s.length === 0, s.join(' ')); ok(`mission ${id}: calm music after the end`, await loud('bed') > .02)
  await p.click('#w-flip'); await p.waitForTimeout(1500); ok(`mission ${id}: music returns in reverse`, await loud() > .01 && await loud('bed') < .01)
  await rest(); await p.waitForTimeout(5000); s = await starts(); ok(`mission ${id}: reverse plays once too`, s.length === 1, s.join(' ')); ok(`mission ${id}: calm music after that`, await loud('bed') > .02)
}
// live play, into and out of a turnstile
await p.evaluate(() => window.noon.play(3)); await p.waitForFunction(() => window.noon.sound.score); await p.waitForTimeout(300); await starts()
const st = () => p.evaluate(() => ({ x: window.noon.sim.x, z: window.noon.sim.z }))
const go = async (x, z) => { for (let i = 0; i < 400; i++) { const s = await st(), dx = x - s.x, dz = z - s.z, w = { KeyD: dx > .12, KeyA: dx < -.12, KeyS: dz > .12, KeyW: dz < -.12 }; for (const c in w) await p.keyboard[w[c] ? 'down' : 'up'](c); if (!Object.values(w).some(Boolean)) break; await p.waitForTimeout(8) } for (const c of ['KeyD', 'KeyA', 'KeyS', 'KeyW']) await p.keyboard.up(c) }
const at = s => p.waitForFunction(s => window.noon.sim.t > s * 60, s)
await go(9.4, 4); await at(3.2); await go(14, 4.5); await at(8.1); await p.keyboard.down('KeyD'); await p.waitForFunction(() => window.noon.sim.dir === -1 && !window.noon.sim.ride); await p.keyboard.up('KeyD'); await p.waitForTimeout(1500)
const l = await starts(); ok('live play: one start, one more at the inversion', l.length === 2, l.join(' '))
// behind the dial, a preview starts over by itself (time is pushed forward by hand)
const m = await p.evaluate(() => { const n = window.noon, seen = []; n.menu(); const h = n.view.frame; n.view.frame = (t, ...r) => { seen.push(t); return h.call(n.view, t, ...r) }; for (let i = 0; i < 60 * 45; i++) n.advance(1 / 60); n.view.frame = h; return seen.map((t, i) => i ? Math.abs(t - seen[i - 1]) : 0).filter(d => d > 60).length })
ok('menu preview loops', m > 0, m)
console.log(bad ? bad + ' problems' : 'all good'); await b.close(); srv.close(); process.exit(bad ? 1 : 0)

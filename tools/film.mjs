// node tools/film.mjs <out.png> <mission> <first tau> <step> <count> [size]   close-ups of the built game, one per moment of the bot's life;
// a sheet if <out> is .png, a clip if it is .mp4 (step 2 = real speed)
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'
const [out, L, t0, dt, n, size = 2.2] = process.argv.slice(2), dir = mkdtempSync(tmpdir() + '/film')
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync('single/index.html')) }).listen(0)
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: 900, height: 900 } }); p.on('pageerror', e => console.log(e.message))
await p.goto(`http://localhost:${srv.address().port}/?dev`); await p.waitForFunction(() => window.noon); await p.waitForTimeout(2500)
for (let i = 0; i < +n; i++) {
  await p.evaluate(([L, t, size]) => { const g = window.noon; g.play(L - 1); const D = g.LEVELS[L - 1], s = g.runBot(D, undefined, D.handoff ? g.firstRun() : undefined); s.undo(s.frames.length - 1 - t); g.setSim(s); g.view.polarity?.(s.dir === -1); const st = g.view.stage; st.center.set(s.x, 0, s.z); st.size.set(size * .1, size); g.view.snap(); g.view.dist = 12 }, [+L, +t0 + i * +dt, +size])
  await p.waitForTimeout(out.endsWith('.mp4') ? (i ? 60 : 1500) : 1500); await p.screenshot({ path: `${dir}/${String(i).padStart(3, '0')}.png`, clip: { x: 250, y: 200, width: 400, height: 420 } })
}
if (out.endsWith('.mp4')) execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', dir + '/%03d.png', '-vf', 'scale=720:-2', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out])
else execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', dir + '/%03d.png', '-vf', `scale=320:-1,tile=${Math.min(6, +n)}x${Math.ceil(+n / 6)}`, '-frames:v', '1', out]); await b.close(); srv.close()

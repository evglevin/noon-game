import '@fontsource/saira/latin-500.css'
import '@fontsource/saira/latin-600.css'
import '@fontsource/saira/latin-700.css'
import '@fontsource/saira-extra-condensed/latin-700.css'
import '@fontsource/saira-extra-condensed/latin-800.css'
import './style.css'
import { Sim, HZ, RIDE, SPEED, clock, clamp, plates, type Frame, type FailCode } from './sim'
import { LEVELS, GHOST_OFFSET } from './levels'
import { runBot } from './bot'
import { cycle } from './gait'
import { END, when } from './ruin'
import { loadModels } from './world'
import { View } from './view'
import { Walk } from './ring'
import { Sound } from './audio'
import { Strip } from './strip'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const FAIL: Record<FailCode | 'sealed' | 'buried', [string, string]> = {
  contact: ['You walked into yourself', 'Nobody touched you the first time you lived this moment. Give your earlier self room to pass.'],
  seen: ['The watchman spotted you', 'Stay out of his sight, even when he walks backwards.'],
  end: ['Noon', 'The blast brought down this room\'s exit. Get through before noon.'],
  far: ['Too far back', 'You\'ve gone back to the start of the strip. Use the turnstile sooner.'],
  blast: ['Too close to the wall', 'Stay clear when the wall comes down and when it goes back up.'],
  crush: ['The shutter closed', 'You were under it. Watch its countdown.'],
  bridge: ['You needed that bridge', 'Another you still has to cross it. Use the other bridge.'],
  door: ['The door closed', 'You were in the doorway when a plate came up.'],
  plate: ['Missed the plate', ''],      // see missed()
  fall: ['The glass gave way', 'The bridge was already broken when you stepped onto it.'],
  sealed: ['The way out sealed up', 'The blast opened the way out. You went back far enough to undo it.'],      // noon, from the other side
  buried: ['Buried', 'At 12:00:15, the building came down on you. Use the turnstile sooner.'],                // the far end of the strip, after noon
}

// ---- save ------------------------------------------------------------------------------------
type Save = { done: Record<number, { lived: number; span?: number }>; first?: number[]; muted?: boolean }
let save: Save = { done: {} }
try { save = { ...save, ...JSON.parse(localStorage.getItem('noon.save') ?? '{}') } } catch { /* private mode */ }
const store = () => { try { localStorage.setItem('noon.save', JSON.stringify(save)) } catch { /* private mode */ } }
const packRun = (s: Sim) => s.frames.flatMap(f => [f.x, f.z, f.h, 0, f.carry, f.req].map(v => Math.round(v * 1000) / 1000))
/** The player's own first run, moved to where the last mission expects it. */
function firstRun(): Frame[] {
  const off = GHOST_OFFSET * HZ
  if (save.first?.length && save.first.length / 6 <= LEVELS[0].T * HZ + 1) { const a = save.first, out: Frame[] = []; let step = 0; for (let i = 0; i + 5 < a.length; i += 6) { if (i) { const d = Math.hypot(a[i] - a[i - 6], a[i + 1] - a[i - 5]); step += d / cycle(d * HZ) } out.push({ t: off + i / 6, dir: 1, x: a[i], z: a[i + 1], h: a[i + 2], step, carry: a[i + 4], req: a[i + 5], ride: 0, exp: 0, tau: i / 6 }) } return out }
  return cannedRun()
}
const cannedRun = (): Frame[] => runBot(LEVELS[0]).frames.map(f => ({ ...f, t: f.t + GHOST_OFFSET * HZ }))
function newSim(i: number) {
  return new Sim(LEVELS[i], LEVELS[i].handoff ? firstRun() : undefined)
}
const touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const say = (t: string) => !touch ? t : t.replace('Walk with WASD, the arrow keys, or by holding the mouse', 'Walk by holding a finger').replace(/[Pp]ress E/, m => m[0] + 'ress Act').replace('Hold Shift', 'Hold Faster').replace('Hold Z', 'Hold Undo')
const unlocked = (id: number) => id === 1 || !!save.done[id - 1] || !!save.done[id]

// ---- state -----------------------------------------------------------------------------------
type Mode = 'menu' | 'play' | 'fail' | 'win' | 'demo' | 'walk'
let mode: Mode = 'menu', idx = 0, sim: Sim, view: View, sel = 1
let started = false, acc = 0, peek: number | null = null, undoing = 0, sinceMove = 0
let rep = { t: 0, dir: 1 as 1 | -1, lo: 0, hi: 0, rest: 0 }
let walk = { path: null as Walk | null, sec: 0, sim: null as Sim | null, step: 0, d: 0 }      // on the way to the next room; `sim` is the one behind
let hints = 0, tips = new Set<string>(), tipUntil = 0, tipLater = 0, real = 0
const keys = new Set<string>(), ptr = { on: false, x: 0, y: 0 }, sound = new Sound(), strip = new Strip()
let after = 0           // for how many seconds the building has been falling on whoever was too late
let noted = false      // is the tip on screen about something that just happened?
let fastBtn = false, undoBtn = false, actEdge = false
let mem = { t: 0, doors: [] as boolean[], plates: [] as boolean[], sched: [] as boolean[], steps: new Map<object, number>(), seen: 0, owed: 0, paid: 0, carry: -1, dir: 1, cross: 0, note: '', fall: 0 }

function show(id: string, on: boolean) { $(id).hidden = !on }
function tip(text: string, sec = 8) { $('tip').classList.toggle('up', mode === 'play' && view.project(sim.x, 0, sim.z).y > innerHeight * .5); $('tip').textContent = say(text); $('tip').classList.add('on'); tipUntil = real + sec; noted = false }
function tipFor(at: string) { const L = LEVELS[idx]; if (tips.has(at) || (at === 'carry' && tips.has('door'))) return; const t = L.tips?.find(t => t.at === at); if (t) { tips.add(at); tip(t.text) } }

function load(i: number, keepTips = false, inv?: boolean) {
  idx = i; sim = newSim(i); view.load(sim); started = false; acc = 0; peek = null; undoing = 0
  clearTimeout(tipLater); if (!keepTips) { tips = new Set(); hints = 0 }
  // to and from the menu, the other direction in time spreads out from the room
  view.polarity(inv ?? sim.dir === -1, ...(mode === 'menu' && !calm ? [sim.W / 2, sim.H / 2] as const : [])); resetMem()
}
/** How many doors have been seen standing open with nobody there. */
const seenOpen = () => sim.L.due ? sim.debts.filter(d => sim.seenOpen(d)).length : 0
function resetMem() {
  actEdge = false
  mem = { t: sim.t, doors: sim.doors.map((_, i) => sim.doorOpen(i, sim.t)), plates: sim.doors.flatMap((d, i) => d.plates.map(p => sim.padDown(i, p, sim.t))), sched: ['K', 'J'].map(k => sim.schedOpen(k, sim.t)), steps: new Map(), seen: seenOpen(), owed: sim.owed.length, paid: sim.debts.length - sim.owed.length, carry: sim.carry, dir: sim.dir, cross: 0, note: sim.note, fall: (sim.t - sim.noon) / HZ }
}
/** Out of this room and through the corridor to the next one, in the same direction in time, while the clock runs on to noon. */
function onward() {
  const old = sim, way = LEVELS[idx].way
  if (!way || old.status !== 'win') return play(idx + 1)
  const [x, z] = [old.x, old.z], at = LEVELS[idx + 1].at
  idx++; sim = newSim(idx); const [dx, dz] = view.leave(sim)
  walk = { path: new Walk([[x + dx, z + dz], ...way.map(p => [p[0] - at[0], p[1] - at[1]] as [number, number]), sim.start]), sec: 0, sim: old, step: old.steps, d: 0 }
  mode = 'walk'; view.polarity(sim.dir === -1, x + dx, z + dz); actEdge = false
  for (const id of ['win', 'fail', 'strip']) show(id, false); $('tip').classList.remove('on')
}
/** Runs are about as long as they look, but nobody wants to watch a long one. */
const walkTime = () => clamp(walk.path!.length / SPEED, 2, 6)
function walking(dt: number) {
  const D = walkTime(), P = walk.path!, was = walk.d
  walk.sec += dt * (fastBtn || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1)
  const k = Math.min(1, walk.sec / D), e = .22 / D * 2      // up to speed, along, and to a stop
  const u = k < e ? k * k / (2 * e) : k > 1 - e ? 1 - e - (1 - k) ** 2 / (2 * e) : k - e / 2
  walk.d = u / (1 - e) * P.length
  const v = dt ? (walk.d - was) / dt : 0; walk.step += (walk.d - was) / cycle(Math.min(v, SPEED * 1.35))
  if (Math.floor(walk.step * 2) !== Math.floor((walk.step - (walk.d - was) / cycle(Math.min(v, SPEED * 1.35))) * 2)) sound.play('step', 1, .4, .95)
  if (k >= 1) return play(idx, false, true)
  const o = walk.sim!, [x, z] = P.point(walk.d), tf = o.t + (o.noon - o.t) * k
  view.frame(sim.t, sim.noon, sim.dir, true, dt, real, { walk: { k, x, z, h: P.heading(walk.d), step: walk.step, v: Math.min(v, SPEED), dir: o.dir, tf, item: o.carry >= 0 }, trails: false })
  $('clock').textContent = clock(tf, o.noon, true); const sm = document.createElement('small'); sm.textContent = o.dir === 1 ? 'Forward' : 'Inverted'; $('clock').append(sm)
}
function play(i: number, keepTips = false, there = false) {
  if (there) { view.arrive(); started = false; acc = 0; peek = null; undoing = 0; clearTimeout(tipLater); tips = new Set(); hints = 0; resetMem() } else load(i, keepTips)
  mode = 'play'
  const L = LEVELS[i]
  $('name').textContent = $('i-name').textContent = L.name
  $('i-tip').textContent = say(L.tips?.find(t => t.at === 'start')?.text ?? '')
  $('brief').replaceChildren(...L.brief.map(t => { const p = document.createElement('p'); p.textContent = t; return p }))
  $('hud').classList.remove('moving')
  for (const x of ['menu', 'fail', 'win']) show(x, false); show('hud', true); show('strip', true)
  $('tip').classList.remove('on'); tipUntil = 0
  sound.prepare(L.id, L.T, sim.noon / HZ); sound.stop()
}
function menu() {
  mode = 'menu'; sound.stop(); for (const x of ['hud', 'fail', 'win', 'strip']) show(x, false); show('menu', true)
  sel = LEVELS.find(l => !save.done[l.id])?.id ?? 12
  load(sel - 1, false, false); buildDial(); startReplay(true); askReset(false)
}
/** At the end of it all, the clock goes on past noon. */
const OUT = (END + 10) * HZ
/** Show the whole mission from outside time. */
function startReplay(menuLoop = false) {
  const fr = [...sim.ghosts, ...sim.segs].flatMap(g => [g.from, g.frames[g.frames.length - 1].t])
  rep = { t: 0, dir: 1, lo: menuLoop ? 0 : Math.max(0, Math.min(...fr) - 20), hi: menuLoop ? sim.N : Math.min(sim.N, Math.max(...fr) + 40), rest: 0 }
  if (mode === 'win' && sim.L.handoff) { rep.hi = sim.N + OUT; rep.t = Math.max(sim.t, sim.N - 4 * HZ); resetMem(); mem.fall = -4; return }      // out in time: now look back at what you got out of
  rep.t = rep.lo; resetMem(); mem.fall = (rep.t - sim.noon) / HZ
}

const livedText = (lived: number, span: number) => `You spent ${Math.round(lived)} seconds in the room. The clock covered just ${Math.round(span)} seconds.`
function buildDial() {
  const d = $('dial'); d.replaceChildren()
  const hand = document.createElement('i'); hand.id = 'hand'; hand.style.transform = `rotate(${sel * 30}deg)`; d.append(hand)
  const face = document.createElement('div'); face.id = 'face'
  const h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button'); b.id = 'go'
  face.append(h, p, b); d.append(face)
  const paint = () => {
    const L = LEVELS[sel - 1], done = save.done[sel]
    h.textContent = L.name; p.textContent = done ? 'Done.' + (done.span && done.lived > done.span + 1 ? ' ' + livedText(done.lived, done.span) : '') : ''; p.hidden = !done
    b.textContent = done ? 'Play again' : sel === 1 ? 'Begin' : 'Play'; hand.style.transform = `rotate(${sel * 30}deg)`
    d.querySelectorAll('.n').forEach((n, i) => n.classList.toggle('sel', i + 1 === sel))
  }
  for (const L of LEVELS) {
    const n = document.createElement('button'), a = L.id * Math.PI / 6
    n.className = 'n' + (save.done[L.id] ? ' done' : ''); n.textContent = String(L.id); n.disabled = !unlocked(L.id); n.setAttribute('aria-label', `Mission ${L.id}, ${L.name}`)
    n.style.left = 50 + Math.sin(a) * 41 + '%'; n.style.top = 50 - Math.cos(a) * 41 + '%'
    n.onclick = () => { sound.unlock(); sound.play('ui'); if (sel === L.id) return play(sel - 1); sel = L.id; load(sel - 1, false, false); startReplay(true); paint() }
    d.append(n)
  }
  b.onclick = () => { sound.unlock(); play(sel - 1) }
  paint()
}

// ---- input -----------------------------------------------------------------------------------
const MOVE: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  sound.unlock()
  if (e.code in MOVE || e.code === 'Space') { if (mode !== 'menu') e.preventDefault() }
  if (e.repeat) return
  if (e.code === 'KeyF') return fullscreen()
  if (e.code === 'KeyM') return mute()
  keys.add(e.code)
  if (mode === 'menu') {
    const s = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 0
    if (s) { const n = sel + s; if (n >= 1 && n <= 12 && unlocked(n)) (document.querySelectorAll('#dial .n')[n - 1] as HTMLElement).click() }
    if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') play(sel - 1)
    return
  }
  if (mode === 'walk' && ['KeyE', 'Space', 'Enter'].includes(e.code)) return play(idx, false, true)      // no need to watch
  if (e.code === 'KeyE' || e.code === 'Space') { if (mode === 'win' || mode === 'demo') return void (document.activeElement?.tagName !== 'BUTTON' && next()); actEdge = true }
  if (e.code === 'Enter' && (mode === 'win' || mode === 'demo') && document.activeElement?.tagName !== 'BUTTON') next()
  if (e.code === 'KeyR') play(idx, true)
  if (e.code === 'KeyH') hint()
  if (e.code === 'Escape' && !document.fullscreenElement) menu()      // in full screen, Esc belongs to the browser
})
addEventListener('keyup', e => keys.delete(e.code))
addEventListener('blur', () => { keys.clear(); ptr.on = false; fastBtn = undoBtn = false; peek = null })
const gl = $<HTMLCanvasElement>('gl')
gl.addEventListener('pointerdown', e => { sound.unlock(); ptr.on = true; ptr.x = e.clientX; ptr.y = e.clientY; gl.setPointerCapture(e.pointerId) })
gl.addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY })
gl.addEventListener('pointerup', () => ptr.on = false); gl.addEventListener('pointercancel', () => ptr.on = false)
const sc = strip.c
sc.addEventListener('pointerdown', e => { sc.setPointerCapture(e.pointerId); scrub(e) })
sc.addEventListener('pointermove', e => { if (sc.hasPointerCapture(e.pointerId)) scrub(e) })
sc.addEventListener('pointerup', () => peek = null); sc.addEventListener('pointercancel', () => peek = null)
function scrub(e: PointerEvent) { const t = strip.tickAt(e.clientX, sim.N); if (mode === 'win' || mode === 'demo') rep.t = clamp(t, rep.lo, rep.hi); else peek = t }
const hold = (id: string, f: (v: boolean) => void) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); f(true) }); for (const k of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(k, () => f(false)) }
hold('t-undo', v => undoBtn = v); hold('t-fast', v => fastBtn = v); hold('t-act', v => { if (v) actEdge = true })
// this button goes away as soon as it works, so listen for the release everywhere
$('f-undo').addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); undoBtn = true; const up = (u: PointerEvent) => { if (u.pointerId !== e.pointerId) return; undoBtn = false; removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }; addEventListener('pointerup', up); addEventListener('pointercancel', up) })
$('b-restart').onclick = $('f-restart').onclick = $('w-again').onclick = () => { play(idx, true); blur() }
$('b-menu').onclick = menu; $('b-hint').onclick = () => { hint(); blur() }; $('b-mute').onclick = () => { mute(); blur() }
$('w-next').onclick = () => next(); $('w-flip').onclick = () => { rep.dir = -rep.dir as 1 | -1; view.polarity(rep.dir === -1, sim.W / 2, sim.H / 2); $('w-flip').textContent = rep.dir === 1 ? 'Watch in reverse' : 'Watch forward'; blur() }
function blur() { (document.activeElement as HTMLElement)?.blur() }
// ---- full screen and starting over
const root = document.documentElement
if (!document.fullscreenEnabled) show('o-full', false)      // iPhones, and pages that are not allowed to
function fullscreen() { if (document.fullscreenEnabled) void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => { /* refused: stay as we are */ }) }
document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement, b = $('o-full'), text = on ? 'Leave full screen' : 'Full screen'; b.classList.toggle('on', on); b.title = text + ' (F)'; b.setAttribute('aria-label', text) })
$('o-full').onclick = () => { sound.unlock(); fullscreen(); blur() }
function askReset(on: boolean) { show('o-ask', on); show('o-reset', !on && (Object.keys(save.done).length > 0 || !!save.first)) }
$('o-reset').onclick = () => { askReset(true); $('o-no').focus() }
$('o-no').onclick = () => { askReset(false); $('o-reset').focus() }
$('o-yes').onclick = () => { save = { done: {}, muted: save.muted }; store(); menu(); blur() }
function mute() { save.muted = !sound.muted; sound.setMuted(save.muted); $('b-mute').textContent = save.muted ? 'Sound off' : 'Sound on'; const b = $('o-sound'), text = save.muted ? 'Turn sound on' : 'Turn sound off'; b.classList.toggle('off', save.muted); b.title = text + ' (M)'; b.setAttribute('aria-label', text); store() }
$('o-sound').onclick = () => { sound.unlock(); mute(); blur() }
// browsers keep a page silent until it is first touched, so listen for that everywhere
for (const k of ['pointerdown', 'pointerup', 'click']) addEventListener(k, () => { if (!document.hidden) sound.unlock() }, true)
document.addEventListener('visibilitychange', () => sound.hide(document.hidden))
function next() { if (mode === 'demo') return play(idx, true); if (idx === 11) menu(); else onward(); blur() }
/** A solution, around the player's own first run if it can be done. */
function solved(L: typeof LEVELS[number]) {
  if (L.handoff) { try { const s = runBot(L, undefined, firstRun()); if (s.status === 'win') return s } catch { /* that run needs other timing */ } return runBot(L, undefined, cannedRun()) }
  return runBot(L)
}
function hint() {
  if (mode === 'walk') return
  if (mode !== 'play' && mode !== 'fail') return
  const h = LEVELS[idx].hint
  if (hints < h.length) {
    const text = h[hints++] + (hints < h.length ? '' : (touch ? ' Tap Hint once more to watch a solution.' : ' Press H once more to watch a solution.'))
    if (mode === 'fail') $('f-text').textContent = say(text); else tip(text, 14)
    return
  }
  hints = 0; const r = solved(LEVELS[idx]); $('hud').classList.add('moving'); $('tip').classList.remove('on')
  sim = r; view.load(sim); mode = 'demo'; startReplay(); view.polarity(false); peek = null
  show('fail', false); show('win', true); $('w-title').textContent = 'One way to do it'; $('w-text').textContent = 'Watch all your trips through the room at once. Drag the strip to move through time.'; $('w-next').textContent = 'Try it yourself'; $('w-flip').textContent = 'Watch in reverse'; show('w-again', false); tipUntil = 0
}

function win() {
  mode = 'win'; const L = LEVELS[idx], lived = sim.frames.length / HZ, n = sim.segs.length
  const ts = sim.frames.map(f => f.t), span = (Math.max(...ts) - Math.min(...ts)) / HZ
  if (!(save.done[L.id]?.span && save.done[L.id].lived <= lived)) save.done[L.id] = { lived, span }
  if (L.id === 1 && !save.first?.length) save.first = packRun(sim)      // the first time is the one that counts
  store(); sound.play('win'); show('win', true); show('w-again', true); tipUntil = 0
  $('w-title').textContent = L.id === 12 ? 'You\'re out' : 'What happened'
  const count = ['', 'one of you', 'two of you', 'three of you', 'four of you', 'five of you'][n] ?? `${n} of you`
  $('w-text').textContent = L.id === 12
    ? 'You were the stranger behind the glass. You found the case because you left it there. It goes round and round the same twelve rooms. Nobody ever brought it in. The code is out, in your head. Behind you, the building comes down right on time.'
    : n === 1 ? 'A stranger held the door for you. They were walking backwards.' : `It took ${count}. ${livedText(lived, span)}` + (L.id === 10 ? ' The case is in the next vault. Go and get it.' : L.id === 11 ? ' You have the case back. You\'ve learned the code by heart.' : '')
  $('w-next').textContent = L.id === 12 ? 'Back to missions' : 'Next mission'; $('w-flip').textContent = 'Watch in reverse'
  startReplay(); view.polarity(false, sim.x, sim.z)
}
function missed() {
  const d = sim.missed!, D = sim.doors[d.door], left = sim.held(d.door, sim.t - sim.dir)
  return `To keep door ${D.id} open, you had to hold ${D.plates.length > 1 ? 'both plates down together' : 'the plate down'} from ${sim.owedSpan(d).text}. ${left ? 'You left too soon.' : 'You were not there in time.'}`
}
/** Has the building come down on you, rather than something else gone wrong? */
const late = () => sim.status === 'fail' && sim.dir === 1 && sim.t >= sim.noon && (sim.fail === 'end' || sim.fail === 'far')
/** The clock runs on behind the card until all of it has come down. */
const falling = () => late() && (sim.t - sim.noon) / HZ + after < END + 8
function fail() {
  mode = 'fail'; tipUntil = 0; let [a, b] = FAIL[late() ? sim.fail === 'end' ? 'end' : 'buried' : sim.fail === 'end' ? 'sealed' : sim.fail!]; if (sim.fail === 'end' && sim.L.late) b = sim.L.late; if (sim.fail === 'plate') b = missed()
  const down = late(), noon = down && sim.fail === 'end', me = { x: sim.x, z: sim.z, t: 1, size: 1.2 }, E = sim.exits      // at noon only the way out goes, and the rest of it as late as ever
  if (down) { view.stage!.bury(...noon ? [{ x: avg(E, 0) + .5, z: avg(E, 1) + .5, t: 0, size: 1.3 }, me] : [me]); mem.fall = (sim.t - sim.noon) / HZ }
  $('f-title').textContent = a; $('f-text').textContent = b; show('fail', true)
  sound.stop(.1); sound.play(sim.fail === 'blast' ? 'blast' : sim.fail === 'end' ? 'noon' : 'paradox'); if (noon) sound.play('blast', 1, .8); if (!calm) view.shake = noon ? 2.2 : 1.2
}

// ---- sounds made by the world as the clock passes over it ------------------------------------
/** Every explosion the clock passes over, `s` seconds after noon. */
function ruinSounds(s: number, dir: 1 | -1) {
  const a = Math.min(mem.fall, s), b = Math.max(mem.fall, s); mem.fall = s; if (b <= 0 || b - a > 2) return
  if (Math.floor(a - 1e-6) !== Math.floor(b - 1e-6) && b < END) sound.play('alarm', dir, .3)      // once a second, with the red light
  for (const m of view.stage!.ruin.booms) {
    const t = when(m.t); if (t < a || t >= b) continue
    // the small ones are somewhere else in the building; the last ones are not
    const end = m.t >= 1; sound.play('blast', dir, end ? 1 : m.size * .7, end ? m.t === 1 ? .55 : .7 + (m.x * 7 % 1) * .3 : .6 + (m.x * 7 % 1) * .15)
    if (!calm) { view.shake = Math.max(view.shake, end ? 4 : m.size * 1.3); if (m.t === 1) view.flash = .75 }
  }
}
function worldSounds(t: number, dir: 1 | -1, live: boolean) {
  if (!late()) ruinSounds((t - sim.noon) / HZ, dir)      // after the end the building has a time of its own
  const T = Math.round(clamp(t, 0, sim.N)); if (T === mem.t && !live) return
  sim.doors.forEach((_, i) => { const o = sim.doorOpen(i, T); if (o !== mem.doors[i]) { sound.play('door', dir, .6); mem.doors[i] = o } })
  let k = 0; for (const [i, d] of sim.doors.entries()) for (const p of d.plates) { const o = sim.padDown(i, p, T); if (o !== mem.plates[k]) { sound.play('plate', dir, .6, o ? 1 : .8); mem.plates[k] = o } k++ }
  ;['K', 'J'].forEach((id, i) => { const o = sim.schedOpen(id, T); if (o !== mem.sched[i]) { sound.play('door', dir, .9, .7); mem.sched[i] = o } })
  if (sim.blastTiles.length) { const b = sim.blastTick(); if ((mem.t - b) * (T - b) <= 0 && mem.t !== T) { sound.play('blast', dir, 1); if (!calm) view.shake = 2.2 } }
  for (const b of view.stage!.bodies(T, live)) { const s = Math.floor(b.step * 2); const m = mem.steps.get(b.seg); if (m !== undefined && m !== s && b.v > .6) sound.play('step', b.me ? 1 : (b.f.dir * (live ? sim.dir : dir)) as 1 | -1, b.me ? .5 : .28, .92 + (s % 3) * .07); mem.steps.set(b.seg, s) }
  mem.t = T
}

// ---- the loop --------------------------------------------------------------------------------
let lastT = performance.now()
function frame(now: number) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - lastT) / 1000); lastT = now; advance(dt)
}
function advance(dt: number) {
  real += dt
  document.body.classList.toggle('walk', mode === 'walk'); if (mode !== 'fail') after = 0
  if (mode === 'walk') { sound.rest(true); sound.stop(.8); { const t = (walk.sim!.t - walk.sim!.noon) / HZ * (1 - Math.min(1, walk.sec / walkTime())); sound.rumble(t > 0 ? .35 : 0) } walking(dt); document.body.classList.toggle('inv', view.inv); return }
  let tf = sim.t, dir: number = sim.dir, live = false
  if (mode === 'menu' || mode === 'win' || mode === 'demo') {
    const past = (rep.t - sim.noon) / HZ, long = rep.hi > sim.N && past > 2 && past < END - 2      // the wait between noon and the end of it all, seen from outside
    const pace = long ? 4 : (rep.hi - rep.lo) / HZ > 24 && rep.t < sim.N - 5 * HZ ? 1.5 : 1, end = rep.dir === 1 ? rep.hi : rep.lo
    if (rep.t !== end) { rep.t = clamp(rep.t + rep.dir * dt * HZ * (mode === 'menu' ? 1 : pace), rep.lo, rep.hi); rep.rest = 0 }
    else if (mode === 'menu' && (rep.rest += dt) > 1.3) rep.t = rep.lo      // behind the dial it loops; otherwise it stays on the last moment
    if (mode !== 'menu') { if (rep.t === end) sound.stop(.8); else sound.sync(rep.t, rep.dir, pace) }
    tf = rep.t; dir = rep.dir
    if (mode !== 'menu') worldSounds(tf, rep.dir, false)
  } else {
    live = true
    const undo = undoBtn || keys.has('KeyZ') || keys.has('Backspace')
    if (undo && peek === null) {
      if (mode === 'fail') { mode = 'play'; show('fail', false) }
      if (noted) { noted = false; $('tip').classList.remove('on') }
      undoing += dt; const d0 = sim.dir; sim.undo(Math.round(clamp(1 + undoing * 5, 1, 9) * dt * HZ)); if (sim.dir !== d0) view.polarity(sim.dir === -1, sim.x, sim.z)
      acc = 0; resetMem(); sound.stop(.05); if (sim.frames.length <= 1) { started = false; $('hud').classList.remove('moving'); $('tip').classList.remove('on') }
    } else {
      if (undoing) {        // let go: step back out of a turnstile, then wait for the player
        undoing = 0; started = false
        while (sim.ride > 0 && sim.ride <= RIDE && sim.frames.length > 1) sim.undo(1)
        resetMem()
      }
      let mx = 0, mz = 0
      for (const k of keys) if (MOVE[k]) { mx += MOVE[k][0]; mz += MOVE[k][1] }
      if (ptr.on) { const p = view.pick(ptr.x, ptr.y); if (p) { const dx = p.x - sim.x, dz = p.z - sim.z, l = Math.hypot(dx, dz); if (l > .18) { const k = Math.min(1, l * 2) / l; mx = dx * k; mz = dz * k } } }
      const fast = fastBtn || keys.has('ShiftLeft') || keys.has('ShiftRight')
      if (mode === 'play' && peek === null) {
        if (!started && (mx || mz || actEdge || fast)) { started = true; $('hud').classList.add('moving') }
        if (started) {
          acc += dt * HZ * (fast ? 4 : 1)
          while (acc >= 1 && sim.status === 'play') {
            const d0 = sim.dir, r0 = sim.ride
            const a = actEdge; actEdge = false; sim.note = ''; sim.step(mx, mz, a); acc--
            if (sim.note && (a || sim.note !== mem.note)) { tip(sim.note, 5); noted = true }      // once on arriving at a way out that will not open, or on every failed act
            mem.note = sim.note
            if (!r0 && sim.ride) sound.play('turn', 1, 1)
            if (sim.dir !== d0) { view.polarity(sim.dir === -1, sim.x, sim.z); tipLater = window.setTimeout(() => { if (mode === 'play' && sim.segs.length > 1) tipFor('turned') }, 700) }
            events()
          }
          if (mode === 'play') sound.sync(sim.t + sim.dir * acc, sim.dir, fast ? 4 : 1)
          if (sim.status === 'fail') fail(); else if (sim.status === 'win') { win(); tf = rep.t; dir = rep.dir; live = false }
        }
      } else if (mode === 'fail') { sound.stop(.1); if (falling()) { after += dt; ruinSounds((sim.t - sim.noon) / HZ + after, 1) } }
      if (peek !== null) sound.stop(.05)
      if (mode !== 'play' || peek !== null) actEdge = false      // otherwise it waits for the next tick
    }
    if (live) { tf = peek ?? clamp(sim.t - sim.dir * (1 - Math.min(1, acc)), 0, sim.N); if (sim.frames.length < 2 || mode === 'fail') tf = peek ?? sim.t; if (started && peek === null && !undoing) worldSounds(sim.t, sim.dir, true) }
  }
  const p = live && peek === null
  // wherever time stands still there is calm music; the mission's own takes over once it moves
  sound.rest(mode === 'menu' || mode === 'fail' || (mode === 'play' ? !$('hud').classList.contains('moving') || !sound.score : rep.t === (rep.dir === 1 ? rep.hi : rep.lo)))
  // the rumble of a building on its way down, or back up
  const s = (tf - sim.noon) / HZ + after, moves = mode === 'fail' ? falling() : mode === 'play' ? started && peek === null && !undoing : rep.t !== (rep.dir === 1 ? rep.hi : rep.lo)
  sound.rumble(mode !== 'menu' && moves && s > 0 ? s > END ? .15 + .85 * Math.exp(-(s - END) / 2.5) : .12 + .6 * (s / END) ** 1.5 : 0)
  // tremors that come and go, and get stronger
  if (!calm && mode !== 'menu' && moves && s > 0 && s < END) view.shake = Math.max(view.shake, (.06 + .5 * (s / END) ** 2) * Math.max(0, Math.sin(s * 1.9) * Math.sin(s * .83 + 1)))
  view.frame(tf, sim.noon, dir, live, dt, real, { px: p ? sim.x : undefined, pz: p ? sim.z : undefined, wide: mode === 'win' || mode === 'demo', card: mode === 'win' || mode === 'demo' || mode === 'fail' ? 560 : mode === 'play' && !$('hud').classList.contains('moving') ? 460 : 0, menu: mode === 'menu', trails: mode === 'play', after, brk: calm || after ? 0 : mode === 'fail' ? 1 : undoing ? .35 : 0, dim: 0 })
  ui(tf, dir, live)
}
function events() {
  const left = (sim.noon - sim.t) * sim.dir; if (sim.dir === sim.L.exitDir && left > 0 && left <= 5 * HZ && left % HZ === 0) sound.play('tick')
  if (sim.frames[0].t === sim.noon && sim.frames.length === 2) sound.play('noon', sim.dir, .6)      // every mission but the first sets out from the stroke itself
  const paid = sim.debts.length - sim.owed.length, owed = sim.owed.length
  const seen = seenOpen(); if (seen > mem.seen) { sound.play('credit'); tipFor('debt') } mem.seen = seen
  if (owed < mem.owed && paid > mem.paid) { sound.play('paid'); if (started) tip('You held the door open for your earlier self.', 4) }
  mem.owed = owed; mem.paid = paid
  if (sim.carry !== mem.carry) { sound.play(sim.carry >= 0 ? 'pick' : 'drop'); if (sim.carry >= 0) tipFor('carry'); mem.carry = sim.carry }
  if (sim.nearRest()) tipFor('item'); if (sim.nearDoor() >= 0) tipFor('door')
  if (sim.exp > 1 && Math.floor(sim.exp) % 5 === 0) sound.play('eye', 1, 1, .8 + sim.exp / 20)
  const cr = sim.crosses.filter(c => c.done).length; if (cr > mem.cross) sound.play('glass'); mem.cross = cr
}

// ---- words on top of the picture -------------------------------------------------------------
const pool: HTMLSpanElement[] = []
function ui(tf: number, dir: number, live: boolean) {
  const inv = view.inv; document.body.classList.toggle('inv', inv); document.body.classList.toggle('over', mode !== 'play'); document.body.classList.toggle('shown', mode === 'win' || mode === 'demo')
  let n = 0; const taken: [number, number, number][] = []
  const label = (text: string, x: number, y: number, z: number, cls = '', c = '') => {
    const e = pool[n] ??= $('labels').appendChild(document.createElement('span')); n++
    if (e.textContent !== text) e.textContent = text; e.className = cls; e.style.setProperty('--c', c); e.hidden = false
    const p = view.project(x, y, z), hw = e.offsetWidth / 2 + 6; p.x = clamp(p.x, hw, innerWidth - hw)
    for (const [x, y, w] of taken) if (Math.abs(x - p.x) < w + hw - 8 && Math.abs(y - p.y) < 27) p.y = y - 27      // never on top of each other
    taken.push([p.x, p.y, hw]); e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`
  }
  if (mode === 'play' || mode === 'fail') {
    const s = sim, left = (ticks: number) => (Math.max(0, ticks) / HZ).toFixed(1)
    for (const id of ['K', 'J']) {
      const iv = s.L.sched?.[id]?.[0]; if (!iv) continue
      const cells: number[][] = []; s.map.forEach((r, z) => [...r].forEach((c, x) => { if (c === id) cells.push([x + .5, z + .5]) })); if (!cells.length) continue
      const now = Math.round(tf), open = s.schedOpen(id, now), edge = iv.map(v => v * HZ).filter(v => v > 0 && v < s.N && (v - now) * dir > 0).sort((a, b) => (a - b) * dir)[0]
      if (edge !== undefined) label(`${open ? 'Closes' : 'Opens'} in ${left((edge - tf) * dir)} s`, avg(cells, 0), 1.1, Math.min(...cells.map(c => c[1])) - .4)
      else label(open ? 'Open' : 'Closed', avg(cells, 0), 1.1, Math.min(...cells.map(c => c[1])) - .4)
    }
    if (s.blastTiles.length) { const d = (s.blastTick() - tf) * dir; if (d > 0) label(`${dir === 1 ? 'Blast' : 'Wall returns'} in ${left(d)} s`, s.blastTiles[1][0] + .5, 1.3, s.blastTiles[0][1] - .2, '', '') }
    for (const d of s.debts) if (s.L.due && d.dir === dir) {      // a door with its own seconds, for as long as you can still walk through
      const D = s.doors[d.door], open = tf >= d.t0 && tf <= d.t1, edge = (dir === 1) === open ? d.t1 : d.t0
      if ((edge - tf) * dir > 0) label(`${open ? 'Closes' : 'Opens'} in ${left((edge - tf) * dir)} s`, D.cx, 1.1, Math.min(...D.tiles.map(t => t[1])) - .4)
    }
    const seen = new Set<string>()
    for (const d of s.owed) for (const p of s.doors[d.door].plates) {
      const k = p.join(); if (seen.has(k) || d.t1 - d.t0 < 6 || (s.L.due && !s.seenOpen(d))) continue
      const q = s.owedSpan(d), until = dir === 1 ? q.lo - tf : tf - q.hi, inside = tf >= q.lo && tf <= q.hi, on = inside && s.plateDown(p, Math.round(tf))
      if (s.L.due && dir === d.dir) { seen.add(k); if (!inside) label('Owed', p[0], .9, p[1] - .4, 'debt'); else if (!on) label(s.doors[d.door].plates.length > 1 ? 'Hold both later' : 'Hold this later', p[0], 1.5, p[1] - .4, 'debt'); continue }
      if (!inside && until < 0) { if (dir === -1) { seen.add(k); label(d.paid ? 'Not held long enough' : 'Still owed', p[0], .9, p[1] - .4, 'debt') } continue }
      seen.add(k); label(on ? `Keep holding, ${left(dir === 1 ? q.hi - tf : tf - q.lo)} s` : inside ? 'Hold now' : s.L.id > 6 ? 'Owed' : `Hold in ${left(until)} s`, p[0], inside ? 1.5 : .9, p[1] - .4, 'debt')
    }
    const e = s.exits; label('Way out', avg(e, 0) + .5, 1.35, Math.min(...e.map(c => c[1])), 'out', s.L.exitDir === -1 ? 'var(--cyan)' : 'var(--red)')
  }
  for (; n < pool.length; n++) pool[n].hidden = true
  if (mode === 'menu') return
  $('clock').textContent = clock(tf + after * HZ, sim.noon, true); $('clock').classList.toggle('late', (mode === 'play' || mode === 'fail') && peek === null && dir === sim.L.exitDir && (sim.noon - tf) * dir >= 0 && (sim.noon - tf) * dir <= 5 * HZ && sim.frames.length > 5 * HZ)
  const sm = document.createElement('small'); sm.textContent = peek !== null ? 'Looking at another moment' : mode === 'win' || mode === 'demo' ? '' : !started ? sim.frames.length > 1 ? 'Move to resume' : 'Move to start' : undoing ? 'Undoing' : sim.dir === 1 ? 'Forward' : 'Inverted'; $('clock').append(sm)
  const goals: { ok: boolean; text: string; debt?: boolean }[] = mode === 'play' || mode === 'fail' ? sim.goalState() : []
  if (sim.owed.length && goals !== undefined && (mode === 'play' || mode === 'fail')) for (const d of sim.L.handoff ? [] : sim.owed.slice(0, 3)) if (d.t1 - d.t0 > 6 && sim.seenOpen(d)) goals.push({ ok: false, debt: true, text: `Hold ${plates(sim.doors[d.door])}${sim.owedSpan(d).one ? ' at ' : ', '}${sim.owedSpan(d).text}` })
  if (mode === 'play' || mode === 'fail') goals.push({ ok: false, text: 'Reach the way out' })
  const key = JSON.stringify(goals); if ($('goals').dataset.k !== key) { $('goals').dataset.k = key; $('goals').replaceChildren(...goals.map(g => { const li = document.createElement('li'); li.textContent = g.text; li.className = (g.ok ? 'ok' : '') + (g.debt ? ' debt' : ''); return li })) }
  const can = mode === 'play' && live && peek === null ? sim.prompt() : null, pr = can?.quiet ? null : can, el = $('prompt')
  el.className = pr ? 'on' + (pr.ok ? '' : ' no') : ''; if (pr && el.dataset.k !== pr.label) { el.dataset.k = pr.label; const b = document.createElement('b'), t = document.createElement('span'); b.textContent = touch ? 'Act' : 'E'; t.textContent = pr.label; el.replaceChildren(b, t) }
  if (real > tipUntil) $('tip').classList.remove('on')
  strip.draw(sim, Math.min(tf, sim.N), inv, real, peek !== null)
}
const avg = (a: number[][], k: number) => a.reduce((s, c) => s + c[k], 0) / a.length

// ---- boot ------------------------------------------------------------------------------------
async function boot() {
  await Promise.all([loadModels(), document.fonts.load('800 40px "Saira Extra Condensed"'), document.fonts.load('600 14px Saira')])
  view = new View(gl); view.calm = calm
  if (save.muted) mute()
  sound.unlock()      // plays at once where the browser allows it
  if (touch) { $('f-undo').textContent = 'Hold to undo'; $('f-restart').textContent = 'Restart' }
  menu(); view.snap()
  if (new URLSearchParams(location.search).has('dev')) Object.assign(window, { noon: { get sim() { return sim }, sound, view, play, advance, menu, keys, ptr, win, setSim(s: Sim) { sim = s; view.load(s); $('hud').classList.add('moving') }, set started(v: boolean) { started = v }, get mode() { return mode }, runBot, LEVELS, firstRun, hint, unlockAll() { for (const l of LEVELS) save.done[l.id] ??= { lived: 30 } } } })
  requestAnimationFrame(t => { lastT = t; frame(t); $('load').classList.add('gone') })
}
boot().catch(e => { console.error(e); const l = $('load'); l.classList.remove('gone'); l.classList.add('sorry'); l.textContent = 'NOON needs WebGL, and this browser does not offer it. Try another browser, or turn on hardware acceleration.' })

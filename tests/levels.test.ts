import { describe, it, expect } from 'vitest'
import { LEVELS, GHOST_OFFSET } from '../src/levels'
import { runBot } from '../src/bot'
import { END } from '../src/ruin'
import { Sim, HZ, clock, type Frame } from '../src/sim'

const ghost = (): Frame[] => runBot(LEVELS[0]).frames.map(f => ({ ...f, t: f.t + GHOST_OFFSET * HZ }))

describe('every mission is solvable', () => {
  for (const L of LEVELS) it(`${L.id} ${L.name}`, () => {
    const s = runBot(L, L.solution, L.handoff ? ghost() : undefined)
    expect(s.blocked(), `t=${(s.t / HZ).toFixed(2)} at ${s.x.toFixed(1)},${s.z.toFixed(1)} status ${s.status} owed ${JSON.stringify(s.owed.map(d => [d.t0 / HZ, d.t1 / HZ, d.paid, d.need]))}`).toBe('')
    expect(s.status).toBe('win')
    console.log(L.id, L.name, 'lived', (s.frames.length / HZ).toFixed(1), 'end t', (s.t / HZ).toFixed(1), 'debts', s.debts.map(d => [+(d.t0 / HZ).toFixed(1), +(d.t1 / HZ).toFixed(1)]).join(' | '))
  })
})
describe('maps', () => {
  for (const L of LEVELS) it(`${L.id} is closed and well formed`, () => {
    const s = new Sim(L)
    for (const D of s.doors) expect(D.plates.length).toBeGreaterThan(0)
    for (const row of L.map) expect(row.length).toBeLessThanOrEqual(s.W)
    // flood fill from the start never leaks into the void or off the map (exits aside)
    const q = [[Math.floor(s.x), Math.floor(s.z)]], seen = new Set([q[0].join()])
    while (q.length) { const [c, r] = q.pop()!
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = c + dx, b = r + dz, ch = s.ch(a, b), k = [a, b].join()
        if (s.ch(c, r) === 'E' || s.ch(c, r) === '~') { if (ch === ' ') continue }
        expect(ch, `${a},${b}`).not.toBe(' ')
        if ('#=OY'.includes(ch) || seen.has(k)) continue; seen.add(k); q.push([a, b]) } }
  })
})
describe('time', () => {
  it('un-living restores the exact state', () => {
    const L = LEVELS[10], s = runBot(L, L.solution.slice(0, 13))
    const snap = (s: Sim) => JSON.stringify([s.frames.length, s.t, s.dir, s.x, s.z, s.carry, s.rests, s.debts.map(d => [d.t0, d.t1, d.paid]), s.segs.length])
    const a = snap(s), n = s.frames.length
    const b = runBot(L); b.undo(b.frames.length - n)
    expect(snap(b)).toBe(a)
  })
  it('noon is the end', () => { expect(clock(40 * HZ, 40 * HZ)).toBe('12:00:00'); expect(clock(0, 40 * HZ)).toBe('11:59:20') })
  it('nobody gets past noon', () => { const s = new Sim(LEVELS[0]); for (let i = 0; i < 100 * HZ && s.status === 'play'; i++) s.step(0, 0); expect(s.fail).toBe('end'); expect(clock(s.t, s.noon)).toBe('12:00:00') })
  it('the clock never jumps: every mission starts at noon, and the way you leave leads back to it', () => {
    for (const L of LEVELS) { const s = runBot(L, undefined, L.handoff ? ghost() : undefined); if (L.id > 1) expect(s.frames[0].t, L.name).toBe(s.noon); expect((s.noon - s.t) * s.dir, L.name).toBeGreaterThan(0) }
  })
  it('there is time to spare', () => { for (const L of LEVELS) if (!L.handoff) { const s = runBot(L), ts = s.frames.map(f => f.t); console.log(L.name, 'left at the exit', ((s.noon - s.t) * s.dir / HZ).toFixed(1), 'strip unused', ((L.T * HZ - Math.max(...ts) + Math.min(...ts)) / HZ).toFixed(1)); expect((s.noon - s.t) * s.dir / HZ, L.name).toBeGreaterThan(1.5) } })
  it('the last mission starts at noon, in the same seconds as the first', () => { const s = new Sim(LEVELS[11], ghost()); expect(clock(s.t, s.noon)).toBe('12:00:00'); expect(clock(s.ghosts[0].from, s.noon)).toBe(clock(0, LEVELS[0].T * HZ)) })
  it('you live through the demolition both ways: down before your eyes, and up again', () => {
    const s = runBot(LEVELS[7]), at = LEVELS[7].blast! * HZ, met = s.frames.filter((f, i) => i && f.dir === s.frames[i - 1].dir && (f.t - at) * (s.frames[i - 1].t - at) <= 0 && f.t !== at).map(f => f.dir)
    expect([...new Set(met)]).toEqual([1, -1])
  })
  it('every time named in the texts is real', () => {
    const real = (L: typeof LEVELS[number]) => [0, ...(L.blast ? [L.blast] : []), ...Object.values(L.sched ?? {}).flat(2), ...Object.values(L.due ?? {}).flat(), ...L.solution.filter(c => c[0] === 'until').map(c => c[1] as number)].map(t => clock(t * HZ, new Sim(L).noon)).concat(clock(END * HZ, 0))
    for (const L of LEVELS) for (const w of [...L.brief, ...L.hint, ...(L.tips ?? []).map(t => t.text)].join(' ').match(/\d+:\d\d:\d\d/g) ?? []) expect(real(L), `${L.name}: ${w}`).toContain(w)
  })
})

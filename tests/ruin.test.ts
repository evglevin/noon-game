// What falls down after noon must never lie about where you can go.
import { describe, it, expect } from 'vitest'
import { LEVELS } from '../src/levels'
import { Sim, HZ } from '../src/sim'
import { END, Ruin, airTime, alarm, when } from '../src/ruin'

const pieces = (L: typeof LEVELS[number], low: boolean) => {
  const s = new Sim(L), R = new Ruin(s), out = []
  for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) if (s.ch(c, r) === '#') for (let n = 0; n < 16; n++) {
    const x = c + .5 + (n % 4 - 1.5) * .25, z = r + .5 + (Math.floor(n / 4) - 1.5) * .25, y = low ? .2 : .6
    out.push({ x, y, z, d: R.wall(c, r, x, y, z, n, low) })
  }
  return { s, R, out }
}
describe('the building falls at noon', () => {
  for (const L of LEVELS) it(`${L.name}: never before noon, and never in the way while you can still get out`, () => {
    const { s, R, out } = pieces(L, false)
    expect(R.booms[0].t).toBe(0)
    for (const p of [...out, ...pieces(L, true).out]) expect(p.d.t).toBeGreaterThan(0)
    for (const p of pieces(L, true).out) expect(p.d.t, 'the stumps stand to the end').toBeGreaterThanOrEqual(1)
    for (const { x, y, z, d } of out) if (d.t < 1) {
      const [a, b] = [x + d.dx, z + d.dz]; if (y + d.dy < 0) { expect(s.ch(Math.floor(a), Math.floor(b)), `${a},${b}`).not.toBe('.'); continue }
      for (const D of s.doors) for (const q of D.plates) expect(Math.hypot(a - q[0], b - q[1])).toBeGreaterThan(.9)
      for (const [c, r] of s.exits) expect(Math.hypot(a - c - .5, b - r - .5)).toBeGreaterThan(.9)
      for (const g of s.gates) expect(Math.hypot(a - g.c - .5, b - g.r - .5)).toBeGreaterThan(1)
    }
  })
  const span = (L: typeof LEVELS[number]) => { const s = new Sim(L); return (s.N - s.noon) / HZ }
  it('it starts with a few chips and gets worse, but most of it stands until the time is up', () => {
    for (const L of LEVELS.filter(L => span(L) > 0)) { const { out } = pieces(L, false), by = (t: number) => out.filter(p => p.d.t < t).length / out.length; expect(by(.25), L.name).toBeLessThan(.06); expect(by(.6), L.name).toBeLessThan(.2); expect(by(1), L.name).toBeGreaterThan(.12); expect(by(1), L.name).toBeLessThan(.45); expect(by(1) - by(.5), L.name).toBeGreaterThan(by(.5)) }
  })
  it('all of it goes up at the same moment, whatever room you are in: a mission ends at noon or then', () => { for (const L of LEVELS) expect(span(L), L.name).toBe(L.exitDir === 1 ? 0 : END); expect(when(1)).toBe(END) })
  it('then nothing is left standing', () => { for (const L of LEVELS) for (const low of [true, false]) for (const p of pieces(L, low).out) expect(when(p.d.t) + airTime(p.d)).toBeLessThan(END + 4) })
  it('the alarm is on from noon until the end, and never before', () => { expect([-3, 0, END, END + 3].map(alarm)).toEqual([0, 0, 0, 0]); for (const t of [.5, 5.5, END - .5]) expect(alarm(t)).toBeCloseTo(1) })
  it('it flashes once a second, well under the three that can cause seizures', () => { let n = 0; for (let t = .01; t < END; t += .01) if (alarm(t) >= .5 && alarm(t - .01) < .5) n++; expect(n).toBe(END) })
  it('is the same every time', () => { expect(pieces(LEVELS[3], false).out).toEqual(pieces(LEVELS[3], false).out) })
})

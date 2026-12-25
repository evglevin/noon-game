// The building stands until noon, and then all of it goes.
import { describe, it, expect } from 'vitest'
import { LEVELS } from '../src/levels'
import { Sim, HZ } from '../src/sim'
import { GROUND, Ruin, airTime } from '../src/ruin'

const pieces = (L: typeof LEVELS[number]) => {
  const s = new Sim(L), R = new Ruin(s), out = []
  for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) if (s.ch(c, r) !== ' ') out.push(R.floor(c + .5, -.03, r + .5, 5, false), R.floor(c + .5, -.61, r + .5, 5, true), R.part(c + .5, .5, r + .5, [1, .9, .1], 1), R.part(c + .5, .9, r + .5, [.1, .1, 1], 2))
  for (const low of [true, false]) for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) if (s.ch(c, r) === '#') for (let n = 0; n < 16; n++) out.push(R.wall(c, r, c + .5 + (n % 4 - 1.5) * .25, low ? .2 : .6, r + .5 + (Math.floor(n / 4) - 1.5) * .25, n, low))
  return { R, out }
}
describe('the end of the building', () => {
  for (const L of LEVELS) it(`${L.name}: nothing falls before noon, and then nothing is left standing, the floor included`, () => {
    const { R, out } = pieces(L); expect(Math.min(...R.booms.map(b => b.t))).toBe(0)
    for (const d of out) { expect(d.t).toBeGreaterThanOrEqual(0); expect(d.t + airTime(d)).toBeLessThan(4) }
  })
  it('comes at noon sharp, whatever room you are in', () => { for (const L of LEVELS) { const s = new Sim(L); expect(s.noon, L.name).toBe(L.T * HZ); s.t = s.N - 1; s.dir = 1; s.step(0, 0); s.step(0, 0); expect([s.status, s.t], L.name).toEqual(['fail', s.noon]) } })
  it('leaves nothing in the air: every piece ends on the ground outside, lower than the floor was', () => {
    const R = new Ruin(new Sim(LEVELS[2])), way = new Ruin()
    for (const q of [R, way]) for (let i = 0; i < 300; i++) for (const [y, d] of [[-.03, q.floor(i % 9, -.03, 4, i, false)], [-.61, q.floor(i % 9, -.61, 4, i, true)], [.5, q.part(i % 9, .5, 4, [1, .9, .1], i)], [.6, q.wall(3, 4, 3.5, .6, 4.5, i, false)]] as const) { expect(y + d.dy).toBeGreaterThan(GROUND - .11); expect(y + d.dy).toBeLessThan(-.4); expect(d.t).toBeGreaterThanOrEqual(0) }
  })
  it('is the same every time', () => { expect(pieces(LEVELS[3]).out).toEqual(pieces(LEVELS[3]).out) })
})

// The twelve missions are one building, walked through once.
import { describe, it, expect } from 'vitest'
import { LEVELS } from '../src/levels'
import { Sim } from '../src/sim'
import { corridor } from '../src/ring'

const cells = (L: typeof LEVELS[number], ch: string) => L.map.flatMap((row, r) => [...row].flatMap((c, i) => c === ch ? [[L.at[0] + i, L.at[1] + r]] : []))
describe('the ring', () => {
  LEVELS.forEach((L, i) => {
    if (!i) return
    const last = LEVELS[i - 1]
    it(`${last.name} leads to ${L.name}, in the same direction in time`, () => {
      expect(L.startDir ?? 1).toBe(last.exitDir)
      const floor = corridor(last.way!).floor.map(String), touch = (list: number[][]) => list.filter(([x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => floor.includes(String([x + a, z + b]))))
      const out = cells(last, 'E'), into = touch(cells(L, 'Y'))
      expect(touch(out)).toEqual(out); expect(into.length).toBe(2)
      expect(out.length).toBe(2)
      // the start is right behind that door
      const s = new Sim(L); expect(Math.min(...into.map(([x, z]) => Math.hypot(x - L.at[0] + .5 - s.x, z - L.at[1] + .5 - s.z)))).toBeLessThan(2.3)
    })
  })
  it('comes back to the first room, in the same seconds', () => {
    expect(LEVELS[11].at).toEqual(LEVELS[0].at); const a = new Sim(LEVELS[0]), b = new Sim(LEVELS[11]); expect([a.noon, b.noon]).toEqual([a.N, b.N])
    // but now you leave by the door you once came in by
    expect(LEVELS[11].map.join('\n').replace('S', '.').replace(/[EZ]/g, c => c === 'E' ? 'Y' : 'E')).toBe(LEVELS[0].map.join('\n').replace(/[Si]/g, '.'))
  })
  it('nothing stands in the way of anything else', () => {
    const taken = new Map<string, string>()
    const put = (list: number[][], who: string) => { for (const c of list) { const k = String(c); expect(taken.get(k), `${who} and ${taken.get(k)} at ${k}`).toBeUndefined(); taken.set(k, who) } }
    LEVELS.slice(0, 11).forEach(L => put(L.map.flatMap((row, r) => [...row].flatMap((c, i) => c === ' ' ? [] : [[L.at[0] + i, L.at[1] + r]])), L.name))
    LEVELS.slice(0, 11).forEach(L => { const c = corridor(L.way!); put(c.floor, L.name + ' corridor') })
  })
})

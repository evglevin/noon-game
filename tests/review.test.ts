// Rules that players ran into during review.
import { describe, it, expect } from 'vitest'
import { LEVELS, GHOST_OFFSET } from '../src/levels'
import { runBot } from '../src/bot'
import { HZ, Sim, type Cmd, type Frame } from '../src/sim'
const shift = (fr: Frame[]) => fr.map(f => ({ ...f, t: f.t + GHOST_OFFSET * HZ }))

describe('doors', () => {
  it('a doorway nobody holds closes', () => {
    const sol = LEVELS[2].solution.slice(0, 5)
    expect(() => runBot(LEVELS[2], [...sol, ['go', 16.5, 4], ['until', 12]])).toThrow(/^door/)
  })
})
describe('doors that open by themselves', () => {
  const through: Cmd[] = LEVELS[3].solution.slice(0, 6)
  for (const L of LEVELS.filter(L => L.due)) it(`${L.name}: open in its own seconds and at no other time, until somebody holds it`, () => {
    const s = new Sim(L); s.doors.forEach((D, i) => { const w = L.due![D.id]; for (let t = 0; t <= s.N; t++) expect(s.doorOpen(i, t)).toBe(!!w && t >= w[0] * HZ && t <= w[1] * HZ) })
    expect(s.owed.length).toBe(Object.keys(L.due!).length)
  })
  it('stepping off the plate too soon ends the mission there and then', () => {
    let why = ''; try { runBot(LEVELS[3], [...through, ['until', 4.2], ['go', 19.5, 7.5]]) } catch (e) { why = (e as Error).message }
    expect(why).toMatch(/^plate/); const t = +why.match(/t=([\d.]+)/)![1]; expect(t).toBeGreaterThan(3.5); expect(t).toBeLessThan(4.2)
  })
  it('so does not being there in time', () => { expect(() => runBot(LEVELS[3], [['go', 9.3, 4], ['until', 3.2], ['go', 14, 4], ['until', 6.5], ['turn', '1'], ['go', 20.5, 4.5]])).toThrow(/^plate/) })
  it('standing there for longer keeps the door open for longer', () => {
    const s = runBot(LEVELS[3], [...through, ['until', 1]]); expect(s.owed.length).toBe(0)
    for (const t of [1.2, 2, 2.9, 3, 6, 6.1]) expect(s.doorOpen(0, t * HZ), `${t}`).toBe(true)
    expect(s.doorOpen(0, .5 * HZ)).toBe(false); expect(s.doorOpen(0, 10 * HZ)).toBe(false)
  })
  it('the first way through is not held against you, and can be undone', () => {
    const s = runBot(LEVELS[3], [['until', 9]]); expect(s.status).toBe('play'); expect(s.seenOpen(s.debts[0])).toBe(true)
    s.undo(7 * HZ); expect(s.seenOpen(s.debts[0])).toBe(false)
  })
  it('it closes on whoever dawdles in the doorway', () => { expect(() => runBot(LEVELS[3], [['go', 9.3, 4], ['until', 3.2], ['go', 10.5, 4], ['until', 9]])).toThrow(/^door/) })
  it('says when it will open', () => {
    expect(runBot(LEVELS[3], [['go', 9.3, 4]]).prompt()?.label).toBe('Closed until 12:00:03'); expect(runBot(LEVELS[3], [['go', 9.3, 4], ['until', 8]]).prompt()?.label).toBe('Closed. Hold plate A')
    expect(runBot(LEVELS[4], [['go', 18.7, 4]]).prompt()?.label).toBe('Closed until 11:59:56')
  })
})
describe('the case', () => {
  const ghost = () => shift(runBot(LEVELS[0]).frames)
  it('goes all the way round on your back, and is handed over only once', () => {
    let had = false
    for (const L of LEVELS) { const s = new Sim(L, L.handoff ? ghost() : undefined); expect(s.pack >= 0, `${L.name}: start`).toBe(had); const e = runBot(L, undefined, L.handoff ? ghost() : undefined); had = e.pack >= 0; expect(had, `${L.name}: end`).toBe(L.id !== 10 && L.id !== 12) }
  })
  it('leaves the hands free, and only comes off where it has to be', () => {
    const s = runBot(LEVELS[4], LEVELS[4].solution.slice(0, 4)); expect(s.pack).toBeGreaterThanOrEqual(0); expect(s.items[s.carry].kind).toBe('weight')
    expect(new Sim(LEVELS[4]).prompt()).toBe(null); expect(runBot(LEVELS[9], LEVELS[9].solution.slice(0, 1)).prompt()).toBe(null)
    expect(runBot(LEVELS[9], LEVELS[9].solution.slice(0, 12)).prompt()?.label).toBe('Put the case on the plinth')
  })
})
describe('the last mission works around different first runs', () => {
  const runs: [string, Cmd[]][] = [
    ['picking the case up from the side', [['go', 7.7, 8.5], ['act'], ['go', 12.2, 8], ['wait', 1.2], ['go', 24.5, 8]]],
    ['a slow start', [['wait', 6], ['go', 8.5, 8.5], ['act'], ['go', 12.2, 8], ['wait', 1.2], ['go', 24.5, 8]]],
  ]
  for (const [name, cmds] of runs) it(name, () => {
    const g = shift(runBot(LEVELS[0], cmds).frames), end = g[g.length - 1].t / HZ, L = LEVELS[11]
    const s = runBot(L, [['go', 12.5, 4.5], ['until', 11], ['go', 9.5, 2.5], ['until', 2], ['turn', '1'], ['go', 4.5, 4.5], ['go', 8.5, 8.5], ['act'], ['go', 11.2, 6.6], ['until', end + .5], ['go', 24.5, 7.7]], g)
    expect(s.handoffAt).toEqual([8.5, 8.5]); expect(s.handoffDone()).toBe(true); expect(s.status, s.blocked()).toBe('win')
  })
})

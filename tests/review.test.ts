// Rules that players ran into during review.
import { describe, it, expect } from 'vitest'
import { LEVELS, GHOST_OFFSET } from '../src/levels'
import { runBot } from '../src/bot'
import { HZ, Sim, clock, type Cmd, type Frame } from '../src/sim'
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
    expect(runBot(LEVELS[3], [['go', 9.3, 4]]).prompt()?.label).toBe('Closed until 11:59:52'); expect(runBot(LEVELS[3], [['go', 9.3, 4], ['until', 8]]).prompt()?.label).toBe('Closed. Hold plate A')
    expect(runBot(LEVELS[4], [['go', 18.7, 4]]).prompt()?.label).toBe('Closed until 11:59:55')
  })
})
describe('the case', () => {
  const ghost = () => shift(runBot(LEVELS[0]).frames)
  it('goes all the way round in your hand and out of the building, and is out of it only between the plinth and the vault', () => {
    let had = false
    for (const L of LEVELS) { const s = new Sim(L, L.again ? ghost() : undefined); expect(s.carry >= 0, `${L.name}: start`).toBe(had); const e = runBot(L, undefined, L.again ? ghost() : undefined); had = e.carry >= 0; expect(had, `${L.name}: end`).toBe(L.id !== 10) }
  })
  it('holds a plate, and a door, for as long as it lies there', () => {
    const s = runBot(LEVELS[4]), r = s.rests[0]; expect(s.rests.length).toBe(1)
    for (let t = 0; t <= s.N; t++) expect(s.plateDown([7.5, 5.5], t), `${t}`).toBe(s.byTick[t].some(f => Math.hypot(f.x - 7.5, f.z - 5.5) < .62 && !f.ride) || t >= r.a && t < r.b!)
    expect(s.doorOpen(0, 8.5 * HZ)).toBe(true)
  })
  it('can stay nowhere but where it was meant to go', () => {
    const s = runBot(LEVELS[1], [['go', 4, 3], ['act'], ['turn', '1'], ['go', 15.2, 3.7], ['go', 21.5, 3.7]]); expect(s.status).toBe('play'); expect(s.blocked()).toBe('You cannot leave without the case.')
    expect(s.goalState()).toEqual([{ ok: false, text: 'Carry the case', no: 'You cannot leave without the case.' }]); expect(new Sim(LEVELS[1]).goalState()).toEqual([])
  })
  it('cannot be put on a belt', () => { const s = runBot(LEVELS[8], [['go', 17.6, 5], ['until', 12.8], ['go', 12.5, 5]]), n = s.carry; expect(s.prompt()?.ok).toBe(false); s.step(0, 0, true); expect(s.carry).toBe(n) })
  it('the button is only pointed out where it helps', () => {
    expect(new Sim(LEVELS[4]).prompt()?.quiet).toBe(true); expect(runBot(LEVELS[4], LEVELS[4].solution.slice(0, 6)).prompt()).toEqual({ label: 'Put the case on the plate', ok: true })
    expect(runBot(LEVELS[9], LEVELS[9].solution.slice(0, 13)).prompt()?.label).toBe('Put the case on the plinth')
  })
})
describe('the last mission works around different first runs', () => {
  it('the entrance is open until your first self walks in, and only then', () => {
    const L = LEVELS[11], g = shift(runBot(LEVELS[0]).frames), s = new Sim(L, g), t = g[0].t; for (const r of [7, 8]) expect([s.solid(0, r, t - 1), s.solid(0, r, t), s.solid(0, r, s.N), s.solid(24, r, t)]).toEqual([false, true, true, true])
    expect(clock(t, s.noon)).toBe('11:59:35'); const e = runBot(L, undefined, g); expect(e.x).toBeLessThan(1); expect(e.t).toBeLessThan(t)
    const open = runBot(L, [['go', 9.5, 2.5], ['until', 4], ['turn', '1'], ['go', .5, 8]], g); expect(open.status).toBe('play'); expect(open.blocked()).toMatch(/^Door A was open/)      // not without having held the door
    const n = e.frames.length, at = e.t; e.walkOff([[-3, 8]]); expect(e.t).toBe(at); expect(e.frames.length).toBe(n + e.N - at); expect(e.frames.at(-1)!.x).toBeCloseTo(-3); expect(e.frames.at(-1)!.carry).toBe(0)
  })
  it('the case is there for your first self, and you walk out with yours', () => {
    const L = LEVELS[11], g = shift(runBot(LEVELS[0], [['go', 8.5, 8.5], ['act'], ['go', 10.5, 9], ['act'], ['wait', 1], ['act'], ['go', 12.2, 8], ['wait', 1.2], ['go', 24.5, 8]]).frames), s = new Sim(L, g)
    for (let t = 0; t <= g[g.length - 1].t; t++) expect(s.rests.filter(r => s.restHere(r, t)).length, `${t}`).toBe((s.byTick[t].find(f => f.tau < 0)?.carry ?? -1) >= 0 ? 0 : 1)
    const c = runBot(L, [...L.solution.slice(0, 5), ['go', 4.5, 7.5], ['act'], ['go', 8, 8.5]], g); expect(c.carry).toBe(-1); expect(c.prompt()?.label).toMatch(/^Your earlier self takes this case at 11:59:3/)
    expect(c.goalState()[0]).toMatchObject({ ok: false, text: 'Carry the case' })
  })
  const runs: [string, Cmd[]][] = [
    ['picking the case up from the side', [['go', 7.7, 8.5], ['act'], ['go', 12.2, 8], ['wait', 1.2], ['go', 24.5, 8]]],
    ['a slow start', [['wait', 6], ['go', 8.5, 8.5], ['act'], ['go', 12.2, 8], ['wait', 1.2], ['go', 24.5, 8]]],
  ]
  for (const [name, cmds] of runs) it(name, () => {
    const g = shift(runBot(LEVELS[0], cmds).frames), L = LEVELS[11]
    const s = runBot(L, [['go', 12.5, 4.5], ['until', 11], ['go', 9.5, 2.5], ['until', 2], ['turn', '1'], ['go', .5, 8]], g)
    expect(s.carry).toBe(0); expect(s.status, s.blocked()).toBe('win')
  })
})

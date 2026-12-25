// The hints make claims about timing. These keep them true.
import { describe, it, expect } from 'vitest'
import { LEVELS, GHOST_OFFSET } from '../src/levels'
import { runBot } from '../src/bot'
import { HZ, Sim, type Cmd } from '../src/sim'
const ghost = () => runBot(LEVELS[0]).frames.map(f => ({ ...f, t: f.t + GHOST_OFFSET * HZ }))
const run = (id: number, cmds: Cmd[]) => { try { const s = runBot(LEVELS[id - 1], cmds, id === 12 ? ghost() : undefined); return s.status === 'win' ? 'win' : s.blocked() || 'stuck' } catch (e) { return (e as Error).message } }
const end12: Cmd[] = [['turn', '1'], ['go', 4.5, 6.6], ['go', 11.8, 6.6], ['until', 16], ['go', 24.5, 7.7]]
describe('what the hints say is true', () => {
  it('12: standing on the plate straight away leaves the door open behind your first self', () => {
    expect(run(12, [['go', 12.5, 4.5], ['until', 11], ['go', 9.5, 2.5], ['until', 2], ...end12])).toBe('win') })
  it('12: arriving late and staying longer does not', () => {
    const r = run(12, [['until', 15], ['go', 12.5, 4.5], ['until', 8], ['go', 9.5, 2.5], ['until', 2], ...end12]); console.log('late:', r); expect(r).not.toBe('win') })
  it('12: inverting the moment the shutter opens is too late', () => {
    const r = run(12, [['go', 12.5, 4.5], ['until', 11], ['go', 9.5, 2.5], ['until', 8.9], ...end12]); console.log('at once:', r); expect(r).not.toBe('win') })
  it('2: turning around at once works, and so does saving up a few seconds first', () => {
    const m = (w: number): Cmd[] => [['wait', w], ['turn', '1'], ['go', 15.2, 3.7], ['go', 21.5, 3.7]]
    for (const w of [0, 2, 4]) expect(run(2, m(w)), `${w}`).toBe('win') })
  it('12: there is room for error in when to turn around', () => {
    for (const t of [1, 3, 5, 6.5]) expect(run(12, [['go', 12.5, 4.5], ['until', 11], ['go', 9.5, 2.5], ['until', t], ...end12]), `${t}`).toBe('win') })
  it('7: the bridge is broken until the clock is back at your first crossing, and there is room for error', () => {
    const L = LEVELS[6], s = runBot(L), [there, back] = s.crosses; expect([there.dir, back.dir]).toEqual([-1, 1]); expect([s.bridgeUp(0, there.lo - 1), s.bridgeUp(0, there.lo), s.bridgeUp(0, back.hi + 1)]).toEqual([false, true, false])
    const at = (k: number, w: number): Cmd[] => L.solution.map((c, i) => i === k ? ['until', w] : c)
    for (const w of [2.5, 3.5, 4.2]) expect(run(7, at(2, w)), `off the plate at ${w}`).toBe('win'); for (const w of [6, 6.6, 7.3]) expect(run(7, at(6, w)), `to the bridge at ${w}`).toBe('win') })
  const m6 = (at: number, hide: Cmd[] = []): Cmd[] => [['until', at], ['turn', '1'], ...hide, ['go', 4.6, 3.7], ['until', 2.9], ['go', .5, 3.7]]
  it('6: turn around while it rolls into the alcove, or hide behind a column later on', () => {
    for (const t of [7, 8, 9.5]) expect(run(6, m6(t)), `at ${t}`).toBe('win')
    for (const t of [17, 18]) { expect(run(6, m6(t, [['go', 14.4, 2.4], ['until', 13.3]])), `column, at ${t}`).toBe('win'); expect(run(6, m6(t)), `no column, at ${t}`).toMatch(/^seen/) } })
  it('6: the robot rolls exactly as far as it goes, and never jumps round', () => {
    const T = new Sim(LEVELS[5]).sentryTab[0]; for (let i = 1; i < T.length; i++) { const [a, b] = [T[i - 1], T[i]]; expect(b.step - a.step).toBeCloseTo(Math.hypot(b.x - a.x, b.z - a.z), 6); expect(Math.abs(b.h - a.h)).toBeLessThan(.2) } })
  it('8: there is a moment to turn around, and it is not at once', () => {
    const at = (w: number): Cmd[] => LEVELS[7].solution.map((c, i) => i === 5 ? ['until', w] : c)
    for (const w of [13, 14, 15]) expect(run(8, at(w)), `${w}`).toBe('win'); expect(run(8, at(11))).toMatch(/^blast/) })
  it('4: the few seconds beyond the door matter', () => {
    const m = (w: number): Cmd[] => LEVELS[3].solution.map((c, i) => i === 3 ? ['wait', w] : c)
    for (const w of [3, 4]) expect(run(4, m(w)), `${w}`).toBe('win'); expect(run(4, m(0))).toMatch(/^plate/) })
  it('8: the plate beside the wall is not a place to be when it goes', () => { expect(run(8, [['go', 8.5, 6.5], ['until', 9]])).toMatch(/^blast/) })
  it('9: a belt runs the other way for whoever is inverted, and carries the feet, not the legs', () => {
    const s = new Sim(LEVELS[8]), put = (dir: 1 | -1) => { s.dir = dir; s.x = 10.5; s.z = 5.5; s.vx = s.vz = 0; const st = s.steps; for (let i = 0; i < 30; i++) s.step(0, 0); return [Math.sign(s.x - 10.5), s.steps - st] }
    const a = put(-1), b = put(1); expect(a[0]).toBe(-1); expect(b[0]).toBe(1); expect(Math.abs(a[1])).toBeLessThan(.05); expect(Math.abs(b[1])).toBeLessThan(.05)
  })
  it('7: stepping off an unbroken bridge is safe, wherever the step falls', () => {
    for (const [dir, x0, k] of [[-1, 6, 1], [1, 15, -1]] as const) for (const z of [7.5]) for (let i = 0; i < 60; i++) {
      const s = new Sim(LEVELS[6]); if (dir === 1) { s.dir = 1; s.t = 200 } s.x = x0 + k * i / 60 * .7; s.z = z
      for (let j = 0; j < 200 && s.status === 'play' && (k > 0 ? s.x < 15 : s.x > 6); j++) s.step(k, 0)
      expect(s.fail, `${dir} ${z} ${s.x}`).toBe(null) } })
  it('3: the case can hold one plate while you stand on the other', () => {
    for (const u of [3, 5, 7]) expect(run(3, [['go', 6.5, 3.5], ['act'], ['go', 3.5, 3.5], ['until', u], ['go', 6, 3.5], ['act'], ['turn', '1'], ['go', 15.2, 4], ['go', 18, 4], ['go', 22.5, 4]]), `${u}`).toBe('win') })
  it('10: hold the plates, wait a little in the vault, and there is room for error', () => {
    const at = (i: number, t: number): Cmd[] => LEVELS[9].solution.map((c, j) => j === i ? ['until', t] : c)
    for (const t of [5, 6]) expect(run(10, at(3, t)), `${t}`).toBe('win'); for (const t of [11, 12, 12.8]) expect(run(10, at(9, t)), `${t}`).toBe('win') })
})

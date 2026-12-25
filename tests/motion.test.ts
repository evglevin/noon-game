import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/levels'
import { runBot } from '../src/bot'
import { Stage, type Body } from '../src/world'
import { motion, cycle, type Joints, type Motion } from '../src/gait'
import type { Sim } from '../src/sim'

const flat = (j: Joints) => [j.hipX * 5, j.hipY * 5, j.hipZ * 5, ...j.body, ...j.head, ...j.armL, ...j.armR, j.foreL, j.foreR, ...Object.values(j.legL), ...Object.values(j.legR)]
const pose = (b: Body) => flat(motion({ ...b, h: b.h } as Motion))
const bodies = (s: Partial<Sim>, t: number) => Stage.prototype.bodies.call({ sim: s } as never, t, true) as Body[]
const names = ['hipX', 'hipY', 'hipZ', 'pitch', 'twist', 'tilt', 'nod', 'look', 'cock', 'armLx', 'armLy', 'armLz', 'armRx', 'armRy', 'armRz', 'foreL', 'foreR', ...['L', 'R'].flatMap(s => ['x', 'hip', 'knee', 'foot', 'yaw', 'roll'].map(n => n + s))]
/** Largest change of any joint from one tick of a life to the next. */
function jumps(list: number[][]) {
  let worst = 0, what = ''
  for (let i = 1; i < list.length; i++) list[i].forEach((v, k) => { const d = Math.abs(v - list[i - 1][k]); expect(Number.isFinite(v)).toBe(true); if (d > worst) { worst = d; what = `${names[k]} at ${i}` } })
  return { worst, what }
}

describe('nobody ever snaps from one pose to another', () => {
  for (const L of LEVELS) it(L.name, () => {
    const s = runBot(L), replay: number[][] = [], live: number[][] = []
    for (const g of s.segs) for (const f of g.frames) replay.push(pose(bodies({ ...s, ghosts: [], segs: [g] } as never, f.t)[0]))
    for (const g of s.segs) g.frames.forEach((f, i) => live.push(pose(bodies({ items: s.items, ghosts: [], frames: s.frames.slice(0, f.tau + 1), segs: [{ ...g, frames: g.frames.slice(0, i + 1) }] } as never, f.t)[0])))
    const a = jumps(replay), b = jumps(live)
    expect(a.worst, 'replay: ' + a.what).toBeLessThan(.75); expect(b.worst, 'live: ' + b.what).toBeLessThan(.95)
  })
})

it('a planted foot stays where it was put', () => {
  for (const v of [1.1, 1.25, 2, 2.7, 3.4]) {
    const C = cycle(v), rot = (y: number, z: number, a: number) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)], from: (number | null)[] = [null, null]
    for (let i = 0; i <= 400; i++) {
      const st = i / 400, j = motion({ step: st, v, acc: 0, turn: 0, h: 0, sec: 0, dip: 0, hold: false, grip: 0 }), l = j.legL, a = l.hip, b = a + l.knee, c = b + l.foot
      const [y1, z1] = rot(-.24, 0, a), [y2, z2] = rot(-.19, 0, b);
      [-.05, .095].forEach((lz, e) => {
        const [y3, z3] = rot(-.07, lz, c), y = j.hipY + y1 + y2 + y3, z = st * C + j.hipZ + z1 + z2 + z3
        expect(y).toBeGreaterThan(-.012)
        if (y < .003) { from[e] ??= z; expect(Math.abs(z - from[e]!)).toBeLessThan(.02) } else from[e] = null
      })
    }
  }
})

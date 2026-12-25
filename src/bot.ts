// Plays a mission from a short script. Used to prove every mission is solvable,
// to show a solution to a stuck player, and to stand in for a missing first run.
import { Sim, HZ, RIDE, BELT, SPEED, type Cmd, type Frame, type LevelDef } from './sim'

export class BotError extends Error {}

export function runBot(L: LevelDef, cmds: Cmd[] = L.solution, ghost?: Frame[]): Sim {
  const s = new Sim(L, ghost)
  cmds.forEach((c, i) => {
    const where = () => `L${L.id} step ${i} ${JSON.stringify(c)} t=${(s.t / HZ).toFixed(2)} at ${s.x.toFixed(1)},${s.z.toFixed(1)}`
    const tick = (mx: number, mz: number, act = false) => {
      s.step(mx, mz, act)
      if (s.status === 'fail') throw new BotError(`${s.fail}: ${where()}`)
      return s.status === 'win'
    }
    // where a belt carries you, lean against it
    const lean = () => s.beltAt(Math.floor(s.x), Math.floor(s.z)) * BELT * s.dir / SPEED
    const goTo = (x: number, z: number) => {
      const path = route(s, x, z)
      if (!path) throw new BotError('no route: ' + where())
      for (const [px, pz] of path) {
        for (let n = 0; ; n++) {
          const dx = px - s.x, dz = pz - s.z, d = Math.hypot(dx, dz)
          if (d < .09) break
          if (n > 60 * 60) throw new BotError('stuck: ' + where())
          const k = Math.min(1, d * 5) / d
          if (tick(dx * k - (d < .5 || dx * lean() < 0 ? lean() : 0), dz * k)) return
        }
      }
    }
    if (s.status === 'win') return
    if (c[0] === 'go') goTo(c[1], c[2])
    else if (c[0] === 'act') {
      const p = s.prompt()
      if (!p?.ok) throw new BotError(`cannot act (${p?.label}): ${where()}`)
      tick(0, 0, true)
    } else if (c[0] === 'wait') for (let k = 0; k < c[1] * HZ; k++) { if (tick(0, 0)) return }
    else if (c[0] === 'until') {
      const T = c[1] * HZ
      if ((T - s.t) * s.dir < 0) throw new BotError('too late: ' + where())
      while ((T - s.t) * s.dir > 0) if (tick(0, 0)) return
    } else if (c[0] === 'hold') { goTo(c[1], c[2]); while ((c[3] * HZ - s.t) * s.dir > 0) if (tick((c[1] - s.x) * 3 - lean(), (c[2] - s.z) * 3)) return }
    else if (c[0] === 'face') for (let k = 0; k < 8; k++) tick(c[1] * .12, c[2] * .12)
    else if (c[0] === 'turn') {
      const g = s.gates.find(g => g.id === c[1])!, cx = g.c + .5, cz = g.r + .5
      const sides = g.horiz ? [[cx - 1, cz], [cx + 1, cz]] : [[cx, cz - 1], [cx, cz + 1]]
      const side = sides.map(p => ({ p, r: route(s, p[0], p[1]) })).filter(o => o.r).sort((a, b) => a.r!.length - b.r!.length)[0]
      if (!side) throw new BotError('no route to turnstile: ' + where())
      goTo(side.p[0], side.p[1])
      while (!s.ride) tick(Math.sign(cx - s.x) * +g.horiz, Math.sign(cz - s.z) * +!g.horiz)
      for (let k = 0; k < 2 * RIDE + 2 && s.ride; k++) tick(0, 0)
    }
  })
  return s
}

function route(s: Sim, x: number, z: number): [number, number][] | null {
  const ok = (c: number, r: number) => !'#= OYZP123'.includes(s.ch(c, r))
  const S = [Math.floor(s.x), Math.floor(s.z)], G = [Math.floor(x), Math.floor(z)]
  const key = (c: number, r: number) => r * 100 + c
  const from = new Map<number, number>([[key(S[0], S[1]), -1]]), q = [S]
  while (q.length) {
    const [c, r] = q.shift()!
    if (c === G[0] && r === G[1]) {
      const out: [number, number][] = [[x, z]]
      for (let k = from.get(key(c, r))!; k !== -1; k = from.get(k)!) out.unshift([k % 100 + .5, Math.floor(k / 100) + .5])
      if (out.length > 1) out.shift()
      return out
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (ok(c + dx, r + dz) && !from.has(key(c + dx, r + dz))) { from.set(key(c + dx, r + dz), key(c, r)); q.push([c + dx, r + dz]) }
  }
  return null
}

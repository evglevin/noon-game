// What noon does to the building: when each piece of a wall comes loose, and where it comes to rest. No rendering, and no
// memory: everything is decided once per room and is then a function of the seconds since noon, so it also runs backwards.
import { type Sim } from './sim'

/** One explosion, in the room's own tiles, `t` seconds after noon. */
export interface Boom { x: number; z: number; t: number; size: number }
/** The flight of one piece: when it starts in seconds after noon, how far it gets, how hard it is thrown up, how far it turns and around what. */
export interface Drop { t: number; dx: number; dy: number; dz: number; vy: number; spin: number; axis: number }
export const FALL = 13, GROUND = -1.04      // gravity, and how high rubble lies on the ground outside
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
/** How long a piece is in the air. */
export const airTime = (d: Drop) => (d.vy + Math.sqrt(Math.max(0, d.vy * d.vy - 2 * FALL * d.dy))) / FALL

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
/** One explosion after another, in the second after noon. */
const BIG = [0, .05, .12, .2, .3, .42, .56, .72, .9, 1.1]

export class Ruin {
  booms: Boom[] = []
  /** Without a room it is a corridor's: no explosions of its own, but it goes at the same moment. */
  constructor(s?: Sim) {
    if (!s) return
    // around the outer walls, never two in a row in the same corner
    const spots: [number, number][] = [], open = (c: number, r: number) => s.ch(c, r) === ' '
    for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) if (s.ch(c, r) === '#') for (const [a, b] of N4) if (open(c + a, r + b) && open(c + 2 * a, r + 2 * b)) spots.push([c + .5 + a * 1.5, r + .5 + b * 1.5])
    BIG.forEach((t, k) => {
      let best = spots[0], most = -1
      for (let j = 0; j < 7; j++) { const p = spots[Math.floor(hash(s.L.id * 57 + k * 7.3 + j) * spots.length)], d = Math.min(9, ...this.booms.slice(-4).map(b => Math.hypot(b.x - p[0], b.z - p[1]))) + hash(j + k); if (d > most) { most = d; best = p } }
      this.booms.push({ x: best[0], z: best[1], t, size: 1.5 })
    })
  }
  /** When the blast gets to a place. */
  private near(x: number, z: number) { return this.booms.length ? Math.min(...this.booms.map(b => b.t + Math.hypot(b.x - x, b.z - z) * .035)) : .05 + hash(x * 31.7 + z * 173.3) * .4 }
  /** A piece of the wall tile c, r with its middle at x, y, z: thrown up high and all over the place. `low` = it is part of the stump. */
  wall(c: number, r: number, x: number, y: number, z: number, n: number, low: boolean): Drop {
    n += c * 31.7 + r * 173.3
    return this.throw(x, y, z, GROUND + hash(n + 9) ** 2 * .5, .3 + hash(n + 6) ** 1.6 * 4.2, low ? 1 + hash(n + 4) * 4 : 2 + hash(n + 4) * 7, 1.7 + hash(n + 8) * 4.2, n)
  }
  /** A piece of the floor. The `deep` ones, from the slab under it, are heavy: they are heaved up and drop back more or less where they were. */
  floor(x: number, y: number, z: number, n: number, deep: boolean): Drop {
    n += x * 57.3 + z * 131.9
    return this.throw(x, y, z, GROUND + (deep ? hash(n + 9) * .15 - .1 : hash(n + 9) * .45), deep ? hash(n + 6) * 1.1 : .2 + hash(n + 6) * 2.6, deep ? 1.5 + hash(n + 4) * 3 : 3 + hash(n + 4) * 6, deep ? .4 + hash(n + 8) * 1.6 : 1.5 + hash(n + 8) * 5, n)
  }
  /** A part of anything else, `size` big. It ends up lying on its broadest side, on top of the rest. */
  part(x: number, y: number, z: number, [w, h, d]: [number, number, number], n: number): Drop {
    n += x * 91.3 + z * 47.1
    const flat = h <= Math.min(w, d), rest = GROUND - .08 + (flat ? h : Math.min(w, d)) / 2 + .25 + hash(n + 9) * .4, half = Math.floor(hash(n + 8) * 2)
    const p = this.throw(x, y, z, rest, .3 + hash(n + 6) * 2.6, 2 + hash(n + 4) * 5, (flat ? Math.PI * (1 + half) : Math.PI * (.5 + half)) + (hash(n + 7) - .5) * .5, n)
    if (!flat && Math.max(w, d) > 1.5 * Math.min(w, d)) p.axis = w > d ? 0 : Math.PI / 2      // a panel goes over its long edge
    return p
  }
  private throw(x: number, y: number, z: number, rest: number, far: number, vy: number, spin: number, n: number): Drop {
    const a = hash(n + 5) * 6.3, dx = Math.cos(a) * far, dz = Math.sin(a) * far
    return { t: this.near(x, z) + hash(n + 3) * .12, dx, dy: rest - y, dz, vy, spin, axis: Math.atan2(-dx, dz) }      // rolls the way it goes
  }
}

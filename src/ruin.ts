// What noon does to the building: when each piece of a wall comes loose, and where it comes to rest. No rendering, and no
// memory: everything is decided once per room and is then a function of the seconds since noon, so it also runs backwards.
import { type Sim } from './sim'

// First there is only a thump, some dust and a few chips, and it gets worse from there. The whole of it goes up at END,
// at the same moment in every room, and not before. Every `t` below is a phase: 0 = noon, 1 = END, and 1.5 = half a second
// after that. `when` turns it into seconds after noon.
/** The seconds between noon and the explosion that takes the whole building. Rooms played after noon last exactly this long. */
export const END = 15
/** One explosion, in the room's own tiles. */
export interface Boom { x: number; z: number; t: number; size: number }
/** The flight of one piece: when it starts, how far it gets, how hard it is thrown up, how far it turns and around what. */
export interface Drop { t: number; dx: number; dy: number; dz: number; vy: number; spin: number; axis: number }
export const when = (t: number) => t < 1 ? t * END : END + t - 1
/** How red the alarm makes the picture, 0..1: once a second from noon until the big one takes the power with it. Slow on purpose, faster flashing can cause seizures. */
export const alarm = (s: number) => s <= 0 || s >= END ? 0 : Math.sin(Math.PI * s) ** 2 * Math.min(1, (END - s) * 12)
export const FALL = 13, GROUND = -1.04      // gravity, and how high rubble lies outside
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
/** How long a piece is in the air. */
export const airTime = (d: Drop) => (d.vy + Math.sqrt(Math.max(0, d.vy * d.vy - 2 * FALL * d.dy))) / FALL

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
/** The small ones that are only there to worry you, and then the end. */
const SMALL = [[0, .34], [.3, .4], [.52, .5], [.7, .58], [.84, .66], [.94, .74]], BIG = [0, .05, .12, .2, .3, .42, .56, .72, .9, 1.1]

export class Ruin {
  booms: Boom[] = []
  private keep: [number, number, number][] = []      // places that have to stay clear
  private s: Sim
  constructor(s: Sim) {
    this.s = s
    for (const D of s.doors) { for (const p of D.plates) this.keep.push([...p, 1.15]); for (const [c, r] of D.tiles) this.keep.push([c + .5, r + .5, 1.1]) }
    for (const g of s.gates) this.keep.push([g.c + .5, g.r + .5, 1.5])
    for (const [c, r] of s.exits) this.keep.push([c + .5, r + .5, 1.3])
    for (const i of s.items) this.keep.push([i.x, i.z, .9])
    if (s.pedestal) this.keep.push([...s.pedestal, 1.3])
    // around the outer walls, never two in a row in the same corner
    const spots: [number, number][] = []
    for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) if (s.ch(c, r) === '#') for (const [a, b] of N4) if (this.open(c, r, a, b)) spots.push([c + .5 + a * 1.5, r + .5 + b * 1.5])
    const place = SMALL.concat(BIG.map(t => [1 + t, 1.5]))
    place.forEach(([t, size], k) => {
      let best = spots[0], most = -1
      for (let j = 0; j < 7; j++) { const p = spots[Math.floor(hash(s.L.id * 57 + k * 7.3 + j) * spots.length)], d = Math.min(9, ...this.booms.slice(-4).map(b => Math.hypot(b.x - p[0], b.z - p[1]))) + hash(j + k); if (d > most) { most = d; best = p } }
      this.booms.push({ x: best[0], z: best[1], t, size })
    })
  }
  /** Is there nothing but open air on this side of a tile? */
  private open(c: number, r: number, a: number, b: number) { return this.s.ch(c + a, r + b) === ' ' && this.s.ch(c + 2 * a, r + 2 * b) === ' ' }
  /** A place beside the wall tile c, r for a piece that starts at x, z: outside if there is an outside, else at the foot of the wall, but never in the way. */
  private rest(c: number, r: number, x: number, z: number, n: number, hard: number): [number, number, number] | null {
    const from = Math.floor(hash(n + 5) * 4), way = N4.map((_, i) => N4[(i + from) % 4])
    for (const [a, b] of way) if (this.open(c, r, a, b)) { const d = 1 + hash(n + 6) * (1 + hard * 1.8), q = (hash(n + 7) - .5) * (1 + hard); return [c + .5 + a * d + (a ? 0 : x - c - .5 + q), GROUND, r + .5 + b * d + (b ? 0 : z - r - .5 + q)] }
    for (const [a, b] of way) if (this.s.ch(c + a, r + b) === '.') {
      const d = .66 + hash(n + 6) * .24, p: [number, number, number] = [a ? c + .5 + a * d : x, .07, b ? r + .5 + b * d : z]
      if (this.keep.every(k => Math.hypot(k[0] - p[0], k[1] - p[2]) > k[2])) return p
    }
    return null
  }
  /** What happens to a piece of the wall tile c, r with its middle at x, y, z. `low` = it is part of the stump that keeps people out. */
  wall(c: number, r: number, x: number, y: number, z: number, n: number, low: boolean): Drop {
    n += c * 31.7 + r * 173.3
    if (!low) {
      let t = 9, hard = 0
      for (const b of this.booms) if (b.t < 1) { const d = Math.hypot(b.x - c - .5, b.z - r - .5); if (d < 1.2 + b.size * 3 && hash(n + b.t) < b.size * 1.1 - d * .1) { t = Math.min(.999, b.t + .004 + hash(n + 1) * .03); hard = b.size * .5; break } }
      if (t > 1 && hash(n + 2) < .13) t = .1 + .89 * Math.sqrt(hash(n + 3))      // chips, more and more of them
      const p = t < 1 && this.rest(c, r, x, z, n, hard)
      if (p) return this.throw(x, y, z, p, t, .2 + hard * (1 + hash(n + 4) * 2), n)
    }
    // the end: thrown up high and all over the place
    const a = hash(n + 5) * 6.3, d = .3 + hash(n + 6) ** 1.6 * 4.2, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, near = Math.min(...this.booms.filter(b => b.t >= 1).map(b => b.t + Math.hypot(b.x - x, b.z - z) * .035))
    return this.throw(x, y, z, [u, this.s.ch(Math.floor(u), Math.floor(v)) === ' ' ? GROUND : .07, v], near + hash(n + 3) * .12, low ? 1 + hash(n + 4) * 4 : 2 + hash(n + 4) * 7, n)
  }
  private throw(x: number, y: number, z: number, p: [number, number, number], t: number, vy: number, n: number): Drop {
    const dx = p[0] - x, dz = p[2] - z
    return { t, dx, dy: p[1] - y, dz, vy, spin: (1.2 + hash(n + 8) * 3) * (p[1] < 0 ? 1.4 : .7), axis: Math.atan2(-dx, dz) }      // rolls the way it goes
  }
  /** Whole things that topple: columns, panes of glass, trees of steel. */
  topple(x: number, y: number, z: number, high: number): Drop {
    const n = x * 31.7 + z * 173.3, a = hash(n) * 6.3, t = 1.1 + hash(n + 1) * .7
    return { t, dx: Math.cos(a) * high * .6, dy: .1 - y, dz: Math.sin(a) * high * .6, vy: 0, spin: Math.PI / 2, axis: a + Math.PI / 2 }
  }
  /** A floor tile that is heaved up at one edge, never enough to trip over. */
  floor(x: number, z: number): Drop | null {
    const n = x * 91.3 + z * 47.7; if (hash(n) > .3) return null
    const t = .25 + .74 * Math.sqrt(hash(n + 1))
    const spin = .02 + hash(n + 4) * .045; return { t, dx: 0, dy: spin * .5, dz: 0, vy: 1.2, spin, axis: Math.floor(hash(n + 5) * 4) * Math.PI / 2 + .2 }
  }
}

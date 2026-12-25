// The corridors between the rooms: which tiles they cover, and the walk along them.
export type Point = [number, number]

/** A corridor two tiles wide around a line of right angles, with walls on both sides. */
export function corridor(way: Point[]) {
  const floor = new Map<string, Point>(), walls = new Map<string, Point>()
  const [first, last] = [way[0], way[way.length - 1]]
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], g0 = i > 1 ? 1 : 0, g1 = i < way.length - 1 ? 1 : 0      // round the corners
    const sx = Math.sign(bx - ax), sz = Math.sign(bz - az), x0 = ax - sx * g0, z0 = az - sz * g0, x1 = bx + sx * g1, z1 = bz + sz * g1
    for (let x = Math.min(x0, x1) - (sx ? 0 : 1); x < Math.max(x0, x1) + (sx ? 0 : 1); x++) for (let z = Math.min(z0, z1) - (sz ? 0 : 1); z < Math.max(z0, z1) + (sz ? 0 : 1); z++) floor.set(String([x, z]), [x, z])
  }
  const end = (p: Point, q: Point) => (x: number, z: number) => (x + .5 - p[0]) * Math.sign(q[0] - p[0]) < 0 && p[0] !== q[0] || (z + .5 - p[1]) * Math.sign(q[1] - p[1]) < 0 && p[1] !== q[1]
  const before = end(first, way[1]), after = end(last, way[way.length - 2])      // no walls inside the rooms at either end
  for (const [x, z] of floor.values()) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const k = String([x + a, z + b]); if (!floor.has(k) && !(near(x + a, z + b, first) && before(x + a, z + b)) && !(near(x + a, z + b, last) && after(x + a, z + b))) walls.set(k, [x + a, z + b])
  }
  return { floor: [...floor.values()], walls: [...walls.values()] }
}
/** Beside the wall, a little before the end of a corridor. */
export function restingPlace(way: Point[]): Point {
  const [q, p] = way.slice(-2), dx = Math.sign(p[0] - q[0]), dz = Math.sign(p[1] - q[1])
  return [p[0] - dx * 2.3 + (dz ? .62 : 0), p[1] - dz * 2.3 - (dx ? .62 : 0)]
}
const near = (x: number, z: number, p: Point) => Math.abs(x + .5 - p[0]) < 3 && Math.abs(z + .5 - p[1]) < 3

/** A walk along a line, with the corners cut. */
export class Walk {
  length: number
  private pts: Point[] = []; private at: number[] = [0]
  constructor(line: Point[], r = .8) {
    line = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > .05)
    line.forEach((p, i) => {
      const a = line[i - 1], b = line[i + 1]
      if (!a || !b) return void this.pts.push(p)
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), q = Math.min(r, la / 2, lb / 2)
      const s: Point = [p[0] + (a[0] - p[0]) / la * q, p[1] + (a[1] - p[1]) / la * q], e: Point = [p[0] + (b[0] - p[0]) / lb * q, p[1] + (b[1] - p[1]) / lb * q]
      for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; this.pts.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]) }
    })
    for (let i = 1; i < this.pts.length; i++) this.at.push(this.at[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]))
    this.length = this.at[this.at.length - 1]
  }
  point(d: number): Point {
    d = Math.min(this.length, Math.max(0, d)); let i = 1; while (i < this.pts.length - 1 && this.at[i] < d) i++
    const k = (d - this.at[i - 1]) / (this.at[i] - this.at[i - 1] || 1), a = this.pts[i - 1], b = this.pts[i]
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
  }
  heading(d: number) { const a = this.point(d - .12), b = this.point(d + .12); return Math.atan2(b[0] - a[0], b[1] - a[1]) }
}

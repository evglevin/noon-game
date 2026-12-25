// The whole building as it stands around the room being played: the other rooms, the corridors, the tower and trees.
// Everything is laid out once in the building's own tiles and then moved so that the current room is where it always is.
import * as THREE from 'three'
import { LEVELS } from './levels'
import { corridor, type Point } from './ring'
import { Ruin, hash } from './ruin'
import { Sim } from './sim'
import { M } from './materials'
import { Bake, sundial } from './world'

const ROOMS = LEVELS.slice(0, 11), roomOf = (id: number) => id === 12 ? 0 : id - 1

export class Building {
  root = new THREE.Group()
  private rooms: THREE.Group[] = []; private tower: THREE.Group; private flats: THREE.Object3D[] = []
  constructor() {
    const taken = new Set<string>(), ways = ROOMS.map(L => corridor(L.way!))
    for (const w of ways) for (const p of [...w.floor, ...w.walls]) taken.add(String(p))
    for (const L of ROOMS) L.map.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== ' ') taken.add(String([L.at[0] + c, L.at[1] + r])) }))
    const free = (x: number, z: number, d: number) => { for (let a = Math.floor(x - d); a <= x + d; a++) for (let b = Math.floor(z - d); b <= z + d; b++) if (taken.has(String([a, b]))) return false; return true }

    this.steps(taken)
    for (const w of ways) {
      const b = new Bake(), ruin = new Ruin()
      for (const [x, z] of w.floor) b.tile(x + .5, z + .5, ruin)
      for (const [x, z] of w.walls) if (!inRoom(x, z)) { b.tile(x + .5, z + .5, ruin, false); b.wall(x + .5, z + .5, ruin) }
      const g = b.group(); this.flats.push(...g.userData.flats); this.root.add(g)
    }
    // one tower for the whole building, behind the room where everything begins and ends
    const W = ROOMS[0].map[0].length, spots = [.2, .35, .7, .85, .5].flatMap(k => [[W * k, -2.8], [W * k, -4]] as Point[]), at = spots.find(([x, z]) => free(x, z, 1.3)) ?? spots[0]
    const tower = new Bake(); tower.add('gnomon', 0, 0); const g = this.tower = tower.group(), dial = sundial(); g.position.set(at[0], -1.12, at[1]); dial.position.set(at[0], -1.105, at[1]); this.root.add(g, dial)
    ROOMS.forEach((L, i) => {
      const s = new Sim(L), b = new Bake(); b.room(s, true)
      const g = b.group(); g.position.set(L.at[0], 0, L.at[1]); this.rooms.push(g); this.flats.push(...g.userData.flats); this.root.add(g)
      const t = new Bake()
      for (let k = 0; k < 26; k++) {
        const side = k % 3, x = L.at[0] + (side === 0 ? -2.2 - hash(k + i * 40) * 9 : side === 1 ? s.W + 2 + hash(k + i * 40) * 9 : hash(k + i * 40) * s.W), z = L.at[1] + (side === 2 ? -3 - hash(k + 9 + i * 40) * 5 : hash(k + 9 + i * 40) * (s.H + 4) - 3)
        if (!free(x, z, 1.1) || Math.hypot(x - at[0], z - at[1]) < 2.4) continue
        const bench = k % 7 === 6, q = bench ? 1 : .8 + hash(k + 3) * .75; t.add(bench ? 'bench' : 'cypress', x, z, -1.12, hash(k) * 6, q, q, q)
        for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) taken.add(String([Math.floor(x) + a, Math.floor(z) + c]))
      }
      this.root.add(t.group())
    })
  }
  /** The front steps, up from the ground to the door of the first room: the only way into the building. A tree on either side. */
  private steps(taken: Set<string>) {
    const L = ROOMS[0], z = L.at[1] + L.map.findIndex(row => row[0] === 'Y') + 1, x = L.at[0], b = new Bake(), ruin = new Ruin(), G = -1.12, n = 6
    const block = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {      // in pieces of about half a tile
      const from = [x0, y0, z0], size = [x1 - x0, y1 - y0, z1 - z0], k = size.map(v => Math.max(1, Math.round(v / .5))), s = size.map((v, i) => v / k[i]) as [number, number, number]
      for (let i = 0; i < k[0] * k[1] * k[2]; i++) { const c = [i % k[0], Math.floor(i / k[0]) % k[1], Math.floor(i / k[0] / k[1])].map((q, a) => from[a] + (q + .5) * s[a]) as [number, number, number]; b.drop(m, ruin.part(...c, s, i * 7.1), c, new THREE.BoxGeometry(...s).translate(...c)) }
    }
    for (const s of [-1, 0]) { block(M.stone, x - 1, x, G, -.06, z + s, z + s + 1); block(M.floor, x - 1, x - .01, -.06, 0, z + s + .008, z + s + .992) }
    for (let i = 1; i < n; i++) for (const s of [-1, 0]) block(M.stone, x - 1 - i * .36, x - 1 - (i - 1) * .36, G, G * i / n, z + s, z + s + 1)
    for (const s of [-1, 1]) {      // solid sides, lower towards the foot
      const [a, c] = s < 0 ? [z - 1.5, z - 1] : [z + 1, z + 1.5]
      block(M.wall, x - 1.1, x, G, .42, a, c); block(M.wall, x - 2.05, x - 1.1, G, 0, a, c); block(M.wall, x - 3.1, x - 2.05, G, -.5, a, c)
      const t = new Bake(); t.add('cypress', x - 2.7, z + s * 2.6, G, s, 1.15, 1.15, 1.15); this.root.add(t.group())
    }
    for (let a = -7; a < 0; a++) for (let c = -4; c < 4; c++) taken.add(String([x + a, z + c]))
    const g = b.group(); this.flats.push(...g.userData.flats); this.root.add(g)
  }
  /** The tower holds out until noon, then keels over, away from the first room. */
  draw(s: number) {
    for (const f of this.flats) f.castShadow = s > 0
    const t = Math.max(0, s - .35), a = Math.min(Math.PI / 2 - .04, .012 * (Math.cosh(t * 2.1) - 1)), hit = Math.max(0, t - 2.65)
    this.tower.rotation.set(-a, 0, a * .35, 'YXZ'); this.tower.position.y = -1.12 + Math.sin(a) * .55 + (hit > 0 ? .1 * Math.abs(Math.sin(hit * 9)) * Math.exp(-hit * 4) : 0)
  }
  /** Stand room `id` at the origin; it and `also` are drawn by their own stages. */
  anchor(id: number, also = 0) {
    const L = LEVELS[id - 1]; this.root.position.set(-L.at[0], 0, -L.at[1])
    this.rooms.forEach((g, i) => { g.visible = i !== roomOf(id) && !(also && i === roomOf(also)) })
  }
}
const inRoom = (x: number, z: number) => ROOMS.some(L => { const ch = L.map[z - L.at[1]]?.[x - L.at[0]]; return ch !== undefined && ch !== ' ' })

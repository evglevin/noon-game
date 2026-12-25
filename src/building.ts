// The whole building as it stands around the room being played: the other rooms, the corridors, the tower and trees.
// Everything is laid out once in the building's own tiles and then moved so that the current room is where it always is.
import * as THREE from 'three'
import { LEVELS } from './levels'
import { corridor, type Point } from './ring'
import { Sim } from './sim'
import { Bake, sundial } from './world'

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
const ROOMS = LEVELS.slice(0, 11), roomOf = (id: number) => id === 12 ? 0 : id - 1

export class Building {
  root = new THREE.Group()
  private rooms: THREE.Group[] = []
  constructor() {
    const taken = new Set<string>(), ways = [...ROOMS.map(L => corridor(L.way!)), corridor([[-5, 8], [0, 8]])]
    for (const w of ways) for (const p of [...w.floor, ...w.walls]) taken.add(String(p))
    for (const L of ROOMS) L.map.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== ' ') taken.add(String([L.at[0] + c, L.at[1] + r])) }))
    const free = (x: number, z: number, d: number) => { for (let a = Math.floor(x - d); a <= x + d; a++) for (let b = Math.floor(z - d); b <= z + d; b++) if (taken.has(String([a, b]))) return false; return true }

    for (const w of ways) {
      const b = new Bake()
      for (const [x, z] of w.floor) b.tile(x + .5, z + .5)
      for (const [x, z] of w.walls) if (!inRoom(x, z)) { b.tile(x + .5, z + .5, false); b.wall(x + .5, z + .5) }
      this.root.add(b.group())
    }
    // one tower for the whole building, behind the room where everything begins and ends
    const W = ROOMS[0].map[0].length, spots = [.2, .35, .7, .85, .5].flatMap(k => [[W * k, -2.8], [W * k, -4]] as Point[]), at = spots.find(([x, z]) => free(x, z, 1.3)) ?? spots[0]
    const tower = new Bake(); tower.add('gnomon', 0, 0); const g = tower.group(), dial = sundial(); g.position.set(at[0], -1.12, at[1]); dial.position.set(at[0], -1.105, at[1]); this.root.add(g, dial)
    ROOMS.forEach((L, i) => {
      const s = new Sim(L), b = new Bake(); b.room(s, true)
      const g = b.group(); g.position.set(L.at[0], 0, L.at[1]); this.rooms.push(g); this.root.add(g)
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
  /** Stand room `id` at the origin; it and `also` are drawn by their own stages. */
  anchor(id: number, also = 0) {
    const L = LEVELS[id - 1]; this.root.position.set(-L.at[0], 0, -L.at[1])
    this.rooms.forEach((g, i) => { g.visible = i !== roomOf(id) && !(also && i === roomOf(also)) })
  }
}
const inRoom = (x: number, z: number) => ROOMS.some(L => { const ch = L.map[z - L.at[1]]?.[x - L.at[0]]; return ch !== undefined && ch !== ' ' })

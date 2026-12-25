// Draws the state of a mission at any (fractional) clock tick. Nothing here remembers anything:
// all motion, debris and glass included, is a function of the tick, so it runs both ways for free.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import propsGlb from './assets/props-astra.glb?inline'
import watchmanGlb from './assets/watchman-astra.glb?inline'
import agentGlb from './assets/agent-astra.glb?inline'
import { BLAST, Sim, HZ, RIDE, SPEED, BELT, clamp, smooth, wrap, type Frame, type Rest, type Seg, type SentryState } from './sim'
import { motion, dip, reach, cycle, type Motion } from './gait'
import { M, suit, glow, caseMat, world, RED, CYAN, DEBT, dirColor, pol } from './materials'

export const WALL_H = .86
const DOOR_S = .82
/** Lower a door by `k`. Open, its top lies in the floor like a sill, so you still see where the door is. */
export function sink(o: THREE.Object3D, k: number) {
  if (o.userData.top === undefined) { o.position.y = 0; o.userData.top = new THREE.Box3().setFromObject(o).max.y }
  o.position.y = -k * (o.userData.top - .022)
}
let models: Record<string, THREE.Object3D> = {}
export async function loadModels() {
  for (const data of [propsGlb, watchmanGlb, agentGlb]) {
    const bin = atob(data.slice(data.indexOf(',') + 1)), u8 = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
    const g = await new GLTFLoader().parseAsync(u8.buffer, '')
    for (const c of [...g.scene.children]) { ankles(c); fuse(c); models[c.name] = c }
  }
}
/** Hang boots from an ankle of their own, so that feet can roll over the ground. */
function ankles(o: THREE.Object3D) {
  for (const s of ['L', 'R']) {
    const shin = o.getObjectByName('shin' + s); if (!shin) continue
    const foot = new THREE.Object3D(); foot.name = 'foot' + s; foot.position.y = shin.position.y * .19 / .24; shin.updateMatrix()
    const boots = shin.children.filter(c => /^(boot|sole)/.test(c.name)); shin.add(foot)
    for (const b of boots) { b.position.sub(foot.position); foot.add(b) }
  }
}
/** Join the meshes that hang from the same pivot and share a material: far fewer draw calls. */
function fuse(o: THREE.Object3D) {
  for (const c of [...o.children]) fuse(c)
  const by = new Map<string, THREE.Mesh[]>()
  for (const c of o.children) if (c instanceof THREE.Mesh && !c.children.length && !KEEP.test(c.name)) { const k = (c.material as THREE.Material).name; by.set(k, [...by.get(k) ?? [], c]) }
  for (const g of by.values()) if (g.length > 1) {
    const geo = mergeGeometries(g.map(m => { m.updateMatrix(); const a = m.geometry.clone().applyMatrix4(m.matrix); for (const n of Object.keys(a.attributes)) if (n !== 'position' && n !== 'normal') a.deleteAttribute(n); return a }))
    const m = new THREE.Mesh(geo, g[0].material); m.name = g[0].name; g.forEach(x => x.removeFromParent()); o.add(m)
  }
}
const KEEP = /^(k\d\d|p_pad|blink|wing[LR])$/      // these move or change on their own

/** Swap in another agent model (used by the character sheet in tools/figures.html). */
export async function loadAgent(url: string) {
  const g = await new GLTFLoader().parseAsync(await (await fetch(url)).arrayBuffer(), '')
  const a = g.scene.getObjectByName('agent')!; ankles(a); fuse(a); models.agent = a
}
/** Swap in any other models by name (used by the prop sheet). */
export async function loadProps(url: string) {
  const g = await new GLTFLoader().parseAsync(await (await fetch(url)).arrayBuffer(), '')
  for (const c of [...g.scene.children]) { ankles(c); fuse(c); models[c.name] = c }
}
export const has = (name: string) => name in models
/** Colours a model brought along itself. People and what they carry keep them; the world shows them in negative. */
const PEOPLE = new Set(['agent', 'sentry', 'case', 'weight']), own = new Map<string, THREE.Material>()
function ownWorld(m: THREE.Material) { let w = own.get(m.uuid); if (!w) own.set(m.uuid, w = world(m.clone())); return w }
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }

/** Clone a model and dress it with the game's materials. `d` colours the parts that show entropy. */
export function model(name: string, d = 0): THREE.Object3D {
  const o = models[name].clone(true); o.position.set(0, 0, 0)
  o.traverse(m => { if (m instanceof THREE.Mesh) { const src = Array.isArray(m.material) ? m.material[0] : m.material; m.userData.slot = name === 'weight' && src.name === 'brass' ? 'case' : src.name; m.userData.own = src.name.startsWith('x_') && !PEOPLE.has(name) ? ownWorld(src) : src; m.castShadow = m.receiveShadow = true } })
  dress(o, d); return o
}
export function dress(o: THREE.Object3D, d: number) {
  if (o.userData.dressed === d) return
  o.userData.dressed = d
  o.traverse(m => {
    if (!(m instanceof THREE.Mesh)) return
    const s = m.userData.slot as string | undefined; if (!s) return      // rings and decals look after themselves
    m.material = s === 'suit' ? suit[d || 1] : s === 'glow' || s === 'visor' ? glow[d] : s === 'case' ? caseMat[d || 1] : s.startsWith('x_') ? m.userData.own : (M as Record<string, THREE.Material>)[s] ?? M.stone
    if (s === 'glow') m.castShadow = false
  })
}

const tmp = new THREE.Object3D(), tmp2 = new THREE.Object3D(), m4 = new THREE.Matrix4(), col = new THREE.Color()
const JOINTS = ['body', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'] as const
export type Pose = Partial<Motion> & { x: number; z: number; h: number; y?: number; dir: number; me?: boolean; item?: 'case' | 'weight' | null; bare?: boolean; pack?: boolean; loose?: boolean }      // `pack` is the case on the back, `loose` while it is not there yet; `item` is in the hands; `hold` is the load the arms are shaped for
const BACK: [number, number, number] = [0, .0, -.215]
/** What holds the case there: a strap over each shoulder. */
function straps() {
  const g = new THREE.Group()
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([[.13, .06, -.14], [.17, .05, 0], [.12, .13, .115], [.1, .3, .125], [.115, .405, .05], [.115, .4, -.06], [.1, .3, -.14]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z)))
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 24, .015, 6), M.dark); m.castShadow = true; g.add(m)
  }
  return g
}
/** Moving the case between the ground and the back, `k` = 0..1: round the right side, not through the body. */
const swing = (o: THREE.Object3D, h: number, k: number) => { const a = Math.sin(Math.PI * k); o.position.x -= Math.cos(h) * a * .34; o.position.z += Math.sin(h) * a * .34; o.position.y += a * .12 }
const SLING = 22      // ticks that takes
/** Anyone with two legs: the agents and the watchman. */
export class Agent {
  o: THREE.Object3D; p = {} as Record<typeof JOINTS[number], THREE.Object3D>; mask?: THREE.Object3D
  items: Record<string, THREE.Object3D> = {}; straps?: THREE.Object3D; hand = new THREE.Object3D()
  ring: THREE.Mesh
  private k: number; private waist: number
  constructor(kind = 'agent') {
    this.o = model(kind, 1)
    for (const n of JOINTS) this.p[n] = this.o.getObjectByName(n)!
    this.mask = this.o.getObjectByName('mask')
    this.k = -this.p.shinL.position.y / .24; this.waist = this.p.body.position.y - this.p.legL.position.y
    this.hand.position.set(0, -.27, 0); this.p.foreR.add(this.hand)
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.36, .43, 40), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .95, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = .02
    this.o.add(this.ring)
  }
  pose(q: Pose) {
    const { p, k } = this, item = q.item === undefined ? q.hold ?? null : q.item
    dress(this.o, q.dir)
    this.o.position.set(q.x, q.y ?? 0, q.z); this.o.rotation.y = q.h; this.o.visible = true
    if (this.mask) this.mask.visible = q.dir === -1 && !q.bare
    const j = motion({ step: q.step ?? 0, v: (q.v ?? 0) / k, pace: q.pace === undefined ? undefined : q.pace / k, acc: (q.acc ?? 0) / k, turn: q.turn ?? 0, h: q.h, sec: q.sec ?? 0, dip: q.dip ?? 0, hold: q.hold ?? null, grip: q.grip ?? 1 })
    p.body.position.set(j.hipX * k, j.hipY * k + this.waist, j.hipZ * k)
    p.body.rotation.set(...j.body); p.head.rotation.set(...j.head)
    for (const [s, leg, x] of [['L', j.legL, .082], ['R', j.legR, -.082]] as const) {
      p[`leg${s}`].position.set((x + j.hipX) * k, j.hipY * k, j.hipZ * k); p[`leg${s}`].rotation.set(leg.hip, leg.yaw, leg.roll)
      p[`shin${s}`].rotation.x = leg.knee; p[`foot${s}`].rotation.x = leg.foot
    }
    p.armL.rotation.set(...j.armL); p.armR.rotation.set(...j.armR); p.foreL.rotation.x = j.foreL; p.foreR.rotation.x = j.foreR
    this.hand.rotation.x = j.swing
    for (const kind of ['case', 'weight'] as const) {
      const on = kind === 'case' ? !!q.pack : item === kind
      if (on && !this.items[kind]) {
        const it = this.items[kind] = model(kind, q.dir)
        p.body.add(it); if (kind === 'case') p.body.add(this.straps = straps())
      }
      const it = this.items[kind]; if (!it) continue
      it.visible = on; dress(it, q.dir)
      if (kind === 'case') { it.position.set(...BACK); it.rotation.set(0, 0, 0); this.straps!.visible = on && !q.loose } else { it.position.set(0, .1, .33); it.rotation.set(0, 0, 0) }
    }
    this.ring.visible = !!q.me
  }
  /** Where a thing sits on this body, in the world: a weight in the hands, the case on the back. */
  grip(kind: string, out: THREE.Object3D) {
    const from = this.p.body; from.updateWorldMatrix(true, false)
    if (kind === 'case') tmp.position.set(...BACK); else tmp.position.set(0, .1, .33); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix()
    m4.multiplyMatrices(from.matrixWorld, tmp.matrix).decompose(out.position, out.quaternion, out.scale)
  }
}

/** One text decal, drawn flat on the floor. */
function decal(text: string, size: number, color = '#43224c'): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = `800 ${text.length > 2 ? 58 : 118}px "Saira Extra Condensed", sans-serif`; g.fillText(text, 64, 70)
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), world(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })))
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2
  return m
}

/** A dashed outline on the floor, where the case has to be. */
function outline() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128
  const g = c.getContext('2d')!; g.strokeStyle = '#43224c'; g.lineWidth = 9; g.setLineDash([26, 15]); g.beginPath(); g.roundRect(10, 10, 236, 108, 18); g.stroke()
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.92, .46), world(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })))
  m.rotation.set(-Math.PI / 2, 0, .3); m.renderOrder = 2; return m
}

/** The drum of a turnstile is wider than the gap it fills, so the walls beside it are cut back to this radius. */
const NICHE = .79
/** One tile of wall centred on x, z between two heights. `gate` = where a turnstile touching it stands. */
export function wallTile(x: number, z: number, y0: number, y1: number, grow = 0, gate?: [number, number]): THREE.BufferGeometry {
  if (!gate) return new THREE.BoxGeometry(1 + grow * 2, y1 - y0, 1 + grow * 2).translate(x, (y0 + y1) / 2, z).toNonIndexed()
  const dx = Math.round(x - gate[0]), dz = Math.round(z - gate[1]), lo = .5 - grow, hi = 1.5 + grow, pts: [number, number][] = [], n = 20
  // drawn as if the tile lay towards +u from the drum (or +u +v, touching it by a corner), then turned into place
  const corner = dx !== 0 && dz !== 0, a0 = corner ? Math.asin(lo / NICHE) : -Math.asin((.5 + grow) / NICHE), a1 = corner ? Math.acos(lo / NICHE) : -a0
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([Math.cos(a) * NICHE, Math.sin(a) * NICHE]) }
  if (corner) pts.push([lo, hi], [hi, hi], [hi, lo]); else pts.push([hi, .5 + grow], [hi, -.5 - grow])
  const at = ([u, v]: [number, number]) => corner ? new THREE.Vector2(u * dx, v * dz) : dx ? new THREE.Vector2(u * dx, v) : new THREE.Vector2(v, u * dz)
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(at)), { depth: y1 - y0, bevelEnabled: false }).rotateX(Math.PI / 2)
  return g.translate(gate[0], y1, gate[1])
}

const SOLID = '#=ABC123KJXY'
/** Does the wall a way in or a way out is set in run along x? */
const alongXY = (s: Sim, c: number, r: number) => r === 0 || r === s.H - 1
const exitAlongZ = (s: Sim, c: number, r: number) => s.ch(c, r - 1) === 'E' || s.ch(c, r + 1) === 'E'

/** Things that never move, joined into one mesh per material. */
export class Bake {
  private by = new Map<THREE.Material, THREE.BufferGeometry[]>()
  put(m: THREE.Material, ...g: THREE.BufferGeometry[]) { this.by.set(m, [...this.by.get(m) ?? [], ...g.map(g => { g = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g })]) }
  add(name: string, x: number, z: number, y = 0, ry = 0, sy = 1, sx = 1, sz = 1, d = 0) {
    const o = model(name, d); o.position.set(x, y, z); o.rotation.y = ry; o.scale.set(sx, sy, sz); o.updateMatrixWorld(true)
    o.traverse(m => { if (m instanceof THREE.Mesh) this.put(m.material as THREE.Material, m.geometry.clone().applyMatrix4(m.matrixWorld)) })
  }
  tile(x: number, z: number, floor = true) {
    this.put(M.slab, box(1, 1.1, 1, x, -.61, z)); this.put(M.grout, box(1, .05, 1, x, -.04, z)); if (floor) this.put(M.floor, box(.985, .06, .985, x, -.03, z))
  }
  wall(x: number, z: number, at?: [number, number]) { this.put(M.wall, wallTile(x, z, -.06, WALL_H - .06, 0, at), wallTile(x, z, WALL_H - .07, WALL_H, .035, at)) }
  /** Floor, walls, glass and columns of a room. From `far` away also everything else, as it stands when nobody is there. */
  room(s: Sim, far = false) {
    const solidish = (c: number, r: number) => SOLID.includes(s.ch(c, r)), alongX = (c: number, r: number) => solidish(c - 1, r) || solidish(c + 1, r)
    for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) {
      const ch = s.ch(c, r), x = c + .5, z = r + .5
      if (ch === ' ') continue
      const belt = s.beltAt(c, r); if (ch !== '~') this.tile(x, z, ch !== '#' && !belt)
      if (belt) { this.put(M.metal, box(1, .05, 1, x, -.035, z)); if (far) for (let k = 0; k < 4; k++) this.put(M.rotor, box(.19, .02, .94, c + .125 + k * .25, 0, z)) }
      if (ch === '#') {
        const g = s.gates.find(g => Math.abs(g.c - c) < 2 && Math.abs(g.r - r) < 2)
        this.wall(x, z, g && [g.c + .5, g.r + .5]); if (g) this.put(M.floor, box(1, .06, 1, x, -.03, z))
      }
      else if (ch === 'O') this.add('column', x, z, 0, 0, .72)
      else if (ch === '=') {
        const h = alongX(c, r), v = solidish(c, r - 1) || solidish(c, r + 1)
        // a panel beside a turnstile starts at the drum, not inside it
        const side = (a: number, b: number) => '123'.includes(s.ch(a, b)) ? .22 : 0
        const a = h ? side(c - 1, r) : side(c, r - 1), b = h ? side(c + 1, r) : side(c, r + 1), mid = (a - b) / 2, len = 1 - a - b
        if (h) this.add('glasswall', x + mid, z, 0, 0, 1, len); else if (v) this.add('glasswall', x, z + mid, 0, Math.PI / 2, 1, len)
      }
      else if (ch === 'P') this.add('plinth', x, z)
      if (!far) continue
      if (ch === 'K' || ch === 'J') this.add('shutter', x, z, 0, alongX(c, r) ? 0 : Math.PI / 2, DOOR_S * .9)
      else if (ch === 'Y') this.add('door', x, z, 0, alongXY(s, c, r) ? 0 : Math.PI / 2, DOOR_S)
      else if (ch >= 'A' && ch <= 'C') this.add('door', x, z, 0, alongX(c, r) && !solidish(c, r - 1) && !solidish(c, r + 1) ? 0 : Math.PI / 2, DOOR_S)
      else if (ch === 'E') this.add('gate', x, z, 0, exitAlongZ(s, c, r) ? 0 : Math.PI / 2, 1, 1, 1, s.L.exitDir)
      else if ('abc'.includes(ch)) this.add('plate', x, z)
      else if (ch === '~') { this.add('bridge_frame', x, z); this.add('bridge_pane', x, z) }
    }
    if (far) for (const g of s.gates) this.add('turnstile', g.c + .5, g.r + .5, 0, g.horiz ? 0 : Math.PI / 2, .72, .98, .98)
  }
  group() {
    const o = new THREE.Group()
    for (const [m, g] of this.by) { const e = new THREE.Mesh(mergeGeometries(g), m); e.castShadow = m !== M.glass && m !== M.floor && m !== M.grout; e.receiveShadow = true; if (m === M.glass) e.renderOrder = 5; o.add(e) }
    return o
  }
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

export interface Body { x: number; z: number; h: number; step: number; v: number; pace: number; acc: number; turn: number; sec: number; dip: number; held: number; pack: boolean; loose: boolean; item: 'case' | 'weight' | null; hold: 'case' | 'weight' | null; grip: number; f: Frame; seg: Seg; me: boolean }

interface Run { r: number; a: number; b: number; way: number }      // a belt in row r from column a to b

export class Stage {
  root = new THREE.Group()
  sim: Sim
  center = new THREE.Vector3(); size = new THREE.Vector2()
  private agents: Agent[] = []
  private items: THREE.Object3D[][] = []
  private doors: { o: THREE.Object3D[]; tops: THREE.Mesh[] }[] = []
  private plates: { door: number; at: [number, number]; pad: THREE.Mesh; mat: THREE.MeshStandardMaterial; holo: Agent; ghost: THREE.Material; down: number }[] = []
  entry: THREE.Object3D[] = []      // the door you come in by
  hideMe = false                    // while you are still in the corridor
  private shutters: { id: string; o: THREE.Object3D }[] = []
  private rotors: THREE.Object3D[] = []
  private sentries: { o: Agent; cone: Cone }[] = []
  private belts: { im: THREE.InstancedMesh; runs: Run[]; gap: number; size: number }[] = []
  private rubble: THREE.InstancedMesh[] = []; private rubbleAt: { c: THREE.Vector3; k: number }[][] = []
  private puffs?: THREE.InstancedMesh
  private charges: THREE.Object3D[] = []; private lamp = new THREE.MeshBasicMaterial({ color: RED })
  private panes: { b: number; mesh: THREE.Object3D; shards: THREE.InstancedMesh; c: number; r: number }[] = []
  private trail: THREE.InstancedMesh
  private dust: THREE.InstancedMesh; private birds: { im: THREE.InstancedMesh; at: THREE.Vector3; side: number }[] = []

  constructor(sim: Sim) {
    this.sim = sim
    this.center.set(sim.W / 2, 0, sim.H / 2); this.size.set(sim.W, sim.H)
    this.build()
    this.trail = new THREE.InstancedMesh(new THREE.CircleGeometry(.075, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .9, depthWrite: false }), 240)
    this.trail.position.y = .025; this.trail.frustumCulled = false; this.trail.renderOrder = 3
    this.trail.setColorAt(0, RED)
    this.dust = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.016), new THREE.MeshBasicMaterial({ color: '#fff' }), 60); this.dust.frustumCulled = false
    for (const n of ['bird', 'wingL', 'wingR']) {
      const at = n === 'bird' ? models.bird : models.bird.getObjectByName(n)!, src = at.children.find(c => c instanceof THREE.Mesh && !/^wing[LR]$/.test(c.name)) as THREE.Mesh ?? at
      const im = new THREE.InstancedMesh(src.geometry, ownWorld(src.material as THREE.Material), 9); im.frustumCulled = false; im.castShadow = true
      this.birds.push({ im, at: at === models.bird ? new THREE.Vector3() : at.position, side: n === 'wingL' ? 1 : n === 'wingR' ? -1 : 0 }); this.root.add(im)
    }
    this.root.add(this.trail, this.dust)
  }

  private put = <T extends THREE.Object3D>(o: T, x: number, z: number, y = 0): T => { o.position.set(x, y, z); this.root.add(o); return o }

  private build() {
    const s = this.sim, add = this.put, solidish = (c: number, r: number) => SOLID.includes(s.ch(c, r)), alongX = (c: number, r: number) => solidish(c - 1, r) || solidish(c + 1, r)
    const b = new Bake(); b.room(s)
    for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) {
      const ch = s.ch(c, r), x = c + .5, z = r + .5
      if (ch === 'K' || ch === 'J') { const o = model('shutter'); if (!alongX(c, r)) o.rotation.y = Math.PI / 2; o.scale.y = DOOR_S * .9; add(o, x, z); this.shutters.push({ id: ch, o }) }
      else if (ch === 'Y') { const o = model('door'); if (!alongXY(s, c, r)) o.rotation.y = Math.PI / 2; o.scale.y = DOOR_S; add(o, x, z); if (Math.hypot(x - s.start[0], z - s.start[1]) < 4) this.entry.push(o) }
      else if (ch === 'E') {
        const o = model('gate', s.L.exitDir ?? 0); if (!exitAlongZ(s, c, r)) o.rotation.y = Math.PI / 2
        add(o, x, z)
        const g = new THREE.Mesh(new THREE.PlaneGeometry(.94, .94).rotateX(-Math.PI / 2), glow[s.L.exitDir ?? 0]); add(g, x, z, .012)
      }
    }

    s.doors.forEach((D, i) => {
      const o: THREE.Object3D[] = [], tops: THREE.Mesh[] = []
      for (const [c, r] of D.tiles) {
        const d = model('door'), ax = alongX(c, r) && !solidish(c, r - 1) && !solidish(c, r + 1)
        if (!ax) d.rotation.y = Math.PI / 2
        d.scale.y = DOOR_S; o.push(add(d, c + .5, r + .5))
      }
      const vert = D.tiles.length > 1 ? D.tiles[0][0] === D.tiles[1][0] : true
      for (const k of [-1, 1]) tops.push(add(decal(D.id, .8), D.cx + (vert ? k * .98 : 0), D.cz + (vert ? 0 : k * .98), .014) as THREE.Mesh)
      this.doors.push({ o, tops })
      for (const at of D.plates) {
        const p = add(model('plate'), at[0], at[1]), pad = p.getObjectByName('p_pad') as THREE.Mesh, mat = new THREE.MeshStandardMaterial({ color: '#43224c', roughness: .5 })
        pad.material = mat
        const t = decal(D.id, .62, '#ffffff'); (t.material as THREE.Material).onBeforeCompile = () => { }; (t.material as THREE.Material).customProgramCacheKey = () => 'plain'
        t.position.y = .096; pad.add(t)
        const holo = new Agent(), hm = new THREE.MeshStandardMaterial({ color: DEBT, emissive: DEBT, emissiveIntensity: .55, roughness: .8, transparent: true, opacity: 0 })
        holo.o.traverse(m => { if (m instanceof THREE.Mesh && m !== holo.ring) { m.material = hm; m.castShadow = false } }); holo.o.userData.dressed = -1
        holo.o.visible = false; this.root.add(holo.o)
        this.plates.push({ door: i, at, pad, mat, holo, ghost: hm, down: 0 })
      }
    })
    for (const g of s.gates) {
      const o = model('turnstile', 0); if (!g.horiz) o.rotation.y = Math.PI / 2
      o.scale.set(.98, .72, .98); add(o, g.c + .5, g.r + .5); this.rotors.push(o.getObjectByName('rotor')!)
      o.traverse(m => { if (m instanceof THREE.Mesh && m.userData.slot === 'glow') m.material = m.parent!.name === 'rotor' ? glow[1].clone() : glow[0] })
    }
    this.items = s.items.map(() => [])
    for (const _ of s.sentryTab) { const cone = new Cone(DEBT); const o = new Agent('sentry'); this.root.add(o.o); this.sentries.push({ o, cone }); this.root.add(cone.mesh) }
    if (s.blastTiles.length) this.buildBlast()
    this.buildBelts()
    s.bridges.forEach((B, bi) => B.forEach(([c, r]) => {
      const m = add(model('bridge_pane'), c + .5, r + .5); b.add('bridge_frame', c + .5, r + .5)
      const sh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.26, .26, .05, 3), M.shard, 9); sh.castShadow = true; sh.frustumCulled = false; this.root.add(sh)
      this.panes.push({ b: bi, mesh: m, shards: sh, c, r })
    }))
    if (s.L.handoff) add(outline(), s.handoffAt[0], s.handoffAt[1], .013)
    this.root.add(b.group())
  }

  /** A painted line around the wall that comes down: beyond it you are safe. */
  private blastLine() {
    const T = this.sim.blastTiles, x = T[0][0] + .5, lo = Math.min(...T.map(t => t[1])) + .5, hi = Math.max(...T.map(t => t[1])) + .5, L = hi - lo, len = 2 * L + 2 * Math.PI * BLAST, n = Math.round(len / .5), w = .1
    const at = (d: number): [number, number, number] => {      // a point on the line and the way it runs
      d = (d + len) % len; const arc = Math.PI * BLAST
      if (d < L) return [x + BLAST, lo + d, 0]
      if (d < L + arc) { const a = (d - L) / BLAST; return [x + Math.cos(a) * BLAST, hi + Math.sin(a) * BLAST, -a] }
      if (d < 2 * L + arc) return [x - BLAST, hi - (d - L - arc), 0]
      const a = (d - 2 * L - arc) / BLAST; return [x - Math.cos(a) * BLAST, lo - Math.sin(a) * BLAST, -a]
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(w, .012, .3), M.hazard, n), o = new THREE.Object3D(); im.receiveShadow = true; im.frustumCulled = false
    let k = 0; for (let i = 0; i < n; i++) { const [px, pz, a] = at((i + .5) * len / n), ch = this.sim.ch(Math.floor(px), Math.floor(pz)); if ('#=O '.includes(ch)) continue; o.position.set(px, .012, pz); o.rotation.y = a; o.updateMatrix(); im.setMatrixAt(k++, o.matrix) }
    im.count = k; this.root.add(im)
  }
  private buildBlast() {
    this.blastLine()
    const parts: THREE.Mesh[] = []; models.rubble.traverse(o => { if (o instanceof THREE.Mesh) parts.push(o) })
    const T = this.sim.blastTiles
    parts.forEach((p, k) => {
      const im = new THREE.InstancedMesh(p.geometry, M.wall, T.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false
      this.rubble.push(im); this.root.add(im)
      this.rubbleAt.push(T.map(([c, r]) => ({ c: new THREE.Vector3(c + .5 + p.position.x, p.position.y * WALL_H / 1.25, r + .5 + p.position.z), k })))
    })
    // billows: a ball of soft lumps, cut into facets like the trees
    const puff = new THREE.IcosahedronGeometry(1, 3), P = puff.attributes.position, v = new THREE.Vector3(), lumps = Array.from({ length: 13 }, (_, i) => { const y = 1 - 2 * (i + .5) / 13, a = i * 2.4; return new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)) })
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const near = Math.max(...lumps.map(l => l.dot(v))); v.multiplyScalar(.62 + .42 * Math.sqrt(Math.max(0, (near - .72) / .28))); P.setXYZ(i, v.x, v.y, v.z) }
    puff.computeVertexNormals()
    this.puffs = new THREE.InstancedMesh(puff, M.dust, T.length * 9); this.puffs.frustumCulled = false; this.root.add(this.puffs)
    for (const [c, r] of T) for (const k of [-1, 1]) {
const m = this.put(model('charge'), c + .5 + k * .5, r + .5, .45); m.rotation.y = k === 1 ? 0 : Math.PI
      m.traverse(o => { if (o instanceof THREE.Mesh && (o.name === 'blink' || o.parent?.name === 'blink')) o.material = this.lamp }); this.charges.push(m)
    }
  }

  /** Where every body is at tick tf, and what it is doing. */
  bodies(tf: number, live: boolean): Body[] {
    const s = this.sim, out: Body[] = [], segs = [...s.ghosts, ...s.segs]
    for (const g of segs) {
      const i = (tf - g.from) * g.dir, m = g.frames.length - 1
      if (i < -.001 || i > m + .001) continue
      // look around in the whole life, not just this pass: turning in time must not break a stride
      const mine = g.frames[0].tau >= 0, F = mine ? s.frames : g.frames, n = F.length - 1, j0 = Math.floor(clamp(i, 0, m)), a = g.frames[j0], b = g.frames[Math.min(m, j0 + 1)], k = clamp(i - j0, 0, 1), j = mine ? a.tau : j0
      const at = (d: number) => F[clamp(j + d, 0, n)], rate = (p: Frame, q: Frame) => p === q ? 0 : Math.hypot(q.x - p.x - ((q.slip ?? 0) - (p.slip ?? 0)), q.z - p.z) / (q.tau - p.tau) * HZ
      // mean speed from d0 to d1 ticks away; before a life begins it stands still, after the present nothing is known
      const run = (d0: number, d1: number) => { let l = 0, c = 0; for (let e = j + d0; e < j + d1 && e < n; e++) { c++; if (e >= 0) l += rate(F[e], F[e + 1]) } return c ? l / c : -1 }
      const v = Math.max(0, (run(-8, 8) + run(-5, 5)) / 2), pace = Math.max(0, (run(-16, 16) + run(-9, 9)) / 2), v0 = run(-9, -1), v1 = run(1, 9)
      let sx = 0, cx = 0; for (let e = -4; e <= 5; e++) { const w = e < 0 ? 5 + e : 6 - e, q = at(e).h; sx += w * (Math.sin(q) + (Math.sin(at(e + 1).h) - Math.sin(q)) * k); cx += w * (Math.cos(q) + (Math.cos(at(e + 1).h) - Math.cos(q)) * k) }
      let turn = 0; for (const e of [3, 5, 7, 9]) turn += wrap(at(e).h - at(-e).h) / (2 * e) * HZ / 4
      let held = -1, was = -1; for (let e = 0; e <= 26 && j - e > 0; e++) if (F[j - e].carry !== F[j - e - 1].carry || F[j - e].pack !== F[j - e - 1].pack) { held = e + k; was = F[j - e - 1].carry; break }
      const slung = held >= 0 && F[Math.max(0, j - Math.floor(held))].pack !== F[Math.max(0, j - Math.floor(held) - 1)].pack      // it was the case that changed place
      out.push({
        x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: Math.atan2(sx, cx), step: a.step + (b.step - a.step) * k,
        v, pace, acc: v1 < 0 ? (run(-4, 0) - v0) * HZ / 5 : (v1 - v0) * HZ / 10, turn, sec: (a.tau + k) / HZ, held, dip: held < 0 ? 0 : dip(held),
        pack: a.pack >= 0, loose: slung && held < SLING,
        item: a.carry >= 0 ? s.items[a.carry].kind : null, hold: slung && a.carry < 0 ? 'case' : a.carry >= 0 ? s.items[a.carry].kind : was >= 0 ? s.items[was].kind : null, grip: slung ? a.carry >= 0 ? 1 : held < SLING ? Math.sin(Math.PI * held / SLING) ** 2 : 0 : a.carry >= 0 ? held < 0 ? 1 : smooth(held / 12) : was >= 0 ? 1 - smooth(held / 12) : 0,
        f: a, seg: g, me: live && g === s.segs[s.segs.length - 1],
      })
    }
    return out
  }
  /** Fraction of a short window around tf for which fn holds: a time-symmetric ease. */
  private soft(tf: number, w: number, fn: (t: number) => boolean) {
    let n = 0; const t0 = Math.round(tf), step = Math.max(1, w / 5)
    for (let k = -5; k <= 5; k++) if (fn(clamp(Math.round(t0 + k * step), 0, this.sim.N))) n++
    return smooth(n / 11)
  }

  draw(tf: number, dir: number, live: boolean, real: number, showTrails = true) {
    const s = this.sim, t = clamp(Math.round(tf), 0, s.N), sec = tf / HZ
    const B = this.bodies(tf, live).filter(b => !(this.hideMe && b.me))
    for (const p of this.plates) p.down = this.soft(tf, 5, t => s.plateDown(p.at, t))
    let n = 0
    for (const b of B) {
      const a = this.agents[n] ??= this.newAgent(); n++
      const onPlate = this.plates.find(p => Math.hypot(p.at[0] - b.x, p.at[1] - b.z) < .4)
      const onE = this.sim.pedestal && Math.hypot(this.sim.pedestal[0] - b.x, this.sim.pedestal[1] - b.z) < .5
      a.pose({ ...b, dir: b.f.dir, y: onE ? .42 : onPlate ? .1 - .05 * onPlate.down : 0 })
      if (b.pack && b.loose) {      // the case on its way to the back
        const r = s.rests.find(r => r.item === b.f.pack && b.f.tau >= r.tauEnd && b.f.tau - r.tauEnd < SLING + 2), it = a.items.case, k = smooth(b.held / SLING)
        if (r) { this.lay(tmp2, r); a.grip('case', tmp); tmp2.position.lerp(tmp.position, k); tmp2.quaternion.slerp(tmp.quaternion, k); swing(tmp2, b.h, k); tmp2.updateMatrix(); it.parent!.updateWorldMatrix(true, false); m4.copy(it.parent!.matrixWorld).invert().multiply(tmp2.matrix).decompose(it.position, it.quaternion, it.scale) }
      }
      if (b.f.carry >= 0 && b.held >= 0 && b.held < 10) {           // still on its way up from the floor
        const r = s.rests.find(r => r.item === b.f.carry && b.f.tau >= r.tauEnd && b.f.tau - r.tauEnd < 12), it = a.items[s.items[b.f.carry].kind]
        if (r) { this.lay(tmp2, r); a.grip(s.items[r.item].kind, tmp); tmp2.position.lerp(tmp.position, reach(b.held)); tmp2.quaternion.slerp(tmp.quaternion, reach(b.held)); tmp2.updateMatrix(); it.parent!.updateWorldMatrix(true, false); m4.copy(it.parent!.matrixWorld).invert().multiply(tmp2.matrix).decompose(it.position, it.quaternion, it.scale) }
      }
    }
    if (s.L.stranger && s.strange.length) {
      const a = this.agents[n] ??= this.newAgent(); n++
      a.pose({ ...walker(s.strange, tf, -1), dir: -1, pack: true })
    }
    for (; n < this.agents.length; n++) this.agents[n].o.visible = false

    // resting things
    s.items.forEach((it, i) => {
      const here = s.rests.filter(r => r.item === i && s.restHere(r, t)), pool = this.items[i]
      here.forEach((r, k) => {
        const o = pool[k] ??= (() => { const o = model(it.kind, 1); this.root.add(o); return o })()
        dress(o, r.dir); o.visible = true; this.lay(o, r)
        const n = it.kind === 'case' ? SLING : 10, w = B.findIndex(b => b.f.tau >= r.tau && b.f.tau - r.tau < n && b.f.dir === r.dir && b.held >= 0)      // still leaving the hand
        if (w >= 0) { const k = it.kind === 'case' ? 1 - smooth(B[w].held / SLING) : 1 - reach(B[w].held); this.agents[w].grip(it.kind, tmp2); o.position.lerp(tmp2.position, k); o.quaternion.slerp(tmp2.quaternion, k); if (it.kind === 'case') swing(o, B[w].h, k) }
      })
      for (let k = here.length; k < pool.length; k++) pool[k].visible = false
    })

    // doors, plates, shutters
    const owed = s.owed
    s.doors.forEach((D, i) => {
      const o = this.soft(tf, 8, t => s.doorOpen(i, t))
      this.doors[i].o.forEach(m => { sink(m, o) })
    })
    for (const p of this.plates) {
      const down = p.down, due = owed.find(d => d.door === p.door && t >= d.t0 && t <= d.t1)
      const ghost = due && down < .5 ? smooth(Math.min(tf - due.t0, due.t1 - tf) / 7) : 0      // whoever will have stood here
      p.pad.position.y = -.05 * Math.max(down, ghost)
      const who = B.find(b => Math.hypot(b.x - p.at[0], b.z - p.at[1]) < .62)?.f.dir ?? s.rests.find(r => Math.hypot(r.x - p.at[0], r.z - p.at[1]) < .62 && s.restHere(r, t))?.dir ?? -1
      const soon = owed.some(d => d.door === p.door && (s.L.handoff || s.seenOpen(d)))
      col.set('#43224c'); if (down > .5) col.copy(dirColor(who)); else if (soon) col.lerp(DEBT, .5 + .5 * Math.sin(real * 6))
      p.mat.color.lerp(col, .35); p.mat.emissive.copy(p.mat.color).multiplyScalar(down > .5 ? .45 : soon ? .3 : 0)
      p.holo.o.visible = ghost > .12
      if (due && ghost) {
        p.holo.pose({ x: p.at[0], z: p.at[1], y: .05 + .35 * (1 - ghost), h: Math.atan2(s.doors[p.door].cx - p.at[0], s.doors[p.door].cz - p.at[1]), dir: -1, sec: real, bare: due.dir === -1 })
        p.ghost.opacity = ghost * (.8 + .08 * Math.sin(real * 6))
      }
    }
    for (const h of this.shutters) sink(h.o, this.soft(tf, 12, t => s.schedOpen(h.id, t)))

    s.gates.forEach((g, i) => {
      let spin = 0, d0 = 1
      for (const r of s.rides) if (r.gate === i) {
        let ts = r.t
        if (ts < 0) ts = s.t + s.dir * (RIDE - s.ride)
        spin = Math.max(spin, 1 - Math.abs(tf - ts) / (RIDE * 1.1))
      }
      const R = this.rotors[i]; R.rotation.y = smooth(spin) * Math.PI / 2
      R.traverse(m => { if (m instanceof THREE.Mesh && m.userData.slot === 'glow') (m.material as THREE.MeshBasicMaterial).color.copy(RED).lerp(CYAN, .5 - .5 * Math.cos(real * 1.6 + d0)).lerp(col.set('#fff'), smooth(spin)) })
    })

    // eyes
    this.sentries.forEach((o, i) => {
      const st = walker(s.sentryTab[i], tf, 1), d = s.L.sentries![i]
      o.o.pose({ ...st, dir: 1 })
      o.cone.set(s, st, t, d.range ?? 6, d.half ?? .45, .34)
    })
    // where the others are about to be, in the viewer's direction of time
    let q = 0
    if (showTrails) for (const b of B) if (!b.me) for (let k = 1; k <= 11 && q < 240; k++) {
      const j = (tf + dir * k * 9 - b.seg.from) * b.seg.dir, f = b.seg.frames[Math.round(j)]
      if (!f || f.ride) break
      tmp.position.set(f.x, 0, f.z); tmp.scale.setScalar(1.25 - k * .085); tmp.rotation.set(0, 0, 0); tmp.updateMatrix()
      this.trail.setMatrixAt(q, tmp.matrix); this.trail.setColorAt(q++, dirColor(b.f.dir))
    }
    this.trail.count = q; this.trail.instanceMatrix.needsUpdate = true; if (this.trail.instanceColor) this.trail.instanceColor.needsUpdate = true

    if (this.puffs) this.drawBlast(tf)
    this.drawBridges(tf); this.drawBelts(tf)
    this.drawAir(sec)
  }

  /** Put a thing where it rests. */
  private lay(o: THREE.Object3D, r: Rest) {
    const onP = this.plates.find(p => Math.hypot(p.at[0] - r.x, p.at[1] - r.z) < .5), E = this.sim.pedestal, onE = E && Math.hypot(E[0] - r.x, E[1] - r.z) < .6
    o.position.set(r.x, onE ? .46 : onP ? .11 - .05 * onP.down : 0, r.z); o.rotation.set(0, .3 + r.item, 0)
  }
  private newAgent() { const a = new Agent(); this.root.add(a.o); return a }

  private drawBlast(tf: number) {
    const s = (tf - this.sim.blastTick()) / HZ, mid = this.sim.blastTiles[1] ?? this.sim.blastTiles[0]
    this.rubble.forEach((im, k) => {
      this.rubbleAt[k].forEach(({ c }, i) => {
        const n = k * 7 + i * 31, a = hash(n), b = hash(n + 1), e = hash(n + 2)
        tmp.rotation.set(0, 0, 0); tmp.scale.set(1, WALL_H / 1.25, 1); tmp.position.copy(c)
        if (s > 0) {
          const vy = 2 + a * 4.5, vx = (b > .5 ? 1 : -1) * (1.6 + b * 2.6), vz = (c.z - mid[1] - .5) * 1.9 + (e - .5) * 1.4, g = 13
          const rest = .1, land = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, c.y - rest))) / g, u = Math.min(s, land), slide = s > land ? (1 - Math.exp(-(s - land) * 5)) * .12 : 0
          // nothing comes to rest on a plate: whatever was going to is thrown a little wider
          let ex = 0, ez = 0; const fx = c.x + vx * (land + .12), fz = c.z + vz * (land + .12)
          for (const D of this.sim.doors) for (const [px, pz] of D.plates) { const dx = fx - px, dz = fz - pz, d = Math.hypot(dx, dz) || 1; if (d < 1.05) { ex = dx / d * (1.05 - d); ez = dz / d * (1.05 - d) } }
          const w = (u + slide) / (land + .12)
          tmp.position.set(c.x + vx * (u + slide) + ex * w, Math.max(rest, c.y + vy * u - g * u * u / 2), c.z + vz * (u + slide) + ez * w)
          tmp.rotation.set(u * (3 + a * 5), u * (b * 4), u * (e * 6 - 3)); tmp.scale.multiplyScalar(.8)
        }
        tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix)
      }); im.instanceMatrix.needsUpdate = true
    })
    const P = this.puffs!
    for (let i = 0; i < P.count; i++) {
      const [c, r] = this.sim.blastTiles[i % this.sim.blastTiles.length], a = hash(i), b = hash(i + 50), u = s / (1 + a)
      const k = u > 0 && u < 1 ? Math.min(1, u * 9) * (1 - u) ** 1.4 : 0
      tmp.scale.setScalar(Math.max(.0001, k * (.45 + b * .5)))
      const sp = 1 - Math.exp(-Math.max(0, s) * 3)
      tmp.rotation.set(a * 6, b * 6 + sp * (a - .5) * 2, 0)
      tmp.position.set(c + .5 + (hash(i + 9) - .5) * 5 * sp, .3 + a * 1.6 * sp, r + .5 + (b - .5) * 3.4 * sp); tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix)
    }
    P.instanceMatrix.needsUpdate = true
    const rate = s < -3 ? 1 : s < -1 ? 3 : 8
    this.charges.forEach(m => { m.visible = s < 0 }); this.lamp.color.copy((s * rate % 1 + 1) % 1 > .5 ? RED : col.set('#5b1410'))
  }

  private buildBelts() {
    const s = this.sim, runs: Run[] = []
    for (let r = 0; r < s.H; r++) for (let c = 0; c < s.W; c++) {
      const way = s.beltAt(c, r); if (!way) continue
      const last = runs[runs.length - 1]; if (last && last.r === r && last.b === c && last.way === way) last.b++; else runs.push({ r, a: c, b: c + 1, way })
    }
    if (!runs.length) return
    // slats that run out from under one end and in under the other, and arrows painted on them
    const arrow = new THREE.Shape(); for (const [i, [x, y]] of ([[-.2, .3], [-.02, .3], [.2, 0], [-.02, -.3], [-.2, -.3], [.02, 0]] as const).entries()) i ? arrow.lineTo(x, y) : arrow.moveTo(x, y)
    for (const [g, m, gap, size] of [[box(1, .02, .94, 0, 0, 0), M.rotor, .25, .19], [new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2).translate(0, .014, 0), M.wall, 2, .4]] as const) {
      const im = new THREE.InstancedMesh(g, m, runs.reduce((n, q) => n + Math.ceil((q.b - q.a) / gap) + 1, 0)); im.frustumCulled = false; im.receiveShadow = true
      this.belts.push({ im, runs, gap, size }); this.root.add(im)
    }
  }
  /** A belt is where the clock says it is, so it runs backwards by itself when you do. The arrows say where it will take you now. */
  private drawBelts(tf: number) {
    for (const { im, runs, gap, size } of this.belts) {
      const slats = gap < 1; let n = 0
      for (const q of runs) {
        const off = ((q.way * BELT * tf / HZ) % gap + gap) % gap
        for (let x = q.a + off - gap; x < q.b; x += gap) {
          const a = Math.max(q.a, x), b = Math.min(q.b, x + size); if (b <= a) continue
          const mid = (a + b) / 2, z = q.r + .5, now = Math.hypot(mid + this.root.position.x - pol.uC.value.x, z + this.root.position.z - pol.uC.value.z) < pol.uR.value ? pol.uNew.value : pol.uOld.value
          tmp.position.set(mid, 0, z); tmp.rotation.set(0, slats || q.way * (now > .5 ? -1 : 1) > 0 ? 0 : Math.PI, 0); slats ? tmp.scale.set(b - a, 1, 1) : tmp.scale.setScalar((b - a) / size); tmp.updateMatrix(); im.setMatrixAt(n++, tmp.matrix)
        }
      }
      im.count = n; im.instanceMatrix.needsUpdate = true
    }
  }
  private drawBridges(tf: number) {
    const s = this.sim
    for (const p of this.panes) {
      let fall = -1
      for (const c of s.crosses) if (c.b === p.b && c.done) fall = Math.max(fall, (tf - c.end) * c.dir / HZ - Math.abs(p.c - 10) * .03)
      p.mesh.visible = fall <= 0; p.shards.visible = fall > 0
      if (fall > 0) {
        for (let i = 0; i < 9; i++) {
          const a = hash(p.c * 13 + p.r * 7 + i), b = hash(p.c * 5 + i * 3 + 1), y = -.04 - 4.9 * fall * fall * (.7 + a * .5)
          tmp.position.set(p.c + .2 + (i % 3) * .3, Math.max(-1.1, y), p.r + .2 + Math.floor(i / 3) * .3)
          const u = Math.min(fall, .55); tmp.rotation.set(u * (a * 6 - 3), a * 6, u * (b * 6 - 3)); tmp.scale.setScalar(1); if (y < -1.1) tmp.rotation.x = tmp.rotation.z = .1 * (a - .5)
          tmp.updateMatrix(); p.shards.setMatrixAt(i, tmp.matrix)
        }
        p.shards.instanceMatrix.needsUpdate = true
      }
    }
  }

  private drawAir(sec: number) {
    for (let i = 0; i < this.dust.count; i++) {
      const a = hash(i), b = hash(i + 200), c = hash(i + 400), y = (((a * 5 - sec * (.25 + c * .3)) % 5) + 5) % 5
      tmp.position.set((b * 1.3 - .15) * this.sim.W + Math.sin(sec * .6 + i) * .3, y, (c * 1.3 - .15) * this.sim.H); tmp.rotation.set(sec + i, sec * a, 0); tmp.scale.setScalar(.6 + a); tmp.updateMatrix(); this.dust.setMatrixAt(i, tmp.matrix)
    }
    this.dust.instanceMatrix.needsUpdate = true
    for (let i = 0; i < 9; i++) {
      // a few beats, then a glide
      const u = ((sec * 1.5 + i * .4) % 46) - 10, own = sec * 1.1 + i * .7, beat = smooth(.5 + 1.1 * Math.sin(own)), flap = beat * Math.sin(sec * 13 + i * 1.3), z = Math.cos(u * .15) * .18
      tmp.position.set(u + hash(i) * 2, 4.6 + hash(i + 3) * .8 - flap * .035 + .12 * Math.sin(own - .8), -5 + Math.sin(u * .15) * 1.2 + (i - 4) * .55); tmp.rotation.set(z * -.8, Math.PI / 2 - z, 0, 'YXZ'); tmp.scale.setScalar(.62); tmp.updateMatrix()
      for (const w of this.birds) {
        if (w.side) { tmp2.position.copy(w.at); tmp2.rotation.set(0, 0, w.side * (.16 + .75 * flap)); tmp2.scale.setScalar(1); tmp2.updateMatrix(); m4.multiplyMatrices(tmp.matrix, tmp2.matrix); w.im.setMatrixAt(i, m4) } else w.im.setMatrixAt(i, tmp.matrix)
      }
    }
    tmp.rotation.order = 'XYZ'; for (const w of this.birds) w.im.instanceMatrix.needsUpdate = true
  }

  dispose() { this.root.removeFromParent(); this.root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose() }) }
}

class Cone {
  mesh: THREE.Mesh; n = 34; pos: Float32Array
  constructor(c: THREE.Color) {
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array((this.n + 1) * 3)
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); const ix = []; for (let i = 1; i < this.n; i++) ix.push(0, i, i + 1); g.setIndex(ix)
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide })); this.mesh.position.y = .03; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1
  }
  set(s: Sim, o: { x: number; z: number; h: number }, t: number, range: number, half: number, op: number) {
    this.mesh.visible = true; (this.mesh.material as THREE.MeshBasicMaterial).opacity = op
    this.pos[0] = o.x; this.pos[2] = o.z
    for (let i = 0; i < this.n; i++) {
      const a = o.h - half + 2 * half * i / (this.n - 1), dx = Math.sin(a), dz = Math.cos(a); let d = .2
      while (d < range && !s.opaque(Math.floor(o.x + dx * d), Math.floor(o.z + dz * d), t)) d += .12
      this.pos[(i + 1) * 3] = o.x + dx * Math.min(d, range); this.pos[(i + 1) * 3 + 2] = o.z + dz * Math.min(d, range)
    }
    this.mesh.geometry.attributes.position.needsUpdate = true
  }
}

/** Someone whose whole path is already written down, one state per tick. `own` = the way they live through it. */
function walker(T: SentryState[], tf: number, own: 1 | -1) {
  const n = T.length - 1, i = clamp(tf, 0, n), j = Math.floor(i), k = i - j, a = T[j], b = T[Math.min(n, j + 1)]
  const at = (d: number) => T[clamp(j + d, 0, n)], speed = (p: SentryState, q: SentryState, w: number) => Math.hypot(q.x - p.x, q.z - p.z) / w * HZ
  let sx = 0, cx = 0; for (let d = -7; d <= 7; d++) { const h = at(d).h; sx += Math.sin(h); cx += Math.cos(h) }
  return {
    x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: Math.atan2(sx, cx), step: a.step + (b.step - a.step) * k, sec: own * tf / HZ,
    v: speed(at(-8), at(8), 16), acc: own * (speed(a, at(10), 10) - speed(at(-10), a, 10)) * HZ / 10, turn: own * wrap(at(8).h - at(-8).h) / 16 * HZ,
  }
}

/** The ground, and the hour lines around a room's stone. */
export function buildGround(): THREE.Mesh {
  const disc = new THREE.Mesh(new THREE.CircleGeometry(200, 96).rotateX(-Math.PI / 2), M.ground); disc.position.y = -1.12; disc.receiveShadow = true; return disc
}
/** The hour lines the tower casts its shadow on. They run under the whole building. */
export function sundial(): THREE.Mesh {
  const lines: THREE.BufferGeometry[] = [], N = 96
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI * .5 + Math.PI * i / N, hour = i % 8 === 0, half = i % 4 === 0, w = hour ? .12 : .07
    // the further out, the more of them there have to be, or the far rooms would stand on bare ground
    for (const [r0, r1] of hour ? [[5, 150]] : half ? [[21.5, 23], [30, 150]] : i % 2 === 0 ? [[21.5, 23], [58, 61], [90, 150]] : [[59.5, 61], [118, 121]]) lines.push(new THREE.PlaneGeometry(w, r1 - r0).rotateX(-Math.PI / 2).translate(0, 0, (r0 + r1) / 2).rotateY(a))
  }
  for (const r of [23, 30, 61, 90, 121]) lines.push(new THREE.RingGeometry(r, r + .1, 256, 1, Math.PI, Math.PI).rotateX(-Math.PI / 2))
  const m = new THREE.Mesh(mergeGeometries(lines), world(new THREE.MeshStandardMaterial({ color: '#a4590c', roughness: 1 }))); m.receiveShadow = true; return m
}

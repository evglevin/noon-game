// The block-universe simulation. No rendering, no randomness.
//
// Everything that ever happens in a mission lives on one strip of clock ticks [0..N].
// The player's life is a list of frames in *personal* order (tau); each frame sits on
// some clock tick t. Walking through a turnstile flips the sign with which t advances.
// The state of the world at tick t is a pure function of all frames and events, so it
// can be shown from either direction, scrubbed, replayed, or un-lived.

import { cycle } from './gait'

export const HZ = 60
export const SPEED = 3.4
export const R = 0.27
export const RIDE = 26
export const BLAST = 2.6     // how far from the wall it is safe to stand
export const BELT = 3.1      // a little slower than a person can run, so running against a belt just about keeps you in place

export type Dir = 1 | -1
export interface Frame {
  t: number; dir: Dir; x: number; z: number; h: number
  step: number      // walk cycles so far; drives the legs
  carry: number     // the case in the right hand: item index or -1
  ride: number      // 0, or position 1..2*RIDE+1 inside a turnstile
  req: number       // door this body needs open at this tick, or -1
  exp: number       // how close to being noticed, 0..EXPOSE
  tau: number
  slip?: number     // how far belts have carried this body so far, which its legs had no part in
}
export interface Seg { dir: Dir; from: number; frames: Frame[] }   // from = tick of first frame
export interface SentryDef {
  path?: [number, number][]; speed?: number; pause?: number; loop?: boolean
  at?: [number, number]; sweep?: [number, number]; period?: number  // degrees; 0 = +z, 90 = +x
  range?: number; half?: number
}
export interface LevelDef {
  id: number; name: string; T: number; map: string[]
  brief: string[]; hint: string[]; tips?: { at: string; text: string }[]
  due?: Record<string, [number, number]>      // when a door stands open before anybody has held its plates: whoever leaves here has to see to that
  from?: number     // when you come in, in seconds, if not at the start of the strip (going forward) or at its end (inverted). You leave the way that leads back to it, before you get there
  at: [number, number]; way?: [number, number][]      // its place in the ring, see levels.ts
  startDir?: Dir; exitDir?: Dir | 0
  itemDir?: Dir     // which way through time a case lying in the room moves
  sched?: Record<string, [number, number][]>
  schedName?: Record<string, string>
  blast?: number
  sentries?: SentryDef[]
  goal?: { carry?: string; placeAtStart?: string }
  startCarry?: string
  stranger?: { door: string; from: [number, number]; to: [number, number]; away: [number, number] }
  again?: boolean; home?: [number, number]      // the first mission once more, with your first self in it, and where the case lay then
  late?: string     // what to say here instead of the usual words when time runs out
  solution: Cmd[]
}
export type Cmd =
  | ['go', number, number] | ['turn', string] | ['until', number] | ['wait', number]
  | ['act'] | ['face', number, number] | ['hold', number, number, number]      // stay at a place until a moment, whatever moves underneath

export interface Door { id: string; tiles: [number, number][]; plates: [number, number][]; cx: number; cz: number }
export interface Gate { id: string; c: number; r: number; horiz: boolean }
export interface Item { id: string; x: number; z: number }
export interface Rest { item: number; x: number; z: number; dir: Dir; a: number; b: number | null; tau: number; tauEnd: number }
export interface Cross { b: number; dir: Dir; tau0: number; tau1: number; lo: number; hi: number; end: number; done: boolean }
export interface Debt { door: number; t0: number; t1: number; dir: Dir; need: number; paid: number; lo: number; hi: number }      // `dir` = of whoever walks through; lo..hi is the part that has to be held
export type FailCode = 'contact' | 'seen' | 'end' | 'far' | 'blast' | 'crush' | 'bridge' | 'fall' | 'door' | 'plate'
export interface SentryState { x: number; z: number; h: number; step: number }      // `step`: strides walked, or for a robot metres rolled

export const EXPOSE = 20

export class Sim {
  L: LevelDef; N: number; noon: number; gate: number; W: number; H: number; map: string[]
  doors: Door[] = []; gates: Gate[] = []; items: Item[] = []; bridges: [number, number][][] = []
  exits: [number, number][] = []; pedestal: [number, number] | null = null; blastTiles: [number, number][] = []
  sentryTab: SentryState[][] = []
  start: [number, number] = [0, 0]

  frames: Frame[] = []
  byTick: Frame[][]
  segs: Seg[] = []
  ghosts: Seg[] = []
  rests: Rest[] = []
  crosses: Cross[] = []
  rides: { tau: number; gate: number; sx: number; sz: number; side: number; t: number }[] = []
  strange: SentryState[] = []
  private unheld = 0; private slip = 0; private drift = 0

  t: number; dir: Dir; x: number; z: number; h = 0; vx = 0; vz = 0; steps = 0
  carry = -1; ride = 0; exp = 0
  status: 'play' | 'fail' | 'win' = 'play'
  fail: FailCode | null = null
  note = ''            // one-shot message for the HUD
  debts: Debt[] = []
  missed: Debt | null = null      // the one that ended the mission

  constructor(L: LevelDef, ghost?: Frame[]) {
    this.L = L
    this.map = L.map; this.H = L.map.length; this.W = Math.max(...L.map.map(r => r.length))
    this.N = this.noon = L.T * HZ; this.gate = (L.from ?? (L.exitDir === -1 ? 0 : L.T)) * HZ      // the building blows up at the end of the strip, and a way out that is only open to the inverted opens at `gate`
    this.byTick = Array.from({ length: this.N + 1 }, () => [])
    this.parse()
    this.sentryTab = (L.sentries ?? []).map(s => sentryTable(s, this.N))
    this.dir = L.startDir ?? 1
    this.t = this.dir === 1 && this.gate === this.N ? 0 : this.gate
    this.x = this.start[0]; this.z = this.start[1]
    const d = this.wayIn(); this.h = Math.atan2(d[0], d[1])
    if (L.startCarry) this.carry = this.items.findIndex(i => i.id === L.startCarry)
    this.items.forEach((it, i) => {
      const dir = L.itemDir ?? 1
      if (i !== this.carry && it.x >= 0) this.rests.push({ item: i, x: it.x, z: it.z, dir, a: dir === -1 ? this.N : 0, b: null, tau: -1, tauEnd: Infinity })
    })
    if (ghost?.length) {
      const fr = ghost.map((f, i) => ({ ...f, tau: -1e6 + i }))
      this.ghosts.push({ dir: 1, from: fr[0].t, frames: fr })
      for (const f of fr) this.byTick[f.t]?.push(f)
      // the case your first self finds lies there already, and lies wherever they put it down after that. It is the one in your own hand, only earlier
      fr.forEach((f, i) => {
        if (f.carry >= 0 || (i && fr[i - 1].carry < 0)) return
        const p = fr.slice(i).find(q => q.carry >= 0), [x, z] = i ? [f.x, f.z] : L.home ?? [f.x, f.z]
        this.rests.push({ item: 0, x, z, dir: 1, a: i ? f.t : 0, b: p?.t ?? null, tau: i ? f.tau : -1e6, tauEnd: p?.tau ?? Infinity })
      })
    }
    if (L.stranger) this.strange[0] = { x: L.stranger.from[0], z: L.stranger.from[1], h: 0, step: 0 }
    this.push()
    this.debts = this.calcDebts()
  }

  private parse() {
    const cells: Record<string, [number, number][]> = {}
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const ch = this.ch(c, r); (cells[ch] ??= []).push([c, r])
    }
    this.start = mid(cells.S[0])
    this.exits = cells.E ?? []
    this.pedestal = cells.P ? mid(cells.P[0]) : null
    this.blastTiles = cells.X ?? []
    for (const id of 'ABC') if (cells[id]) {
      const ts = cells[id]
      this.doors.push({ id, tiles: ts, plates: (cells[id.toLowerCase()] ?? []).map(mid), cx: avg(ts.map(t => t[0])) + .5, cz: avg(ts.map(t => t[1])) + .5 })
    }
    for (const id of '123') for (const [c, r] of cells[id] ?? [])
      this.gates.push({ id, c, r, horiz: walk(this.ch(c - 1, r)) && walk(this.ch(c + 1, r)) })
    if (cells.i) this.items.push({ id: 'i', x: cells.i[0][0] + .5, z: cells.i[0][1] + .5 })
    if (this.L.startCarry && !this.items.some(i => i.id === this.L.startCarry))
      this.items.push({ id: this.L.startCarry, x: -1, z: -1 })
    const seen = new Set<string>()
    for (const [c, r] of cells['~'] ?? []) {
      if (seen.has(c + ',' + r)) continue
      const comp: [number, number][] = [], q: [number, number][] = [[c, r]]
      seen.add(c + ',' + r)
      while (q.length) {
        const [a, b] = q.pop()!; comp.push([a, b])
        for (const [dx, dz] of N4) { const k = (a + dx) + ',' + (b + dz); if (this.ch(a + dx, b + dz) === '~' && !seen.has(k)) { seen.add(k); q.push([a + dx, b + dz]) } }
      }
      this.bridges.push(comp)
    }
  }

  /** The direction you walk in through the door nearest to the start. */
  wayIn(): [number, number] {
    let best: [number, number] = [1, 0], bd = 99
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) if (this.ch(c, r) === 'Y') { const d = Math.hypot(c + .5 - this.start[0], r + .5 - this.start[1]); if (d < bd) { bd = d; best = c === 0 ? [1, 0] : c === this.W - 1 ? [-1, 0] : r === 0 ? [0, 1] : [0, -1] } }
    return best
  }
  ch(c: number, r: number) { return this.map[r]?.[c] ?? ' ' }
  tick(sec: number) { return Math.round(sec * HZ) }

  // ---- world state as a function of tick ------------------------------------------------

  schedOpen(id: string, t: number) { return (this.L.sched?.[id] ?? []).some(([a, b]) => t >= a * HZ && t < b * HZ) }
  blastTick() { return (this.L.blast ?? 1e9) * HZ }
  /** Which way a belt runs here as the clock goes forward: 1 to the right, -1 to the left. A plate among belts lies on one. */
  beltAt(c: number, r: number): number {
    const ch = this.ch(c, r), of = (q: string) => q === '>' ? 1 : q === '<' ? -1 : 0
    return of(ch) || (ch >= 'a' && ch <= 'c' ? of(this.ch(c - 1, r)) || of(this.ch(c + 1, r)) : 0)
  }
  bridgeAt(c: number, r: number) { return this.bridges.findIndex(b => b.some(q => q[0] === c && q[1] === r)) }
  bridgeUp(b: number, t: number) {
    return this.crosses.every(k => k.b !== b || !k.done || (k.dir === 1 ? t <= k.end : t >= k.end))
  }
  restHere(r: Rest, t: number) { return r.dir === 1 ? t >= r.a && (r.b === null || t < r.b) : t <= r.a && (r.b === null || t > r.b) }

  /** Is there weight on this plate? `tau` = counting only what had been lived by then. */
  plateDown(p: [number, number], t: number, tau = Infinity) {
    for (const f of this.byTick[t] ?? []) if (f.tau < tau && !f.ride && near(f.x, f.z, p, .62)) return true
    for (const r of this.rests) if (r.tau < tau && near(r.x, r.z, p, .62) && this.restHere(r, t)) return true
    const s = this.strange[Math.min(t, this.strange.length - 1)]; if (s && near(s.x, s.z, p, .62)) return true
    return false
  }
  held(d: number, t: number, tau = Infinity) { const D = this.doors[d]; return D.plates.length > 0 && D.plates.every(p => this.plateDown(p, t, tau)) }
  /** The seconds in which this door is open whatever anybody has done so far. */
  dueAt(d: number): [number, number] | null { const w = this.L.due?.[this.doors[d].id]; return w ? [w[0] * HZ, w[1] * HZ] : null }
  isDue(d: number, t: number) { const w = this.dueAt(d); return !!w && t >= w[0] && t <= w[1] }
  doorOpen(d: number, t: number) { return this.isDue(d, t) || this.held(d, t) || (this.byTick[t] ?? []).some(f => f.req === d) }
  padDown(d: number, p: [number, number], t: number) { return this.isDue(d, t) || this.plateDown(p, t) }

  solid(c: number, r: number, t: number): boolean {
    const ch = this.ch(c, r)
    if (ch === '#' || ch === '=' || ch === 'Y' || ch === 'Z' || ch === ' ' || ch === 'O' || ch === 'P') return true
    if (ch >= 'A' && ch <= 'C') { const d = this.doorIdx(ch); return !this.doorOpen(d, t) }
    if (ch === 'K' || ch === 'J' || (ch === 'E' && this.L.sched?.E)) return !this.schedOpen(ch, t)      // most ways out never shut
    if (ch === 'X') return t < this.blastTick()
    if (ch === '~') return !this.bridgeUp(this.bridgeAt(c, r), t)
    return false
  }
  opaque(c: number, r: number, t: number) {
    const ch = this.ch(c, r)
    if (ch === '=' || ch === ' ' || ch === '~' || ch === 'P') return false
    if (ch >= '1' && ch <= '3') return true
    return this.solid(c, r, t)
  }
  doorIdx(ch: string) { return this.doors.findIndex(d => d.id === ch) }

  sees(o: { x: number; z: number; h: number }, x: number, z: number, t: number, range: number, half: number) {
    const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz)
    if (d > range) return false
    if (d > .01 && Math.abs(wrap(Math.atan2(dx, dz) - o.h)) > half) return false
    const n = Math.ceil(d / .12)
    for (let i = 1; i < n; i++) if (this.opaque(Math.floor(o.x + dx * i / n), Math.floor(o.z + dz * i / n), t)) return false
    return true
  }

  // ---- causal credit --------------------------------------------------------------------

  /** Doors that were open before anybody held them. The first and last few ticks are forgiven, nobody steps on a plate to the tick. */
  calcDebts(): Debt[] {
    const out: Debt[] = [], add = (door: number, t0: number, t1: number, dir: Dir) => {
      const g = t1 - t0 > 24 ? 8 : 0, d: Debt = { door, t0, t1, dir, need: 0, paid: 0, lo: t0 + g, hi: t1 - g }
      for (let t = d.lo; t <= d.hi; t++) { d.need++; if (this.held(door, t)) d.paid++ }
      out.push(d)
    }
    for (const g of this.ghosts) for (let i = 0, j; i < g.frames.length; i = j) { const r = g.frames[i].req; for (j = i + 1; j < g.frames.length && g.frames[j].req === r;) j++; if (r >= 0) add(r, g.frames[i].t, g.frames[j - 1].t, g.dir) }
    this.doors.forEach((_, i) => { const w = this.dueAt(i); if (w) add(i, w[0], w[1], -(this.L.exitDir || 1) as Dir) })
    return out
  }
  /** The seconds during which a debt needs its plates held, rounded outwards. */
  owedSpan(d: Debt): { lo: number; hi: number; text: string; one: boolean } {
    const a = clock(Math.floor(d.lo / HZ) * HZ, this.noon), b = clock(Math.ceil(d.hi / HZ) * HZ, this.noon)
    return { lo: d.lo, hi: d.hi, one: a === b, text: a === b ? a : `${a} to ${b}` }
  }
  /** Has anybody been there yet while the door stood open by itself? Before that there is nothing to explain. */
  seenOpen(d: Debt) { return this.segs.some(g => { const a = g.from, b = g.frames[g.frames.length - 1].t; return Math.max(a, b) >= d.t0 && Math.min(a, b) <= d.t1 }) }
  get owed() { return this.debts.filter(d => d.paid < d.need) }

  // ---- goals ----------------------------------------------------------------------------

  itemAt(id: string) { return this.items.findIndex(i => i.id === id) }
  goalState(): { ok: boolean; text: string; no: string }[] {      // `no` is said at the way out
    const g = this.L.goal, out: { ok: boolean; text: string; no: string }[] = []
    // the case never stays behind, unless leaving it is what you came for. It is only worth a line in the list when it is not in your hand
    const all = !g?.placeAtStart, i = this.itemAt(g?.carry ?? this.L.startCarry ?? '')
    if (all && i >= 0 && (g?.carry || this.carry !== i)) out.push({ ok: this.carry === i, text: 'Carry the case', no: 'You cannot leave without the case.' })
    if (g?.placeAtStart) {
      const i = this.itemAt(g.placeAtStart)
      out.push({ ok: this.rests.some(r => r.item === i && near(r.x, r.z, this.pedestal!, .7) && this.restHere(r, 0)), text: `Case on the plinth at ${clock(0, this.noon)}`, no: `The lock only opens if the case was on the plinth at ${clock(0, this.noon)}.` })
    }
    return out
  }

  // ---- living ---------------------------------------------------------------------------

  private push(flip = false) {
    const f: Frame = { t: this.t, dir: this.dir, x: this.x, z: this.z, h: this.h, step: this.steps, carry: this.carry, ride: this.ride, req: -1, exp: this.exp, tau: this.frames.length, slip: this.slip }
    this.frames.push(f); this.byTick[this.t].push(f)
    if (flip || !this.segs.length) this.segs.push({ dir: this.dir, from: this.t, frames: [f] })
    else this.segs[this.segs.length - 1].frames.push(f)
    return f
  }

  step(mx: number, mz: number, act = false) {
    if (this.status !== 'play') return
    if (this.ride === RIDE) {               // the instant of inversion: same tick, other direction
      this.dir = -this.dir as Dir; this.ride++
      this.rides[this.rides.length - 1].t = this.t
      this.push(true)
      return
    }
    const t1 = this.t + this.dir
    if (this.dir === this.L.exitDir && this.t === this.gate && (this.segs.length > 1 || this.frames[0].t !== this.gate)) return this.die('end')
    if (t1 < 0 || t1 > this.N) return this.die('far')
    if (act) this.act()

    const px = this.x, pz = this.z
    if (this.ride) this.stepRide()
    else {
      const m = Math.hypot(mx, mz)
      if (m > 1) { mx /= m; mz /= m }
      this.vx += (mx * SPEED - this.vx) * .28; this.vz += (mz * SPEED - this.vz) * .28
      if (Math.hypot(this.vx, this.vz) < .05) this.vx = this.vz = 0
      this.drift += (this.beltAt(Math.floor(this.x), Math.floor(this.z)) * BELT * this.dir - this.drift) * .28; if (Math.abs(this.drift) < .02) this.drift = 0
      this.x += (this.vx + this.drift) / HZ; this.z += this.vz / HZ
      this.collide(px, pz, t1)
      if (this.status !== 'play') return
      const by = this.drift / HZ, carried = clamp(this.x - px - this.vx / HZ, Math.min(0, by), Math.max(0, by)); this.slip += carried      // a wall may stop the belt's share
      const dx = this.x - px - carried, dz = this.z - pz, v = Math.hypot(mx, mz)
      if (v > .1) this.h += wrap(Math.atan2(mx, mz) - this.h) * .3
      this.pace(Math.hypot(dx, dz))
      const g = this.gates.findIndex(g => g.c === Math.floor(this.x) && g.r === Math.floor(this.z))
      if (g >= 0) {
        const G = this.gates[g]
        const side = G.horiz ? Math.sign(px - G.c - .5) || 1 : Math.sign(pz - G.r - .5) || 1
        this.rides.push({ tau: this.frames.length, gate: g, sx: this.x, sz: this.z, side, t: -1 })
        this.ride = 1; this.vx = this.vz = 0
      }
    }
    this.t = t1
    const f = this.push()
    this.after(f)
  }

  private pace(d: number) { this.steps += d / cycle(d * HZ) }

  private stepRide() {
    const r = this.rides[this.rides.length - 1], G = this.gates[r.gate], cx = G.c + .5, cz = G.r + .5
    this.ride++
    const ox = this.x, oz = this.z
    if (this.ride <= RIDE) {
      const k = (this.ride - 1) / (RIDE - 1)
      this.x = r.sx + (cx - r.sx) * k; this.z = r.sz + (cz - r.sz) * k
    } else {
      const k = (this.ride - RIDE - 1) / RIDE * 1.0
      if (G.horiz) this.x = cx - r.side * k; else this.z = cz - r.side * k
    }
    const want = G.horiz ? Math.atan2(-r.side, 0) : Math.atan2(0, -r.side)
    this.h += wrap(want - this.h) * .25
    this.pace(Math.hypot(this.x - ox, this.z - oz))
    if (this.ride >= 2 * RIDE + 1) this.ride = 0
  }

  private overlaps(c: number, r: number, x: number, z: number, rad = R - .02) {
    const nx = clamp(x, c, c + 1), nz = clamp(z, r, r + 1)
    return Math.hypot(x - nx, z - nz) < rad
  }

  private collide(px: number, pz: number, t: number) {
    for (let it = 0; it < 3; it++) {
      const c0 = Math.floor(this.x), r0 = Math.floor(this.z)
      for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (!this.solid(c, r, t)) continue
        const ch = this.ch(c, r)
        if (this.overlaps(c, r, px, pz)) {
          if (ch >= 'A' && ch <= 'C') continue                       // a door that closes on somebody is dealt with in after()
          if (ch === '~') { if (Math.floor(px) === c && Math.floor(pz) === r) return this.die('fall'); continue }      // whoever has stepped off is safe, even with a heel over the edge
          if (ch === 'K' || ch === 'J' || ch === 'E') { this.die('crush'); return }
          if (ch === 'X') { this.die('blast'); return }
        }
        const nx = clamp(this.x, c, c + 1), nz = clamp(this.z, r, r + 1)
        const dx = this.x - nx, dz = this.z - nz, d = Math.hypot(dx, dz)
        if (d >= R) continue
        if (d > 1e-6) { this.x = nx + dx / d * R; this.z = nz + dz / d * R }
        else { this.x = px; this.z = pz }
      }
    }
  }

  nearDoor(): number {
    let best = -1, bd = 1.45
    this.doors.forEach((D, i) => { for (const [c, r] of D.tiles) { const d = Math.hypot(this.x - c - .5, this.z - r - .5); if (d < bd) { bd = d; best = i } } })
    return best
  }
  nearRest(): Rest | null {
    let best: Rest | null = null, bd = .95
    for (const r of this.rests) if (this.restHere(r, this.t)) { const d = Math.hypot(r.x - this.x, r.z - this.z); if (d < bd) { bd = d; best = r } }
    return best
  }

  /** What the action button would do right now. */
  prompt(): { label: string; ok: boolean; quiet?: boolean } | null {      // `quiet` = possible, but not worth pointing out
    if (this.status !== 'play' || this.ride) return null
    const d = this.nearDoor(), shut = d >= 0 && !this.doorOpen(d, this.t)
    if (this.carry >= 0 && (!shut || this.L.stranger)) {
      const ch = this.ch(Math.floor(this.x), Math.floor(this.z))
      if (this.byPlinth()) return { label: 'Put the case on the plinth', ok: true }
      if (this.beltAt(Math.floor(this.x), Math.floor(this.z))) return { label: 'The belt would carry the case away', ok: false, quiet: true }
      return 'abc'.includes(ch) ? { label: 'Put the case on the plate', ok: true } : { label: 'Put down the case', ok: true, quiet: true }
    }
    const r = this.carry < 0 && this.nearRest()
    if (r) {
      if (r.dir !== this.dir) return { label: 'You can only pick up a case moving through time in your direction.', ok: false }
      if (r.b !== null) return { label: `Your earlier self takes this case at ${clock(r.b, this.noon)}`, ok: false }
      return { label: 'Pick up the case', ok: true }
    }
    if (shut) {
      const D = this.doors[d], w = this.dueAt(d), ahead = w && (this.dir === 1 ? this.t < w[0] : this.t > w[1])
      if (ahead) return { label: `Closed until ${clock(this.dir === 1 ? w[0] : w[1], this.noon)}`, ok: false }
      return { label: `Closed. Hold ${plates(D)}`, ok: false }
    }
    return null
  }

  private byPlinth() { return !!this.pedestal && near(this.x, this.z, this.pedestal, 1.15) }

  private act() {
    const p = this.prompt()
    if (!p) return
    if (!p.ok) { this.note = p.label; return }
    const tau = this.frames.length
    if (this.carry >= 0) {
      const c = Math.floor(this.x), r = Math.floor(this.z), ch = this.ch(c, r)
      const spot = this.byPlinth() ? this.pedestal! : 'abc'.includes(ch) ? mid([c, r]) : [this.x, this.z]
      this.rests.push({ item: this.carry, x: spot[0], z: spot[1], dir: this.dir, a: this.t, b: null, tau, tauEnd: Infinity }); this.carry = -1
      return
    }
    const r = this.nearRest()
    if (r) { r.b = this.t; r.tauEnd = tau; this.carry = r.item }
  }

  private after(f: Frame) {
    const t = this.t
    let on = -1
    this.doors.forEach((D, i) => { if (D.tiles.some(([c, r]) => this.overlaps(c, r, this.x, this.z))) on = i })
    f.req = on
    // a door closes on whoever stands in it once nobody holds the plate
    this.unheld = !f.ride && on >= 0 && !this.held(on, t) && !this.isDue(on, t) && !(this.byTick[t] ?? []).some(o => o.tau < 0 && o.req === on) ? this.unheld + 1 : 0
    if (this.unheld > 8) return this.die('door')

    // glass bridges break behind whoever crosses, in the direction they are living
    const b = this.bridgeAt(Math.floor(this.x), Math.floor(this.z))
    const open = this.crosses.find(c => !c.done)
    if (open && open.b === b) { open.lo = Math.min(open.lo, t); open.hi = Math.max(open.hi, t); open.end = t }
    else if (open) {
      open.done = true; open.tau1 = f.tau
      for (const c of this.crosses) if (c !== open && c.b === open.b && (open.dir === 1 ? c.hi > open.end : c.lo < open.end)) return this.die('bridge')
    }
    if (b >= 0 && !(open && open.b === b)) this.crosses.push({ b, dir: this.dir, tau0: f.tau, tau1: Infinity, lo: t, hi: t, end: t, done: false })

    if (this.L.stranger) this.moveStranger()

    if (!f.ride) for (const o of this.byTick[t]) if (o !== f && !o.ride && f.tau - o.tau > 4 && Math.hypot(o.x - f.x, o.z - f.z) < R * 2) return this.die('contact')
    if (this.blastTiles.length && Math.abs(t - this.blastTick()) < 12 && this.blastTiles.some(([c, r]) => Math.hypot(c + .5 - this.x, r + .5 - this.z) < BLAST)) return this.die('blast')

    // being noticed
    let who: FailCode | null = null
    if (!f.ride) {
      this.sentryTab.forEach((tab, i) => { const s = this.L.sentries![i]; if (this.sees(tab[t], this.x, this.z, t, s.range ?? 6, s.half ?? .45)) who = 'seen' })
    }
    this.exp = f.exp = who ? this.exp + 1 : Math.max(0, this.exp - .5)
    if (who && this.exp >= EXPOSE) return this.die(who)

    this.debts = this.calcDebts()
    // on the last way through, the plate is either held for all of those seconds or it never was
    if (this.L.due && this.dir === this.L.exitDir) for (const d of this.debts) if (t >= d.lo && t <= d.hi && !this.held(d.door, t)) { this.missed = d; return this.die('plate') }
    if (!f.ride && this.exits.some(([c, r]) => c === Math.floor(this.x) && r === Math.floor(this.z))) {
      const why = this.blocked()
      if (!why) this.status = 'win'; else this.note = why
    }
  }

  blocked(): string {
    const e = this.L.exitDir ?? 0
    if (e && e !== this.dir) return 'You cannot leave while going this way through time.'
    const g = this.goalState().find(g => !g.ok); if (g) return g.no
    const o = this.owed[0]
    if (o) {
      const D = this.doors[o.door], q = this.owedSpan(o), p = plates(D)
      return q.one ? `Door ${D.id} was open at ${q.text}. Hold ${p} at that moment.` : `Door ${D.id} was open from ${q.text}. Hold ${p} for that entire time.`
    }
    return ''
  }

  private moveStranger() {
    const s = this.L.stranger!, p = this.strange[this.t - 1] ?? this.strange[0], D = this.doors[this.doorIdx(s.door)]
    const d = Math.hypot(this.x - D.cx, this.z - D.cz), past = this.x > D.cx + 2.2
    const goal = d < 6.5 && !past ? s.to : past ? s.away : [p.x, p.z]
    const dx = goal[0] - p.x, dz = goal[1] - p.z, l = Math.hypot(dx, dz), v = 2.7 / HZ
    // inverted: his steps count down as our clock runs up
    this.strange[this.t] = l < v ? { x: goal[0], z: goal[1], h: p.h, step: p.step } : { x: p.x + dx / l * v, z: p.z + dz / l * v, h: Math.atan2(-dx, -dz), step: p.step - v / cycle(v * HZ) }
  }

  private die(c: FailCode) { this.status = 'fail'; this.fail = c }

  /** What you did once you were out, for looking back at it: along `path`, and there you stay. The clock of the mission itself does not move. */
  walkOff(path: [number, number][]) {
    let { x, z, h, steps } = this, i = 0
    for (let t = this.t + this.dir; t >= 0 && t <= this.N; t += this.dir) {
      const p = path[i], dx = p ? p[0] - x : 0, dz = p ? p[1] - z : 0, l = Math.hypot(dx, dz), v = SPEED / HZ
      if (p) { const k = Math.min(1, v / l); x += dx * k; z += dz * k; h += wrap(Math.atan2(dx, dz) - h) * .2; steps += l * k / cycle(SPEED); if (l <= v) i++ }
      const f: Frame = { t, dir: this.dir, x, z, h, step: steps, carry: this.carry, ride: 0, req: -1, exp: 0, tau: this.frames.length, slip: this.slip }
      this.frames.push(f); this.byTick[t].push(f); this.segs[this.segs.length - 1].frames.push(f)
    }
  }

  /** Un-live n frames of personal time. */
  undo(n: number) {
    n = Math.min(n, this.frames.length - 1)
    for (let i = 0; i < n; i++) {
      const f = this.frames.pop()!, a = this.byTick[f.t]
      a.splice(a.indexOf(f), 1)
      const s = this.segs[this.segs.length - 1]; s.frames.pop()
      if (!s.frames.length) this.segs.pop()
    }
    const L = this.frames.length, f = this.frames[L - 1]
    this.t = f.t; this.dir = f.dir; this.x = f.x; this.z = f.z; this.h = f.h; this.steps = f.step
    this.carry = f.carry; this.ride = f.ride; this.exp = f.exp; this.vx = this.vz = 0; this.slip = f.slip ?? 0; this.drift = this.beltAt(Math.floor(f.x), Math.floor(f.z)) * BELT * this.dir
    this.rests = this.rests.filter(r => r.tau < L)
    for (const r of this.rests) if (r.tauEnd >= L && r.tauEnd !== Infinity) { r.b = null; r.tauEnd = Infinity }
    this.rides = this.rides.filter(r => r.tau < L)
    this.crosses = this.crosses.filter(c => c.tau0 < L)
    for (const c of this.crosses) if (c.tau1 >= L) { c.done = false; c.tau1 = Infinity; c.end = this.t; if (c.dir === 1) c.hi = this.t; else c.lo = this.t }
    this.unheld = 0
    this.status = 'play'; this.fail = null; this.note = ''
    this.debts = this.calcDebts()
  }
}

function sentryTable(s: SentryDef, N: number): SentryState[] {
  const out: SentryState[] = []
  if (s.at) {
    const [a, b] = s.sweep!, P = (s.period ?? 8) * HZ
    for (let t = 0; t <= N; t++) { const k = .5 - .5 * Math.cos(t / P * Math.PI * 2); out.push({ x: s.at[0], z: s.at[1], h: (a + (b - a) * k) * Math.PI / 180, step: 0 }) }
    return out
  }
  const p = s.path!, v = (s.speed ?? 1.3) / HZ, pause = Math.round((s.pause ?? .8) * HZ)
  let i = 0, step = 1, steps = 0, x = p[0][0], z = p[0][1], h = Math.atan2(p[1][0] - x, p[1][1] - z)
  while (out.length <= N) {
    let n = i + step
    if (n >= p.length || n < 0) {
      if (!s.loop) { while (out.length <= N) out.push({ x, z, h, step: steps }); break }
      step = -step; n = i + step
    }
    const want = Math.atan2(p[n][0] - x, p[n][1] - z), h0 = h, turn = Math.abs(wrap(want - h)) > .1 ? pause : 0
    for (let k = 1; k <= turn; k++) out.push({ x, z, h: h0 + wrap(want - h0) * smooth(k / turn), step: steps })
    h = h0 + wrap(want - h0)      // never jumps a full turn, or the wheels would
    const len = Math.hypot(p[n][0] - x, p[n][1] - z), m = Math.max(1, Math.round(len / v)), sx = x, sz = z
    for (let k = 1; k <= m; k++) { x = sx + (p[n][0] - sx) * k / m; z = sz + (p[n][1] - sz) * k / m; steps += len / m; out.push({ x, z, h, step: steps }) }
    i = n
  }
  return out.slice(0, N + 1)
}

/** "plate A", "both plates A" */
export const plates = (D: Door) => (D.plates.length > 1 ? 'both plates ' : 'plate ') + D.id
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const mid = (c: [number, number] | number[]): [number, number] => [c[0] + .5, c[1] + .5]
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
const walk = (ch: string) => !'#= OY'.includes(ch)
export const near = (x: number, z: number, p: number[], d: number) => Math.hypot(x - p[0], z - p[1]) < d
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const smooth = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k) }
export const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI }

/** Wall-clock time of a tick, given the tick of noon. */
export function clock(t: number, noonTick: number, tenths = false) {
  let s = (t - noonTick) / HZ
  s = tenths ? Math.floor(s * 10 + 1e-6) / 10 : Math.round(s)
  const noon = 12 * 3600 + s, h = Math.floor(noon / 3600), m = Math.floor(noon / 60) % 60, r = noon - h * 3600 - m * 60
  return `${h}:${String(m).padStart(2, '0')}:${tenths ? r.toFixed(1).padStart(4, '0') : String(r).padStart(2, '0')}`
}

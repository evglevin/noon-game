// Every mission's score is rendered once as a single buffer exactly as long as the mission's
// time, and grows towards noon. Inverted, the same recording is played backwards from the
// same instant, so the music is always literally where the clock is. Wherever the clock stands
// still (the menu, a card on the screen), a calm loop made of the same chords plays instead.
import { HZ, type Dir } from './sim'

const SR = 32000
type Rev = { f: AudioBuffer; r: AudioBuffer }
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

export class Sound {
  ctx: AudioContext | null = null
  master!: GainNode; music!: GainNode; fx!: GainNode
  sfx: Record<string, Rev> = {}
  scores = new Map<number, Promise<Rev>>()
  score: Rev | null = null; scoreId = -1
  src: AudioBufferSourceNode | null = null; srcGain: GainNode | null = null
  calm: Promise<AudioBuffer> | null = null; bed: GainNode | null = null; bedOn = false
  at = 0; from = 0; dir: Dir = 1; rate = 1
  muted = false

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    try { this.ctx = new AudioContext() } catch { return }
    const c = this.ctx
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .8
    const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination)
    this.music = c.createGain(); this.music.gain.value = .55; this.music.connect(this.master)
    this.fx = c.createGain(); this.fx.gain.value = .8; this.fx.connect(this.master)
    this.makeSfx()
    this.calm = composeCalm(); void this.calm.then(b => {
      const s = c.createBufferSource(); s.buffer = b; s.loop = true
      this.bed = c.createGain(); this.bed.gain.value = 0; s.connect(this.bed).connect(this.music); s.start(); this.bedOn = false
    })
  }
  /** The calm loop never stops, it is only faded in and out, so it cannot stutter. */
  rest(on: boolean) {
    if (!this.bed || on === this.bedOn) return
    this.bedOn = on; const n = this.ctx!.currentTime, g = this.bed.gain
    g.cancelScheduledValues(n); g.setTargetAtTime(on ? .5 : 0, n, on ? .6 : .2)
  }
  private low: GainNode | null = null; private lowAt = 0
  /** A building coming down, 0 = not at all. It sounds the same in both directions. */
  rumble(v: number) {
    if (!this.ctx || Math.abs(v - this.lowAt) < .02 && (v || !this.lowAt)) return
    const c = this.ctx
    if (!this.low) {
      const n = 4 * SR, b = c.createBuffer(1, n, SR), d = b.getChannelData(0); let a = 0, q = 0
      for (let i = 0; i < n * 2; i++) { a += (Math.random() * 2 - 1 - a) * .02; q += (a - q) * .05; d[i % n] = i < n ? q : q * Math.min(1, (i - n) / 8000) + d[i % n] * Math.max(0, 1 - (i - n) / 8000) }      // laid over its own beginning, so it loops
      let peak = .001; for (const x of d) peak = Math.max(peak, Math.abs(x)); for (let i = 0; i < n; i++) d[i] *= .9 / peak
      const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.low = c.createGain(); this.low.gain.value = 0; s.connect(this.low).connect(this.fx); s.start()
    }
    this.lowAt = v; this.low.gain.cancelScheduledValues(c.currentTime); this.low.gain.setTargetAtTime(v * .55, c.currentTime, v ? .15 : .25)
  }
  /** No music from a tab nobody is looking at. */
  hide(h: boolean) { if (this.ctx) void (h ? this.ctx.suspend() : this.ctx.resume()) }
  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .8, this.ctx.currentTime, .03) }

  private buf(len: number, fn: (t: number, i: number) => number): Rev {
    const n = Math.floor(len * SR), b = this.ctx!.createBuffer(1, n, SR), d = b.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = fn(i / SR, i)
    return { f: b, r: reverse(this.ctx!, b) }
  }
  private makeSfx() {
    const nz = () => Math.random() * 2 - 1, T = Math.PI * 2
    let lp = 0
    const low = (k: number) => (lp += (nz() - lp) * k)
    this.sfx = {
      step: this.buf(.09, t => low(.22) * Math.exp(-t * 55) * 1.1 + Math.sin(T * 95 * t) * Math.exp(-t * 60) * .35),
      door: this.buf(.55, t => (low(.05) * 1.6 + Math.sin(T * 58 * t) * .4) * Math.min(1, t * 14) * Math.exp(-t * 4) + (t > .4 ? Math.sin(T * 72 * (t - .4)) * Math.exp(-(t - .4) * 28) : 0)),
      plate: this.buf(.2, t => Math.sin(T * (220 - 300 * t) * t) * Math.exp(-t * 26) * .7 + low(.4) * Math.exp(-t * 90) * .5),
      pick: this.buf(.25, t => (Math.sin(T * 520 * t) + .5 * Math.sin(T * 1320 * t)) * Math.exp(-t * 20) * .35 + low(.5) * Math.exp(-t * 60) * .3),
      drop: this.buf(.3, t => Math.sin(T * (130 - 120 * t) * t) * Math.exp(-t * 18) * .9 + low(.3) * Math.exp(-t * 50) * .6),
      credit: this.buf(1.1, t => { const e = Math.min(1, t * 1.3) ** 2 * (t > .95 ? (1.1 - t) / .15 : 1); return (Math.sin(T * 311 * t) + Math.sin(T * 466 * t) * .7 + Math.sin(T * 622 * t) * .4) * e * .3 }),
      paid: this.buf(1.6, t => (Math.sin(T * 311 * t) + Math.sin(T * 466 * t) * .7 + Math.sin(T * 932 * t) * .3) * Math.exp(-t * 3.4) * .4),
      turn: this.buf(1.5, t => { const e = Math.exp(-(((t - .62) / .3) ** 2)); return (Math.sin(T * (46 + 38 * e) * t) + low(.09) * 1.8) * e * .5 }),
      blast: this.buf(2.6, t => (low(.12) * 2.6 * Math.exp(-t * 2.6) + Math.sin(T * (64 - 14 * t) * t) * Math.exp(-t * 2.2)) * .5),
      glass: this.buf(.9, t => { let s = 0; for (let k = 0; k < 7; k++) s += Math.sin(T * (1900 + k * 611.7) * t) * Math.exp(-Math.max(0, t - k * .05) * 22) * (t > k * .05 ? 1 : 0); return s * .13 + low(.9) * Math.exp(-t * 30) * .3 }),
      eye: this.buf(.12, t => Math.sin(T * 880 * t) * Math.sin(Math.PI * t / .12) * .25),
      paradox: this.buf(2.2, t => (Math.sin(T * 55 * t) + Math.sin(T * 58.3 * t) + Math.sin(T * 82 * t + Math.sin(T * 7 * t) * 3) * .6 + low(.3) * .5) * Math.exp(-t * 1.6) * .34),
      win: this.buf(3.4, t => { let s = 0;[196, 293.7, 392, 493.9, 587.3].forEach((f, i) => { const q = t - i * .09; if (q > 0) s += Math.sin(T * f * q) * Math.exp(-q * 1.5) }); return s * .17 }),
      tick: this.buf(.07, t => (Math.sin(T * 1500 * t) + low(.8) * .6) * Math.exp(-t * 95) * .5),
      noon: this.buf(4.5, t => { let s = 0;[[.5, .5, .5], [1, 1, .8], [1.19, .55, 1.2], [1.5, .4, 1.5], [2, .6, 1.8], [2.52, .3, 2.6], [3.01, .2, 3.4]].forEach(([f, a, d]) => s += Math.sin(T * 196 * f * t) * a * Math.exp(-t * d)); return s * Math.min(1, t * 400) * .22 }),      // a bell
      alarm: this.buf(.62, t => { const f = 415 + 70 * Math.sin(Math.PI * t / .62), w = T * f * t; return (Math.sin(w) + .45 * Math.sin(3 * w) + .2 * Math.sin(5 * w)) * Math.sin(Math.PI * t / .62) ** .6 * .3 }),
      ui: this.buf(.05, t => Math.sin(T * 700 * t) * Math.exp(-t * 90) * .3),
    }
  }
  play(name: string, dir: Dir = 1, vol = 1, rate = 1) {
    if (!this.ctx || this.muted) return
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), b = this.sfx[name]
    s.buffer = dir === 1 ? b.f : b.r; s.playbackRate.value = rate; g.gain.value = vol
    s.connect(g).connect(this.fx); s.start()
  }

  // ---- score -------------------------------------------------------------------------------
  prepare(id: number, T: number, noon: number) {
    if (!this.ctx || this.scoreId === id) return
    this.stop(); this.scoreId = id; this.score = null
    let p = this.scores.get(id)
    if (!p) this.scores.set(id, p = compose(id, T, noon).then(b => ({ f: b, r: reverse(this.ctx!, b) })))
    void p.then(s => { if (this.scoreId === id) this.score = s })
  }
  /** Keep the recording locked to clock tick t. */
  sync(t: number, dir: Dir, rate: number) {
    if (!this.ctx || !this.score) return
    const now = this.ctx.currentTime, sec = t / HZ
    const est = this.at + (now - this.from) * this.rate * this.dir
    if (this.src && this.dir === dir && this.rate === rate && Math.abs(est - sec) < .14) return
    this.stop(.05)
    const b = dir === 1 ? this.score.f : this.score.r, off = dir === 1 ? sec : b.duration - sec
    if (off < 0 || off >= b.duration) return
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain()
    s.buffer = b; s.playbackRate.value = rate
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(rate > 2 ? .5 : 1, now + .06)
    s.connect(g).connect(this.music); s.start(now, off)
    this.src = s; this.srcGain = g; this.at = sec; this.from = now; this.dir = dir; this.rate = rate
  }
  stop(fade = .25) {
    if (!this.src || !this.ctx) return
    const n = this.ctx.currentTime
    this.srcGain!.gain.cancelScheduledValues(n); this.srcGain!.gain.setTargetAtTime(0, n, fade / 3); this.src.stop(n + fade * 1.6)
    this.src = null
  }
}

function reverse(c: BaseAudioContext, b: AudioBuffer) {
  const r = c.createBuffer(b.numberOfChannels, b.length, b.sampleRate)
  for (let k = 0; k < b.numberOfChannels; k++) r.getChannelData(k).set(Float32Array.from(b.getChannelData(k)).reverse())
  return r
}

const CHORDS = [[50, 57, 62, 65], [46, 58, 62, 65], [53, 57, 60, 65], [48, 55, 60, 64], [43, 55, 58, 62], [45, 57, 61, 64]]
/** An offline desk with a simple hall. `tone` plays one note into it. */
function studio(len: number) {
  const c = new OfflineAudioContext(2, len * SR, SR), out = c.createGain(); out.gain.value = .5
  const ir = c.createBuffer(2, SR * 2.2, SR)
  for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3 }
  const hall = c.createConvolver(); hall.buffer = ir; const wet = c.createGain(); wet.gain.value = .35
  out.connect(c.destination); out.connect(hall).connect(wet).connect(c.destination)
  const tone = (type: OscillatorType, f: number, t: number, a: number, h: number, r: number, v: number, cut = 0, pan = 0) => {
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = type; o.frequency.value = f; p.pan.value = pan
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + a + h); g.gain.exponentialRampToValueAtTime(.0001, t + a + h + r)
    if (cut) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.setValueAtTime(cut * .4, t); q.frequency.linearRampToValueAtTime(cut, t + a); q.Q.value = 1.5; o.connect(q).connect(g) } else o.connect(g)
    g.connect(p).connect(out); o.start(t); o.stop(Math.min(len, t + a + h + r + .02))
  }
  return { c, tone }
}
function level(b: AudioBuffer) {
  let peak = .001
  for (let k = 0; k < 2; k++) for (const v of b.getChannelData(k)) peak = Math.max(peak, Math.abs(v))
  for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] *= .85 / peak }
  return b
}

async function compose(id: number, T: number, noon: number): Promise<AudioBuffer> {
  const { c, tone } = studio(T)
  const bar = 2, tr = [0, 0, 2, -2, 0, 3, -3, 0, -5, 2, 0, 0][id - 1] ?? 0
  const near = (t: number) => 1 - Math.abs(t - noon) / Math.max(noon, T - noon)      // 1 at noon, less the further from it
  const chord = (t: number) => CHORDS[(Math.floor(Math.abs(t - noon) / (bar * 2)) + id) % CHORDS.length].map(n => n + tr)
  for (let t = 0; t < T; t += bar * 2) for (const [i, n] of chord(t + .1).entries()) for (const d of [-.06, .07])
    tone('sawtooth', midi(n + d), t, 1.2, 1.8, 1.2, .035, 420 + 900 * near(t), i % 2 ? .4 : -.4)
  for (let t = 0; t < T - .3; t += .5) {
    const ch = chord(t + .1), k = near(t)
    tone('sine', midi(ch[0] - 12), t, .01, .05, .3, .3 * (.45 + .55 * k))
    if (t % 1 === 0) tone('triangle', 2100 + (t % 2 ? 300 : 0), t, .001, .002, .045, .1)     // the clock itself
  }
  // a plucked figure that reads the same in both directions
  const fig = [0, 2, 1, 3, 3, 1, 2, 0]
  for (let t = 0, i = 0; t < T - .3; t += .25, i++) {
    const k = near(t); if (k < .22 && i % 2) continue
    const ch = chord(t + .05), m = fig[Math.floor(Math.abs(t - noon) * 4) % 8]
    tone('triangle', midi(ch[m] + 12 + (k > .7 && m === 3 ? 12 : 0)), t, .004, .01, .32, .055 + .05 * k, 0, m / 3 - .5)
  }
  for (const n of [26, 38, 45, 50]) tone('sawtooth', midi(n + tr), Math.max(0, noon - 2.4), noon ? 2.4 : .02, .1, 2.4, .11, 900)        // noon
  return level(await c.startRendering())
}

/** For the menu and the cards: the same six chords, slowly, with room to think. What still rings at the end is laid over the beginning, so it loops without a seam. */
async function composeCalm(): Promise<AudioBuffer> {
  const bar = 8, len = CHORDS.length * bar, tail = 8, { c, tone } = studio(len + tail), fig = [0, 2, 1, 3, 3, 1, 2, 0]
  CHORDS.forEach((ch, k) => {
    const t = k * bar
    for (const [i, n] of ch.entries()) for (const d of [-.05, .06]) tone('sawtooth', midi(n + d), t, 2.2, 5.2, 5, .05, 620 + 160 * (k % 3), i % 2 ? .45 : -.45)
    for (const [at, v] of [[0, .15], [4, .11]]) tone('sine', midi(ch[0] - 12), t + at, .25, 1.6, 4, v)
    fig.forEach((m, i) => { if ((i + k) % 4 !== 3) tone('triangle', midi(ch[m] + 12), t + i, .006, .02, 1.5, i % 4 ? .05 : .07, 0, m / 3 - .5) })
    tone('sine', midi(ch[3] + 24), t + 5.5, .01, .02, 2.4, .022, 0, k % 2 ? .6 : -.6)
    for (let i = 0; i < bar; i += 2) tone('triangle', i % 4 ? 2400 : 2100, t + i, .001, .002, .045, .022)      // a clock in another room
  })
  const all = await c.startRendering(), n = len * SR, b = c.createBuffer(2, n, SR)
  for (let k = 0; k < 2; k++) { const s = all.getChannelData(k), d = b.getChannelData(k); d.set(s.subarray(0, n)); for (let i = n; i < s.length; i++) d[i - n] += s[i] }
  return level(b)
}

// How a body moves. Every joint angle is a function of what the body is doing at one moment of its own life
// (how far it has come, how fast, turning, lifting), never of the previous drawing, so walks run backwards,
// scrub and un-happen without extra work. Units are those of the agent model: hip .5, thigh .24, shin .19, ankle .07.
const TAU = Math.PI * 2
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const frac = (x: number) => x - Math.floor(x)

/** Ground covered by one left and one right step at this speed. The sim adds up dist / cycle to get `step`. */
export const cycle = (v: number) => clamp(.33 + .47 * v, .42, 1.92)
/** 0 walking, 1 running (both feet leave the ground). */
const running = (v: number) => ease((v - 1.5) / 1.5)
const HIP = .5, THIGH = .24, SHIN = .19, ANKLE = .07, BALL = .095      // ball of the foot, ahead of the ankle
export const TURN = Math.PI / 4        // a body turning on the spot takes one pair of steps per this angle

export interface Motion {
  step: number      // cycles walked so far; the left foot lands on whole numbers
  v: number         // speed
  pace?: number     // speed over a longer moment, which decides between walking and running
  acc: number       // change of speed
  turn: number      // turning rate, rad/s
  h: number         // heading: paces the feet when turning on the spot
  sec: number       // own time, for breathing
  dip: number       // 0..1, bending down to lift or put down something
  hold: 'case' | 'weight' | null
  grip: number      // 0..1, how far the arms have taken up the load
}
export interface Leg { x: number; hip: number; knee: number; foot: number; yaw: number; roll: number }
export interface Joints {
  hipX: number; hipY: number; hipZ: number
  body: [number, number, number]; head: [number, number, number]
  legL: Leg; legR: Leg
  armL: [number, number, number]; armR: [number, number, number]; foreL: number; foreR: number
  swing: number     // what hangs from the right hand
}

/** Path of one ankle through a cycle, relative to the point on the ground under the hips. `u` = 0 when the foot lands. */
function foot(u: number, r: number, C: number): { z: number; y: number; pitch: number } {
  const D = mix(.6, .255, r), travel = C * D, front = travel * mix(.44, .38, r)
  const strike = mix(-.3, .06, r), toeOff = mix(.88, .95, r)
  const plant = (z: number, p: number) => p >= 0      // roll over the ball, or over the heel
    ? { z: z + BALL - BALL * Math.cos(p) + ANKLE * Math.sin(p), y: ANKLE * Math.cos(p) + BALL * Math.sin(p), pitch: p }
    : { z: z - .05 + .05 * Math.cos(p) + ANKLE * Math.sin(p), y: ANKLE * Math.cos(p) - .05 * Math.sin(p), pitch: p }
  if (u < D) {
    const k = u / D
    return plant(front - C * u, strike * (1 - ease(k / .22)) + toeOff * ease((k - .5) / .5) ** 1.3)
  }
  const w = (u - D) / (1 - D), a = plant(front - travel, toeOff), b = plant(front, strike)
  const m = -C * (1 - D) * mix(.35, .3, r), w2 = w * w, w3 = w2 * w
  const z = a.z * (2 * w3 - 3 * w2 + 1) + m * (w3 - 2 * w2 + w) + b.z * (3 * w2 - 2 * w3) + m * (w3 - w2)
  const y = mix(a.y, b.y, ease(w)) + mix(.035, .16, r) * Math.sin(Math.PI * w ** mix(.9, .72, r))
  const pitch = mix(toeOff, strike, ease(w / mix(.75, .92, r))) + mix(.1, .55, r) * Math.sin(Math.PI * Math.min(1, w / .6)) - mix(.16, .1, r) * Math.sin(Math.PI * ease((w - .5) / .5))
  return { z, y, pitch }
}

/** Two bones from the hip to the ankle. */
function solve(z: number, y: number, pitch: number): { hip: number; knee: number; foot: number } {
  // a knee slows down as it straightens and never locks
  const far = Math.hypot(z, y), max = THIGH + SHIN - .003, soft = max * .965, d = Math.max(.14, far < soft ? far : soft + (max - soft) * (1 - Math.exp((soft - far) / (max - soft)))), line = Math.atan2(z, -y)
  const bend = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1)), knee = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1))
  const hip = -(line + bend)
  return { hip, knee, foot: clamp(pitch - hip - knee, -.95, .9) }
}

export function motion(m: Motion): Joints {
  const pace = m.pace ?? m.v, go = ease(m.v / 1.1), r = running(pace), C = cycle(pace), ph = m.step * TAU
  const D = mix(.6, .255, r), idle = 1 - go, spin = idle * ease((Math.abs(m.turn) - .1) / 2) * (1 - ease((Math.abs(m.turn) - 4) / 4))      // a quick turn is one pivot, not a shuffle
  // hips: a runner is lowest in mid-stance and highest in the air; a walker the other way round
  const beat = Math.cos(2 * (ph - Math.PI * D)), breath = Math.sin(m.sec * TAU / 3.6), sway = Math.sin(m.sec * TAU / 7.3)
  const lean = go * mix(.05, .17, r) + clamp(m.acc * .013, -.24, .2), bank = clamp(m.turn * m.v * .011, -.24, .24)
  const load = m.hold === 'weight' ? m.grip : 0, bag = m.hold === 'case' ? m.grip : 0
  const hipY = HIP - .004 - go * mix(.022, .044, r) + go * beat * mix(.021, -.022, r) - .16 * m.dip * (1 - .6 * go * r) - .012 * load - .016 * Math.abs(bank) / .24 - Math.max(0, -m.acc) * .0012
  const over = go * Math.cos(ph - Math.PI * D)      // +1 when all the weight is on the left foot, -1 on the right
  const hipX = bank * .2 + mix(.016, .008, r) * over + idle * .012 * sway
  const hipZ = -.05 * m.dip
  const leg = (side: 1 | -1): Leg => {
    const u = frac(m.step + (side === 1 ? 0 : .5)), g = foot(u, r, C)
    let z = mix(side * .022, g.z, go), y = mix(ANKLE, Math.min(g.y, hipY - .17), go), pitch = g.pitch * go, yaw = side * .13 * idle
    if (spin > 0) {                                   // turning on the spot: the feet hold the ground, then catch up
      const q = frac(m.h / TURN + (side === 1 ? 0 : .5)), A = TURN * .5
      yaw += spin * (q < .6 ? A * (.5 - q / .6) : A * (ease((q - .6) / .4) - .5)); if (q > .6) { const l = Math.sin(Math.PI * (q - .6) / .4); y += .045 * l * spin; pitch += .25 * l * spin }
    }
    const x = side * mix(.004, -.03 * r, go) - hipX   // runners' feet land closer to one line
    const s = solve(z - hipZ, y - hipY, pitch)
    return { x, ...s, yaw, roll: Math.atan2(x, hipY - y) }
  }
  // left leg forward = +1; the shoulders and arms answer it
  const s = Math.cos(ph + .25), late = Math.cos(ph - .25), twist = go * mix(.1, .24, r) * s * (1 - .6 * load - .25 * bag)
  const arm = (side: 1 | -1): { a: [number, number, number]; f: number } => {
    const k = side * s, kl = side * late, A = go * mix(.42, .8, r)
    return {
      a: [mix(.05 + .02 * breath, mix(.02, .22, r), go) + A * k + .1 * lean - .5 * m.dip, -side * go * r * .38, side * mix(.1 + .012 * breath, mix(.09, .17, r), go)],
      f: mix(-.24 - .02 * breath, mix(-.32, -1.42, r), go) + go * mix(.16, .24, r) * kl - .25 * m.dip,
    }
  }
  const L = arm(1), R = arm(-1)
  let armL = L.a, armR = R.a, foreL = L.f, foreR = R.f
  const to = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
  if (bag) { armR = to(armR, [.03 - go * mix(.1, .12, r) * s - .75 * m.dip, 0, -.13 - .05 * go * r], bag); foreR = mix(foreR, -.1 - .1 * go * r - .1 * m.dip, bag) }
  if (load) { const j = go * mix(.02, .05, r) * beat; armL = to(armL, [-.72 + j - .25 * m.dip, .1, .1], load); armR = to(armR, [-.72 + j - .25 * m.dip, -.1, -.1], load); foreL = mix(foreL, -.82 - j, load); foreR = mix(foreR, -.82 - j, load) }
  const pitch = lean * (1 - .9 * load) - .07 * load + go * r * .035 * Math.cos(2 * ph - 1.2) + .01 * breath * idle + .85 * m.dip
  const tilt = -bank * .8 - mix(.03, .045, r) * over - .055 * bag - idle * .018 * sway
  return {
    hipX, hipY, hipZ,
    body: [pitch, twist + idle * .03 * sway, tilt],
    head: [-pitch * .72 + .02 * breath * idle, -twist * .85 + idle * .16 * Math.sin(m.sec * .83 + 1.3 * Math.sin(m.sec * .37)), -tilt * .7],
    legL: leg(1), legR: leg(-1), armL, armR, foreL, foreR,
    swing: -(pitch + armR[0] + foreR) + go * mix(.08, .16, r) * Math.sin(ph) - clamp(m.acc * .02, -.35, .35),
  }
}
/** Bending down: quick to the ground, slower back up. `n` = own ticks since the hand closed or opened. */
export const dip = (n: number) => n < 0 || n > 26 ? 0 : n < 8 ? ease(n / 8) : 1 - ease((n - 8) / 18)
/** How far a thing has come on its way between floor and hand. */
export const reach = (n: number) => ease((n - 2) / 8)

// Muybridge plates: one motion per row, one moment per column, in the game's own lighting and rig.
//   motion.html?rows=run,walk,...&az=<camera degrees>&who=agent|sentry
import * as THREE from 'three'
import { loadModels, loadProps, Agent, type Pose } from '/src/world.ts'
import { cycle, dip } from '/src/gait.ts'
import { M } from '/src/materials.ts'
const q = new URLSearchParams(location.search), W = innerWidth, H = innerHeight, who = q.get('who') ?? 'agent', K = who === 'sentry' ? 1.1 : 1
await loadModels(); if (q.get('glb')) await loadProps(q.get('glb')!)
const N = +(q.get('n') ?? 10), T = Math.PI
const rows: Record<string, (k: number) => Partial<Pose>> = {
  run: k => ({ step: k, v: 3.4 * K }), walk: k => ({ step: k, v: 1.25 * K }), jog: k => ({ step: k, v: 2.2 * K }),
  case: k => ({ step: k, v: 3.4, hold: 'case' }), weight: k => ({ step: k, v: 3.4, hold: 'weight' }), casewalk: k => ({ step: k, v: 1.3, hold: 'case' }),
  start: k => ({ step: k * .7, v: 3.4 * Math.min(1, k * 1.6), acc: k < .6 ? 18 : 0 }), stop: k => ({ step: k * .5, v: 3.4 * Math.max(0, 1 - k * 1.4), acc: k < .7 ? -18 : 0 }),
  turn: k => ({ h: T / 2 + k * T / 4, turn: 1.6 }), bank: k => ({ step: k, v: 3.4, turn: 8 }), lift: k => ({ dip: dip(k * 26), sec: 1 }), idle: k => ({ sec: k * 7 }),
}
const list = (q.get('rows') ?? 'run,walk,case,weight').split(','), az = +(q.get('az') ?? 0) * T / 180
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true })
r.setPixelRatio(2); r.setSize(W, H); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.autoClear = false
r.setScissorTest(true)
const slip: Record<string, number> = {}
list.forEach((name, j) => {
  const s = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff0cf', 3.55); s.background = new THREE.Color('#fff0d2')
  sun.position.set(-4, 16, 12); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = .01; sun.shadow.bias = -.0003
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 }); s.add(sun, new THREE.HemisphereLight('#cdbcff', '#ffb648', 1.25))
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-T / 2), M.floor); floor.receiveShadow = true; s.add(floor)
  for (let i = 0; i < N; i++) { const a = new Agent(who); a.pose({ x: (i - (N - 1) / 2) * 1.25, z: 0, h: T / 2 - az, dir: 1, sec: 1, ...rows[name](i / N) }); if (name === 'turn') a.o.rotation.y -= az; s.add(a.o) }
  const h = H / list.length, cam = new THREE.PerspectiveCamera(8, W / h, .1, 200); cam.position.set(0, 6, 30); cam.lookAt(0, .62, 0)
  const need = 1.25 * N / 2 / Math.tan(4 * T / 180) / (W / h); cam.position.set(0, need * .18 + .6, need); cam.lookAt(0, .6, 0)
  r.setViewport(0, H - (j + 1) * h, W, h); r.setScissor(0, H - (j + 1) * h, W, h); r.clear(); r.render(s, cam)
  // does the planted foot hold the ground? worst drift of the lowest sole point while it is down
  const g = rows[name](0); if (!g.v || g.acc) return
  const a = new Agent(who), C = cycle(g.v / K) * K, v = new THREE.Vector3(); let worst = 0, low = 9; const from: (number | null)[] = [null, null]
  for (let i = 0; i <= 400; i++) {
    const st = i / 400; a.pose({ x: 0, z: st * C, h: 0, dir: 1, sec: 1, ...rows[name](st) }); a.o.updateMatrixWorld(true)
    ;[-.05, .095].forEach((lz, e) => {
      v.set(0, -.07, lz).multiplyScalar(K).applyMatrix4(a.p.footL.matrixWorld); low = Math.min(low, v.y)
      if (v.y < .003) { from[e] ??= v.z; worst = Math.max(worst, Math.abs(v.z - from[e]!)) } else from[e] = null
    })
  }
  slip[name] = +worst.toFixed(3); slip[name + ':lowest'] = +low.toFixed(3)
})
console.info('SLIP ' + JSON.stringify(slip)); (window as any).ready = true

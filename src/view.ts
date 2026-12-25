import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { N8AOPass } from 'n8ao'
import { pol } from './materials'
import { Stage, Agent, buildGround, model, dress, sink } from './world'
import { restingPlace } from './ring'
import { Building } from './building'
import { smooth, type Sim } from './sim'

const Lens = {
  uniforms: { tDiffuse: { value: null }, uBreak: { value: 0 }, uTime: { value: 0 }, uDim: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uBreak, uTime, uDim; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  void main(){
    vec2 uv = vUv, c = uv - .5;
    float band = step(.86, h(vec2(floor(uv.y * 26.), floor(uTime * 14.)))) * uBreak;
    uv.x += band * (h(vec2(floor(uTime * 20.), floor(uv.y * 26.))) - .5) * .09;
    float a = dot(c, c) * .004 + uBreak * .010;
    vec3 col = vec3(texture2D(tDiffuse, uv + c * a).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * a).b);
    col = pow(clamp(col, 0., 1.), vec3(1./2.2));
    col *= 1. - dot(c, c) * .42;
    col = mix(col, vec3(dot(col, vec3(.3,.6,.1))) * .75, uBreak * .8);
    col = mix(col, col * .5, uDim);
    col += (h(uv + fract(uTime)) - .5) * .018;
    gl_FragColor = vec4(col, 1.);
  }`,
}

export class View {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(24, 1, 1, 400)
  comp: EffectComposer; ao: InstanceType<typeof N8AOPass>; lens: ShaderPass
  sun = new THREE.DirectionalLight('#fff0cf', 3.55); sky = new THREE.HemisphereLight('#cdbcff', '#ffb648', 1.25)
  ground: THREE.Mesh; building = new Building(); stage: Stage | null = null
  left: Stage | null = null; private walker = new Agent(); calm = false
  focus = new THREE.Vector3(); yaw = 0; shake = 0; zoom = 1; dist = 40; w = 1; h = 1
  side = 0; lift = 0; calls = 0; private wave = 0
  private flying = false; private vel = new THREE.Vector2(); private over = -1; private sec = 0

  constructor(canvas: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.toneMapping = THREE.NoToneMapping
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace     // the lens pass encodes
    this.scene.background = null; this.r.info.autoReset = false
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -.0003; this.sun.shadow.normalBias = .03; this.sun.shadow.radius = 1.6
    this.ground = buildGround(); this.scene.add(this.sun, this.sun.target, this.sky, this.ground, this.building.root, this.walker.o); this.walker.o.visible = false
    this.comp = new EffectComposer(this.r)
    this.ao = new N8AOPass(this.scene, this.cam, 1, 1)
    Object.assign(this.ao.configuration, { aoRadius: 1.4, distanceFalloff: .6, intensity: 2.4, gammaCorrection: false, halfRes: true, autoDetectTransparency: false, transparencyAware: false })
    this.ao.configuration.color = new THREE.Color('#3a1140')
    this.ao.beautyRenderTarget.samples = 4
    this.lens = new ShaderPass(Lens); this.comp.addPass(this.ao); this.comp.addPass(this.lens)
    this.resize(); addEventListener('resize', () => this.resize())
  }
  resize() {
    this.w = innerWidth; this.h = innerHeight
    const pr = Math.min(devicePixelRatio, this.w * this.h > 2.2e6 ? 1.25 : 1.75)
    this.r.setPixelRatio(pr); this.r.setSize(this.w, this.h, false); this.comp.setPixelRatio(pr); this.comp.setSize(this.w, this.h)
    this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix()
  }
  /** Show a room. The camera flies there over the building, unless it is there already. */
  load(sim: Sim) {
    const old = this.stage, moved = old && !this.calm && String(old.sim.L.at) !== String(sim.L.at)
    this.walker.o.visible = false
    if (!moved) { old?.dispose(); this.end(); this.stand(sim); if (!old || this.calm) this.focus.copy(this.stage!.center); return }
    this.shift(sim); this.flying = true
  }
  /** Go on to the next room, keeping the one behind in sight. Returns how far the picture has moved. */
  leave(sim: Sim): [number, number] { this.flying = false; this.vel.set(0, 0); const d = this.shift(sim); this.stage!.hideMe = true; if (this.spare) this.spare.visible = false; return d }
  arrive() { this.end(); this.walker.o.visible = false; this.stage!.hideMe = false; if (this.spare) this.spare.visible = true; for (const o of this.stage!.entry) o.position.y = 0 }
  /** Every room is played around the same point, so going to another one moves everything that is already there. */
  private shift(sim: Sim): [number, number] {
    const a = this.stage!.sim.L.at, b = sim.L.at, dx = a[0] - b[0], dz = a[1] - b[1]
    this.left?.dispose(); this.left = this.stage; this.left!.root.position.set(dx, 0, dz)
    this.stand(sim, this.left!.sim.L.id); this.focus.x += dx; this.focus.z += dz
    if (pol.uR.value < 90) { pol.uC.value.x += dx; pol.uC.value.z += dz }
    return [dx, dz]
  }
  /** The room behind is out of sight, or no longer needed. */
  private end() { this.flying = false; this.vel.set(0, 0); this.left?.dispose(); this.left = null; if (this.stage) this.building.anchor(this.stage.sim.L.id) }
  /** What you carried out stays in the corridor, by the door you go in at, unless the next mission starts with it in your hands. */
  private spare: THREE.Object3D | null = null; private from: THREE.Object3D | null = null; private fall = 0
  private leaveBy(kind: 'case' | 'weight', dir: 1 | -1, way: [number, number][], at: [number, number]) {
    const [x, z] = restingPlace(way), it = this.spare = model(kind, dir); dress(it, dir)
    it.position.set(x - at[0], 0, z - at[1]); it.rotation.y = .3; this.scene.add(it)
  }
  putDown(kind: 'case' | 'weight', dir: 1 | -1, way: [number, number][]) {
    if (!this.spare) this.leaveBy(kind, dir, way, this.stage!.sim.L.at)
    this.from = new THREE.Object3D(); this.walker.grip(kind, this.from); this.fall = 0; this.spare!.visible = true
  }
  private stand(sim: Sim, also = 0) {
    this.stage = new Stage(sim); this.scene.add(this.stage.root); this.building.anchor(sim.L.id, also)
    this.spare?.removeFromParent(); this.spare = this.from = null
  }
  /** Set the world's polarity at once, or sweep it outwards from (x, z). */
  polarity(inv: boolean, x?: number, z?: number) {
    const v = inv ? 1 : 0
    if (pol.uNew.value === v && this.wave === 0) return
    pol.uOld.value = pol.uNew.value; pol.uNew.value = v
    if (x === undefined) { pol.uOld.value = v; pol.uR.value = 999; this.wave = 0 } else { pol.uC.value.set(x, 0, z!); pol.uR.value = 0; this.wave = .0001 }
  }
  get inv() { return pol.uNew.value > .5 }

  frame(tf: number, noon: number, dir: number, live: boolean, dt: number, real: number, opt: { px?: number; pz?: number; wide?: boolean; menu?: boolean; trails?: boolean; brk?: number; dim?: number; card?: number; walk?: { k: number; x: number; z: number; h: number; step: number; v: number; dir: number; tf: number; item: 'case' | 'weight' | null; pack: boolean } }) {
    if (this.wave) { this.wave += dt; pol.uR.value = 1.5 * this.wave * 9 + (this.wave * 5.2) ** 2; if (pol.uR.value > 90) { this.wave = 0; pol.uOld.value = pol.uNew.value; pol.uR.value = 999 } }
    this.side += ((opt.card && this.w > 600 ? Math.min(opt.card, this.w * .4) * .5 : 0) - this.side) * (1 - Math.exp(-dt * 4))
    this.lift += ((opt.card && this.w <= 600 ? this.h * .13 : 0) - this.lift) * (1 - Math.exp(-dt * 4))      // on a tall phone the card is below, so the room moves up
    const st = this.stage!, w = opt.walk
    // in the menu the sun stands still at noon, so that nothing but the camera moves; in a corridor it goes on with the clock
    const now = opt.menu ? 0 : w ? (w.tf - this.left!.sim.noon) / 60 : (tf - noon) / 60, sec = this.sec += (now - this.sec) * (this.over < 0 || Math.abs(now - this.sec) < .5 ? 1 : 1 - Math.exp(-dt * 4))      // it swings over when another moment is shown
    st.draw(tf, dir, live, real, opt.trails ?? true)
    if (this.from && this.spare) {
      const to = this.spare.userData.to ??= { p: this.spare.position.clone(), q: this.spare.quaternion.clone() }, k = Math.min(1, this.fall += dt / .28)
      this.spare.position.lerpVectors(this.from.position, to.p, k); this.spare.position.y = this.from.position.y * (1 - k * k); this.spare.quaternion.slerpQuaternions(this.from.quaternion, to.q, k); if (k === 1) this.from = null
    }
    const there = w ? smooth((w.k - .62) / .38) : 1      // how far the picture has settled on the next room
    if (w) {
      this.left!.draw(w.tf, dir, false, real, false)
      this.walker.pose({ x: w.x, z: w.z, h: w.h, step: w.step, v: w.v, dir: w.dir, me: true, sec: real, hold: w.item, item: w.item, pack: w.pack })
      for (const o of st.entry) sink(o, smooth((3.4 - Math.hypot(o.position.x - w.x, o.position.z - w.z)) / 1.6))
    }
    const wide = opt.wide || opt.menu, ease = 1 - Math.exp(-dt * 3.2)
    const mix = wide ? 0 : .06
    const m = st.center, tx = w ? w.x + (m.x - w.x) * there : m.x + ((opt.px ?? m.x) - m.x) * mix, tz = w ? w.z + (m.z - w.z) * there : m.z + ((opt.pz ?? m.z) - m.z) * mix
    let far = 0
    if (this.flying) {      // a spring, so that choosing another room on the way there only bends the flight
      const W = 3.6, e = Math.exp(-W * dt), dx = this.focus.x - tx, dz = this.focus.z - tz, ax = (this.vel.x + W * dx) * dt, az = (this.vel.y + W * dz) * dt
      this.focus.x = tx + (dx + ax) * e; this.focus.z = tz + (dz + az) * e; this.vel.set((this.vel.x - W * ax) * e, (this.vel.y - W * az) * e)
      far = Math.hypot(this.focus.x - tx, this.focus.z - tz); if (far < .05 && this.vel.length() < .1) this.end()
    } else { this.focus.x += (tx - this.focus.x) * ease; this.focus.z += (tz - this.focus.z) * ease }
    // between the menu's view and the one in play
    const menu = opt.menu ? 1 : 0; this.over = this.over < 0 || this.calm ? menu : this.over + (menu - this.over) * ease; if (Math.abs(menu - this.over) < .001) this.over = menu
    this.yaw += ((opt.menu ? .32 + Math.sin(real * .07) * .1 : wide ? Math.sin(real * .16) * .16 : this.inv ? .085 : -.085) - this.yaw) * ease * .7
    const o = this.over, blend = (a: number, b: number) => a + (b - a) * o, pitch = blend(.98, .7), tan = Math.tan(this.cam.fov * Math.PI / 360)
    const bar = 104, top = 96, free = this.h - bar - top     // room left between the clock and the strip
    const half = tan * free / this.h
    const need = opt.menu ? Math.max(30, st.size.x * 1.0 / (tan * this.cam.aspect)) * (this.w > 900 ? 1 : .8)
      : Math.max((st.size.x * .5 + 2.7) / (tan * this.cam.aspect * (1 - 2 * this.side / this.w)), (st.size.y * .5 * Math.sin(pitch) + 1.5) / half) * (wide ? 1.1 : 1)
    this.dist += ((w ? 27 + (need - 27) * there : need + Math.min(24, far * .3)) - this.dist) * ease
    const d = this.dist, f = this.focus, sh = this.shake * .25; this.shake *= Math.exp(-dt * 5)
    this.cam.position.set(f.x + Math.sin(this.yaw) * Math.cos(pitch) * d + (Math.random() - .5) * sh, Math.sin(pitch) * d + (Math.random() - .5) * sh, f.z + Math.cos(this.yaw) * Math.cos(pitch) * d)
    this.cam.lookAt(f.x, 0, f.z)
    // slide the picture sideways on the menu to make room for the dial
    const big = this.w > 900; this.cam.setViewOffset(this.w, this.h, blend(-this.side, big ? this.w * .23 : 0), blend((bar - top) / 2 + this.lift, big ? 0 : this.h * .1), this.w, this.h)
    this.ground.position.x = f.x; this.ground.position.z = f.z; this.light(sec)
    const u = this.lens.uniforms; u.uTime.value = real % 100; u.uBreak.value += ((opt.brk ?? 0) - u.uBreak.value) * Math.min(1, dt * 9); u.uDim.value += ((opt.dim ?? 0) - u.uDim.value) * Math.min(1, dt * 6)
    this.r.info.reset(); this.comp.render(dt); this.calls = this.r.info.render.calls
  }
  private reach = [0, 0]; private dirs = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  /** The sun, highest at noon. Its shadows cover exactly what the camera sees, so none ever appear late at the edge of the picture. */
  private light(sec: number) {
    const az = -sec * .03, el = .86 + .22 * Math.cos(Math.min(1, Math.abs(sec) / 40) * Math.PI / 2), [x, y, z] = this.dirs, v = new THREE.Vector3(), eye = this.cam.position
    z.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); x.set(0, 1, 0).cross(z).normalize(); y.crossVectors(z, x)
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    this.cam.updateMatrixWorld()
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const h of [-1.12, 2.5]) {      // from the ground to the tops of the trees
      v.set(a, b, .5).unproject(this.cam).sub(eye); const t = v.y < 0 ? (h - eye.y) / v.y : 1e9
      v.multiplyScalar(Math.min(t, 260 / v.length())).add(eye); this.dirs.forEach((d, i) => { const k = v.dot(d); lo[i] = Math.min(lo[i], k); hi[i] = Math.max(hi[i], k) })
    }
    const s = this.sun.shadow, c = s.camera, mid = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2)
    for (const i of [0, 1]) {      // in whole steps of size and of place, or the edges of the shadows would crawl
      const need = (hi[i] - lo[i]) / 2 + 1.5; if (need > this.reach[i] || need < this.reach[i] - 8) this.reach[i] = Math.ceil(need / 4) * 4
      const texel = 2 * this.reach[i] / s.mapSize.x; mid[i] = Math.round(mid[i] / texel) * texel
    }
    const deep = (hi[2] - lo[2]) / 2 + 14; c.right = this.reach[0]; c.left = -c.right; c.top = this.reach[1]; c.bottom = -c.top; c.near = 1; c.far = 2 * deep + 1; c.updateProjectionMatrix()
    this.sun.target.position.set(0, 0, 0).addScaledVector(x, mid[0]).addScaledVector(y, mid[1]).addScaledVector(z, mid[2]); this.sun.position.copy(this.sun.target.position).addScaledVector(z, deep + 1)
  }
  snap() { this.focus.copy(this.stage!.center); this.dist = 0; this.yaw = 0; this.dist = 46 }
  project(x: number, y: number, z: number) { const v = new THREE.Vector3(x, y, z).project(this.cam); return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h } }
  pick(px: number, py: number) {
    const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(px / this.w * 2 - 1, -(py / this.h) * 2 + 1), this.cam)
    const p = new THREE.Vector3(); return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? { x: p.x, z: p.z } : null
  }
}

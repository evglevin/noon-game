// Every prop in the game's lighting and materials, at the sizes the game uses.
//   props.html?glb=/props.glb&watchman=/watchman.glb&view=objects|architecture&inv
import * as THREE from 'three'
import { loadModels, loadProps, model, has, wallTile } from '/src/world.ts'
import { M, pol } from '/src/materials.ts'
const q = new URLSearchParams(location.search), view = q.get('view') ?? 'objects', W = innerWidth, H = innerHeight
await loadModels(); if (q.get('glb')) await loadProps(q.get('glb')!); if (q.get('watchman')) await loadProps(q.get('watchman')!)
if (q.has('inv')) pol.uNew.value = pol.uOld.value = 1
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true })
r.setPixelRatio(2); r.setSize(W, H); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping
const s = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff0cf', 3.55); s.background = new THREE.Color(q.has('inv') ? '#050a33' : '#fff0d2')
sun.position.set(-9, 16, 12); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = .01; sun.shadow.bias = -.0003
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 }); s.add(sun, new THREE.HemisphereLight('#cdbcff', '#ffb648', 1.25))
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), M.floor); floor.receiveShadow = true; s.add(floor)
const put = (n: string, x: number, z: number, o: { d?: number; ry?: number; sy?: number; y?: number; k?: number } = {}) => { if (!has(n)) return; const m = model(n, o.d ?? 0); m.position.set(x, o.y ?? 0, z); m.rotation.y = o.ry ?? 0; m.scale.set(o.k ?? 1, (o.sy ?? 1) * (o.k ?? 1), o.k ?? 1); s.add(m) }
const wall = (x: number, z: number, gate?: [number, number]) => { const m = new THREE.Mesh(wallTile(x, z, 0, .86, 0, gate), M.wall); m.castShadow = m.receiveShadow = true; s.add(m) }
const cam = new THREE.PerspectiveCamera(16, W / H, .1, 200)
if (view === 'objects') {          // close up
  put('case', -2.9, .9, { d: 1, ry: .5 }); put('case', -2.1, .9, { d: -1, ry: Math.PI + .5 }); put('weight', -1.25, .9); put('plate', -.2, .9); put('plinth', 1, .9, { ry: .3 }); put('charge', 1.9, .9, { y: .3, k: 1.6, ry: -.9 }); put('bird', 2.8, .9, { y: .5, k: 1.3, ry: .7 })
  put('sentry', -2.6, -1.1); put('sentry', -1.6, -1.1, { ry: .8 }); put('sentry', -.6, -1.1, { ry: Math.PI / 2 }); put('sentry', .4, -1.1, { ry: Math.PI }); put('bench', 1.8, -1.1, { ry: .3 }); put('cypress', 3, -1.1)
  cam.position.set(0, 7, 14); cam.lookAt(.1, .55, -.55)
} else {                           // as built into a mission
  const z = -1.6
  wall(-6, z, [-5, z]); put('turnstile', -5, z, { ry: Math.PI / 2, k: .98, sy: .735 }); wall(-4, z, [-5, z]); put('door', -3, z, { sy: .82 }); put('door', -2, z, { sy: .82 }); wall(-1, z); put('shutter', 0, z, { sy: .738 }); put('shutter', 1, z, { sy: .738 }); wall(2, z); put('glasswall', 3, z); put('glasswall', 4, z); put('glasswall', 5, z); wall(6, z)
  put('gate', -5, 2.9, { d: 1, ry: Math.PI / 2 }); put('gate', -4, 2.9, { d: 1, ry: Math.PI / 2 }); put('gate', -2.4, 2.4, { d: -1, ry: .5 }); put('column', -.8, 1.4, { sy: .72 })
  for (const i of [0, 1, 2]) { put('bridge_frame', 1 + i, 1.4, { y: .3 }); if (i < 2) put('bridge_pane', 1 + i, 1.4, { y: .3 }) }
  put('rubble', 5, 1.4, { sy: .688, ry: .5 }); put('gnomon', -6.6, -4.6, { k: .3 }); put('cypress', 6.5, -3.6)
  cam.position.set(0, 14, 25); cam.fov = 17.5; cam.lookAt(0, .5, -.9); cam.updateProjectionMatrix()
}
r.render(s, cam); (window as any).ready = true

// A character sheet in the game's lighting, materials and animation.
//   figures.html?glb=/path/to/agent.glb&view=sheet|close|game     (no glb = the one in the game)
import * as THREE from 'three'
import { loadModels, loadAgent, Agent } from '/src/world.ts'
import { M, pol } from '/src/materials.ts'
const q = new URLSearchParams(location.search), view = q.get('view') ?? 'sheet', W = innerWidth, H = innerHeight
await loadModels(); if (q.get('glb')) await loadAgent(q.get('glb')!)
if (q.has('inv')) { pol.uNew.value = pol.uOld.value = 1 }
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true })
r.setPixelRatio(2); r.setSize(W, H); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping
const s = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff0cf', 3.55); s.background = new THREE.Color(q.has('inv') ? '#050a33' : '#fff0d2')
sun.position.set(-9, 16, 12); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.normalBias = .01; sun.shadow.bias = -.0003
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 }); s.add(sun, new THREE.HemisphereLight('#cdbcff', '#ffb648', 1.25))
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), M.floor); floor.receiveShadow = true; s.add(floor)
type P = [dir: number, heading: number, dist: number, speed: number, carry: string | null]
const T = Math.PI, poses: P[][] = view === 'close'
  ? [[[1, .45, 0, 0, null], [1, T - .5, 0, 0, null], [-1, .45, 0, 0, null], [-1, T - .5, 0, 0, null]]]
  : [[[1, 0, 0, 0, null], [1, .7, 0, 0, null], [1, T / 2, 0, 0, null], [1, T, 0, 0, null], [1, T / 2, .38, 3.4, null], [1, .8, 1.15, 3.4, null], [1, T / 2, .38, 3.4, 'case'], [1, .7, 0, 0, 'weight']],
     [[-1, 0, 0, 0, null], [-1, .7, 0, 0, null], [-1, T / 2, 0, 0, null], [-1, T, 0, 0, null], [-1, T / 2, .77, 3.4, null], [-1, .8, .38, 3.4, null], [-1, .6, 0, 0, 'case'], [-1, T / 2, .38, 3.4, 'weight']]]
const gap = view === 'close' ? .95 : 1.15
poses.forEach((row, j) => row.forEach(([d, h, dist, v, c], i) => { const a = new Agent(); a.pose({ pack: c === 'case', x: (i - (row.length - 1) / 2) * gap, z: j * 2.6 - (poses.length - 1) * 1.3, h, step: dist, v, dir: d, hold: c === 'weight' ? c : null, sec: i }); s.add(a.o) }))
const cam = new THREE.PerspectiveCamera(view === 'game' ? 13 : view === 'close' ? 13 : 17, W / H, .1, 200)
if (view === 'close') { cam.position.set(0, 1.5, 7.4); cam.lookAt(0, .62, 0) }
else if (view === 'game') { cam.position.set(0, 27, 18); cam.lookAt(0, 0, 0) }
else { cam.position.set(0, 7.2, 17); cam.lookAt(0, .45, 0) }
r.render(s, cam); (window as any).ready = true

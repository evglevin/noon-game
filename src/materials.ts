import * as THREE from 'three'

export const RED = new THREE.Color('#e8301c'), CYAN = new THREE.Color('#00c3dd'), DEBT = new THREE.Color('#ff2f8e'), INK = new THREE.Color('#2b1633')
export const dirColor = (d: number) => d === 1 ? RED : CYAN

/** Shared by everything that belongs to the world (as opposed to the people in it).
 *  Inverted, the world is shown as its own photographic negative; the change sweeps
 *  outwards from the turnstile that caused it. */
export const pol = { uC: { value: new THREE.Vector3() }, uR: { value: 999 }, uNew: { value: 0 }, uOld: { value: 0 } }

const FRAG = `
{
  float nd = distance(vNoonW.xz, uC.xz);
  float inside = 1.0 - smoothstep(uR - .7, uR, nd);
  float m = mix(uOld, uNew, inside);
  vec3 s = pow(clamp(gl_FragColor.rgb, 0., 1.), vec3(1./2.2));
  vec3 n = vec3(1.) - s;
  n = n * vec3(.86, .93, 1.02) + vec3(.02, .035, .09);
  s = mix(s, n, m);
  float ring = smoothstep(uR - 1.6, uR - .2, nd) * (1. - smoothstep(uR - .2, uR + .05, nd)) * step(uR, 90.);
  s = mix(s, vec3(1.), ring * .85);
  gl_FragColor.rgb = pow(s, vec3(2.2));
}`
export function world<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, pol)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNoonW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 nw = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          nw = instanceMatrix * nw;
        #endif
        vNoonW = (modelMatrix * nw).xyz; }`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNoonW; uniform vec3 uC; uniform float uR, uNew, uOld;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + FRAG)
  }
  m.customProgramCacheKey = () => 'noon-world'
  return m
}
const std = (c: string, rough = .85, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...extra })

export const M = {
  ground: world(std('#f2a71b', 1)),
  floor: world(std('#fff0d2', .95)),
  grout: world(std('#d9b98c', 1)),
  slab: world(std('#e9b64a', 1)),
  wall: world(std('#fffaf0', .9)),
  stone: world(std('#fbe3ad', .9)),
  metal: world(std('#5a3b52', .55)),
  door: world(std('#43224c', .6)),
  leaf: world(std('#4c6b2f', .95)),
  rotor: world(std('#6d4a63', .5)),
  bridge: world(std('#bfeaf0', .2, 0, { transparent: true, opacity: .62 })),
  glass: world(std('#c6eef2', .1, 0, { transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false })),
  shard: world(std('#d8f6fa', .2, 0, { side: THREE.DoubleSide })),
  hazard: world(std('#e8301c', .9)),
  dust: world(std('#fff6df', 1)),
  // people and the things that belong to people keep their own colours in either world
  dark: std('#241a2b', .6), trouser: std('#3a2f45', .8), skin: std('#d99b72', .7), brass: std('#c98a1e', .4, .2),
  sentry: std('#f4efe6', .6),
  lens: new THREE.MeshBasicMaterial({ color: '#ff2f55' }),
}
export const suit = { 1: std('#e8301c', .65), [-1]: std('#00b4cd', .65) } as Record<number, THREE.MeshStandardMaterial>
export const glow = { 1: new THREE.MeshBasicMaterial({ color: RED }), [-1]: new THREE.MeshBasicMaterial({ color: CYAN }), 0: new THREE.MeshBasicMaterial({ color: '#ffffff' }) } as Record<number, THREE.MeshBasicMaterial>
export const caseMat = { 1: std('#a8230f', .5), [-1]: std('#057f94', .5) } as Record<number, THREE.MeshStandardMaterial>

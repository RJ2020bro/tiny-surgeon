// Tiny Surgeon — steer a magnetic origami microrobot upstream to a clot.
// MIT License. See LICENSE.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVELS } from './levels.js';
import { makeCellNormalMap } from './textures.js';
import { makeKresling } from './robot.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const ROBOT_R = 0.11;

// ---------- device tier ----------
const isTouch = matchMedia('(pointer: coarse)').matches;
const qs = new URLSearchParams(location.search);
let tier = qs.get('gfx') || (isTouch ? 'phone' : 'full'); // full | phone | low

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = tier !== 'low';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let dpr = Math.min(window.devicePixelRatio || 1, tier === 'full' ? 2 : 1.5);
renderer.setPixelRatio(dpr);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 60);
scene.fog = new THREE.FogExp2(0x1a0302, 0.09);
scene.background = new THREE.Color(0x0b0101);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: tier === 'full' ? 4 : 0 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.32, 0.55, 0.92);
composer.addPass(bloom);
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uPulse: { value: 0 }, uHurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uPulse, uHurt; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c,c);
      // slight lens distortion + chromatic fringe at the rim only
      vec2 off = c * r2 * 0.012;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      float vig = smoothstep(0.85, 0.18, r2 * (1.0 + uPulse * 0.25));
      col *= mix(0.42, 1.0, vig);
      col += vec3(0.25,0.0,0.0) * uHurt * smoothstep(0.1, 0.5, r2);
      col += (h(vUv * 913.0 + fract(uTime)) - 0.5) * 0.018;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(finish);
composer.addPass(new OutputPass());
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.4;

function applyTier() {
  bloom.enabled = tier === 'full' || tier === 'phone';
  bloom.strength = tier === 'full' ? 0.32 : 0.26;
  renderer.shadowMap.enabled = tier !== 'low';
  headlight.castShadow = tier !== 'low';
  dpr = Math.min(window.devicePixelRatio || 1, tier === 'full' ? 2 : tier === 'phone' ? 1.5 : 1);
  renderer.setPixelRatio(dpr);
  composer.setPixelRatio(dpr);
  resize();
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x8a2418, 0x2a0504, 0.9));
const headlight = new THREE.SpotLight(0xfff1e0, 5.5, 0, 0.95, 1.0, 1.25);
headlight.castShadow = tier !== 'low';
headlight.shadow.mapSize.set(tier === 'full' ? 1024 : 512, tier === 'full' ? 1024 : 512);
headlight.shadow.camera.near = 0.05; headlight.shadow.camera.far = 14;
headlight.shadow.bias = -0.0004; headlight.shadow.radius = 3;
scene.add(headlight, headlight.target);
const fill = new THREE.PointLight(0xff7a5c, 1.1, 0, 1.3); // soft glow scattered back from the blood
scene.add(fill);

// ---------- shared SSS tweak for tissue-like materials ----------
const uniformsShared = { uWrap: { value: new THREE.Vector3(0.75, 0.22, 0.18) }, uSSS: { value: 1.0 }, uPulse: { value: 0 }, uTime: { value: 0 } };
function tissue(mat, { pulse = false, dissolve = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformsShared);
    if (dissolve) sh.uniforms.uDissolve = mat.userData.uDissolve;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uPulse, uTime;\nvarying vec3 vObj;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position;\n${pulse ? 'transformed += normal * uPulse * 0.045;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uWrap; uniform float uSSS, uTime;\nvarying vec3 vObj;\n${dissolve ? 'uniform float uDissolve;' : ''}
        float hash3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${dissolve ? `
        float dn = vnoise(vObj*7.0)*0.6 + vnoise(vObj*19.0)*0.4;
        if (dn < uDissolve) discard;` : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_SPOT_LIGHTS > 0
        {
          vec3 lv = spotLights[0].position - geometryPosition; float d = length(lv); lv /= d;
          float ndl = dot(geometryNormal, lv);
          vec3 wrap = clamp((vec3(ndl) + uWrap) / (1.0 + uWrap), 0.0, 1.0) - vec3(clamp(ndl, 0.0, 1.0));
          float cone = smoothstep(spotLights[0].coneCos, spotLights[0].penumbraCos, dot(lv, spotLights[0].direction));
          float att = getDistanceAttenuation(d, spotLights[0].distance, spotLights[0].decay);
          reflectedLight.directDiffuse += diffuseColor.rgb * spotLights[0].color * wrap * cone * att * uSSS;
        }
        #endif
        ${dissolve ? `float edge = smoothstep(uDissolve + 0.06, uDissolve, dn) * step(0.001, uDissolve);
        totalEmissiveRadiance += vec3(1.0, 0.75, 0.45) * edge * 1.6;` : ''}`);
  };
  return mat;
}

// ---------- textures ----------
const cellTex = makeCellNormalMap(512);
cellTex.normal.wrapS = cellTex.normal.wrapT = THREE.RepeatWrapping;
cellTex.color.wrapS = cellTex.color.wrapT = THREE.RepeatWrapping;
cellTex.color.colorSpace = THREE.SRGBColorSpace;
cellTex.normal.anisotropy = 4; cellTex.color.anisotropy = 4;

// ---------- vessel ----------
let L = null;          // current level def
let path = null;       // sampled frames
let vessel = null;     // mesh
let world = new THREE.Group();
scene.add(world);

function samplePath(def) {
  const pts = def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const len = curve.getLength();
  const M = Math.ceil(len * 10);
  const fr = curve.computeFrenetFrames(M, false);
  const P = [], T = [], N = [], B = [];
  for (let i = 0; i <= M; i++) {
    P.push(curve.getPointAt(i / M)); T.push(fr.tangents[i]); N.push(fr.normals[i]); B.push(fr.binormals[i]);
  }
  return { curve, len, M, P, T, N, B };
}
const _f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
function frameAt(s, out = _f) {
  const u = clamp(s / path.len, 0, 1) * path.M;
  const i = Math.min(Math.floor(u), path.M - 1), k = u - i;
  out.p.lerpVectors(path.P[i], path.P[i + 1], k);
  out.t.lerpVectors(path.T[i], path.T[i + 1], k).normalize();
  out.n.lerpVectors(path.N[i], path.N[i + 1], k).normalize();
  out.b.lerpVectors(path.B[i], path.B[i + 1], k).normalize();
  return out;
}
function baseR(s) {
  let R = L.R;
  if (L.sten) {
    const { s0, len, r, ramp } = L.sten;
    const k = smooth(s0 - ramp, s0, s) * (1 - smooth(s0 + len, s0 + len + ramp, s));
    R = R + (r - R) * k;
  }
  if (L.clot) R *= 1 - 0.18 * smooth(L.clot.s - 6, L.clot.s, s);
  return R;
}
function plaqueAt(s, th) {
  let h = 0;
  for (const q of L.plaques) {
    const ds = (s - q.s) / q.w;
    if (Math.abs(ds) > 3) continue;
    const c = Math.cos(th - q.a);
    if (c <= 0) continue;
    h += q.h * Math.exp(-ds * ds) * Math.pow(c, q.p || 3);
  }
  return h;
}
const wallR = (s, th) => baseR(s) * (1 - plaqueAt(s, th));

function buildVessel() {
  if (vessel) { world.remove(vessel); vessel.geometry.dispose(); }
  const radial = tier === 'full' ? 96 : 64;
  const M = path.M;
  const pos = new Float32Array((M + 1) * (radial + 1) * 3);
  const uv = new Float32Array((M + 1) * (radial + 1) * 2);
  const col = new Float32Array((M + 1) * (radial + 1) * 3);
  const f = {};
  for (const k of ['p', 't', 'n', 'b']) f[k] = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i <= M; i++) {
    const s = (i / M) * path.len;
    frameAt(s, f);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * TAU;
      const pl = plaqueAt(s, th);
      const r = baseR(s) * (1 - pl);
      const c = Math.cos(th), sn = Math.sin(th);
      pos[v * 3] = f.p.x + (f.n.x * c + f.b.x * sn) * r;
      pos[v * 3 + 1] = f.p.y + (f.n.y * c + f.b.y * sn) * r;
      pos[v * 3 + 2] = f.p.z + (f.n.z * c + f.b.z * sn) * r;
      uv[v * 2] = j / radial * 9;
      uv[v * 2 + 1] = s * 1.1;
      // plaque: yellow lipid; healthy: pink-red endothelium
      const pk = clamp(pl * 2.2, 0, 1);
      col[v * 3] = 0.42 * (1 - pk) + 1.0 * pk;
      col[v * 3 + 1] = 0.085 * (1 - pk) + 0.72 * pk;
      col[v * 3 + 2] = 0.06 * (1 - pk) + 0.3 * pk;
      v++;
    }
  }
  const idx = [];
  for (let i = 0; i < M; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weld the seam normals so the wall has no visible line at theta = 0
  const nr = g.attributes.normal;
  for (let i = 0; i <= M; i++) {
    const a = i * (radial + 1), b = a + radial;
    const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1;
    nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
  }
  vessel = new THREE.Mesh(g, wallMat);
  vessel.receiveShadow = true;
  world.add(vessel);
}
const wallMat = tissue(new THREE.MeshPhysicalMaterial({
  color: 0xffffff, vertexColors: true, map: cellTex.color, normalMap: cellTex.normal, normalScale: new THREE.Vector2(0.45, 0.45),
  roughness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.14, sheen: 0.4, sheenColor: new THREE.Color(0xff8a70), sheenRoughness: 0.6,
  side: THREE.BackSide,
}), { pulse: true });

// ---------- red blood cells ----------
function rbcGeometry() {
  // Evans–Fung biconcave profile
  const pts = [];
  const n = 10;
  const zf = (x) => 0.5 * Math.sqrt(Math.max(0, 1 - x * x)) * (0.207 + 2.003 * x * x - 1.123 * x * x * x * x);
  for (let i = 0; i <= n; i++) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(x, zf(x))); }
  for (let i = n; i >= 0; i--) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(x, -zf(x))); }
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(p.x, 0.0001), p.y)), 18);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}
const rbcMat = tissue(new THREE.MeshPhysicalMaterial({
  color: 0x9a0e0a, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.2, sheen: 0.6, sheenColor: new THREE.Color(0xff6040), sheenRoughness: 0.4,
}));
let rbc = null, cells = [];
function buildCells() {
  if (rbc) { world.remove(rbc); rbc.dispose(); }
  const count = tier === 'full' ? 900 : tier === 'phone' ? 520 : 300;
  rbc = new THREE.InstancedMesh(rbcGeometry(), rbcMat, count);
  rbc.castShadow = true; rbc.receiveShadow = false;
  rbc.frustumCulled = false;
  cells = [];
  for (let i = 0; i < count; i++) cells.push(newCell(state.s - 3 + Math.random() * 27, true));
  world.add(rbc);
}
function newCell(s) {
  return {
    s, rr: Math.sqrt(Math.random()) * 0.9, th: Math.random() * TAU,
    ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
    ang: Math.random() * TAU, spin: (Math.random() - 0.5) * 3, sc: 0.055 + Math.random() * 0.012,
  };
}
const camWorld = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _sv = new THREE.Vector3();
const _bf = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
function updateCells(dt) {
  const pulse = state.pulse;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const R = baseR(c.s);
    const u = flowAt(c.s, c.rr) * 0.97;
    c.s -= u * dt;
    c.ang += c.spin * dt * (0.5 + pulse);
    if (c.s < state.s - 3.5 || c.s > state.s + 26) {
      Object.assign(c, newCell(c.s < state.s ? state.s + 22 + Math.random() * 4 : state.s - 3 + Math.random()));
    }
    frameAt(c.s, _bf);
    let r = c.rr * (R - 0.07), th = c.th;
    // keep cells out of the robot
    const lx = r * Math.cos(th), ly = r * Math.sin(th);
    const ds = c.s - state.s;
    if (Math.abs(ds) < 0.35) {
      const dx = lx - state.x, dy = ly - state.y, d = Math.hypot(dx, dy);
      if (d < 0.2) { const k = (0.2 - d) / (d + 1e-4); r = Math.hypot(lx + dx * k, ly + dy * k); th = Math.atan2(ly + dy * k, lx + dx * k); }
    }
    const co = Math.cos(th), sn = Math.sin(th);
    _v.copy(_bf.p).addScaledVector(_bf.n, co * r).addScaledVector(_bf.b, sn * r);
    _q.setFromAxisAngle(c.ax, c.ang);
    const dc = _v.distanceTo(camWorld);
    _sv.setScalar(c.sc * smooth(0.18, 0.5, dc));
    _m.compose(_v, _q, _sv);
    rbc.setMatrixAt(i, _m);
  }
  rbc.instanceMatrix.needsUpdate = true;
}

// ---------- plasma motes (catch the headlight, sell the volume) ----------
const MOTES = 700;
const moteGeo = new THREE.BufferGeometry();
const moteData = new Float32Array(MOTES * 3); // s, rr, th
moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
const moteMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uLightPos: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() }, uSize: { value: 1 } },
  vertexShader: `uniform vec3 uLightPos, uLightDir; uniform float uSize; varying float vI;
    void main(){ vec3 d = position - uLightPos; float t = dot(d, uLightDir); float r = length(d - uLightDir * t);
      float cone = smoothstep(t*0.75+0.05, t*0.3, r) * step(0.0, t);
      vI = cone * exp(-t*0.35);
      vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = uSize * 9.0 / -mv.z; }`,
  fragmentShader: `varying float vI; void main(){ vec2 c = gl_PointCoord-0.5; float a = smoothstep(0.5,0.0,length(c));
      gl_FragColor = vec4(vec3(1.0,0.62,0.48) * vI * a * 0.55, 1.0); }`,
});
const motes = new THREE.Points(moteGeo, moteMat);
motes.frustumCulled = false;
world.add(motes);
function resetMotes() { for (let i = 0; i < MOTES; i++) { moteData[i * 3] = state.s - 2 + Math.random() * 14; moteData[i * 3 + 1] = Math.sqrt(Math.random()) * 0.92; moteData[i * 3 + 2] = Math.random() * TAU; } }
function updateMotes(dt) {
  const a = moteGeo.attributes.position.array;
  for (let i = 0; i < MOTES; i++) {
    let s = moteData[i * 3]; const rr = moteData[i * 3 + 1], th = moteData[i * 3 + 2];
    s -= flowAt(s, rr) * dt;
    if (s < state.s - 2) s = state.s + 10 + Math.random() * 3;
    moteData[i * 3] = s;
    frameAt(s, _bf);
    const r = rr * baseR(s) * 0.95;
    _v.copy(_bf.p).addScaledVector(_bf.n, Math.cos(th) * r).addScaledVector(_bf.b, Math.sin(th) * r);
    a[i * 3] = _v.x; a[i * 3 + 1] = _v.y; a[i * 3 + 2] = _v.z;
  }
  moteGeo.attributes.position.needsUpdate = true;
}

// ---------- light shaft from the robot ----------
const beamGeo = new THREE.ConeGeometry(0.75, 3.2, 40, 1, true);
beamGeo.translate(0, -1.6, 0); beamGeo.rotateX(-Math.PI / 2); // apex at origin, opens toward +z
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uI: { value: 0.11 } },
  vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z / 3.2; vec4 mv = modelViewMatrix*vec4(position,1.0);
    vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform float uI; varying float vZ; varying vec3 vN, vV; void main(){
    float f = pow(abs(dot(vN, vV)), 2.0); float a = f * (1.0 - vZ) * (1.0 - vZ) * smoothstep(0.0, 0.08, vZ);
    gl_FragColor = vec4(vec3(1.0, 0.55, 0.42) * a * uI, 1.0); }`,
});
const beam = new THREE.Mesh(beamGeo, beamMat);

// ---------- environment for the metal robot (blood-lit surroundings) ----------
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader:
  'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `varying vec3 vD; void main(){ float z = vD.z; float ring = exp(-pow(vD.z*2.2,2.0));
    vec3 c = mix(vec3(0.05,0.004,0.003), vec3(0.75,0.12,0.08), ring);
    c += vec3(2.2,1.8,1.5) * pow(max(0.0, z), 24.0);
    c += vec3(0.5,0.08,0.05) * pow(max(0.0, -z), 3.0) * 0.4;
    gl_FragColor = vec4(c, 1.0); }` })));
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(envScene, 0.02).texture;

// ---------- robot ----------
const robot = makeKresling(envTex);
robot.group.add(beam);
beam.position.z = 0.17;
world.add(robot.group);

// ---------- valves (leg vein) ----------
const valveMat = tissue(new THREE.MeshPhysicalMaterial({
  color: 0xc06050, vertexColors: true, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false,
  sheen: 0.5, sheenColor: new THREE.Color(0xd08070),
}));
let valves = [];
const VU = 22, VV = 10;
function buildValves() {
  for (const v of valves) for (const m of v.meshes) { world.remove(m); m.geometry.dispose(); }
  valves = [];
  for (const sv of L.valves || []) {
    const meshes = [];
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(1, 1, VU, VV);
      const vc = new Float32Array((VU + 1) * (VV + 1) * 3);
      for (let jv = 0, k = 0; jv <= VV; jv++) for (let iu = 0; iu <= VU; iu++, k++) {
        const w = jv / VV, pocket = 0.35 + 0.65 * Math.pow(w, 0.8); // deep pocket dark, thin free edge pale
        vc[k * 3] = pocket; vc[k * 3 + 1] = pocket * (0.7 + 0.5 * w); vc[k * 3 + 2] = pocket * (0.65 + 0.5 * w);
      }
      g.setAttribute('color', new THREE.BufferAttribute(vc, 3));
      const m = new THREE.Mesh(g, valveMat);
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      m.userData.side = side;
      world.add(m); meshes.push(m);
    }
    valves.push({ s: sv, meshes, open: 0 });
  }
}
function valveOpen(sv) { return smooth(0.48, 0.9, state.pulse) * 0.95 + 0.05; }
function updateValves() {
  const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
  for (const v of valves) {
    v.open = valveOpen(v.s);
    if (Math.abs(v.s - state.s) > 22) continue;
    const R = baseR(v.s) * 0.995;
    for (const m of v.meshes) {
      const side = m.userData.side;
      const a = m.geometry.attributes.position;
      let k = 0;
      for (let jv = 0; jv <= VV; jv++) for (let iu = 0; iu <= VU; iu++) {
        const u = iu / VU, w = jv / VV;
        const ph = u * Math.PI; // around half the circumference
        const cx = Math.cos(ph), sy = Math.sin(ph);
        // attachment line on the wall dips toward the flow side (cusp shape)
        const ax = R * cx, ay = side * R * sy, az = 0.55 * R * sy;
        // free edge closes on the slit; opens as a lens shape
        const gap = v.open * R * 0.55 * sy;
        const fx = R * cx * 0.97, fy = side * (0.012 + gap), fz = -0.25 * R;
        let x = ax + (fx - ax) * w, y = ay + (fy - ay) * w, z = az + (fz - az) * w;
        const billow = Math.sin(Math.PI * w) * sy * R * (0.42 - 0.2 * v.open);
        y -= side * billow * 0.6; z += billow;
        const sAt = v.s + z;
        frameAt(sAt, f);
        _v.copy(f.p).addScaledVector(f.n, x).addScaledVector(f.b, y);
        a.setXYZ(k++, _v.x, _v.y, _v.z);
      }
      a.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }
}

// ---------- clot ----------
let clot = null, frags = [];
const clotMat = tissue(new THREE.MeshPhysicalMaterial({
  color: 0x6a0d0a, vertexColors: true, roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.25, sheen: 0.5, sheenColor: new THREE.Color(0xc07060),
  normalMap: cellTex.normal, normalScale: new THREE.Vector2(1.6, 1.6),
}), { dissolve: true });
clotMat.userData.uDissolve = { value: 0 };
const fragGeo = mergeVertices(new THREE.IcosahedronGeometry(1, 3));
function noisy(g, amt, seed, withColor) {
  const p = g.attributes.position;
  const cols = withColor ? new Float32Array(p.count * 3) : null;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const n = Math.sin(_v.x * 5.1 + seed) * Math.sin(_v.y * 4.3 + seed * 2) * Math.sin(_v.z * 6.7 + seed * 3) + 0.5 * Math.sin(_v.x * 11 + _v.y * 9 + seed);
    _v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, _v.x, _v.y, _v.z);
    if (cols) {
      const st = Math.pow(Math.max(0, Math.sin(_v.x * 9 + Math.sin(_v.y * 5 + seed) * 2.5 + _v.z * 3)), 6);
      const f = st * (0.5 + 0.5 * Math.sin(_v.y * 13 + seed));
      cols[i * 3] = 1 + f * 1.6; cols[i * 3 + 1] = 1 + f * 4.5; cols[i * 3 + 2] = 1 + f * 4.0;
    }
  }
  if (cols) g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
noisy(fragGeo, 0.25, 1.7, true);
function buildClot() {
  if (clot) { world.remove(clot); clot.geometry.dispose(); clot = null; }
  for (const f of frags) world.remove(f.mesh);
  frags = [];
  if (!L.clot) return;
  const g = noisy(mergeVertices(new THREE.IcosahedronGeometry(1, 6)), 0.12, 3.1, true);
  clot = new THREE.Mesh(g, clotMat);
  const R = baseR(L.clot.s);
  frameAt(L.clot.s, _bf);
  clot.position.copy(_bf.p);
  const m = new THREE.Matrix4().makeBasis(_bf.n, _bf.b, _bf.t);
  clot.quaternion.setFromRotationMatrix(m);
  clot.scale.set(R * 1.05, R * 1.05, 1.6);
  clot.castShadow = true; clot.receiveShadow = true;
  clotMat.userData.uDissolve.value = 0;
  world.add(clot);
}

// ---------- flow ----------
function pulseAt(t) {
  if (!L) return 0.6;
  if (L.pulse === 'breath') return 0.5 + 0.5 * Math.sin((t / 4.2) * TAU);
  // cardiac: sharp systolic upstroke, dicrotic notch, long diastole (60 bpm)
  const ph = (t / L.beat) % 1;
  const sys = Math.exp(-Math.pow((ph - 0.12) / 0.07, 2));
  const dic = 0.25 * Math.exp(-Math.pow((ph - 0.36) / 0.05, 2));
  return (L.base || 0.18) + sys + dic;
}
function flowAt(s, rr) {
  // Poiseuille: u = Umax (1 - r²/R²); continuity in narrowings: Umax ∝ (R0/R)²
  const R = baseR(s);
  const scale = Math.pow(L.R / R, 2);
  const restored = state.restored ? 2.2 : 1;
  return L.umax * scale * state.pulse * restored * (1 - rr * rr);
}

// ---------- game state ----------
const state = {
  mode: 'title', level: 0, t: 0, s: 2, x: 0, y: 0, vx: 0, vy: 0, vs: 0, pulse: 0.5, time: 0,
  fold: 0, folding: false, snapV: 0, hp: 100, caught: 0, missed: 0, restored: false, hurt: 0, blocked: 0, spin: 0, done: false,
  results: [],
};
const input = { x: 0, y: 0, active: false, fold: false, keys: {} };

function loadLevel(i, attract = false) {
  L = LEVELS[i];
  path = samplePath(L);
  Object.assign(state, { level: i, s: attract ? 6 : 1.5, x: attract ? 0.35 : 0, y: attract ? -0.25 : 0, vx: 0, vy: 0, vs: 0, time: 0, fold: 0, folding: false, snapV: 0,
    hp: 100, caught: 0, missed: 0, restored: false, hurt: 0, blocked: 0, done: false, nextFrag: 2, hintIdx: 0 });
  scene.fog.density = L.fog;
  buildVessel(); buildCells(); buildValves(); buildClot(); resetMotes();
  $('fold').classList.toggle('show', !!L.fold && !attract);
  $('ecg').classList.toggle('show', L.pulse === 'heart' && !attract);
  $('lvl-name').textContent = L.name;
  $('lvl-place').textContent = L.place;
  camPos.set(0, 0, 0); camInit = false;
}

// ---------- update ----------
function step(dt) {
  state.t += dt;
  state.pulse = pulseAt(state.t);
  uniformsShared.uPulse.value = L.pulse === 'heart' ? Math.max(0, state.pulse - 0.3) : 0;
  uniformsShared.uTime.value = state.t;

  const playing = state.mode === 'play';
  if (playing) state.time += dt;

  // --- input → lateral steering in camera space
  let jx = input.x, jy = input.y;
  const k = input.keys;
  if (k.ArrowLeft || k.KeyA) jx -= 1; if (k.ArrowRight || k.KeyD) jx += 1;
  if (k.ArrowUp || k.KeyW) jy += 1; if (k.ArrowDown || k.KeyS) jy -= 1;
  const jl = Math.hypot(jx, jy); if (jl > 1) { jx /= jl; jy /= jl; }
  if (!playing) { // attract mode: drift along the wall
    jx = Math.cos(state.t * 0.31) * 0.6; jy = Math.sin(state.t * 0.23) * 0.6;
  }
  frameAt(state.s, _bf);
  const camR = _v.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const camU = _sv.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const wx = camR.x * jx + camU.x * jy, wy = camR.y * jx + camU.y * jy, wz = camR.z * jx + camU.z * jy;
  const dn = wx * _bf.n.x + wy * _bf.n.y + wz * _bf.n.z;
  const db = wx * _bf.b.x + wy * _bf.b.y + wz * _bf.b.z;
  const LAT = 2.4;
  state.vx += (dn * LAT - state.vx) * Math.min(1, dt * 7);
  state.vy += (db * LAT - state.vy) * Math.min(1, dt * 7);

  // --- fold / snap (Kresling bistable spring)
  const wantFold = playing && L.fold && (input.fold || k.Space);
  if (wantFold) { state.folding = true; state.fold = Math.min(1, state.fold + dt / 0.7); }
  else if (state.folding) {
    state.folding = false;
    if (state.fold > 0.25) { state.snapV = 15 * state.fold; Audio.snap(state.fold); if (state.phase === 'drill' && state.hp > 0) { state.hp -= 9 * state.fold; spawnFrag(true); } }
    state.fold = 0;
  }
  state.snapV *= Math.exp(-dt / 0.38);

  // lateral motion with wall collision
  let nx = state.x + state.vx * dt, ny = state.y + state.vy * dt;
  const th = Math.atan2(ny, nx);
  const lim = wallR(state.s, th) - ROBOT_R;
  const r = Math.hypot(nx, ny);
  if (r > lim) { nx *= lim / r; ny *= lim / r; }
  state.x = nx; state.y = ny;

  // --- axial motion: thrust minus local flow
  const R = baseR(state.s);
  const rr = Math.hypot(state.x, state.y) / R;
  const thrust = L.thrust * (state.folding ? 0.45 : 1) * (playing || state.mode === 'title' ? 1 : 0);
  const u = flowAt(state.s, Math.min(rr, 1));
  let vs = thrust + state.snapV - u;
  if (state.mode === 'title') vs = 0.55;
  state.vs = vs;
  let ns = state.s + vs * dt;

  // valves: only the slit lets you through
  for (const v of valves) {
    const near = state.s <= v.s - 0.315 && ns > v.s - 0.32;
    if (!near) continue;
    const xr = clamp(state.x / R, -1, 1);
    const gap = v.open * R * 0.55 * Math.sqrt(1 - xr * xr) - ROBOT_R * 0.6;
    if (Math.abs(state.y) > gap) { ns = Math.min(ns, v.s - 0.32); if (playing && state.blocked <= 0) { state.blocked = 0.5; Audio.bump(); } }
  }
  // clot: wall of fibrin
  if (L.clot && state.hp > 0) {
    const face = L.clot.s - 2.05;
    if (ns > face) { ns = face; if (state.phase !== 'drill' && playing) { state.phase = 'drill'; hint('Hold Fold, then let go to hit the clot. Catch every piece that breaks off.', 5); } }
  }
  if (playing && state.phase === 'drill' && state.hp > 0 && ns >= L.clot.s - 2.1) state.hp -= dt * 4;
  state.blocked -= dt;
  state.s = clamp(ns, 0.6, path.len - 1);

  // --- clot fragments
  if (L.clot) updateFrags(dt, playing);

  // --- level end
  if (playing && !state.done) {
    if (!L.clot && state.s >= path.len - 2.5) finishLevel();
    if (L.clot && state.hp <= 0 && !state.restored) {
      state.restored = true; state.hp = 0; Audio.win();
      hint('Flow restored.', 2.5);
      setTimeout(() => finishLevel(), 2600);
    }
  }
  if (clot) {
    const target = state.restored ? 1.05 : (1 - state.hp / 100) * 0.55;
    const cur = clotMat.userData.uDissolve.value;
    clotMat.userData.uDissolve.value = cur + (target - cur) * Math.min(1, dt * (state.restored ? 1.2 : 4));
  }

  // hints by position
  if (playing && L.hints) for (const h of L.hints) if (!h.shown && state.s >= h.s) { h.shown = true; hint(h.text, h.dur || 4); }

  state.hurt = Math.max(0, state.hurt - dt * 1.5);
  updateCells(dt);
  updateMotes(dt);
  updateValves();
  placeRobot(dt, vs);
  placeCamera(dt);
  if (playing) updateHUD();
  Audio.update(state, L);
}

function spawnFrag(big) {
  const s = L.clot.s - 1.95;
  const R = baseR(s);
  const rr = 0.1 + Math.random() * 0.6, th = Math.random() * TAU;
  const mesh = new THREE.Mesh(fragGeo, clotMat);
  const sc = (big ? 0.07 : 0.05) + Math.random() * 0.03;
  mesh.scale.setScalar(sc);
  mesh.castShadow = true;
  world.add(mesh);
  frags.push({ s, x: Math.cos(th) * rr * R, y: Math.sin(th) * rr * R, mesh, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()), age: 0, pull: 0 });
}
function updateFrags(dt, playing) {
  if (playing && state.phase === 'drill' && state.hp > 0) {
    state.nextFrag -= dt;
    if (state.nextFrag <= 0) { spawnFrag(false); state.nextFrag = 1.4 + Math.random() * 0.9; }
  }
  for (let i = frags.length - 1; i >= 0; i--) {
    const f = frags[i];
    f.age += dt;
    const R = baseR(f.s);
    const rr = Math.min(1, Math.hypot(f.x, f.y) / R);
    // loose fragments tumble slowly at first, then the stream takes them
    f.s -= flowAt(f.s, rr) * dt * Math.min(1, 0.1 + f.age * 0.12);
    // aspiration port pulls nearby pieces in
    const dx = state.x - f.x, dy = state.y - f.y, dl = Math.hypot(dx, dy);
    const ds = f.s - state.s;
    if (dl < 0.5 && ds > -1.6 && ds < 0.6) { f.x += dx * dt * 7; f.y += dy * dt * 7; f.s += (state.s - f.s) * dt * 4; }
    frameAt(f.s, _bf);
    f.mesh.position.copy(_bf.p).addScaledVector(_bf.n, f.x).addScaledVector(_bf.b, f.y);
    f.mesh.rotation.x += f.spin.x * dt * 2; f.mesh.rotation.y += f.spin.y * dt * 2;
    if (dl < 0.17 && Math.abs(ds) < 0.45) {
      state.caught++; Audio.catch(); world.remove(f.mesh); frags.splice(i, 1); continue;
    }
    if (f.s < state.s - 2.2) {
      state.missed++; state.hurt = 1; Audio.miss(); hint('A piece got past. Pieces that escape can block smaller vessels.', 3);
      world.remove(f.mesh); frags.splice(i, 1);
    }
  }
}

const _rq = new THREE.Quaternion(), _rm = new THREE.Matrix4();
function placeRobot(dt, vs) {
  frameAt(state.s, _bf);
  robot.group.position.copy(_bf.p).addScaledVector(_bf.n, state.x).addScaledVector(_bf.b, state.y);
  // face upstream with a slight bank toward steering
  const fwd = _v.copy(_bf.t).addScaledVector(_bf.n, state.vx * 0.06).addScaledVector(_bf.b, state.vy * 0.06).normalize();
  _rm.lookAt(new THREE.Vector3(), fwd.clone().negate(), _bf.b);
  _rq.setFromRotationMatrix(_rm);
  robot.group.quaternion.slerp(_rq, Math.min(1, dt * 10));
  // rotating magnetic field spins the body; spin rate tracks commanded thrust
  state.spin += dt * (6 + Math.max(0, vs) * 4 + state.snapV * 2);
  robot.setFold(state.fold, state.spin, state.snapV);
  headlight.position.copy(robot.group.position).addScaledVector(fwd, 0.17);
  headlight.target.position.copy(robot.group.position).addScaledVector(fwd, 3);
  moteMat.uniforms.uLightPos.value.copy(robot.group.position);
  moteMat.uniforms.uLightDir.value.copy(fwd);
  moteMat.uniforms.uSize.value = dpr * (isTouch ? 1.2 : 1);
}

const camPos = new THREE.Vector3(); let camInit = false;
const _cf = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
function placeCamera(dt) {
  const back = state.mode === 'title' ? 1.3 : 1.05;
  const cs = state.s - back;
  frameAt(cs, _cf);
  const Rc = baseR(cs);
  const ox = state.x * 0.8, oy = state.y * 0.8 + 0.42 * Rc;
  const want = _v.copy(_cf.p).addScaledVector(_cf.n, ox).addScaledVector(_cf.b, oy);
  // keep the camera inside the wall
  const lr = Math.hypot(ox, oy), lim = Rc * 0.72;
  if (lr > lim) { want.copy(_cf.p).addScaledVector(_cf.n, ox * lim / lr).addScaledVector(_cf.b, oy * lim / lr); }
  if (!camInit) { camPos.copy(want); camInit = true; }
  camPos.lerp(want, Math.min(1, dt * 6));
  camera.position.copy(camPos);
  camWorld.copy(camPos);
  frameAt(state.s + 2.2, _cf);
  const look = _sv.copy(_cf.p).addScaledVector(_cf.n, state.x * 0.6).addScaledVector(_cf.b, state.y * 0.6);
  camera.up.copy(_cf.b);
  camera.lookAt(look);
  // heartbeat micro-shake on systole
  if (L.pulse === 'heart') { const p = Math.max(0, state.pulse - 0.6); camera.position.addScaledVector(_cf.n, Math.sin(state.t * 60) * p * 0.004); }
  fill.position.copy(camera.position).addScaledVector(_cf.t, -0.2);
}

// ---------- HUD ----------
function updateHUD() {
  const total = L.clot ? L.clot.s - 2.05 : path.len - 2.5;
  const p = clamp((state.s - 1.5) / (total - 1.5), 0, 1);
  $('bar-fill').style.transform = `scaleX(${p})`;
  $('timer').textContent = state.time.toFixed(1);
  const fb = $('fold');
  fb.style.setProperty('--f', state.fold);
  if (L.clot) {
    $('clot-hp').classList.toggle('show', state.phase === 'drill');
    $('clot-fill').style.transform = `scaleX(${clamp(state.hp / 100, 0, 1)})`;
    $('caught').textContent = `${state.caught} caught · ${state.missed} escaped`;
  }
  const rr = Math.hypot(state.x, state.y) / baseR(state.s);
  const back = state.vs < -0.05;
  $('flowtag').classList.toggle('show', back && state.time > 1);
  if (L.pulse === 'heart') drawECG();
}
const ecg = $('ecg'), ectx = ecg.getContext('2d');
const ecgHist = [];
function drawECG() {
  ecgHist.push(state.pulse); if (ecgHist.length > 90) ecgHist.shift();
  const w = ecg.width, h = ecg.height;
  ectx.clearRect(0, 0, w, h);
  ectx.strokeStyle = 'rgba(255,214,200,0.85)'; ectx.lineWidth = 2 * (devicePixelRatio > 1 ? 1.5 : 1);
  ectx.beginPath();
  ecgHist.forEach((v, i) => { const x = (i / 89) * w, y = h - 6 - (v / 1.4) * (h - 12); i ? ectx.lineTo(x, y) : ectx.moveTo(x, y); });
  ectx.stroke();
}
let hintTimer = 0;
function hint(text, dur = 4) {
  const el = $('hint'); el.textContent = text; el.classList.add('show');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
}

function finishLevel() {
  if (state.done) return;
  state.done = true; state.mode = 'card';
  const t = state.time;
  let stars = t <= L.par ? 3 : t <= L.par * 1.5 ? 2 : 1;
  if (L.clot) stars = clamp(stars - Math.floor(state.missed / 2), 1, 3);
  state.results[state.level] = { t, stars };
  $('card-title').textContent = L.clot ? 'Clot cleared' : `${L.name} cleared`;
  $('card-time').textContent = `${t.toFixed(1)} s`;
  $('card-stars').innerHTML = [0, 1, 2].map((i) => `<span class="star ${i < stars ? 'on' : ''}"></span>`).join('');
  $('card-extra').textContent = L.clot ? `${state.caught} pieces caught, ${state.missed} escaped` : '';
  $('card-fact').textContent = L.fact;
  $('card-next').textContent = state.level < LEVELS.length - 1 ? 'Next' : 'Finish';
  show('card');
  Audio.cardOpen();
}
function show(id) {
  for (const s of ['title', 'card', 'end', 'science', 'hud']) $(s).classList.toggle('show', s === id || (s === 'hud' && id === 'hud'));
}

// ---------- flow ----------
function startLevel(i) {
  for (const h of LEVELS[i].hints || []) h.shown = false;
  loadLevel(i);
  state.mode = 'play'; state.phase = 'swim';
  show('hud');
  $('intro').classList.add('show');
  $('intro-name').textContent = L.name; $('intro-place').textContent = L.place;
  setTimeout(() => $('intro').classList.remove('show'), 2200);
}
$('play').addEventListener('click', () => { Audio.start(); startLevel(0); });
$('card-next').addEventListener('click', () => {
  if (state.level < LEVELS.length - 1) startLevel(state.level + 1);
  else {
    const tot = state.results.reduce((a, r) => a + (r ? r.t : 0), 0);
    const st = state.results.reduce((a, r) => a + (r ? r.stars : 0), 0);
    $('end-time').textContent = `${tot.toFixed(1)} s`;
    $('end-stars').textContent = `${st} of ${LEVELS.length * 3} stars`;
    const best = +localStorage.getItem('ts-best') || 0;
    if (!best || tot < best) localStorage.setItem('ts-best', tot.toFixed(1));
    $('end-best').textContent = best && best < tot ? `Best ${best.toFixed(1)} s` : 'New best';
    state.mode = 'end';
    loadLevel(3, true); state.restored = true; state.hp = 0; clotMat.userData.uDissolve.value = 1.05;
    state.mode = 'title';
    show('end');
  }
});
$('card-retry').addEventListener('click', () => startLevel(state.level));
$('again').addEventListener('click', () => startLevel(0));
$('sci-open').addEventListener('click', () => show('science'));
$('sci-open2').addEventListener('click', () => show('science'));
$('sci-close').addEventListener('click', () => show(state.results.length >= LEVELS.length && state.results[3] ? 'end' : 'title'));
$('pause').addEventListener('click', () => { state.mode = state.mode === 'play' ? 'paused' : 'play'; $('pause').classList.toggle('on', state.mode === 'paused'); $('paused').classList.toggle('show', state.mode === 'paused'); });
$('resume').addEventListener('click', () => $('pause').click());
$('quit').addEventListener('click', () => { $('paused').classList.remove('show'); $('pause').classList.remove('on'); loadLevel(0, true); state.mode = 'title'; show('title'); });

// ---------- input ----------
let pid = null, ox = 0, oy = 0;
const STICK = () => Math.min(innerWidth, innerHeight) * 0.13;
const pad = $('pad');
const knob = $('knob');
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'play' || pid !== null) return;
  pid = e.pointerId; ox = e.clientX; oy = e.clientY; input.active = true;
  pad.style.left = ox + 'px'; pad.style.top = oy + 'px'; pad.classList.add('show');
  knob.style.transform = 'translate(-50%,-50%)';
});
window.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pid) return;
  let dx = (e.clientX - ox) / STICK(), dy = -(e.clientY - oy) / STICK();
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  input.x = dx; input.y = dy;
  knob.style.transform = `translate(calc(-50% + ${dx * STICK() * 0.6}px), calc(-50% + ${-dy * STICK() * 0.6}px))`;
});
const endPtr = (e) => { if (e.pointerId !== pid) return; pid = null; input.x = input.y = 0; input.active = false; pad.classList.remove('show'); };
window.addEventListener('pointerup', endPtr); window.addEventListener('pointercancel', endPtr);
const fbtn = $('fold');
fbtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); input.fold = true; fbtn.setPointerCapture(e.pointerId); });
fbtn.addEventListener('pointerup', () => { input.fold = false; });
fbtn.addEventListener('pointercancel', () => { input.fold = false; });
window.addEventListener('keydown', (e) => { input.keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); if (e.code === 'Escape' && (state.mode === 'play' || state.mode === 'paused')) $('pause').click(); });
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') $('pause').click(); });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- resize / loop ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5);
  camera.aspect = w / h;
  camera.fov = w < h ? 74 : 62;
  camera.updateProjectionMatrix();
  ecg.width = 160 * Math.min(2, devicePixelRatio); ecg.height = 44 * Math.min(2, devicePixelRatio);
}
addEventListener('resize', resize);

let last = performance.now(), frames = 0, acc = 0, slow = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1;
  // adaptive quality: step down if we stay under ~45 fps
  frames++; acc += dt;
  if (acc > 1.5) {
    const fps = frames / acc; frames = 0; acc = 0;
    if (fps < 45 && !qs.get('gfx')) { slow++; if (slow >= 2) { slow = 0; if (tier === 'full') { tier = 'phone'; applyTier(); } else if (tier === 'phone') { tier = 'low'; applyTier(); } } } else slow = 0;
  }
  if (state.mode !== 'paused') {
    // fixed substeps keep physics stable on slow frames
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n; i++) step(dt / n);
  }
  finish.uniforms.uTime.value = now / 1000;
  finish.uniforms.uPulse.value = L && L.pulse === 'heart' ? Math.max(0, state.pulse - 0.5) : 0;
  finish.uniforms.uHurt.value = state.hurt;
  composer.render();
}

// test hooks
window.__ts = { hide: () => { rbc.visible = false; motes.visible = false; beam.visible = false; }, frags: () => frags, state, input, LEVELS, startLevel, finishLevel, setTier: (t) => { tier = t; applyTier(); }, renderer, step };

loadLevel(1, true);
applyTier();
show('title');
const best = +localStorage.getItem('ts-best');
if (best) $('best').textContent = `Best run ${best.toFixed(1)} s`;
requestAnimationFrame(loop);

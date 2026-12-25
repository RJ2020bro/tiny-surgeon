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
import { makeCellNormalMap, makeTissueMaps } from './textures.js';
import { makeKresling, FINISHES } from './robot.js';
import { Audio } from './audio.js';
import { Save } from './save.js';
import { drawAngio } from './angio.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const ROBOT_R = 0.11;
const PHYS_DT = 1 / 60;

// ---------- quality tiers ----------
// full: PBR materials, post-processing, shadows. phone/low: Blinn-Phong twins of every material (same look, a fraction
// of the shader cost), direct render, no shadow pass. Resolution scales with frame rate instead of rebuilding anything.
const isTouch = matchMedia('(pointer: coarse)').matches;
const qs = new URLSearchParams(location.search);
const TIERS = {
  full:  { post: true,  shadows: true,  dpr: 2,    cells: 800, motes: 650, radial: 96, lite: false },
  phone: { post: false, shadows: false, dpr: 1.5,  cells: 260, motes: 200, radial: 48, lite: true },
  low:   { post: false, shadows: false, dpr: 1.0,  cells: 160, motes: 0,   radial: 36, lite: true },
};
let gfxPref = qs.get('gfx') || Save.settings.gfx || 'auto';
const tier = gfxPref !== 'auto' ? gfxPref : (isTouch ? 'phone' : 'full');
const T = () => TIERS[tier];
const LITE = TIERS[tier].lite;
// Phong twin for phones: keeps colour, maps and a wet highlight, drops clearcoat/PBR cost.
function pbr(opts, spec = 0x3a2420, shin = 40) {
  if (!LITE) return new THREE.MeshPhysicalMaterial(opts);
  const o = { ...opts }; for (const k of ['roughness', 'clearcoat', 'clearcoatRoughness', 'metalness', 'sheen', 'sheenColor', 'sheenRoughness', 'iridescence']) delete o[k];
  return new THREE.MeshPhongMaterial({ ...o, specular: spec, shininess: shin });
}

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.4;
let dpr = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 40);
scene.fog = new THREE.FogExp2(0x1a0302, 0.09);
scene.background = new THREE.Color(0x0b0101);

let composer = null, bloom = null, finish = null;
function buildComposer() {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.3, 0.55, 0.92);
  composer.addPass(bloom);
  finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){ vec2 c = vUv - 0.5; vec2 off = c * dot(c,c) * 0.012; vec3 col;
        col.r = texture2D(tDiffuse, vUv + off).r; col.g = texture2D(tDiffuse, vUv).g; col.b = texture2D(tDiffuse, vUv - off).b;
        col += (h(vUv * 913.0 + fract(uTime)) - 0.5) * 0.012; gl_FragColor = vec4(col, 1.0); }`,
  });
  composer.addPass(finish);
  composer.addPass(new OutputPass());
}

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0x8a2418, 0x2a0504, 0.9);
scene.add(hemi);
const headlight = new THREE.SpotLight(0xfff1e0, 5.5, 0, 0.95, 1.0, 1.25);
headlight.shadow.camera.near = 0.05; headlight.shadow.camera.far = 12;
headlight.shadow.bias = -0.0004; headlight.shadow.radius = 3;
headlight.shadow.mapSize.set(1024, 1024);
scene.add(headlight, headlight.target);
const fill = new THREE.PointLight(0xff7a5c, 1.1, 0, 1.3);
scene.add(fill);

// ---------- tissue shading: wrap-lit subsurface glow + optional dissolve ----------
const uniformsShared = { uWrap: { value: new THREE.Vector3(0.75, 0.22, 0.18) }, uSSS: { value: 1.0 }, uPulse: { value: 0 }, uWaveS: { value: -99 }, uWaveA: { value: 0 } };
function tissue(mat, { pulse = false, dissolve = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformsShared);
    if (dissolve) sh.uniforms.uDissolve = mat.userData.uDissolve;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uPulse, uWaveS, uWaveA;\nvarying vec3 vObj;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position;\n${pulse ? 'transformed += normal * uPulse * 0.045; { float wd = uv.y / 1.1 - uWaveS; transformed -= normal * uWaveA * exp(-wd * wd * 0.6); }' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uWrap; uniform float uSSS;\nvarying vec3 vObj;\n${dissolve ? `uniform float uDissolve;
        float hash3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }` : ''}`)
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
for (const t of [cellTex.normal, cellTex.color]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
cellTex.color.colorSpace = THREE.SRGBColorSpace;
// other tissues are built the first time a stage needs them
const TEX = { cells: cellTex };
function tissueTex(kind) {
  if (!TEX[kind]) { const t = makeTissueMaps(kind, LITE ? 256 : 512); for (const x of [t.normal, t.color]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; } t.color.colorSpace = THREE.SRGBColorSpace; TEX[kind] = t; }
  return TEX[kind];
}

// ---------- vessel ----------
let L = null, path = null, vessel = null;
const world = new THREE.Group();
scene.add(world);

function samplePath(def) {
  const curve = new THREE.CatmullRomCurve3(def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const len = curve.getLength();
  const M = Math.ceil(len * 10);
  const fr = curve.computeFrenetFrames(M, false);
  const P = [], Tn = [], N = [], B = [];
  for (let i = 0; i <= M; i++) { P.push(curve.getPointAt(i / M)); Tn.push(fr.tangents[i]); N.push(fr.normals[i]); B.push(fr.binormals[i]); }
  return { len, M, P, T: Tn, N, B };
}
const mkFrame = () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() });
const _f = mkFrame();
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
    R += (r - R) * smooth(s0 - ramp, s0, s) * (1 - smooth(s0 + len, s0 + len + ramp, s));
  }
  if (L.clot) R *= 1 - 0.18 * smooth(L.clot.s - 6, L.clot.s, s);
  if (L.folds) R *= 1 - L.folds.depth * Math.pow(Math.max(0, Math.cos((s / L.folds.period) * TAU)), 6);
  return R;
}
// peristalsis: a ring of muscle squeezes the gut and travels toward the robot
const WAVE_SQ = 0.32;
const squeeze = (s) => (L.pulse === 'peri' ? 1 - WAVE_SQ * Math.exp(-Math.pow((s - state.waveS) / 1.3, 2)) : 1);
function plaqueAt(s, th) {
  let h = 0;
  for (const q of L.plaques) {
    const ds = (s - q.s) / q.w;
    if (ds > 3 || ds < -3) continue;
    const c = Math.cos(th - q.a);
    if (c <= 0) continue;
    h += q.h * Math.exp(-ds * ds) * Math.pow(c, q.p || 3);
  }
  return h;
}
const wallR = (s, th) => baseR(s) * squeeze(s) * (1 - plaqueAt(s, th));

const wallMat = tissue(pbr({
  color: 0xffffff, vertexColors: true, map: cellTex.color, normalMap: cellTex.normal, normalScale: new THREE.Vector2(0.45, 0.45),
  roughness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.14, side: THREE.BackSide,
}, 0x4a2a24, 70), { pulse: true });

// Wall colour: tissue, lesions (plaque, polyp, tumor) and their treated state, plus biofilm in the root canal.
function wallColour(col, v, s, th, b) {
  const lk = L.look; let r = lk.wall[0], g = lk.wall[1], bl = lk.wall[2];
  for (const q of L.plaques) {
    const ds = (s - q.s) / q.w; if (ds > 3 || ds < -3) continue;
    const c = Math.cos(th - q.a); if (c <= 0) continue;
    const k = clamp(q.h * Math.exp(-ds * ds) * Math.pow(c, q.p || 3) * (q.t ? 4 : 2.2), 0, 1);
    const tc = q.done ? lk.done : lk.lesion;
    r += (tc[0] - r) * k; g += (tc[1] - g) * k; bl += (tc[2] - bl) * k;
  }
  if (b > 0) { const k = clamp(b * 1.2, 0, 1), lc = lk.lesion; r += (lc[0] - r) * k; g += (lc[1] - g) * k; bl += (lc[2] - bl) * k; }
  col[v * 3] = r; col[v * 3 + 1] = g; col[v * 3 + 2] = bl;
}
// Biofilm thickness per wall vertex (root canal). Scrubbing lowers it; colours are refreshed row by row.
let bio = null, bio0 = 0, bioLeft = 0, bioDirty = [1e9, -1];
function initBiofilm() {
  bio = null; bio0 = bioLeft = 0;
  if (!L.biofilm) return;
  const radial = T().radial, M = path.M;
  bio = new Float32Array((M + 1) * (radial + 1));
  for (let i = 0; i <= M; i++) {
    const s = (i / M) * path.len;
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * TAU; let b = 0;
      for (const p of L.biofilm) {
        const ds = (s - p.s) / (p.w / 2); if (ds > 1.2 || ds < -1.2) continue;
        let da = Math.abs(th - p.a) % TAU; if (da > Math.PI) da = TAU - da; da /= p.span / 2;
        b = Math.max(b, clamp((1 - ds * ds - da * da) * 2.6 * (0.8 + 0.2 * Math.sin(th * 9 + s * 6)), 0, 1));
      }
      bio[i * (radial + 1) + j] = b; bio0 += b;
    }
  }
  bioLeft = bio0;
}
function refreshBioColours() {
  if (bioDirty[1] < 0 || !vessel) return;
  const radial = T().radial, a = vessel.geometry.attributes.color, col = a.array;
  const i0 = Math.max(0, bioDirty[0]), i1 = Math.min(path.M, bioDirty[1]);
  for (let i = i0; i <= i1; i++) { const s = (i / path.M) * path.len; for (let j = 0; j <= radial; j++) { const v = i * (radial + 1) + j; wallColour(col, v, s, (j / radial) * TAU, bio[v]); } }
  a.clearUpdateRanges(); a.addUpdateRange(i0 * (radial + 1) * 3, (i1 - i0 + 1) * (radial + 1) * 3); a.needsUpdate = true;
  bioDirty = [1e9, -1];
}
function buildVessel() {
  if (vessel) { world.remove(vessel); vessel.geometry.dispose(); }
  const radial = T().radial, M = path.M, n = (M + 1) * (radial + 1);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const f = mkFrame();
  let v = 0;
  for (let i = 0; i <= M; i++) {
    const s = (i / M) * path.len;
    frameAt(s, f);
    const Rb = baseR(s);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * TAU, pl = plaqueAt(s, th), r = Rb * (1 - pl * (1 + 0.05 * Math.sin(j * 1.7 + i * 0.9)));
      const c = Math.cos(th), sn = Math.sin(th);
      pos[v * 3] = f.p.x + (f.n.x * c + f.b.x * sn) * r;
      pos[v * 3 + 1] = f.p.y + (f.n.y * c + f.b.y * sn) * r;
      pos[v * 3 + 2] = f.p.z + (f.n.z * c + f.b.z * sn) * r;
      uv[v * 2] = (j / radial) * 9; uv[v * 2 + 1] = s * 1.1;
      wallColour(col, v, s, th, bio ? bio[v] : 0);
      v++;
    }
  }
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(M * radial * 6);
  let q = 0;
  for (let i = 0; i < M; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx[q++] = a; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b; idx[q++] = a + 1; idx[q++] = b + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const nr = g.attributes.normal; // weld seam normals
  for (let i = 0; i <= M; i++) {
    const a = i * (radial + 1), b = a + radial;
    const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1;
    nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
  }
  vessel = new THREE.Mesh(g, wallMat);
  vessel.receiveShadow = true;
  world.add(vessel);
}

// ---------- red blood cells ----------
function rbcGeometry() {
  const pts = [], n = 10; // Evans–Fung biconcave profile
  const zf = (x) => 0.5 * Math.sqrt(Math.max(0, 1 - x * x)) * (0.207 + 2.003 * x * x - 1.123 * x * x * x * x);
  for (let i = 0; i <= n; i++) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(Math.max(x, 1e-4), zf(x))); }
  for (let i = n; i >= 0; i--) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(Math.max(x, 1e-4), -zf(x))); }
  const g = new THREE.LatheGeometry(pts, 18);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}
const RBC_GEO = rbcGeometry();
const rbcMat = tissue(pbr({ color: 0x9a0e0a, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.2 }, 0x3a1612, 36));
let rbc = null, cells = [];
const camWorld = new THREE.Vector3();
function buildCells() {
  if (rbc) { world.remove(rbc); rbc.dispose(); }
  const count = T().cells;
  rbc = new THREE.InstancedMesh(RBC_GEO, rbcMat, count);
  rbc.castShadow = true; rbc.frustumCulled = false;
  cells = [];
  for (let i = 0; i < count; i++) cells.push(newCell(state.s - 3 + Math.random() * 25));
  world.add(rbc);
}
function newCell(s) {
  return { s, rr: Math.sqrt(Math.random()) * 0.9, th: Math.random() * TAU,
    ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
    ang: Math.random() * TAU, spin: (Math.random() - 0.5) * 3, sc: 0.055 + Math.random() * 0.012 };
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _sv = new THREE.Vector3();
const _bf = mkFrame();
function updateCells(dt) {
  const pulse = state.pulse;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    c.s -= flowAt(c.s, c.rr) * 0.97 * dt;
    c.ang += c.spin * dt * (0.5 + pulse);
    if (c.s < state.s - 3.5 || c.s > state.s + 24) Object.assign(c, newCell(c.s < state.s ? state.s + 20 + Math.random() * 4 : state.s - 3 + Math.random()));
    frameAt(c.s, _bf);
    let r = c.rr * (baseR(c.s) - 0.07), th = c.th;
    const ds = c.s - state.s;
    if (ds < 0.35 && ds > -0.35) { // keep cells out of the robot
      const lx = r * Math.cos(th), ly = r * Math.sin(th), dx = lx - state.x, dy = ly - state.y, d = Math.hypot(dx, dy);
      if (d < 0.2) { const k = (0.2 - d) / (d + 1e-4); r = Math.hypot(lx + dx * k, ly + dy * k); th = Math.atan2(ly + dy * k, lx + dx * k); }
    }
    _v.copy(_bf.p).addScaledVector(_bf.n, Math.cos(th) * r).addScaledVector(_bf.b, Math.sin(th) * r);
    _q.setFromAxisAngle(c.ax, c.ang);
    _sv.setScalar(c.sc * smooth(0.18, 0.5, _v.distanceTo(camWorld)));
    _m.compose(_v, _q, _sv);
    rbc.setMatrixAt(i, _m);
  }
  rbc.instanceMatrix.needsUpdate = true;
}

// ---------- plasma motes (catch the headlight) ----------
const MAX_MOTES = 650;
const moteGeo = new THREE.BufferGeometry();
const moteData = new Float32Array(MAX_MOTES * 3);
moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_MOTES * 3), 3));
const moteMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uLightPos: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() }, uSize: { value: 1 } },
  vertexShader: `uniform vec3 uLightPos, uLightDir; uniform float uSize; varying float vI;
    void main(){ vec3 d = position - uLightPos; float t = dot(d, uLightDir); float r = length(d - uLightDir * t);
      vI = smoothstep(t*0.75+0.05, t*0.3, r) * step(0.0, t) * exp(-t*0.35);
      vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * 9.0 / -mv.z; }`,
  fragmentShader: `varying float vI; void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5));
      gl_FragColor = vec4(vec3(1.0,0.62,0.48) * vI * a * 0.55, 1.0); }`,
});
const motes = new THREE.Points(moteGeo, moteMat);
motes.frustumCulled = false;
world.add(motes);
let moteCount = 0;
function resetMotes() {
  moteCount = T().motes;
  moteGeo.setDrawRange(0, moteCount);
  for (let i = 0; i < moteCount; i++) { moteData[i * 3] = state.s - 2 + Math.random() * 14; moteData[i * 3 + 1] = Math.sqrt(Math.random()) * 0.92; moteData[i * 3 + 2] = Math.random() * TAU; }
}
function updateMotes(dt) {
  const a = moteGeo.attributes.position.array;
  for (let i = 0; i < moteCount; i++) {
    let s = moteData[i * 3]; const rr = moteData[i * 3 + 1], th = moteData[i * 3 + 2];
    s -= flowAt(s, rr) * dt;
    if (s < state.s - 2) s = state.s + 10 + Math.random() * 3;
    moteData[i * 3] = s;
    frameAt(s, _bf);
    const r = rr * baseR(s) * 0.95, c = Math.cos(th), sn = Math.sin(th);
    a[i * 3] = _bf.p.x + (_bf.n.x * c + _bf.b.x * sn) * r;
    a[i * 3 + 1] = _bf.p.y + (_bf.n.y * c + _bf.b.y * sn) * r;
    a[i * 3 + 2] = _bf.p.z + (_bf.n.z * c + _bf.b.z * sn) * r;
  }
  if (moteCount) moteGeo.attributes.position.needsUpdate = true;
}

// ---------- light shaft + robot ----------
const beamGeo = new THREE.ConeGeometry(0.75, 3.2, 32, 1, true);
beamGeo.translate(0, -1.6, 0); beamGeo.rotateX(-Math.PI / 2);
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uI: { value: 0.11 } },
  vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z / 3.2; vec4 mv = modelViewMatrix*vec4(position,1.0);
    vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform float uI; varying float vZ; varying vec3 vN, vV; void main(){
    float a = pow(abs(dot(vN, vV)), 2.0) * (1.0 - vZ) * (1.0 - vZ) * smoothstep(0.0, 0.08, vZ);
    gl_FragColor = vec4(vec3(1.0, 0.55, 0.42) * a * uI, 1.0); }`,
});
const beam = new THREE.Mesh(beamGeo, beamMat);

const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `varying vec3 vD; void main(){ float ring = exp(-pow(vD.z*2.2,2.0));
    vec3 c = mix(vec3(0.05,0.004,0.003), vec3(0.75,0.12,0.08), ring) + vec3(2.2,1.8,1.5) * pow(max(0.0, vD.z), 24.0);
    gl_FragColor = vec4(c, 1.0); }` })));
const envTex = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.02).texture;

const robot = makeKresling(envTex);
robot.setFinish(Save.data.finish);
// the ghost: your best run on this stage, drawn as a wireframe robot to race
const ghost = makeKresling(envTex, { ghost: true });
ghost.group.visible = false;
robot.group.add(beam);
beam.position.z = 0.17;
world.add(robot.group, ghost.group);

// ---------- valves ----------
const valveMat = tissue(pbr({
  color: 0xc06050, vertexColors: true, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false,
}, 0x50302a, 60));
let valves = [];
const VU = 18, VV = 8;
function buildValves() {
  for (const v of valves) for (const m of v.meshes) { world.remove(m); m.geometry.dispose(); }
  valves = [];
  for (const sv of L.valves || []) {
    const meshes = [];
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(1, 1, VU, VV);
      const vc = new Float32Array((VU + 1) * (VV + 1) * 3);
      for (let jv = 0, k = 0; jv <= VV; jv++) for (let iu = 0; iu <= VU; iu++, k++) {
        const w = jv / VV, pocket = 0.35 + 0.65 * Math.pow(w, 0.8);
        vc[k * 3] = pocket; vc[k * 3 + 1] = pocket * (0.7 + 0.5 * w); vc[k * 3 + 2] = pocket * (0.65 + 0.5 * w);
      }
      g.setAttribute('color', new THREE.BufferAttribute(vc, 3));
      const m = new THREE.Mesh(g, valveMat);
      m.frustumCulled = false; m.userData.side = side;
      world.add(m); meshes.push(m);
    }
    valves.push({ s: sv, meshes, open: 0, drawn: -1 });
  }
}
const _vf = mkFrame();
function updateValveMeshes() {
  for (const v of valves) {
    const near = Math.abs(v.s - state.s) < 16;
    for (const m of v.meshes) m.visible = near;
    if (!near || Math.abs(v.open - v.drawn) < 0.01) continue;
    v.drawn = v.open;
    const R = baseR(v.s) * 0.995;
    for (const m of v.meshes) {
      const side = m.userData.side, a = m.geometry.attributes.position;
      let k = 0;
      for (let jv = 0; jv <= VV; jv++) for (let iu = 0; iu <= VU; iu++) {
        const w = jv / VV, ph = (iu / VU) * Math.PI, cx = Math.cos(ph), sy = Math.sin(ph);
        const ax = R * cx, ay = side * R * sy, az = 0.55 * R * sy;
        const fx = R * cx * 0.97, fy = side * (0.012 + v.open * R * 0.55 * sy), fz = -0.25 * R;
        let x = ax + (fx - ax) * w, y = ay + (fy - ay) * w, z = az + (fz - az) * w;
        const billow = Math.sin(Math.PI * w) * sy * R * (0.42 - 0.2 * v.open);
        y -= side * billow * 0.6; z += billow;
        frameAt(v.s + z, _vf);
        _v.copy(_vf.p).addScaledVector(_vf.n, x).addScaledVector(_vf.b, y);
        a.setXYZ(k++, _v.x, _v.y, _v.z);
      }
      a.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }
}

// ---------- white blood cells (leukocytes roll along the wall) ----------
const wbcGeo = (() => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4)); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const n = 0.06 * Math.sin(_v.x * 13) * Math.sin(_v.y * 11) * Math.sin(_v.z * 12) + 0.04 * Math.sin(_v.x * 29 + _v.z * 23);
    _v.multiplyScalar(1 + n); p.setXYZ(i, _v.x, _v.y, _v.z); } g.computeVertexNormals(); return g; })();
const wbcMat = tissue(pbr({ color: 0xe8c8bc, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3 }, 0x403030, 30));
let wbcs = [];
const WBC_R = 0.17;
function buildWBC() {
  for (const w of wbcs) world.remove(w.mesh);
  wbcs = (L.wbc || []).map((w) => {
    const mesh = new THREE.Mesh(wbcGeo, wbcMat);
    mesh.scale.setScalar(WBC_R);
    world.add(mesh);
    return { s: w.s, a: w.a, mesh, rot: 0, hit: 0 };
  });
}
function wbcLocal(w) { const r = wallR(w.s, w.a) - WBC_R * 0.85; return [Math.cos(w.a) * r, Math.sin(w.a) * r]; }

// ---------- clot ----------
let clot = null, frags = [];
const clotMat = tissue(pbr({
  color: 0x6a0d0a, vertexColors: true, roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.25, normalMap: cellTex.normal, normalScale: new THREE.Vector2(1.6, 1.6),
}, 0x6a3a34, 80), { dissolve: true });
clotMat.userData.uDissolve = { value: 0 };
function noisy(g, amt, seed, withColor) {
  const p = g.attributes.position, cols = withColor ? new Float32Array(p.count * 3) : null;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const n = Math.sin(_v.x * 5.1 + seed) * Math.sin(_v.y * 4.3 + seed * 2) * Math.sin(_v.z * 6.7 + seed * 3) + 0.5 * Math.sin(_v.x * 11 + _v.y * 9 + seed);
    _v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, _v.x, _v.y, _v.z);
    if (cols) { // pale fibrin streaks through dark red clot
      const st = Math.pow(Math.max(0, Math.sin(_v.x * 9 + Math.sin(_v.y * 5 + seed) * 2.5 + _v.z * 3)), 6);
      const f = st * (0.5 + 0.5 * Math.sin(_v.y * 13 + seed));
      cols[i * 3] = 1 + f * 1.6; cols[i * 3 + 1] = 1 + f * 4.5; cols[i * 3 + 2] = 1 + f * 4.0;
    }
  }
  if (cols) g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
const fragMat = pbr({ color: 0x9a1812, vertexColors: true, emissive: 0x5a0c08, roughness: 0.4, clearcoat: 0.8 }, 0x8a5048, 70);
const fragGeo = noisy(mergeVertices(new THREE.IcosahedronGeometry(1, 3)), 0.25, 1.7, true);
const CLOT_GAP = 2.05;
function buildClot() {
  if (clot) { world.remove(clot); clot.geometry.dispose(); clot = null; }
  for (const f of frags) world.remove(f.mesh);
  frags = [];
  if (!L.clot) return;
  clot = new THREE.Mesh(noisy(mergeVertices(new THREE.IcosahedronGeometry(1, tier === 'full' ? 6 : 5)), 0.12, 3.1, true), clotMat);
  const R = baseR(L.clot.s);
  frameAt(L.clot.s, _bf);
  clot.position.copy(_bf.p);
  clot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(_bf.n, _bf.b, _bf.t));
  clot.scale.set(R * 1.05, R * 1.05, 1.6);
  clot.castShadow = true; clot.receiveShadow = true;
  clotMat.userData.uDissolve.value = 0;
  world.add(clot);
}

// ---------- catch sparks ----------
const SPARKS = 48;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(1e5), 3));
const sparkVel = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffd2b8, size: 0.05, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
sparks.frustumCulled = false;
world.add(sparks);
let sparkHead = 0, sparksLive = 0;
function burst(pos, n = 14, speed = 1.2) {
  const a = sparkGeo.attributes.position.array;
  for (let k = 0; k < n; k++) {
    const i = sparkHead++ % SPARKS;
    a[i * 3] = pos.x; a[i * 3 + 1] = pos.y; a[i * 3 + 2] = pos.z;
    _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
    sparkVel[i * 3] = _v.x; sparkVel[i * 3 + 1] = _v.y; sparkVel[i * 3 + 2] = _v.z; sparkLife[i] = 0.5 + Math.random() * 0.3;
  }
  sparksLive = 1;
}
function updateSparks(dt) {
  if (!sparksLive) return;
  const a = sparkGeo.attributes.position.array;
  let live = 0;
  for (let i = 0; i < SPARKS; i++) {
    if (sparkLife[i] <= 0) { a[i * 3 + 1] = 1e5; continue; }
    live++; sparkLife[i] -= dt;
    a[i * 3] += sparkVel[i * 3] * dt; a[i * 3 + 1] += sparkVel[i * 3 + 1] * dt; a[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
    sparkVel[i * 3] *= 0.92; sparkVel[i * 3 + 1] *= 0.92; sparkVel[i * 3 + 2] *= 0.92;
  }
  sparksLive = live;
  sparkGeo.attributes.position.needsUpdate = true;
}

// ---------- daily challenge: one stage a day with a twist, same for everyone on that date ----------
const MODS = [
  { id: 'current', name: 'Strong current', flow: 1.3 },
  { id: 'dark', name: 'Low light', fog: 1.8 },
  { id: 'heavy', name: 'Heavy robot', thrust: 0.85 },
  { id: 'rush', name: 'Rush', par: 0.8, thrust: 1.12 },
  { id: 'surge', name: 'Big heart', flow: 1.15, thrust: 1.05 },
];
const MOD = { flow: 1, fog: 1, thrust: 1, par: 1 };
function todayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function dailyPick(key) { let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return { lv: h % 4, mod: MODS[(h >>> 3) % MODS.length] }; }
function setMod(m) { Object.assign(MOD, { flow: 1, fog: 1, thrust: 1, par: 1 }, m || {}); }

// ---------- flow ----------
function pulseAt(t) {
  if (!L) return 0.6;
  if (L.pulse === 'peri') return 0.25 + Math.exp(-Math.pow((state.s - state.waveS) / 2.5, 2));
  if (L.pulse === 'none') return L.base || 0.3;
  if (L.pulse === 'breath') return 0.5 + 0.5 * Math.sin((t / 4.2) * TAU);
  const ph = (t / L.beat) % 1; // cardiac: systolic upstroke, dicrotic notch, long diastole
  return (L.base || 0.18) + Math.exp(-Math.pow((ph - 0.12) / 0.07, 2)) + 0.25 * Math.exp(-Math.pow((ph - 0.36) / 0.05, 2));
}
function flowAt(s, rr) {
  // Poiseuille: u = Umax (1 - r²/R²); continuity in narrowings: Umax ∝ (R0/R)²
  const k = L.R / baseR(s);
  if (L.pulse === 'peri') return MOD.flow * L.umax * (0.12 + 1.1 * Math.exp(-Math.pow((s - state.waveS - 0.6) / 1.8, 2))) * (1 - rr * rr);
  return MOD.flow * L.umax * k * k * state.pulse * (state.restored ? 2.2 : 1) * (1 - rr * rr);
}

// ---------- state ----------
const state = {
  mode: 'title', level: 0, t: 0, s: 2, x: 0, y: 0, vx: 0, vy: 0, vs: 0, pulse: 0.5, time: 0,
  fold: 0, folding: false, snapV: 0, hp: 100, caught: 0, missed: 0, restored: false, hurt: 0, blocked: 0, spin: 0, done: false,
  phase: 'swim', nextFrag: 2, shake: 0, kick: 0, hits: 0, snaps: 0, run: [], chain: true,
  waveS: 20, done_n: 0, missedT: 0, ammo: 0, cool: 0, wasDown: false, bubT: 0, grabbing: false,
};
const input = { x: 0, y: 0, fold: false, keys: {} };

function loadLevel(i, attract = false) {
  L = LEVELS[i];
  path = samplePath(L);
  Object.assign(state, { level: i, s: attract ? 6 : 1.5, x: attract ? 0.12 : 0, y: attract ? -0.15 : 0, vx: 0, vy: 0, vs: 0, time: 0, fold: 0, folding: false, snapV: 0,
    hp: 100, caught: 0, missed: 0, restored: false, hurt: 0, blocked: 0, done: false, nextFrag: 2, phase: 'swim', shake: 0, kick: 0, hits: 0, snaps: 0,
    rec: [], streak: 0, cleanMs: 0, hitstop: 0, ghostG: attract ? null : (state.daily ? null : Save.ghost(i)), waveS: 16, done_n: 0, missedT: 0, ammo: L.ammo || 0, cool: 0, wasDown: false, bubT: 0, grabbing: false });
  for (const q of L.plaques) { if (q.h0 === undefined) q.h0 = q.h; q.h = q.h0; q.done = false; q.missed = false; }
  scene.fog.density = L.fog * MOD.fog;
  const lk = L.look;
  scene.fog.color.setHex(lk.fog); scene.background.setHex(lk.bg); hemi.color.setHex(lk.sky); hemi.groundColor.setHex(lk.ground); fill.color.setHex(lk.fill);
  uniformsShared.uWaveA.value = 0; uniformsShared.uWaveS.value = -99;
  const tt = tissueTex(lk.skin || 'cells'), tr = lk.tex || 1;
  tt.color.repeat.set(tr, tr); tt.normal.repeat.set(tr, tr); wallMat.map = tt.color; wallMat.normalMap = tt.normal;
  wallMat.normalScale.setScalar(lk.bumpy || 0.45);
  initBiofilm();
  buildVessel(); buildCells(); rbc.visible = !!lk.rbc; buildValves(); buildWBC(); buildClot(); buildBeacons(); clearPellets(); resetMotes();
  for (const h of L.hints || []) h.shown = attract;
  $('fold').classList.toggle('show', !attract);
  $('fold').querySelector('span').textContent = L.action; $('fold').setAttribute('aria-label', L.action.toLowerCase());
  $('ecg').classList.toggle('show', L.pulse === 'heart' && !attract);
  $('clot-hp').classList.toggle('show', L.op !== 'clot' && !attract);
  $('stage-chip').textContent = `${i + 1}/${LEVELS.length} · ${L.name}`;
  camInit = false;
}

// ---------- physics (fixed step) ----------
function physics(h) {
  state.t += h;
  state.pulse = pulseAt(state.t);
  const playing = state.mode === 'play';
  if (playing) {
    state.time += h;
    if (state.rec.length < state.time * 30 - 2) state.rec.push(Math.round(state.s * 100), Math.round(state.x * 1000), Math.round(state.y * 1000));
  }

  // steering: joystick in screen space -> vessel cross-section
  let jx = input.x, jy = input.y;
  const k = input.keys;
  if (k.ArrowLeft || k.KeyA) jx -= 1; if (k.ArrowRight || k.KeyD) jx += 1;
  if (k.ArrowUp || k.KeyW) jy += 1; if (k.ArrowDown || k.KeyS) jy -= 1;
  const jl = Math.hypot(jx, jy); if (jl > 1) { jx /= jl; jy /= jl; }
  if (!playing) { jx = Math.cos(state.t * 0.31) * 0.6; jy = Math.sin(state.t * 0.23) * 0.6; }
  frameAt(state.s, _bf);
  const cr = _v.set(1, 0, 0).applyQuaternion(camera.quaternion), cu = _sv.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const wx = cr.x * jx + cu.x * jy, wy = cr.y * jx + cu.y * jy, wz = cr.z * jx + cu.z * jy;
  const LAT = 2.4;
  state.vx += ((wx * _bf.n.x + wy * _bf.n.y + wz * _bf.n.z) * LAT - state.vx) * Math.min(1, h * 13);
  state.vy += ((wx * _bf.b.x + wy * _bf.b.y + wz * _bf.b.z) * LAT - state.vy) * Math.min(1, h * 13);

  const down = playing && (input.fold || !!k.Space);
  const pressed = down && !state.wasDown; state.wasDown = down;
  if (playing) operate(h, down, pressed);
  // fold / snap (Kresling bistable spring)
  if (playing && L.fold && down) { state.folding = true; state.fold = Math.min(1, state.fold + h / 0.7); }
  else if (state.folding) {
    state.folding = false;
    if (state.fold > 0.25) {
      const perfect = $('fold').classList.contains('cue') && state.fold > 0.5;
      state.snapV = 15 * state.fold; state.kick = state.fold; Audio.snap(state.fold); if (state.fold > 0.5) state.snaps++;
      if (perfect) { pop('PERFECT SNAP', 'good'); state.snapV *= 1.15; }
      if (state.phase === 'drill' && state.hp > 0) { state.hp -= 9 * state.fold; spawnFrag(true); state.shake = 0.5; }
    }
    state.fold = 0;
  }
  state.snapV *= Math.exp(-h / 0.38);

  // lateral motion with wall collision
  let nx = state.x + state.vx * h, ny = state.y + state.vy * h;
  const lim = wallR(state.s, Math.atan2(ny, nx)) - ROBOT_R, r = Math.hypot(nx, ny);
  if (r > lim) { nx *= lim / r; ny *= lim / r; }
  state.x = nx; state.y = ny;

  // axial motion: thrust minus local flow
  const R = baseR(state.s);
  let vs = MOD.thrust * L.thrust * (state.folding || state.grabbing ? (L.op === 'scrub' ? 0.6 : 0.45) : 1) + state.snapV - flowAt(state.s, Math.min(Math.hypot(state.x, state.y) / R, 1));
  if (state.latch) vs = Math.min(vs, 0.1);
  if (state.mode === 'title') vs = 0.55;
  else if (!playing) vs = 0;
  state.vs = vs;
  let ns = state.s + vs * h;

  // valves: only the slit lets you through
  for (const v of valves) {
    v.open = smooth(0.48, 0.9, state.pulse) * 0.95 + 0.05;
    if (!(state.s <= v.s - 0.315 && ns > v.s - 0.32)) continue;
    const xr = clamp(state.x / R, -1, 1);
    const gap = v.open * R * 0.55 * Math.sqrt(1 - xr * xr) - ROBOT_R * 0.6;
    if (Math.abs(state.y) > gap) { ns = Math.min(ns, v.s - 0.32); if (playing && state.blocked <= 0) { state.blocked = 0.5; state.shake = 0.35; Audio.bump(); } }
  }
  // clot face
  if (L.clot && state.hp > 0) {
    const face = L.clot.s - CLOT_GAP;
    if (ns > face) { ns = face; if (state.phase !== 'drill' && playing) { state.phase = 'drill'; $('clot-hp').classList.add('show'); hint('Hold Drill, then let go to hit the clot. Catch every piece that breaks off.', 5); } }
  }
  if (playing && state.phase === 'drill' && state.hp > 0 && ns >= L.clot.s - CLOT_GAP - 0.05) state.hp -= h * 4;
  state.blocked -= h;
  state.s = clamp(ns, 0.6, path.len - 1);

  // leukocytes roll slowly downstream along the wall; bumping one knocks you back
  for (const w of wbcs) {
    w.s -= 0.35 * h * (0.6 + state.pulse); w.rot += h * 2.2; w.hit -= h;
    if (w.s < state.s - 4 && playing) { w.s = state.s + 16 + Math.random() * 6; w.a = Math.random() * TAU; }
    if (!playing) continue;
    const [lx, ly] = wbcLocal(w);
    const dx = state.x - lx, dy = state.y - ly, ds = state.s - w.s;
    if (Math.hypot(dx, dy, ds * 0.8) < WBC_R + ROBOT_R && w.hit <= 0) {
      w.hit = 0.8; state.hits++; state.snapV = -3.5; state.shake = 0.6; state.hurt = 0.7; Audio.bump();
      const dl = Math.hypot(dx, dy) || 1; state.vx += (dx / dl) * 2.5; state.vy += (dy / dl) * 2.5;
      if (state.hits === 1) hint('White blood cells roll along the wall. Steer around them.', 3.5);
    }
  }

  if (L.clot) physicsFrags(h, playing);
  if (pellets.length) physicsPellets(h);
  if (L.pulse === 'peri') { state.waveS -= 3.6 * h; if (state.waveS < state.s - 5) state.waveS = state.s + 17 + Math.random() * 4; }

  if (playing && !state.done) {
    if (!L.clot && state.s >= path.len - 2.5) finishLevel();
    if (L.clot && state.hp <= 0 && !state.restored) {
      state.restored = true; state.hp = 0; Audio.win(); state.shake = 0.4;
      hint('Flow restored.', 2.5); pop('FLOW RESTORED', 'big'); stop(0.25); flash();
      setTimeout(() => finishLevel(), 2600);
    }
  }
  if (playing && L.hints) for (const hh of L.hints) if (!hh.shown && state.s >= hh.s) { hh.shown = true; hint(hh.text, hh.dur || 4); }
}

// ---------- feel: callouts, hit-stop, flash ----------
let popTimer = 0;
function pop(text, kind = 'good') {
  const el = $('pop'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'show ' + kind;
  clearTimeout(popTimer); popTimer = setTimeout(() => { el.className = ''; }, kind === 'big' ? 1600 : 900);
}
const stop = (t) => { if (Save.settings.motion) state.hitstop = Math.max(state.hitstop, t); };
function flash() { const el = $('flash'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
const _gq = new THREE.Quaternion(), _gf = mkFrame();
function updateGhost() {
  const g = state.ghostG;
  const on = !!g && state.mode === 'play' && Save.settings.ghost !== false;
  ghost.group.visible = on; if (!on) return;
  const d = g.d, n = d.length / 3, u = Math.min(state.time * 10, n - 1.001);
  if (u < 0 || n < 2) { ghost.group.visible = false; return; }
  const i = Math.floor(u), k = u - i, a = i * 3, b = a + 3;
  const gs = (d[a] + (d[b] - d[a]) * k) / 100, gx = (d[a + 1] + (d[b + 1] - d[a + 1]) * k) / 1000, gy = (d[a + 2] + (d[b + 2] - d[a + 2]) * k) / 1000;
  frameAt(gs, _gf);
  ghost.group.position.copy(_gf.p).addScaledVector(_gf.n, gx).addScaledVector(_gf.b, gy);
  _rm.lookAt(ORIGIN, _neg.copy(_gf.t).negate(), _gf.b); _gq.setFromRotationMatrix(_rm); ghost.group.quaternion.copy(_gq);
  ghost.setFold(0, state.t * 6, 0);
  ghost.group.visible = ghost.group.position.distanceTo(camera.position) > 0.35;
  const lead = state.s - gs;
  $('ghosttag').textContent = `Best ${g.t.toFixed(1)} s · ${lead >= 0 ? 'ahead' : 'behind'}`;
  $('ghosttag').classList.toggle('behind', lead < 0);
}
// first run: show a thumb sliding left and right until the player has steered for a moment
let tutT = 0;
function tutorial(dt) {
  const el = $('tut');
  if (Save.data.tut || state.mode !== 'play' || state.level !== 0) { el.classList.remove('show'); return; }
  el.classList.toggle('show', state.time > 0.6);
  if (Math.hypot(input.x, input.y) > 0.35) tutT += dt;
  if (tutT > 0.5) { Save.setTop('tut', true); el.classList.remove('show'); }
}

// ---------- operations ----------
const tipLocal = (q) => { const r = wallR(q.s, q.a); return [Math.cos(q.a) * r, Math.sin(q.a) * r]; };
function targetsLeft() { return L.plaques.filter((q) => q.t && !q.done).length; }
function nearestTarget(maxAhead) {
  let best = null, bd = 1e9;
  for (const q of L.plaques) { if (!q.t || q.done || q.missed) continue; const d = q.s - state.s; if (d < -0.8 || d > maxAhead) continue; if (d < bd) { bd = d; best = q; } }
  return best;
}
function operate(h, down, pressed) {
  state.latch = false; state.grabbing = false;
  if (L.op === 'biopsy') {
    // hold to close the gripper; in reach of a polyp the robot anchors and the bite completes
    if (down) { state.grabbing = true; state.fold = Math.min(1, state.fold + h / 0.75); } else state.fold = Math.max(0, state.fold - h * 3);
    const q = nearestTarget(1);
    if (q) {
      const [tx, ty] = tipLocal(q), d = Math.hypot(state.x - tx, state.y - ty, (state.s - q.s) * 0.9);
      if (down && d < 0.5) {
        state.latch = true; state.vx += (tx - state.x) * h * 6; state.vy += (ty - state.y) * h * 6;
        if (state.fold >= 1) { q.done = true; q.h = q.h0 * 0.4; state.done_n++; state.fold = 0; Audio.catch(); Audio.snap(0.6); burst(robot.group.position, 16, 0.7); buildVessel();
          const n = L.plaques.filter((x) => x.t).length; pop(`SAMPLE ${state.done_n}/${n}`, 'good'); stop(0.12); flash(); if (!targetsLeft()) hint('All samples in. Head out.', 2.2); }
      }
    }
  } else if (L.op === 'deliver') {
    state.cool -= h;
    if (pressed && state.cool <= 0) {
      if (state.ammo > 0) { state.ammo--; state.cool = 0.35; firePellet(); Audio.snap(0.4); state.kick = 0.25; }
      else { hint('Out of capsules.', 2); Audio.miss(); state.cool = 1; }
    }
  } else if (L.op === 'scrub') {
    // hold to spin faster: the robot's iron-oxide surface breaks biofilm down where it touches the wall
    state.grabbing = down; state.fold += ((down ? 0.6 : 0) - state.fold) * Math.min(1, h * 8);
    const R = wallR(state.s, Math.atan2(state.y, state.x)) - ROBOT_R, r = Math.hypot(state.x, state.y);
    if (r > R - 0.05) scrubAt(h * (down ? 5 : 1.8), down);
  }
  // pass a target without treating it and it counts against you
  for (const q of L.plaques) if (q.t && !q.done && !q.missed && state.s > q.s + 1.4) {
    q.missed = true; state.missedT++; state.streak = 0; Audio.miss(); pop('MISSED', 'bad');
  }
}
function scrubAt(rate, spinning) {
  const radial = T().radial, M = path.M, th0 = Math.atan2(state.y, state.x);
  const R = baseR(state.s), dj = Math.ceil((0.24 / R / TAU) * radial);
  const i0 = Math.max(0, Math.floor(((state.s - 0.3) / path.len) * M)), i1 = Math.min(M, Math.ceil(((state.s + 0.3) / path.len) * M));
  const jc = Math.round((((th0 % TAU) + TAU) % TAU) / TAU * radial);
  let removed = 0;
  for (let i = i0; i <= i1; i++) for (let dd = -dj; dd <= dj; dd++) {
    const j = ((jc + dd) % radial + radial) % radial, v = i * (radial + 1) + j;
    const b = bio[v]; if (b <= 0) continue;
    const fall = 1 - Math.abs(dd) / (dj + 1), d = Math.min(b, rate * fall);
    bio[v] = b - d; removed += d;
    if (j === 0) bio[i * (radial + 1) + radial] = bio[v]; // seam twin
  }
  if (removed > 0) {
    const before = Math.floor(cleanFrac() * 4);
    bioLeft -= removed;
    const after = Math.floor(cleanFrac() * 4);
    if (after > before && after > 0) { pop(after === 4 ? 'SPOTLESS' : `${after * 25}% CLEAN`, after === 4 ? 'big' : 'good'); Audio.catch(); } bioDirty[0] = Math.min(bioDirty[0], i0); bioDirty[1] = Math.max(bioDirty[1], i1);
    state.bubT -= 1 / 60;
    if (state.bubT <= 0) { state.bubT = spinning ? 0.06 : 0.14; _v.copy(robot.group.position); burst(_v, 3, 0.45); Audio.fizz && Audio.fizz(); }
  }
}
const cleanFrac = () => (bio0 ? clamp(1 - bioLeft / bio0, 0, 1) : 1);
// drug capsules: fired forward, slowed by the local flow, stick to whatever wall they reach
const pelletMat = new THREE.SpriteMaterial({ map: sparks.material.map, color: 0x3dffc0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
let pellets = [];
const pelletPool = [];
function firePellet() {
  let spr = pelletPool.pop();
  if (!spr) { spr = new THREE.Sprite(pelletMat); spr.scale.setScalar(0.14); world.add(spr); }
  spr.visible = true;
  pellets.push({ s: state.s + 0.2, x: state.x, y: state.y, age: 0, spr });
}
function clearPellets() { for (const p of pellets) { p.spr.visible = false; pelletPool.push(p.spr); } pellets = []; }
function physicsPellets(h) {
  for (let i = pellets.length - 1; i >= 0; i--) {
    const p = pellets[i]; p.age += h;
    const R = baseR(p.s), rr = Math.min(1, Math.hypot(p.x, p.y) / R);
    p.s += (3.6 - flowAt(p.s, rr)) * h;
    const th = Math.atan2(p.y, p.x), rp = Math.hypot(p.x, p.y);
    let hit = null;
    for (const q of L.plaques) {
      if (q.t !== 'tumor' || q.done) continue;
      let da = Math.abs(th - q.a) % TAU; if (da > Math.PI) da = TAU - da;
      if (Math.abs(p.s - q.s) < q.w * 0.9 && da < 0.85 && (rp > wallR(p.s, th) - 0.08 || (rr > 0.3 && Math.abs(p.s - q.s) < 0.35))) { hit = q; break; }
    }
    const gone = p.age > 3 || p.s < state.s - 1.5 || (!hit && rp > wallR(p.s, th) - 0.03);
    if (hit) { hit.done = true; state.done_n++; state.streak++; Audio.catch(); burst(p.spr.position, 18, 0.9); buildVessel(); stop(0.1); flash();
      pop(state.streak > 1 ? `DIRECT HIT ×${state.streak}` : 'DIRECT HIT', 'good'); if (!targetsLeft()) hint('All tumors dosed.', 2); }
    else if (gone) state.streak = 0;
    if (hit || gone) { if (!hit) burst(p.spr.position, 4, 0.3); p.spr.visible = false; pelletPool.push(p.spr); pellets.splice(i, 1); }
  }
}
// target rings: a soft pulsing halo on each polyp or tumor still to treat
const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = '#fff'; x.lineWidth = 7; x.shadowColor = '#fff'; x.shadowBlur = 10; x.beginPath(); x.arc(64, 64, 46, 0, TAU); x.stroke();
  x.lineWidth = 3; x.globalAlpha = 0.5; x.beginPath(); x.arc(64, 64, 56, 0, TAU); x.stroke(); return new THREE.CanvasTexture(c); })();
const beaconMat = new THREE.SpriteMaterial({ map: ringTex, color: 0xf2b84a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 });
let beacons = [];
function buildBeacons() {
  for (const b of beacons) world.remove(b.spr);
  beacons = L.plaques.filter((q) => q.t).map((q) => { const spr = new THREE.Sprite(beaconMat); world.add(spr); return { q, spr }; });
}
function spawnFrag(big) {
  const s = L.clot.s - CLOT_GAP + 0.1, R = baseR(s);
  const rr = 0.1 + Math.random() * 0.6, th = Math.random() * TAU;
  const mesh = new THREE.Mesh(fragGeo, fragMat);
  mesh.scale.setScalar((big ? 0.07 : 0.05) + Math.random() * 0.03);
  world.add(mesh);
  frags.push({ s, x: Math.cos(th) * rr * R, y: Math.sin(th) * rr * R, mesh, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()), age: 0 });
}
function physicsFrags(h, playing) {
  if (playing && state.phase === 'drill' && state.hp > 0) {
    state.nextFrag -= h;
    if (state.nextFrag <= 0) { spawnFrag(false); state.nextFrag = 1.4 + Math.random() * 0.9; }
  }
  for (let i = frags.length - 1; i >= 0; i--) {
    const f = frags[i];
    f.age += h;
    const rr = Math.min(1, Math.hypot(f.x, f.y) / baseR(f.s));
    f.s -= flowAt(f.s, rr) * h * Math.min(1, 0.1 + f.age * 0.12); // loose pieces tumble slowly, then the stream takes them
    const dx = state.x - f.x, dy = state.y - f.y, dl = Math.hypot(dx, dy), ds = f.s - state.s;
    if (dl < 0.5 && ds > -1.6 && ds < 0.6) { f.x += dx * h * 7; f.y += dy * h * 7; f.s += (state.s - f.s) * h * 4; } // aspiration port
    if (dl < 0.17 && Math.abs(ds) < 0.45) {
      state.caught++; Audio.catch(); burst(f.mesh.position, 12, 0.8); pop('CAUGHT', 'small');
      world.remove(f.mesh); frags.splice(i, 1); continue;
    }
    if (f.s < state.s - 2.2) {
      state.missed++; state.hurt = 1; Audio.miss(); pop('ESCAPED', 'bad');
      world.remove(f.mesh); frags.splice(i, 1);
    }
  }
}

// ---------- visuals (once per frame) ----------
const _rq = new THREE.Quaternion(), _rm = new THREE.Matrix4(), ORIGIN = new THREE.Vector3(), _fwd = new THREE.Vector3(), _neg = new THREE.Vector3();
const camPos = new THREE.Vector3(); let camInit = false;
const _cf = mkFrame();
const vig = $('vignette');
let lastHurt = -1;
function visuals(dt) {
  uniformsShared.uPulse.value = L.pulse === 'heart' ? Math.max(0, state.pulse - 0.3) : 0;
  state.hurt = Math.max(0, state.hurt - dt * 1.5);
  state.shake = Math.max(0, state.shake - dt * 1.8);
  state.kick = Math.max(0, state.kick - dt * 2.5);

  // robot
  frameAt(state.s, _bf);
  robot.group.position.copy(_bf.p).addScaledVector(_bf.n, state.x).addScaledVector(_bf.b, state.y);
  _fwd.copy(_bf.t).addScaledVector(_bf.n, state.vx * 0.06).addScaledVector(_bf.b, state.vy * 0.06).normalize();
  _rm.lookAt(ORIGIN, _neg.copy(_fwd).negate(), _bf.b);
  _rq.setFromRotationMatrix(_rm);
  robot.group.quaternion.slerp(_rq, Math.min(1, dt * 10));
  state.spin += dt * (6 + Math.max(0, state.vs) * 4 + state.snapV * 2);
  robot.setFold(state.fold, state.spin, state.snapV);
  headlight.position.copy(robot.group.position).addScaledVector(_fwd, 0.17);
  headlight.target.position.copy(robot.group.position).addScaledVector(_fwd, 3);
  moteMat.uniforms.uLightPos.value.copy(robot.group.position);
  moteMat.uniforms.uLightDir.value.copy(_fwd);
  moteMat.uniforms.uSize.value = dpr * (isTouch ? 1.2 : 1);

  // camera
  const cs = state.s - (state.mode === 'title' ? 1.3 : 1.05);
  frameAt(cs, _cf);
  const Rc = baseR(cs);
  let ox = state.x * 0.8, oy = state.y * 0.8 + 0.42 * Rc;
  const lr = Math.hypot(ox, oy), lim = Rc * 0.72;
  if (lr > lim) { ox *= lim / lr; oy *= lim / lr; }
  _v.copy(_cf.p).addScaledVector(_cf.n, ox).addScaledVector(_cf.b, oy);
  if (!camInit) { camPos.copy(_v); camInit = true; }
  camPos.lerp(_v, Math.min(1, dt * 9));
  camera.position.copy(camPos);
  const shake = Save.settings.motion ? state.shake * 0.02 + (L.pulse === 'heart' ? Math.max(0, state.pulse - 0.6) * 0.004 : 0) : 0;
  if (shake) camera.position.addScaledVector(_cf.n, (Math.random() - 0.5) * shake).addScaledVector(_cf.b, (Math.random() - 0.5) * shake);
  camWorld.copy(camera.position);
  frameAt(state.s + 2.2, _cf);
  _sv.copy(_cf.p).addScaledVector(_cf.n, state.x * 0.6).addScaledVector(_cf.b, state.y * 0.6);
  camera.up.copy(_cf.b);
  camera.lookAt(_sv);
  const baseFov = innerWidth < innerHeight ? 74 : 62;
  const fov = baseFov + (Save.settings.motion ? state.kick * 9 + Math.min(4, Math.max(0, state.snapV) * 0.4) : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  fill.position.copy(camera.position).addScaledVector(_cf.t, -0.2);

  // world objects
  if (rbc.visible) updateCells(dt);
  updateMotes(dt);
  updateValveMeshes();
  for (const w of wbcs) {
    const near = Math.abs(w.s - state.s) < 18; w.mesh.visible = near; if (!near) continue;
    frameAt(w.s, _bf); const [lx, ly] = wbcLocal(w);
    w.mesh.position.copy(_bf.p).addScaledVector(_bf.n, lx).addScaledVector(_bf.b, ly);
    w.mesh.rotation.set(w.rot, w.rot * 0.7, 0);
  }
  for (const f of frags) {
    frameAt(f.s, _bf);
    f.mesh.position.copy(_bf.p).addScaledVector(_bf.n, f.x).addScaledVector(_bf.b, f.y);
    f.mesh.rotation.x += f.spin.x * dt * 2; f.mesh.rotation.y += f.spin.y * dt * 2;
  }
  if (clot) {
    const target = state.restored ? 1.05 : (1 - state.hp / 100) * 0.55, cur = clotMat.userData.uDissolve.value;
    clotMat.userData.uDissolve.value = cur + (target - cur) * Math.min(1, dt * (state.restored ? 1.2 : 4));
  }
  for (const b of beacons) {
    const q = b.q, ahead = q.s - state.s, on = !q.done && !q.missed && ahead > -0.5 && ahead < 14;
    b.spr.visible = on; if (!on) continue;
    frameAt(q.s, _bf); const [tx, ty] = tipLocal(q), k = 0.86;
    b.spr.position.copy(_bf.p).addScaledVector(_bf.n, tx * k).addScaledVector(_bf.b, ty * k);
    b.spr.scale.setScalar((q.t === 'tumor' ? 0.75 : 0.5) * (1 + 0.08 * Math.sin(state.t * 5)));
  }
  for (const p of pellets) { frameAt(p.s, _bf); p.spr.position.copy(_bf.p).addScaledVector(_bf.n, p.x).addScaledVector(_bf.b, p.y); }
  if (bio) refreshBioColours();
  if (L.pulse === 'peri') { uniformsShared.uWaveS.value = state.waveS; uniformsShared.uWaveA.value = WAVE_SQ * L.R * 0.9; }
  updateGhost();
  updateSparks(dt);
  const hq = Math.round(state.hurt * 20) / 20;
  if (hq !== lastHurt) { lastHurt = hq; vig.style.opacity = String(hq); }
}

// ---------- HUD (throttled to 20 Hz) ----------
let hudT = 0, radarTick = false;
const radar = $('radar'), rctx = radar.getContext('2d');
function updateHUD(dt) {
  hudT -= dt;
  if (hudT > 0) return;
  hudT = 1 / 20;
  const total = L.clot ? L.clot.s - CLOT_GAP : path.len - 2.5;
  $('bar-fill').style.transform = `scaleX(${clamp((state.s - 1.5) / (total - 1.5), 0, 1).toFixed(3)})`;
  $('timer').textContent = state.time.toFixed(1);
  $('fold').style.setProperty('--f', state.fold.toFixed(2));
  if (L.op === 'biopsy' || L.op === 'deliver') {
    const n = L.plaques.filter((q) => q.t).length;
    $('clot-fill').style.transform = `scaleX(${(state.done_n / n).toFixed(3)})`;
    $('caught').textContent = L.op === 'biopsy' ? `${state.done_n}/${n} samples` : `${state.done_n}/${n} tumors dosed · ${state.ammo} capsule${state.ammo === 1 ? '' : 's'}`;
  } else if (L.op === 'scrub') {
    const f = cleanFrac();
    $('clot-fill').style.transform = `scaleX(${f.toFixed(3)})`;
    $('caught').textContent = `${Math.round(f * 100)}% biofilm cleared`;
  }
  if (L.clot) {
    $('clot-fill').style.transform = `scaleX(${clamp(state.hp / 100, 0, 1).toFixed(3)})`;
    $('caught').textContent = `${state.caught} caught · ${state.missed} escaped`;
  }
  const back = state.vs < -0.05 && state.time > 1;
  $('flowtag').classList.toggle('show', back);
  laneGuide(back);
  foldCue();
  if (L.pulse === 'heart') drawECG();
  if ((radarTick = !radarTick)) drawRadar();
}
// When the stream is winning, point toward the roomiest stretch of wall, where the blood is slowest.
const _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3();
let backFor = 0;
function laneGuide(back) {
  backFor = back ? backFor + 1 / 20 : 0;
  const el = $('lane');
  const R = baseR(state.s), rr = Math.hypot(state.x, state.y) / R;
  if (backFor < 0.5 || rr > 0.72 || state.phase === 'drill' || state.latch) { el.classList.remove('show'); return; }
  let best = 0, bestR = -1;
  for (let a = 0; a < TAU; a += TAU / 16) { const w = wallR(state.s + 0.6, a); if (w > bestR) { bestR = w; best = a; } }
  if (rr > 0.15) { const cur = Math.atan2(state.y, state.x); if (wallR(state.s + 0.6, cur) > bestR * 0.9) best = cur; }
  frameAt(state.s, _bf);
  _p1.copy(robot.group.position).project(camera);
  _p2.copy(robot.group.position).addScaledVector(_bf.n, Math.cos(best) * 0.3).addScaledVector(_bf.b, Math.sin(best) * 0.3).project(camera);
  const x1 = (_p1.x * 0.5 + 0.5) * innerWidth, y1 = (-_p1.y * 0.5 + 0.5) * innerHeight;
  const ang = Math.atan2(-(_p2.y - _p1.y) * innerHeight, (_p2.x - _p1.x) * innerWidth);
  const d = 70;
  el.style.transform = `translate(${x1 + Math.cos(ang) * d}px, ${y1 + Math.sin(ang) * d}px) rotate(${ang}rad)`;
  el.classList.add('show');
}
// In the narrowing and at the clot, light up Fold at the moment a release would land between heartbeats.
function foldCue() {
  const el = $('fold');
  if (L.op === 'biopsy') { const q = nearestTarget(1); let on = false; if (q) { const [tx, ty] = tipLocal(q); on = Math.hypot(state.x - tx, state.y - ty, (state.s - q.s) * 0.9) < 0.5; } el.classList.toggle('cue', on); return; }
  if (L.op === 'deliver') {
    const q = nearestTarget(5.5); let on = false;
    if (q && q.s - state.s > 1.2 && state.ammo > 0) { let da = Math.abs(Math.atan2(state.y, state.x) - q.a) % TAU; if (da > Math.PI) da = TAU - da; on = da < 0.7 && Math.hypot(state.x, state.y) / baseR(state.s) > 0.35 && state.pulse < 0.5; }
    el.classList.toggle('cue', on); return;
  }
  if (L.op === 'scrub') { el.classList.remove('cue'); return; }
  if (!L.fold) return;
  const inSten = L.sten && state.s > L.sten.s0 - L.sten.ramp - 1.5 && state.s < L.sten.s0 + L.sten.len + 1;
  const ph = L.beat ? (state.t / L.beat) % 1 : 0;
  el.classList.toggle('cue', !!(inSten || state.phase === 'drill') && state.fold >= 0.55 && ph > 0.42 && ph < 0.95);
}
// Cross-section radar: where you are in the vessel and how fast the blood is at each point.
function drawRadar() {
  const S = radar.width, c = S / 2, sc = (S * 0.42) / (L.R * 1.05);
  rctx.clearRect(0, 0, S, S);
  const look = state.s + 0.8;
  frameAt(state.s, _bf);
  const cr = _v.set(1, 0, 0).applyQuaternion(camera.quaternion), cu = _sv.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const nX = _bf.n.dot(cr), nY = _bf.n.dot(cu), bX = _bf.b.dot(cr), bY = _bf.b.dot(cu);
  const P = (lx, ly) => [c + (lx * nX + ly * bX) * sc, c - (lx * nY + ly * bY) * sc];
  const Rb = baseR(look);
  const hot = Math.min(1, 0.35 + state.pulse * 0.5);
  const g = rctx.createRadialGradient(c, c, 0, c, c, Rb * sc);
  g.addColorStop(0, `rgba(255,${(150 + 60 * hot) | 0},120,${0.55 * hot + 0.2})`);
  g.addColorStop(0.7, 'rgba(190,50,40,0.28)');
  g.addColorStop(1, 'rgba(90,10,10,0.15)');
  rctx.beginPath();
  for (let i = 0; i <= 48; i++) { const th = (i / 48) * TAU, r = wallR(look, th); const [px, py] = P(Math.cos(th) * r, Math.sin(th) * r); i ? rctx.lineTo(px, py) : rctx.moveTo(px, py); }
  rctx.closePath(); rctx.fillStyle = g; rctx.fill();
  rctx.lineWidth = S / 60; rctx.strokeStyle = 'rgba(243,236,224,0.75)'; rctx.stroke();
  for (const v of valves) if (v.s > state.s - 0.4 && v.s - state.s < 3) { // valve slit
    rctx.beginPath();
    for (let i = 0; i <= 24; i++) { const xr = -1 + (2 * i) / 24, gp = v.open * Rb * 0.55 * Math.sqrt(1 - xr * xr); const [px, py] = P(xr * Rb, gp); i ? rctx.lineTo(px, py) : rctx.moveTo(px, py); }
    for (let i = 24; i >= 0; i--) { const xr = -1 + (2 * i) / 24, gp = v.open * Rb * 0.55 * Math.sqrt(1 - xr * xr); const [px, py] = P(xr * Rb, -gp); rctx.lineTo(px, py); }
    rctx.closePath(); rctx.strokeStyle = 'rgba(255,210,170,0.9)'; rctx.lineWidth = S / 80; rctx.stroke();
  }
  for (const w of wbcs) if (w.s > state.s - 0.5 && w.s - state.s < 4) { const [lx, ly] = wbcLocal(w); const [px, py] = P(lx, ly); rctx.beginPath(); rctx.arc(px, py, WBC_R * sc, 0, TAU); rctx.fillStyle = 'rgba(243,236,224,0.6)'; rctx.fill(); }
  for (const q of L.plaques) if (q.t && !q.done && !q.missed && q.s - state.s > -0.5 && q.s - state.s < 5) { const [tx, ty] = tipLocal(q); const [px, py] = P(tx * 0.9, ty * 0.9); rctx.beginPath(); rctx.arc(px, py, S / 22, 0, TAU); rctx.strokeStyle = '#f2b84a'; rctx.lineWidth = S / 45; rctx.stroke(); }
  for (const f of frags) { const [px, py] = P(f.x, f.y); rctx.beginPath(); rctx.arc(px, py, S / 40, 0, TAU); rctx.fillStyle = '#3d0a08'; rctx.fill(); rctx.strokeStyle = '#ffd2b8'; rctx.lineWidth = S / 90; rctx.stroke(); }
  const [rx, ry] = P(state.x, state.y);
  rctx.beginPath(); rctx.arc(rx, ry, ROBOT_R * sc, 0, TAU); rctx.fillStyle = '#f3ece0'; rctx.fill();
  rctx.lineWidth = S / 70; rctx.strokeStyle = '#22161b'; rctx.stroke();
}
const ecg = $('ecg'), ectx = ecg.getContext('2d'), ecgHist = [];
function drawECG() {
  ecgHist.push(state.pulse); if (ecgHist.length > 60) ecgHist.shift();
  const w = ecg.width, h = ecg.height;
  ectx.clearRect(0, 0, w, h);
  ectx.strokeStyle = 'rgba(243,236,224,0.85)'; ectx.lineWidth = h / 18;
  ectx.beginPath();
  ecgHist.forEach((v, i) => { const x = (i / 59) * w, y = h - h * 0.12 - (v / 1.4) * h * 0.76; i ? ectx.lineTo(x, y) : ectx.moveTo(x, y); });
  ectx.stroke();
}
let hintTimer = 0;
function hint(text, dur = 4) {
  const el = $('hint'); el.textContent = text; el.classList.add('show');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
}

// ---------- screens ----------
const SCREENS = ['title', 'card', 'end', 'science', 'settings', 'paused', 'garage'];
function show(id) {
  for (const s of SCREENS) $(s).classList.toggle('show', s === id);
  titleOn = id === 'title';
  if (titleOn) renderMap();
  $('hud').classList.toggle('show', id === 'hud');
}
function starsFor(i, t, missed) {
  const lv = LEVELS[i], par = lv.par * MOD.par;
  let st = t <= par ? 3 : t <= par * 1.5 ? 2 : 1;
  if (lv.op === 'clot') st -= Math.floor(missed / 2);
  else if (lv.op === 'scrub') st = Math.min(st, missed >= 0.9 ? 3 : missed >= 0.7 ? 2 : 1);
  else st -= missed;
  return clamp(st, 1, 3);
}
function scoreArg() { return L.op === 'clot' ? state.missed : L.op === 'scrub' ? cleanFrac() : state.missedT; }
let titleOn = true;
const starRow = (n, of = 3) => Array.from({ length: of }, (_, i) => `<span class="star ${i < n ? 'on' : ''}"></span>`).join('');

function finishLevel() {
  if (state.done) return;
  state.done = true; state.mode = 'card';
  const t = state.time, stars = starsFor(state.level, t, scoreArg());
  state.run[state.level] = { t, stars };
  const prev = Save.best(state.level);
  const starsBefore = Save.stars();
  let dailyBest = false;
  if (state.daily) dailyBest = Save.daily(state.daily.key, t);
  else {
    Save.record(state.level, t, stars);
    if (!prev || t < prev.t) Save.ghost(state.level, { t, d: state.rec });
  }
  const unlocked = FINISHES.filter((f) => f.need > starsBefore && f.need <= Save.stars());
  $('card-kicker').textContent = state.daily ? `Daily · ${state.daily.mod.name}` : `Stage ${state.level + 1} of ${LEVELS.length}`;
  const nT = L.plaques.filter((q) => q.t).length;
  $('card-title').textContent = { biopsy: state.done_n === nT ? 'Samples in' : 'Biopsy done', deliver: state.done_n === nT ? 'Tumors dosed' : 'Delivery done', scrub: cleanFrac() >= 0.9 ? 'Canal cleaned' : 'Root canal done', clot: 'Clot cleared' }[L.op];
  $('card-time').textContent = `${t.toFixed(1)} s`;
  $('card-best').textContent = state.daily ? (dailyBest ? 'Best today' : `Best today ${Save.daily(state.daily.key).toFixed(1)} s`) : prev && prev.t < t ? `Best ${prev.t.toFixed(1)} s` : prev ? `New best, ${(prev.t - t).toFixed(1)} s faster` : 'New best';
  $('card-unlock').textContent = unlocked.length ? `New robot finish: ${unlocked.map((f) => f.name).join(', ')}` : '';
  if (unlocked.length) setTimeout(() => Audio.win(), 400);
  $('card-stars').innerHTML = starRow(stars);
  $('card-extra').textContent = { clot: `${state.caught} pieces caught, ${state.missed} escaped`, biopsy: `${state.done_n} of ${nT} samples`, deliver: `${state.done_n} of ${nT} tumors · ${state.ammo} capsules left`, scrub: `${Math.round(cleanFrac() * 100)}% of the biofilm cleared` }[L.op];
  const par = L.par * MOD.par, d = par - t;
  $('card-fact').textContent = d >= 0 ? `${d.toFixed(1)} s under par.` : `${(-d).toFixed(1)} s over par. Three stars at ${par.toFixed(0)} s.`;
  if (L.op === 'clot' && state.snaps) $('card-extra').textContent += ` · ${state.snaps} snap${state.snaps > 1 ? 's' : ''}`;
  $('card-next').textContent = state.daily ? 'Back to map' : state.chain && state.level < LEVELS.length - 1 ? 'Next stage' : state.chain ? 'See results' : 'Back to map';
  show('card');
  Audio.cardOpen();
}
function nextStage() {
  if (state.daily || !state.chain) { loadLevel(1, true); state.mode = 'title'; show('title'); Audio.music(-1); return; }
  if (state.level < LEVELS.length - 1) return startLevel(state.level + 1);
  const tot = state.run.reduce((a, r) => a + (r ? r.t : 0), 0);
  const st = state.run.reduce((a, r) => a + (r ? r.stars : 0), 0);
  const prev = Save.data.bestRun;
  Save.run(tot);
  $('end-time').textContent = `${tot.toFixed(1)} s`;
  $('end-stars').innerHTML = starRow(st, LEVELS.length * 3);
  $('end-sum').textContent = `${st} of ${LEVELS.length * 3} stars`;
  $('end-list').innerHTML = LEVELS.map((lv, i) => { const r = state.run[i]; return `<li><b>${lv.name}</b><span>${r ? r.t.toFixed(1) + ' s' : '–'}</span><span class="st">${r ? '★'.repeat(r.stars) + '<i>' + '★'.repeat(3 - r.stars) + '</i>' : ''}</span></li>`; }).join('');
  $('end-best').textContent = prev && prev < tot ? `Best run ${prev.toFixed(1)} s` : 'New best run';
  state.shareText = `I did four micro-surgeries in Tiny Surgeon in ${tot.toFixed(1)} s with ${st}/${LEVELS.length * 3} stars.`;
  loadLevel(3, true); state.restored = true; state.hp = 0; clotMat.userData.uDissolve.value = 1.05;
  state.mode = 'title';
  show('end');
  $('best').textContent = `Best run ${Save.data.bestRun.toFixed(1)} s`;
}
function renderMap() {
  const brand = document.querySelector('#title .brand').getBoundingClientRect(), dock = document.querySelector('#title .dock').getBoundingClientRect();
  const pts = drawAngio($('angio'), { top: brand.bottom + 14, bot: dock.top - 8 });
  const box = $('markers'); box.innerHTML = '';
  let nextShown = false;
  LEVELS.forEach((lv, i) => {
    const b = Save.best(i), open = i === 0 || !!Save.best(i - 1);
    const el = document.createElement('button');
    el.className = 'mk' + (open ? '' : ' locked');
    if (open && !b && !nextShown) { el.classList.add('next'); nextShown = true; }
    el.disabled = !open;
    el.style.left = pts[i][0] + 'px'; el.style.top = pts[i][1] + 'px';
    el.innerHTML = `<span class="dot">${i + 1}</span><span class="lbl"><b></b><i></i></span>`;
    el.querySelector('b').textContent = lv.name;
    el.querySelector('i').textContent = b ? `${'★'.repeat(b.stars)}${'☆'.repeat(3 - b.stars)}  ${b.t.toFixed(1)} s` : open ? lv.place : 'Locked';
    el.setAttribute('aria-label', `Stage ${i + 1}: ${lv.name}`);
    el.addEventListener('click', () => { state.chain = false; Audio.start(); startLevel(i, null); });
    box.appendChild(el);
  });
  // labels sit right of their dot; when two dots are close vertically, flip the upper label to the left
  const els = [...box.children];
  for (let i = 0; i < els.length; i++) for (let j = 0; j < els.length; j++) {
    if (i === j) continue;
    const dy = pts[j][1] - pts[i][1];
    if (dy > 0 && dy < 46 && Math.abs(pts[j][0] - pts[i][0]) < 120) els[i].classList.add('left');
  }
  for (const el of els) { const r = el.querySelector('.lbl').getBoundingClientRect(); if (r.right > innerWidth - 6) el.classList.add('left'); }
  const done = LEVELS.every((_, i) => Save.best(i));
  $('play').textContent = done ? 'All four again' : Save.best(0) ? 'All four in a row' : 'Begin';
  const dk = todayKey(), db = Save.daily(dk), dp = dailyPick(dk);
  $('daily').innerHTML = `<b>Daily</b><span></span>`; $('daily').querySelector('span').textContent = db ? `${LEVELS[dp.lv].name} · ${db.toFixed(1)} s` : `${LEVELS[dp.lv].name} · ${dp.mod.name}`;
  $('garage-open').classList.toggle('dot', FINISHES.some((f) => f.need <= Save.stars() && f.need > 0) && !Save.data.seenGarage);
}

function startLevel(i, daily) {
  if (daily !== undefined) state.daily = daily;
  setMod(state.daily ? state.daily.mod : null);
  if (state.chain && i === 0 && !state.daily) state.run = [];
  loadLevel(i);
  state.mode = 'play';
  show('hud');
  $('intro-name').textContent = L.name; $('intro-place').textContent = state.daily ? `Daily · ${state.daily.mod.name}` : L.place;
  $('ghosttag').classList.toggle('show', !!state.ghostG && Save.settings.ghost !== false);
  Audio.music(state.level);
  $('intro').classList.add('show');
  setTimeout(() => $('intro').classList.remove('show'), 2000);
}
const on = (id, fn) => $(id).addEventListener('click', fn);
on('play', () => { Audio.start(); state.chain = true; startLevel(0, null); });
on('daily', () => { Audio.start(); const k = todayKey(), pk = dailyPick(k); state.chain = false; startLevel(pk.lv, { key: k, mod: pk.mod }); });
on('garage-open', () => { Save.setTop('seenGarage', true); renderGarage(); show('garage'); });
on('garage-close', () => show('title'));
function renderGarage() {
  const have = Save.stars(), box = $('swatches'); box.innerHTML = '';
  $('garage-stars').textContent = `${have} of 12 stars`;
  for (const f of FINISHES) {
    const b = document.createElement('button'), open = have >= f.need;
    b.className = 'sw' + (Save.data.finish === f.id ? ' on' : '') + (open ? '' : ' locked'); b.disabled = !open;
    b.innerHTML = `<i style="--c:#${f.color.toString(16).padStart(6, '0')};--k:#${f.coil.toString(16).padStart(6, '0')}"></i><b></b><span></span>`;
    b.querySelector('b').textContent = f.name; b.querySelector('span').textContent = open ? (Save.data.finish === f.id ? 'Fitted' : 'Fit') : `★ ${f.need}`;
    b.addEventListener('click', () => { Save.setTop('finish', f.id); robot.setFinish(f.id); Audio.snap(0.5); renderGarage(); });
    box.appendChild(b);
  }
}
on('card-next', () => nextStage());
on('card-retry', () => startLevel(state.level));
on('again', () => { state.chain = true; startLevel(0); });
on('end-menu', () => { loadLevel(1, true); show('title'); Audio.music(-1); });
on('share', async () => {
  const url = 'https://rj2020bro.github.io/tiny-surgeon/';
  try { if (navigator.share) { await navigator.share({ text: state.shareText, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${state.shareText} ${url}`); $('share').textContent = 'Copied'; } catch (e) { $('share').textContent = 'Could not copy'; }
});
let backTo = 'title';
for (const id of ['sci-open']) on(id, () => { backTo = $('end').classList.contains('show') ? 'end' : 'title'; show('science'); });
on('sci-close', () => show(backTo));
on('settings-open', () => { renderSettings(); show('settings'); });
on('settings-close', () => show('title'));
on('pause', () => togglePause());
on('resume', () => togglePause());
on('quit', () => { loadLevel(1, true); state.mode = 'title'; show('title'); Audio.music(-1); });
function togglePause() {
  if (state.mode === 'play') { state.mode = 'paused'; show('paused'); }
  else if (state.mode === 'paused') { state.mode = 'play'; show('hud'); last = performance.now(); }
}

// settings
function renderSettings() {
  const s = Save.settings;
  $('set-sound').checked = s.sound; $('set-motion').checked = s.motion; $('set-ghost').checked = s.ghost !== false;
  for (const b of document.querySelectorAll('#set-gfx button')) b.classList.toggle('on', b.dataset.v === gfxPref);
}
$('set-sound').addEventListener('change', (e) => { Save.set('sound', e.target.checked); Audio.setMuted(!e.target.checked); });
$('set-motion').addEventListener('change', (e) => Save.set('motion', e.target.checked));
$('set-ghost').addEventListener('change', (e) => Save.set('ghost', e.target.checked));
for (const b of document.querySelectorAll('#set-gfx button')) b.addEventListener('click', () => {
  gfxPref = b.dataset.v; Save.set('gfx', gfxPref);
  location.reload();
});
on('set-reset', () => { Save.reset(); $('set-reset').textContent = 'Progress cleared'; $('best').textContent = ''; });

// ---------- input ----------
let pid = null, ox0 = 0, oy0 = 0;
const STICK = () => Math.min(innerWidth, innerHeight) * 0.13;
const pad = $('pad'), knob = $('knob');
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'play' || pid !== null) return;
  pid = e.pointerId; ox0 = e.clientX; oy0 = e.clientY;
  pad.style.left = ox0 + 'px'; pad.style.top = oy0 + 'px'; pad.classList.add('show');
  knob.style.transform = 'translate(-50%,-50%)';
});
addEventListener('pointermove', (e) => {
  if (e.pointerId !== pid) return;
  let dx = (e.clientX - ox0) / STICK(), dy = -(e.clientY - oy0) / STICK();
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  input.x = dx; input.y = dy;
  knob.style.transform = `translate(calc(-50% + ${dx * STICK() * 0.6}px), calc(-50% + ${-dy * STICK() * 0.6}px))`;
});
const endPtr = (e) => { if (e.pointerId !== pid) return; pid = null; input.x = input.y = 0; pad.classList.remove('show'); };
addEventListener('pointerup', endPtr); addEventListener('pointercancel', endPtr);
const fbtn = $('fold');
fbtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); input.fold = true; fbtn.setPointerCapture(e.pointerId); });
fbtn.addEventListener('pointerup', () => { input.fold = false; });
fbtn.addEventListener('pointercancel', () => { input.fold = false; });
addEventListener('keydown', (e) => { input.keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); if (e.code === 'Escape') togglePause(); });
addEventListener('keyup', (e) => { input.keys[e.code] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') togglePause(); });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- tiers / resize / loop ----------
function applyTier() {
  const c = T();
  renderer.shadowMap.enabled = c.shadows; headlight.castShadow = c.shadows;
  if (c.post && !composer) buildComposer();
  document.body.classList.toggle('cssvig', !c.post);
  resize();
}
// Compile every material up front so nothing stalls the first time a clot, valve or white cell appears.
function precompile() {
  const stage = new THREE.Group();
  for (const m of [wallMat, rbcMat, valveMat, clotMat, wbcMat, fragMat]) { const o = new THREE.Mesh(wbcGeo, m); o.position.copy(camera.position); stage.add(o); }
  stage.add(ghost.group.clone(),new THREE.InstancedMesh(RBC_GEO, rbcMat, 1), new THREE.Sprite(pelletMat), new THREE.Sprite(beaconMat));
  scene.add(stage);
  renderer.compile(scene, camera);
  scene.remove(stage);
}
let resScale = 1;
function resize() {
  const w = innerWidth, h = innerHeight, c = T();
  dpr = Math.max(0.6, Math.min(devicePixelRatio || 1, c.dpr) * resScale);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5); }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const k = Math.min(2, devicePixelRatio || 1);
  ecg.width = 120 * k; ecg.height = 34 * k;
  radar.width = radar.height = 92 * k;
}
addEventListener('resize', () => { resize(); if (titleOn) renderMap(); });
if (document.fonts) document.fonts.ready.then(() => { if (titleOn) renderMap(); });

let titleSince = 0;
let last = performance.now(), acc = 0, frames = 0, fpsAcc = 0, slow = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1;
  frames++; fpsAcc += dt; // auto quality: two slow windows in a row step the tier down
  if (fpsAcc > 1.0) {
    const fps = frames / fpsAcc; frames = 0; fpsAcc = 0;
    // dynamic resolution: trade pixels for frame rate, never rebuild or recompile mid-game
    if (gfxPref === 'auto' && !document.hidden) {
      if (fps < 52 && resScale > 0.55) { resScale *= 0.85; resize(); slow = 0; }
      else if (fps > 58.5 && resScale < 1) { if (++slow >= 3) { resScale = Math.min(1, resScale * 1.1); resize(); slow = 0; } }
      else slow = 0;
    }
  }
  if (titleOn) { if (titleSince++ > 40 && titleSince % 30) return; } else titleSince = 0; // the angiogram covers the scene: stop simulating and drawing it
  if (state.mode !== 'paused') {
    acc += dt;
    let n = 0;
    if (state.hitstop > 0) { state.hitstop -= dt; acc = 0; }
    while (acc >= PHYS_DT && n < 6) { physics(PHYS_DT); acc -= PHYS_DT; n++; }
    if (n === 6) acc = 0;
    visuals(dt);
    if (state.mode === 'play') { updateHUD(dt); tutorial(dt); }
    Audio.update(state, L);
  }
  if (T().post && composer) { finish.uniforms.uTime.value = now / 1000; composer.render(); }
  else renderer.render(scene, camera);
}

// test hooks
window.__ts = { pop: (a, b) => pop(a, b), state, input, LEVELS, cleanFrac: () => cleanFrac(), startLevel, finishLevel, nextStage, frags: () => frags, renderer, step: (h) => { physics(h); visuals(h); },
  hide: () => { rbc.visible = false; motes.visible = false; beam.visible = false; } };

// Boot: build every tissue texture and compile every shader behind the loading screen, so no stage stalls later.
const bootStep = (f, label) => { $('boot-bar').style.animation = 'none'; $('boot-bar').style.transform = `scaleX(${f})`; $('boot-st').textContent = label; return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };
(async () => {
  Audio.setMuted(!Save.settings.sound);
  await bootStep(0.2, 'Growing gut lining');
  tissueTex('mucosa');
  await bootStep(0.4, 'Growing tooth dentin');
  tissueTex('dentin');
  await bootStep(0.6, 'Charging magnets');
  applyTier();
  loadLevel(1, true);
  visuals(0.016);
  await bootStep(0.8, 'Warming up shaders');
  precompile();
  renderer.render(scene, camera);
  await bootStep(1, 'Ready');
  show('title');
  if (Save.data.bestRun) $('best').textContent = `Best run ${Save.data.bestRun.toFixed(1)} s`;
  requestAnimationFrame(loop);
  setTimeout(() => { $('boot').classList.add('out'); setTimeout(() => $('boot').remove(), 700); }, 150);
})();

// Tiny Surgeon — guide a swarm of origami microrobots through blood vessels, change formation to get past
// obstacles, and deliver the payload. MIT License. See LICENSE.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STAGES, makeLeg } from './stages.js';
import { makeCellNormalMap } from './textures.js';
import { FINISHES, kreslingShellGeometry } from './robot.js';
import { Audio } from './audio.js';
import { Save } from './save.js';
import { drawAngio } from './angio.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const PHYS_DT = 1 / 60;
const BOT_R = 0.075;
const MAX_BOTS = 9;

// ---------- quality ----------
// Phones get Blinn-Phong materials, no light shaft or plasma motes, fewer blood cells and 1.25x resolution.
// That is the whole phone path: one forward pass, no post-processing, no shadows, nothing rebuilt during play.
const isTouch = matchMedia('(pointer: coarse)').matches;
const qs = new URLSearchParams(location.search);
const TIERS = {
  high:    { dpr: 2,    cells: 360, motes: 300, radial: 56, beam: true,  lite: false },
  phone:   { dpr: 1.25, cells: 110, motes: 0,   radial: 40, beam: false, lite: true },
  battery: { dpr: 1.0,  cells: 50,  motes: 0,   radial: 32, beam: false, lite: true },
};
const gfxPref = qs.get('gfx') || Save.settings.gfx || 'auto';
const tierName = gfxPref === 'high' ? 'high' : gfxPref === 'battery' ? 'battery' : gfxPref === 'phone' ? 'phone' : (isTouch ? 'phone' : 'high');
const TIER = TIERS[tierName];
const LITE = TIER.lite;
function mat(opts, spec = 0x3a2420, shin = 40) {
  if (!LITE) return new THREE.MeshStandardMaterial(opts);
  const o = { ...opts }; for (const k of ['roughness', 'metalness', 'envMapIntensity']) delete o[k];
  return new THREE.MeshPhongMaterial({ ...o, specular: spec, shininess: shin });
}

// ---------- renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.03, 30);
scene.fog = new THREE.FogExp2(0x1a0302, 0.08);
scene.background = new THREE.Color(0x0b0101);

const hemi = new THREE.HemisphereLight(0x8a2418, 0x2a0504, 0.95);
scene.add(hemi);
const headlight = new THREE.SpotLight(0xfff1e0, 5.5, 0, 0.95, 1.0, 1.25);
scene.add(headlight, headlight.target);
const fill = new THREE.PointLight(0xffb89a, 2.6, 0, 1.3);
scene.add(fill);

// ---------- tissue shading: wrap-lit subsurface glow, heartbeat swell, collapsing wall ----------
const MAXC = 4;
const uniformsShared = {
  uWrap: { value: new THREE.Vector3(0.75, 0.22, 0.18) }, uPulse: { value: 0 },
  uCol: { value: Array.from({ length: MAXC }, () => new THREE.Vector3(-99, 1, 0)) }, uR: { value: 1 },
};
function tissue(m, wall = false) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformsShared);
    if (wall) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uPulse, uR; uniform vec3 uCol[${MAXC}]; attribute float sArc;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float cz = 0.0;
          for (int i = 0; i < ${MAXC}; i++) { vec3 c = uCol[i]; float u = (sArc - c.x) / c.y; cz = max(cz, c.z * smoothstep(0.0, 0.25, u) * smoothstep(1.0, 0.75, u)); }
          transformed += normal * (cz * uR - uPulse * 0.04);`);
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uWrap;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_SPOT_LIGHTS > 0
        {
          vec3 lv = spotLights[0].position - geometryPosition; float d = length(lv); lv /= d;
          float ndl = dot(geometryNormal, lv);
          vec3 wrap = clamp((vec3(ndl) + uWrap) / (1.0 + uWrap), 0.0, 1.0) - vec3(clamp(ndl, 0.0, 1.0));
          float cone = smoothstep(spotLights[0].coneCos, spotLights[0].penumbraCos, dot(lv, spotLights[0].direction));
          float att = getDistanceAttenuation(d, spotLights[0].distance, spotLights[0].decay);
          reflectedLight.directDiffuse += diffuseColor.rgb * spotLights[0].color * wrap * cone * att;
        }
        #endif`);
  };
  return m;
}
const cellTex = makeCellNormalMap(LITE ? 256 : 512);
for (const t of [cellTex.normal, cellTex.color]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
cellTex.color.colorSpace = THREE.SRGBColorSpace;

// ---------- vessel path: frames with a fixed "up", so the camera never rolls and steering stays screen-true ----------
let S = null, path = null, vessel = null;
const world = new THREE.Group();
scene.add(world);
const UP = new THREE.Vector3(0, 1, 0);
function samplePath(def) {
  const curve = new THREE.CatmullRomCurve3(def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const len = curve.getLength(), M = Math.ceil(len * 5);
  const P = [], T = [], N = [], B = [];
  for (let i = 0; i <= M; i++) {
    const t = curve.getTangentAt(i / M).normalize();
    const n = UP.clone().addScaledVector(t, -UP.dot(t)).normalize(); // screen up
    const r = new THREE.Vector3().crossVectors(t, n).normalize();      // screen right
    P.push(curve.getPointAt(i / M)); T.push(t); N.push(n); B.push(r);
  }
  return { len, M, P, T, N, B };
}
const mkFrame = () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), r: new THREE.Vector3() });
const _f = mkFrame();
function frameAt(s, out = _f) {
  const u = clamp(s / path.len, 0, 1) * path.M, i = Math.min(Math.floor(u), path.M - 1), k = u - i;
  out.p.lerpVectors(path.P[i], path.P[i + 1], k);
  out.t.lerpVectors(path.T[i], path.T[i + 1], k).normalize();
  out.n.lerpVectors(path.N[i], path.N[i + 1], k).normalize();
  out.r.lerpVectors(path.B[i], path.B[i + 1], k).normalize();
  return out;
}
// cross-section (x right, y up) -> world
const toWorld = (s, x, y, out, f = _f) => { frameAt(s, f); return out.copy(f.p).addScaledVector(f.r, x).addScaledVector(f.n, y); };

// ---------- radius: base, narrowings, plaques, collapses ----------
let obs = [];          // live obstacles for this stage
const R0 = (s) => S.R; // healthy lumen
function stenAt(s) { let k = 1; for (const o of obs) if (o.t === 'sten') { const r = o.r / S.R; k = Math.min(k, 1 - (1 - r) * smooth(o.s - 2, o.s, s) * (1 - smooth(o.s + o.len, o.s + o.len + 2, s))); } return k; }
function plaqueAt(s, th) {
  let h = 0;
  for (const o of obs) {
    if (o.t !== 'plaque') continue;
    const ds = (s - o.s) / o.w; if (ds > 3 || ds < -3) continue;
    const c = Math.cos(th - o.a); if (c <= 0) continue;
    h += o.h * Math.exp(-ds * ds) * c * c * c;
  }
  return h;
}
function collapseAt(s) { let z = 0; for (const o of obs) if (o.t === 'collapse') { const u = (s - o.s) / o.len; z = Math.max(z, o.amt * smooth(0, 0.25, u) * smooth(1, 0.75, u)); } return z; }
const wallR = (s, th) => R0(s) * stenAt(s) * (1 - plaqueAt(s, th)) - collapseAt(s) * R0(s);

const wallMat = tissue(mat({ color: 0xffffff, vertexColors: true, map: cellTex.color, normalMap: cellTex.normal, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.45, side: THREE.FrontSide }, 0x4a2a24, 70), true);
function buildVessel() {
  if (vessel) { world.remove(vessel); vessel.geometry.dispose(); }
  const radial = TIER.radial, M = path.M, n = (M + 1) * (radial + 1);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), sa = new Float32Array(n);
  const f = mkFrame(); let v = 0;
  for (let i = 0; i <= M; i++) {
    const s = (i / M) * path.len; frameAt(s, f);
    const Rb = R0(s) * stenAt(s), bruise = collapseTint(s);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * TAU, pl = plaqueAt(s, th), r = Rb * (1 - pl);
      const c = Math.cos(th), sn = Math.sin(th);
      pos[v * 3] = f.p.x + (f.r.x * c + f.n.x * sn) * r; pos[v * 3 + 1] = f.p.y + (f.r.y * c + f.n.y * sn) * r; pos[v * 3 + 2] = f.p.z + (f.r.z * c + f.n.z * sn) * r;
      uv[v * 2] = (j / radial) * 9; uv[v * 2 + 1] = s * 1.1; sa[v] = s;
      const pk = clamp(pl * 2.2, 0, 1);
      let cr = 0.42 * (1 - pk) + 0.8 * pk, cg = 0.085 * (1 - pk) + 0.55 * pk, cb = 0.06 * (1 - pk) + 0.22 * pk;
      cr += (0.3 - cr) * bruise; cg += (0.05 - cg) * bruise; cb += (0.12 - cb) * bruise;
      col[v * 3] = cr; col[v * 3 + 1] = cg; col[v * 3 + 2] = cb;
      v++;
    }
  }
  const idx = new (n > 65535 ? Uint32Array : Uint16Array)(M * radial * 6); let q = 0;
  for (let i = 0; i < M; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx[q++] = a; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b; idx[q++] = a + 1; idx[q++] = b + 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('sArc', new THREE.BufferAttribute(sa, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const nr = g.attributes.normal;
  for (let i = 0; i <= M; i++) { const a = i * (radial + 1), b = a + radial; const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1; nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l); }
  vessel = new THREE.Mesh(g, wallMat); vessel.frustumCulled = false;
  world.add(vessel);
}
function collapseTint(s) { let z = 0; for (const o of obs) if (o.t === 'collapse') { const u = (s - o.s) / o.len; z = Math.max(z, smooth(-0.2, 0.15, u) * smooth(1.2, 0.85, u)); } return z * 0.55; }

// ---------- red blood cells ----------
function rbcGeometry() {
  const pts = [], n = 5, zf = (x) => 0.5 * Math.sqrt(Math.max(0, 1 - x * x)) * (0.207 + 2.003 * x * x - 1.123 * x * x * x * x);
  for (let i = 0; i <= n; i++) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(Math.max(x, 1e-4), zf(x))); }
  for (let i = n; i >= 0; i--) { const x = Math.sin((i / n) * Math.PI / 2); pts.push(new THREE.Vector2(Math.max(x, 1e-4), -zf(x))); }
  const g = new THREE.LatheGeometry(pts, LITE ? 12 : 18); g.rotateX(Math.PI / 2); g.computeVertexNormals(); return g;
}
const rbcMat = tissue(mat({ color: 0x9a0e0a, roughness: 0.42 }, 0x3a1612, 36));
const rbc = new THREE.InstancedMesh(rbcGeometry(), rbcMat, TIER.cells);
rbc.frustumCulled = false; world.add(rbc);
let cells = [];
function newCell(s) { return { s, rr: Math.sqrt(Math.random()) * 0.88, th: Math.random() * TAU, ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), ang: Math.random() * TAU, spin: (Math.random() - 0.5) * 3, sc: 0.055 + Math.random() * 0.012 }; }
function resetCells() { cells = []; for (let i = 0; i < TIER.cells; i++) cells.push(newCell(state.s - 2 + Math.random() * 22)); }
const _q2 = new THREE.Quaternion(), _m2 = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _sv = new THREE.Vector3(), _bf = mkFrame();
function updateCells(dt) {
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    c.s -= (0.6 + 1.4 * state.pulse) * (1 - c.rr * c.rr) * dt; c.ang += c.spin * dt;
    if (c.s < state.s - 2.5 || c.s > state.s + 22) Object.assign(c, newCell(c.s < state.s ? state.s + 18 + Math.random() * 4 : state.s - 2 + Math.random()));
    const r = c.rr * (wallR(c.s, c.th) - 0.06);
    toWorld(c.s, Math.cos(c.th) * r, Math.sin(c.th) * r, _v, _bf);
    _q.setFromAxisAngle(c.ax, c.ang); _sv.setScalar(c.sc * smooth(0.18, 0.5, _v.distanceTo(camera.position)));
    _m.compose(_v, _q, _sv); rbc.setMatrixAt(i, _m);
  }
  rbc.instanceMatrix.needsUpdate = true;
}

// ---------- plasma motes + light shaft (desktop only) ----------
const MOTES = TIER.motes;
const moteGeo = new THREE.BufferGeometry(), moteData = new Float32Array(Math.max(1, MOTES) * 3);
moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, MOTES) * 3), 3));
const moteMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uLightPos: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() }, uSize: { value: 1 } },
  vertexShader: `uniform vec3 uLightPos, uLightDir; uniform float uSize; varying float vI;
    void main(){ vec3 d = position - uLightPos; float t = dot(d, uLightDir); float r = length(d - uLightDir * t);
      vI = smoothstep(t*0.75+0.05, t*0.3, r) * step(0.0, t) * exp(-t*0.35);
      vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * 9.0 / -mv.z; }`,
  fragmentShader: `varying float vI; void main(){ float a = smoothstep(0.5,0.0,length(gl_PointCoord-0.5)); gl_FragColor = vec4(vec3(1.0,0.62,0.48) * vI * a * 0.55, 1.0); }`,
});
const motes = new THREE.Points(moteGeo, moteMat); motes.frustumCulled = false; motes.visible = MOTES > 0; world.add(motes);
function resetMotes() { for (let i = 0; i < MOTES; i++) { moteData[i * 3] = state.s - 2 + Math.random() * 14; moteData[i * 3 + 1] = Math.sqrt(Math.random()) * 0.9; moteData[i * 3 + 2] = Math.random() * TAU; } }
function updateMotes(dt) {
  if (!MOTES) return;
  const a = moteGeo.attributes.position.array;
  for (let i = 0; i < MOTES; i++) {
    let s = moteData[i * 3] - (0.5 + state.pulse) * dt; const rr = moteData[i * 3 + 1], th = moteData[i * 3 + 2];
    if (s < state.s - 2) s = state.s + 10 + Math.random() * 3; moteData[i * 3] = s;
    toWorld(s, Math.cos(th) * rr * S.R, Math.sin(th) * rr * S.R, _v, _bf); a[i * 3] = _v.x; a[i * 3 + 1] = _v.y; a[i * 3 + 2] = _v.z;
  }
  moteGeo.attributes.position.needsUpdate = true;
}
const beamGeo = new THREE.ConeGeometry(0.75, 3.2, 24, 1, true); beamGeo.translate(0, -1.6, 0); beamGeo.rotateX(-Math.PI / 2);
const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z / 3.2; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying float vZ; varying vec3 vN, vV; void main(){ float a = pow(abs(dot(vN, vV)), 2.0) * (1.0 - vZ) * (1.0 - vZ) * smoothstep(0.0, 0.08, vZ); gl_FragColor = vec4(vec3(1.0, 0.55, 0.42) * a * 0.1, 1.0); }`,
}));
beam.visible = TIER.beam; world.add(beam);

// ---------- swarm (one instanced draw for every robot) ----------
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `varying vec3 vD; void main(){ float ring = exp(-pow(vD.z*2.2,2.0)); vec3 c = mix(vec3(0.05,0.004,0.003), vec3(0.75,0.12,0.08), ring) + vec3(2.2,1.8,1.5) * pow(max(0.0, vD.z), 24.0); gl_FragColor = vec4(c, 1.0); }` })));
const envTex = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.02).texture;
const SHELL = kreslingShellGeometry(0.07, 0.15);
const botMat = LITE
  ? new THREE.MeshPhongMaterial({ color: 0x8a786c, vertexColors: true, emissive: 0x1c1510, specular: 0xffffff, shininess: 90, envMap: envTex, reflectivity: 0.35, flatShading: true, side: THREE.DoubleSide })
  : new THREE.MeshStandardMaterial({ color: 0x8a786c, vertexColors: true, emissive: 0x140f0c, metalness: 0.8, roughness: 0.28, envMap: envTex, envMapIntensity: 1.3, flatShading: true, side: THREE.DoubleSide });
const bots = new THREE.InstancedMesh(SHELL.shell, botMat, MAX_BOTS + 8); bots.frustumCulled = false; world.add(bots);
const lensGeo = new THREE.CircleGeometry(0.03, 14); lensGeo.translate(0, 0, SHELL.half + 0.003);
const lenses = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.6, 3.1) }), MAX_BOTS + 8); lenses.frustumCulled = false; world.add(lenses);
function setFinish(id) { const f = FINISHES.find((x) => x.id === id) || FINISHES[0]; botMat.color.setHex(f.color); if (!LITE) { botMat.metalness = f.metal; botMat.roughness = f.rough; } }
setFinish(Save.data.finish);
const pickMat = new THREE.MeshPhongMaterial({ color: 0xf2b84a, emissive: 0x6a4008, specular: 0xffffff, shininess: 80, flatShading: true, side: THREE.DoubleSide });
const pickMesh = new THREE.InstancedMesh(SHELL.shell, pickMat, 8); pickMesh.frustumCulled = false; world.add(pickMesh);

// formations: offsets in the cross-section (x, y) and along the vessel (dz)
const FORMS = ['swim', 'stream', 'scaffold'];
function formationSlots(form, n, R) {
  const out = [];
  if (form === 'stream') for (let i = 0; i < n; i++) out.push([0, 0, i * 0.17 - 0.1]);
  else if (form === 'scaffold') { const rr = R * 0.72; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + Math.PI / 2; out.push([Math.cos(a) * rr, Math.sin(a) * rr, 0]); } }
  else { out.push([0, 0, 0]); for (let i = 1; i < n; i++) { const a = ((i - 1) / Math.max(1, n - 1)) * TAU + 0.3; out.push([Math.cos(a) * 0.2, Math.sin(a) * 0.2, -0.05 * (i % 2)]); } }
  return out;
}
const formExtent = (form) => (form === 'stream' ? 0 : form === 'scaffold' ? S.R * 0.72 : 0.2) + BOT_R;

// ---------- obstacle visuals ----------
const wbcGeo = (() => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, LITE ? 3 : 4)); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const n = 0.06 * Math.sin(_v.x * 13) * Math.sin(_v.y * 11) * Math.sin(_v.z * 12) + 0.04 * Math.sin(_v.x * 29 + _v.z * 23); _v.multiplyScalar(1 + n); p.setXYZ(i, _v.x, _v.y, _v.z); }
  g.computeVertexNormals(); return g; })();
const wbcMat = tissue(mat({ color: 0xe8c8bc, roughness: 0.5 }, 0x403030, 30));
const debrisGeo = (() => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2)); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); _v.multiplyScalar(1 + 0.25 * Math.sin(_v.x * 5.1) * Math.sin(_v.y * 4.3 + 1) * Math.sin(_v.z * 6.7 + 2)); p.setXYZ(i, _v.x, _v.y, _v.z); }
  g.computeVertexNormals(); return g; })();
const debrisMat = tissue(mat({ color: 0x7a1210, emissive: 0x220302, roughness: 0.5 }, 0x6a3a34, 60));
const valveMat = tissue(mat({ color: 0xd88070, roughness: 0.5, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }, 0x50302a, 50));
const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = '#fff'; x.lineWidth = 7; x.shadowColor = '#fff'; x.shadowBlur = 10; x.beginPath(); x.arc(64, 64, 46, 0, TAU); x.stroke();
  x.lineWidth = 3; x.globalAlpha = 0.5; x.beginPath(); x.arc(64, 64, 56, 0, TAU); x.stroke(); return new THREE.CanvasTexture(c); })();
const ringMat = new THREE.SpriteMaterial({ map: ringTex, color: 0xf2b84a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
const goalMat = new THREE.SpriteMaterial({ map: ringTex, color: 0x7affd8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 });
const obsGroup = new THREE.Group(); world.add(obsGroup);
const _o = mkFrame();
function placeAt(obj, s, x, y) { frameAt(s, _o); obj.position.copy(_o.p).addScaledVector(_o.r, x).addScaledVector(_o.n, y); _m.makeBasis(_o.r, _o.n, _o.t); obj.quaternion.setFromRotationMatrix(_m); }
let goalSprite = null, goalBlob = null;
function buildObstacles() {
  for (const c of [...obsGroup.children]) { obsGroup.remove(c); if (c.geometry && c.userData.own) c.geometry.dispose(); }
  goalSprite = goalBlob = null;
  for (const o of obs) {
    if (o.t === 'wbc') { const m = new THREE.Mesh(wbcGeo, wbcMat); m.scale.setScalar(o.r); placeAt(m, o.s, o.x, o.y); obsGroup.add(m); o.mesh = m; }
    else if (o.t === 'debris') {
      const g = new THREE.Group(); placeAt(g, o.s, o.x, o.y);
      for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(debrisGeo, debrisMat); const a = k * 1.3; m.position.set(Math.cos(a) * o.r * 0.45, Math.sin(a) * o.r * 0.45, (k - 2) * 0.06); m.scale.setScalar(o.r * (k ? 0.42 : 0.6)); g.add(m); }
      obsGroup.add(g); o.mesh = g;
    } else if (o.t === 'valve') {
      // membrane with one slit: a disc, minus a rounded slot along angle a, offset o
      const R = S.R * 0.995, sh = new THREE.Shape(); sh.absarc(0, 0, R, 0, TAU, false);
      const L = R * 0.9, gp = o.gap, hole = new THREE.Path(), ca = Math.cos(o.a), sa = Math.sin(o.a), ox = -sa * o.o, oy = ca * o.o;
      const pt = (u, v) => [ox + ca * u - sa * v, oy + sa * u + ca * v];
      const pts = []; for (let i = 0; i <= 12; i++) { const t = -Math.PI / 2 + (i / 12) * Math.PI; pts.push(pt(L - gp + Math.cos(t) * gp, Math.sin(t) * gp)); }
      for (let i = 0; i <= 12; i++) { const t = Math.PI / 2 + (i / 12) * Math.PI; pts.push(pt(-L + gp + Math.cos(t) * gp, Math.sin(t) * gp)); }
      hole.moveTo(...pts[0]); for (const p of pts.slice(1)) hole.lineTo(...p); hole.closePath(); sh.holes.push(hole);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), valveMat); m.userData.own = true; placeAt(m, o.s, 0, 0); obsGroup.add(m); o.mesh = m;
      o.len2 = L - BOT_R;
    } else if (o.t === 'pickup') { o.slot = -1; const r = new THREE.Sprite(ringMat); r.scale.setScalar(0.32); placeAt(r, o.s, o.x, o.y); obsGroup.add(r); o.mesh = r; }
  }
  const g = S.goal;
  if (g.kind === 'ring') {
    goalSprite = new THREE.Sprite(goalMat); goalSprite.scale.setScalar(g.r * 2.3); placeAt(goalSprite, g.s, g.x, g.y); obsGroup.add(goalSprite);
    goalBlob = new THREE.Mesh(g.clot ? debrisGeo : wbcGeo, tissue(mat({ color: g.tint, emissive: g.clot ? 0x200302 : 0x000000, roughness: 0.5 }, 0x503030, 50)));
    goalBlob.userData.own = false;
    if (g.clot) { goalBlob.scale.set(S.R * 1.05, S.R * 1.05, 0.9); placeAt(goalBlob, g.s + 1.6, 0, 0); }
    else { const a = Math.atan2(g.y, g.x), rr = S.R * 0.95; goalBlob.scale.setScalar(0.5); placeAt(goalBlob, g.s + 0.9, Math.cos(a) * rr, Math.sin(a) * rr); }
    obsGroup.add(goalBlob);
  }
}

// ---------- sparks ----------
const SPARKS = 64;
const sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(1e5), 3));
const sparkVel = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const sparkMat = new THREE.PointsMaterial({ color: 0xffd2b8, size: 0.05, map: dotTex, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
const sparks = new THREE.Points(sparkGeo, sparkMat); sparks.frustumCulled = false; world.add(sparks);
let sparkHead = 0, sparksLive = 0;
function burst(pos, n = 14, speed = 1.2, color = 0xffd2b8) {
  sparkMat.color.setHex(color);
  const a = sparkGeo.attributes.position.array;
  for (let k = 0; k < n; k++) { const i = sparkHead++ % SPARKS; a[i * 3] = pos.x; a[i * 3 + 1] = pos.y; a[i * 3 + 2] = pos.z;
    _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
    sparkVel[i * 3] = _v.x; sparkVel[i * 3 + 1] = _v.y; sparkVel[i * 3 + 2] = _v.z; sparkLife[i] = 0.5 + Math.random() * 0.3; }
  sparksLive = 1;
}
function updateSparks(dt) {
  if (!sparksLive) return;
  const a = sparkGeo.attributes.position.array; let live = 0;
  for (let i = 0; i < SPARKS; i++) { if (sparkLife[i] <= 0) { a[i * 3 + 1] = 1e5; continue; } live++; sparkLife[i] -= dt;
    a[i * 3] += sparkVel[i * 3] * dt; a[i * 3 + 1] += sparkVel[i * 3 + 1] * dt; a[i * 3 + 2] += sparkVel[i * 3 + 2] * dt; sparkVel[i * 3] *= 0.92; sparkVel[i * 3 + 1] *= 0.92; sparkVel[i * 3 + 2] *= 0.92; }
  sparksLive = live; sparkGeo.attributes.position.needsUpdate = true;
}

// ---------- state ----------
const DIFF = { relaxed: { speed: 0.82, inv: 1.0, bots: 7 }, normal: { speed: 1, inv: 0.6, bots: 6 }, hard: { speed: 1.15, inv: 0.35, bots: 5 } };
const SENS = { low: 0.7, normal: 1, high: 1.4 };
const state = {
  mode: 'title', stage: 0, t: 0, s: 2, time: 0, pulse: 0.5, cx: 0, cy: 0, tx: 0, ty: 0, form: 'swim',
  bots: [], lost: 0, picked: 0, start: 6, inv: 0, slow: 1, shake: 0, braced: 0, done: false, delivered: 0, chain: false, daily: null, teachShown: {},
  hurt: 0, kick: 0, run: [], failNext: false, coach: null,
};
const input = { keys: {} };
const MOD = { speed: 1, fog: 1, bots: 0 };
function makeBots(n) { state.bots = []; for (let i = 0; i < n; i++) state.bots.push({ x: 0, y: 0, z: 0, spin: Math.random() * TAU }); }

function loadStage(i, attract = false, def = null, keep = 0) {
  S = def || STAGES[i];
  obs = S.obstacles.map((o) => ({ ...o, amt: 0, done: false, hit: false, braced: false }));
  if (S.goal.kind === 'brace') obs.push({ t: 'collapse', s: S.goal.s, len: S.goal.len, amt: 0, goal: true });
  path = samplePath(S);
  const d = DIFF[Save.settings.difficulty] || DIFF.normal;
  state.start = Math.max(1, (state.daily ? Math.min(d.bots, 5) : d.bots) + MOD.bots);
  Object.assign(state, { stage: i, s: attract ? 6 : 1.5, time: 0, cx: 0, cy: 0, tx: 0, ty: 0, form: 'swim', lost: 0, picked: 0, inv: 0, slow: 1, shake: 0, braced: 0, done: false, delivered: 0, hurt: 0, kick: 0, coach: null });
  makeBots(keep || state.start);
  scene.fog.density = S.fog * MOD.fog;
  uniformsShared.uR.value = S.R;
  buildVessel(); buildObstacles(); resetCells(); resetMotes();
  rbc.visible = true;
  $('stage-chip').textContent = def ? `Deep dive · leg ${state.deep.leg + 1}` : `${i + 1}/${STAGES.length} · ${S.name}`;
  camInit = false;
  setForm('swim', true);
}

// ---------- flow ----------
function pulseAt(t) {
  if (S.pulse === 'breath') return 0.5 + 0.5 * Math.sin((t / 4.2) * TAU);
  const ph = (t / S.beat) % 1;
  return 0.18 + Math.exp(-Math.pow((ph - 0.12) / 0.07, 2)) + 0.25 * Math.exp(-Math.pow((ph - 0.36) / 0.05, 2));
}

// ---------- physics (fixed 60 Hz) ----------
function setForm(f, quiet) {
  if (state.form === f && !quiet) return;
  state.form = f;
  for (const b of document.querySelectorAll('.fm')) b.classList.toggle('on', b.dataset.f === f);
  if (!quiet) { Audio.snap(0.5); state.kick = 0.4; }
  if (state.coach && state.coach.need === f) { state.coach = null; $('coach').classList.remove('show'); state.slow = 1; }
}
function physics(h) {
  state.t += h;
  state.pulse = pulseAt(state.t);
  const playing = state.mode === 'play';
  const hw = h * state.slow; // world time (slowed while the coach explains a move)
  if (playing) state.time += hw;
  const d = DIFF[Save.settings.difficulty] || DIFF.normal;

  // keyboard steering
  const k = input.keys, ks = 1.6 * h;
  if (k.ArrowLeft || k.KeyA) state.tx -= ks; if (k.ArrowRight || k.KeyD) state.tx += ks;
  if (k.ArrowUp || k.KeyW) state.ty += ks; if (k.ArrowDown || k.KeyS) state.ty -= ks;
  if (state.mode === 'title') { state.tx = Math.cos(state.t * 0.31) * 0.3; state.ty = Math.sin(state.t * 0.23) * 0.3; }

  // the swarm centre follows the target; it stays where the whole formation fits in the healthy lumen
  const lim = Math.max(0, S.R - formExtent(state.form) - 0.02);
  const tl = Math.hypot(state.tx, state.ty); if (tl > lim) { state.tx *= lim / tl; state.ty *= lim / tl; }
  // assists (not on Hard): Stream drifts to the middle of a narrowing and onto a valve's slit line
  if (playing && Save.settings.difficulty !== 'hard' && state.form === 'stream') {
    if (stenAt(state.s + 1.2) < 0.75) { state.tx *= 1 - h * 3; state.ty *= 1 - h * 3; }
    for (const o of obs) if (o.t === 'valve' && o.s - state.s > 0 && o.s - state.s < 2.2) {
      const ca = Math.cos(o.a), sa = Math.sin(o.a), ox = -sa * o.o, oy = ca * o.o, w = -(state.tx - ox) * sa + (state.ty - oy) * ca;
      state.tx += sa * w * h * 4; state.ty -= ca * w * h * 4;
    }
  }
  const kf = 1 - Math.exp(-h * 22);
  state.cx += (state.tx - state.cx) * kf; state.cy += (state.ty - state.cy) * kf;

  // forward speed: steady, a little slower in each heartbeat surge
  const v = S.speed * d.speed * MOD.speed * (1.08 - 0.16 * clamp(state.pulse, 0, 1.3));
  if (state.mode === 'title') state.s += 0.55 * h;
  else if (playing && !state.done) state.s += v * hw;

  // each robot eases toward its slot in the formation
  const slots = formationSlots(state.form, state.bots.length, S.R);
  const kb = 1 - Math.exp(-h * 10);
  state.bots.forEach((b, i) => { const sl = slots[i]; b.x += (sl[0] - b.x) * kb; b.y += (sl[1] - b.y) * kb; b.z += (sl[2] - b.z) * kb; b.spin += h * (5 + (state.form === 'scaffold' ? 0 : 3)); });

  if (!playing || state.done) return;
  state.inv -= hw;

  // coach: the first time a move is needed, slow time and point at the right button
  if (Save.settings.coach !== false) for (const o of obs) {
    if (!o.teach || state.teachShown[o.teach + state.stage] || o.s - state.s > 3.2 || o.s < state.s) continue;
    state.teachShown[o.teach + state.stage] = true;
    if (state.form !== o.teach) coach(o.teach);
  }
  if (state.coach) state.slow = Math.max(0.12, state.slow - h * 3);

  // collapses close as the swarm arrives; Scaffold inside the zone braces them open
  for (const o of obs) {
    if (o.t !== 'collapse') continue;
    const ahead = o.s - state.s;
    if (!o.braced && ahead < 4 && ahead > -o.len) {
      const inZone = state.s > o.s - 0.6 && state.s < o.s + o.len;
      if (inZone && state.form === 'scaffold') { o.braced = true; state.braced++; pop(o.goal ? 'WALL BRACED' : 'BRACED', 'good'); flash(); Audio.catch(); toWorld(state.s + 0.5, 0, 0, _v); burst(_v, 22, 1.1, 0xffe0a0); }
      else o.amt = Math.min(0.88, o.amt + hw * (ahead > 0 ? 0.32 : 1.4));
    }
    if (o.braced) o.amt = Math.max(0, o.amt - hw * 2.5);
    else if (ahead < -o.len - 1) o.amt = Math.max(0, o.amt - hw * 0.8);
  }
  let cz = 0; for (const o of obs) if (o.t === 'collapse') cz = Math.max(cz, o.amt);

  // collisions, robot by robot
  if (state.inv <= 0) {
    for (let i = state.bots.length - 1; i >= 0; i--) {
      const b = state.bots[i], bs = state.s + b.z, bx = state.cx + b.x, by = state.cy + b.y, br = Math.hypot(bx, by), th = Math.atan2(by, bx);
      let hit = null;
      const wr = wallR(bs, th);
      if (br > wr - BOT_R * 0.6 && wr < S.R - 0.04) hit = 'wall';
      for (const o of obs) {
        if (hit) break;
        if (Math.abs(o.s - bs) > 1.2) continue;
        if (o.t === 'wbc') { if (Math.hypot(bx - o.x, by - o.y, (bs - o.s) * 0.9) < o.r + BOT_R * 0.8) hit = 'cell'; }
        else if (o.t === 'debris') { if (Math.abs(bs - o.s) < o.r * 0.8 && Math.hypot(bx - o.x, by - o.y) < o.r + BOT_R * 0.6) hit = 'debris'; }
        else if (o.t === 'valve' && Math.abs(bs - o.s) < 0.06) {
          const ca = Math.cos(o.a), sa = Math.sin(o.a), ox = -sa * o.o, oy = ca * o.o, u = (bx - ox) * ca + (by - oy) * sa, w = -(bx - ox) * sa + (by - oy) * ca;
          if (Math.abs(w) > o.gap - BOT_R * 0.7 || Math.abs(u) > o.len2) hit = 'valve';
        }
      }
      if (hit) { loseBot(i, hit); break; }
    }
  }
  // pickups
  for (const o of obs) if (o.t === 'pickup' && !o.done && Math.abs(o.s - state.s) < 0.5 && Math.hypot(state.cx - o.x, state.cy - o.y) < 0.36) {
    o.done = true; o.mesh.visible = false;
    if (state.bots.length < MAX_BOTS) { state.bots.push({ x: o.x - state.cx, y: o.y - state.cy, z: 0, spin: 0 }); state.picked++; pop('+1 ROBOT', 'good'); } else pop('SWARM FULL', 'small');
    Audio.catch(); toWorld(o.s, o.x, o.y, _v); burst(_v, 14, 0.8, 0xf2c060);
  }
  if (!state.bots.length) return fail();

  // delivery
  const g = S.goal;
  if (g.kind === 'leg' && state.s >= g.s) return nextLeg();
  if (g.kind === 'ring' && state.s >= g.s) {
    let n = 0; for (const b of state.bots) if (Math.hypot(state.cx + b.x - g.x, state.cy + b.y - g.y) < g.r) n++;
    finish(n);
  } else if (g.kind === 'brace' && state.s >= g.s + g.len + 0.5) {
    const gz = obs.find((o) => o.goal);
    finish(gz && gz.braced ? state.bots.length : Math.floor(state.bots.length / 2));
  }
  void cz;
}
function loseBot(i, why) {
  const d = DIFF[Save.settings.difficulty] || DIFF.normal;
  if (Save.settings.difficulty === 'relaxed' && state.bots.length === 1) { state.inv = d.inv; pop('CAREFUL', 'bad'); Audio.bump(); state.shake = 0.5; return; }
  const b = state.bots.splice(i, 1)[0];
  state.lost++; state.inv = d.inv; state.shake = 0.6; state.hurt = 0.8;
  toWorld(state.s + b.z, state.cx + b.x, state.cy + b.y, _v); burst(_v, 16, 1.2, 0xff9a80);
  dying.push({ s: state.s + b.z, x: state.cx + b.x, y: state.cy + b.y, vx: b.x * 3 + (Math.random() - 0.5), vy: b.y * 3 + 1, age: 0 });
  Audio.bump(); Audio.miss();
  const tip = { wall: state.form === 'swim' && stenAt(state.s + 1) < 0.6 ? 'Too narrow. Try Stream' : 'Lost a robot', cell: 'Lost a robot', debris: 'Lost one. Scaffold rings around debris', valve: 'Only Stream fits the slit' }[why];
  pop(`−1  ${tip}`, 'bad');
}
let dying = [];
function coach(need) {
  state.coach = { need };
  const txt = { stream: 'Tap STREAM: the swarm lines up single file to fit through.', scaffold: 'Tap SCAFFOLD: the robots ring the wall and hold it open.', swim: 'Tap SWIM to regroup.' }[need];
  $('coach-text').textContent = txt;
  $('coach').classList.add('show');
  for (const b of document.querySelectorAll('.fm')) b.classList.toggle('want', b.dataset.f === need);
}

// ---------- visuals (once per frame) ----------
const aimMat = new THREE.MeshBasicMaterial({ color: 0xf2a900, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
const aim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), aimMat); aim.renderOrder = 10; aim.frustumCulled = false; world.add(aim);
const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), aimMat); aimDot.renderOrder = 10; aimDot.frustumCulled = false; world.add(aimDot);
let aimShow = 0;
let pid = null, lx = 0, ly = 0;
const camPos = new THREE.Vector3(), _look = new THREE.Vector3(), _cf = mkFrame(), _ff = mkFrame(); let camInit = false;
const vig = $('vignette'); let lastHurt = -1;
function visuals(dt) {
  uniformsShared.uPulse.value = S.pulse === 'heart' ? Math.max(0, state.pulse - 0.3) : 0;
  let ci = 0; for (const o of obs) if (o.t === 'collapse' && ci < MAXC && Math.abs(o.s - state.s) < 30) uniformsShared.uCol.value[ci++].set(o.s, o.len, o.amt);
  for (; ci < MAXC; ci++) uniformsShared.uCol.value[ci].set(-99, 1, 0);
  state.shake = Math.max(0, state.shake - dt * 1.8); state.kick = Math.max(0, state.kick - dt * 2.5); state.hurt = Math.max(0, state.hurt - dt * 1.5);

  // robots
  frameAt(state.s, _ff);
  _m.makeBasis(_ff.r, _ff.n, _ff.t); _q.setFromRotationMatrix(_m);
  let k = 0;
  const blink = state.inv > 0 && Math.floor(state.t * 16) % 2 === 0;
  for (const b of state.bots) {
    toWorld(state.s + b.z, state.cx + b.x, state.cy + b.y, _v, _bf);
    _m2.makeRotationZ(b.spin); _q2.setFromRotationMatrix(_m2).premultiply(_q);
    _sv.setScalar(blink ? 0.0001 : 1); _m.compose(_v, _q2, _sv); bots.setMatrixAt(k, _m); lenses.setMatrixAt(k, _m); k++;
  }
  for (let i = dying.length - 1; i >= 0; i--) {
    const dd = dying[i]; dd.age += dt; dd.s += dt * S.speed * 0.85; dd.x += dd.vx * dt; dd.y += dd.vy * dt; dd.vy -= dt * 3;
    if (dd.age > 0.9 || k >= bots.count) { dying.splice(i, 1); continue; }
    toWorld(dd.s, dd.x, dd.y, _v, _bf); _sv.setScalar(1 - dd.age); _m.compose(_v, _q, _sv); bots.setMatrixAt(k, _m); lenses.setMatrixAt(k, _m); k++;
  }
  bots.count = k; lenses.count = k; bots.instanceMatrix.needsUpdate = true; lenses.instanceMatrix.needsUpdate = true;
  // pickups spin in place
  let pk = 0;
  for (const o of obs) if (o.t === 'pickup' && !o.done && Math.abs(o.s - state.s) < 20 && pk < 8) { toWorld(o.s, o.x, o.y, _v, _bf); _m2.makeRotationZ(state.t * 3); _q2.setFromRotationMatrix(_m2).premultiply(_q); _sv.setScalar(1); _m.compose(_v, _q2, _sv); pickMesh.setMatrixAt(pk++, _m); o.mesh.scale.setScalar(0.3 * (1 + 0.1 * Math.sin(state.t * 6))); }
  pickMesh.count = pk; pickMesh.instanceMatrix.needsUpdate = true;
  // cells and debris you've passed shrink away before they reach the camera, so they never block the view
  for (const o of obs) {
    if ((o.t !== 'wbc' && o.t !== 'debris') || !o.mesh) continue;
    if (o.base === undefined) o.base = o.mesh.scale.x;
    const k = clamp((o.s - state.s + 0.9) / 0.7, 0, 1); o.mesh.visible = k > 0.01; o.mesh.scale.setScalar(o.base * k);
    if (o.t === 'wbc') { o.mesh.rotation.x += dt * 0.6; o.mesh.rotation.y += dt * 0.4; } else o.mesh.rotation.z += dt * 0.5;
  }
  if (goalSprite) goalSprite.material.opacity = 0.7 + 0.25 * Math.sin(state.t * 5);

  // light rides just ahead of the swarm
  toWorld(state.s - 0.9, state.cx * 0.6, state.cy * 0.6 + 0.12, headlight.position, _bf);
  toWorld(state.s + 3, state.cx * 0.5, state.cy * 0.5, headlight.target.position, _bf);
  beam.position.copy(headlight.position); beam.quaternion.copy(_q);
  moteMat.uniforms.uLightPos.value.copy(headlight.position); moteMat.uniforms.uLightDir.value.copy(_ff.t); moteMat.uniforms.uSize.value = renderer.getPixelRatio();

  // aim ring at the steering target, sized to the formation (instant feedback while the swarm catches up)
  aimShow = Math.max(0, aimShow - dt * 2.5); if (pid !== null && state.mode === 'play') aimShow = 1;
  aimMat.opacity = 0.8 * aimShow; aim.visible = aimDot.visible = aimShow > 0.01;
  if (aim.visible) {
    const as = state.s + 0.15; toWorld(as, state.tx, state.ty, aim.position, _bf); aim.quaternion.copy(_q);
    aim.scale.setScalar(Math.max(0.12, formExtent(state.form)) * (state.form === 'stream' ? 1.4 : 1.05)); aimDot.position.copy(aim.position); aimDot.quaternion.copy(_q);
  }
  // camera: behind and a little above the swarm, never rolls (up = the vessel frame's screen-up)
  const cs = state.s - (state.mode === 'title' ? 1.6 : 1.45);
  frameAt(cs, _cf);
  const ext = formExtent(state.form);
  _v.copy(_cf.p).addScaledVector(_cf.r, state.cx * 0.35).addScaledVector(_cf.n, state.cy * 0.35 + 0.18 * S.R + ext * 0.15);
  if (!camInit) { camPos.copy(_v); camInit = true; }
  camPos.lerp(_v, 1 - Math.exp(-dt * 12));
  camera.position.copy(camPos);
  if (Save.settings.motion && state.shake > 0) camera.position.addScaledVector(_cf.r, (Math.random() - 0.5) * state.shake * 0.03).addScaledVector(_cf.n, (Math.random() - 0.5) * state.shake * 0.03);
  frameAt(state.s + 2.4, _cf);
  _look.copy(_cf.p).addScaledVector(_cf.r, state.cx * 0.3).addScaledVector(_cf.n, state.cy * 0.3);
  camera.up.copy(_cf.n); camera.lookAt(_look);
  const fov = (innerWidth < innerHeight ? 76 : 64) + (Save.settings.motion ? state.kick * 5 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  fill.position.copy(camera.position);

  if (rbc.visible) updateCells(dt);
  updateMotes(dt);
  updateSparks(dt);
  const hq = Math.round(state.hurt * 20) / 20; if (hq !== lastHurt) { lastHurt = hq; vig.style.opacity = String(hq); }
}

// ---------- HUD (20 Hz) ----------
let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 1 / 20;
  const end = S.goal.s + (S.goal.len || 0);
  $('bar-fill').style.transform = `scaleX(${clamp((state.s - 1.5) / (end - 1.5), 0, 1).toFixed(3)})`;
  const n = state.bots.length;
  const dots = $('swarm-dots');
  if (dots.dataset.n !== String(n)) { dots.dataset.n = n; dots.innerHTML = Array.from({ length: MAX_BOTS }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); }
  // which move is coming? light up the button that gets you through
  let want = null; const look = 2.6 * S.speed;
  for (const o of obs) { const a = o.s - state.s; if (a < -0.5 || a > look) continue;
    if (o.t === 'valve' || o.t === 'sten') { want = 'stream'; break; }
    if (o.t === 'collapse' && !o.braced) { want = 'scaffold'; break; }
    if (o.t === 'debris') { want = want || 'scaffold'; } }
  if (!state.coach) for (const b of document.querySelectorAll('.fm')) b.classList.toggle('want', !!want && b.dataset.f === want && state.form !== want);
  if (fpsOn) $('fps').textContent = `${fpsNow | 0} fps · ${renderer.getPixelRatio().toFixed(2)}x`;
}
let popTimer = 0;
function pop(text, kind = 'good') { const el = $('pop'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'show ' + kind; clearTimeout(popTimer); popTimer = setTimeout(() => { el.className = ''; }, kind === 'big' ? 1600 : 1000); }
function flash() { const el = $('flash'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
let hintTimer = 0;
function hint(text, dur = 4) { const el = $('hint'); el.textContent = text; el.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), dur * 1000); }

// ---------- screens ----------
const SCREENS = ['title', 'card', 'end', 'science', 'settings', 'paused', 'garage'];
let titleOn = true;
function show(id) {
  for (const s of SCREENS) $(s).classList.toggle('show', s === id);
  titleOn = id === 'title';
  if (titleOn) renderTitle();
  $('hud').classList.toggle('show', id === 'hud');
}
const totalBots = () => state.start + state.picked;
const starsFor = (delivered, start) => (delivered >= start ? 3 : delivered >= Math.ceil(start * 0.6) ? 2 : delivered > 0 ? 1 : 0);
const starRow = (n, of = 3) => Array.from({ length: of }, (_, i) => `<span class="star ${i < n ? 'on' : ''}"></span>`).join('');
function finish(n) {
  if (state.done) return;
  state.done = true; state.delivered = n; state.mode = 'card';
  const stars = starsFor(n, totalBots());
  state.run[state.stage] = { n, stars, t: state.time };
  const prev = Save.best(state.stage), before = Save.stars();
  let dayBest = false;
  if (state.daily) dayBest = Save.daily(state.daily.key, n);
  else if (n > 0) Save.record(state.stage, n, stars);
  const unlocked = FINISHES.filter((f) => f.need > before && f.need <= Save.stars());
  if (S.goal.clot) { toWorld(S.goal.s + 1.6, 0, 0, _v); burst(_v, 40, 1.6, 0xffe0a0); }
  Audio.win(); flash();
  $('card-kicker').textContent = state.daily ? `Daily · ${state.daily.mod.name}` : `Stage ${state.stage + 1} of ${STAGES.length} · ${S.place}`;
  $('card-title').textContent = n ? (S.goal.kind === 'brace' ? 'Wall braced' : 'Payload delivered') : 'Missed the target';
  $('card-big').textContent = `${n}`;
  $('card-of').textContent = `of ${totalBots()} robots delivered`;
  $('card-stars').innerHTML = starRow(stars);
  $('card-best').textContent = state.daily ? (dayBest ? 'Best today' : `Best today ${Save.daily(state.daily.key)}`) : prev && prev.n > n ? `Best ${prev.n}` : prev && prev.n === n ? '' : 'New best';
  $('card-extra').textContent = [state.picked ? `started with ${state.start}, picked up ${state.picked}` : '', state.lost ? `${state.lost} lost` : 'none lost', state.braced ? `${state.braced} braced` : ''].filter(Boolean).join(' · ');
  $('card-unlock').textContent = unlocked.length ? `New robot finish: ${unlocked.map((f) => f.name).join(', ')}` : '';
  const hasNext = state.stage < STAGES.length - 1 && !state.daily && n > 0;
  $('card-next').textContent = state.chain && !state.daily ? (hasNext ? 'Next stage' : 'See results') : hasNext ? 'Next stage' : 'Menu';
  $('card-menu').classList.toggle('hidden', $('card-next').textContent === 'Menu');
  setTimeout(() => show('card'), 700);
}
function fail() {
  if (state.done) return;
  if (state.deep) return deepOver();
  state.done = true; state.mode = 'card'; Audio.miss();
  $('card-kicker').textContent = `Stage ${state.stage + 1} · ${S.place}`;
  $('card-title').textContent = 'Swarm lost';
  $('card-big').textContent = '0'; $('card-of').textContent = 'robots left';
  $('card-stars').innerHTML = starRow(0); $('card-best').textContent = '';
  $('card-extra').textContent = 'Watch the glowing button: it shows the formation that gets you through.';
  $('card-unlock').textContent = '';
  $('card-next').textContent = 'Try again'; $('card-menu').classList.remove('hidden');
  state.failNext = true;
  setTimeout(() => show('card'), 600);
}
function deepDist() { return Math.round(state.deep.leg * 116 + state.s); }
function nextLeg() {
  const d = state.deep, keep = state.bots.length; d.leg++; d.picked += state.picked; d.lost += state.lost;
  loadStage(0, false, makeLeg(d.leg, d.seed), keep);
  state.mode = 'play'; camInit = false;
  pop(`LEG ${d.leg + 1} · FASTER`, 'big'); flash(); Audio.catch();
}
function deepOver() {
  const d = state.deep; state.done = true; state.mode = 'card'; Audio.miss();
  const dist = deepDist(), best = Save.data.deep || 0, nb = dist > best;
  if (nb) Save.setTop('deep', dist);
  $('card-kicker').textContent = `Deep dive · reached leg ${d.leg + 1}`;
  $('card-title').textContent = 'Swarm lost';
  $('card-big').textContent = `${dist}`; $('card-of').textContent = 'mm travelled';
  $('card-stars').innerHTML = ''; $('card-best').textContent = nb ? 'New best' : `Best ${best} mm`;
  $('card-extra').textContent = `${d.picked + state.picked} picked up · ${d.lost + state.lost} lost`;
  $('card-unlock').textContent = '';
  $('card-next').textContent = 'Dive again'; $('card-menu').classList.remove('hidden');
  state.failNext = true;
  setTimeout(() => show('card'), 600);
}
function startDeep() {
  state.chain = false; state.daily = null; setMod(null);
  state.deep = { leg: 0, seed: (Date.now() / 1000) | 0, picked: 0, lost: 0 };
  loadStage(0, false, makeLeg(0, state.deep.seed));
  state.mode = 'play'; show('hud'); $('coach').classList.remove('show');
  $('intro-name').textContent = 'Deep dive'; $('intro-place').textContent = 'Endless. How far can the swarm go?';
  $('intro').classList.add('show'); setTimeout(() => $('intro').classList.remove('show'), 2200);
  Audio.music(4);
}
function nextStage() {
  if (state.deep && state.failNext) { state.failNext = false; return startDeep(); }
  if (state.failNext) { state.failNext = false; return startStage(state.stage); }
  if (state.daily) return toTitle();
  if (!state.chain) return state.stage < STAGES.length - 1 && state.delivered > 0 ? startStage(state.stage + 1) : toTitle();
  if (state.stage < STAGES.length - 1) return startStage(state.stage + 1);
  const tot = state.run.reduce((a, r) => a + (r ? r.n : 0), 0), st = state.run.reduce((a, r) => a + (r ? r.stars : 0), 0);
  $('end-big').textContent = `${tot}`;
  $('end-stars').innerHTML = starRow(st, STAGES.length * 3);
  $('end-sum').textContent = `${st} of ${STAGES.length * 3} stars`;
  $('end-list').innerHTML = STAGES.map((sg, i) => { const r = state.run[i]; return `<li><b>${sg.name}</b><span>${r ? r.n + ' delivered' : '–'}</span><span class="st">${r ? '★'.repeat(r.stars) + '<i>' + '★'.repeat(3 - r.stars) + '</i>' : ''}</span></li>`; }).join('');
  state.shareText = `My robot swarm delivered ${tot} payloads across five stages of Tiny Surgeon (${st}/${STAGES.length * 3} stars).`;
  state.mode = 'title'; show('end');
}
function toTitle() { state.daily = null; state.deep = null; MOD.speed = 1; MOD.fog = 1; MOD.bots = 0; loadStage(0, true); state.mode = 'title'; show('title'); Audio.music(-1); }

// title: a clean list of stages over the angiogram
function renderTitle() {
  drawAngio($('angio'), null);
  const list = $('stages'); list.innerHTML = '';
  let next = -1;
  STAGES.forEach((sg, i) => {
    const b = Save.best(i), open = i === 0 || !!Save.best(i - 1);
    if (open && !b && next < 0) next = i;
    const el = document.createElement('button');
    el.className = 'srow' + (open ? '' : ' locked') + (next === i ? ' next' : '');
    el.disabled = !open;
    el.innerHTML = `<span class="n">${i + 1}</span><span class="nm"><b></b><i></i></span><span class="sr"></span>`;
    el.querySelector('b').textContent = sg.name;
    el.querySelector('i').textContent = open ? `${sg.place} · ${sg.job}` : 'Locked';
    el.querySelector('.sr').innerHTML = b ? '★'.repeat(b.stars) + `<em>${'★'.repeat(3 - b.stars)}</em>` : open ? 'Play' : '';
    el.addEventListener('click', () => { Audio.start(); state.chain = false; state.daily = null; startStage(i); });
    list.appendChild(el);
  });
  const deepOpen = !!Save.best(1), dbest = Save.data.deep || 0, dr = document.createElement('button');
  dr.className = 'srow deep' + (deepOpen ? '' : ' locked'); dr.disabled = !deepOpen;
  dr.innerHTML = '<span class="n">∞</span><span class="nm"><b>Deep dive</b><i></i></span><span class="sr"></span>';
  dr.querySelector('i').textContent = deepOpen ? 'Endless, faster every leg' : 'Clear Valves to unlock';
  dr.querySelector('.sr').textContent = deepOpen ? (dbest ? `${dbest} mm` : 'Play') : '';
  dr.addEventListener('click', () => { Audio.start(); startDeep(); });
  list.appendChild(dr);
  const all = STAGES.every((_, i) => Save.best(i));
  $('play').textContent = next < 0 ? (all ? 'Play all five' : 'Play') : next === 0 ? 'Start' : `Continue · ${STAGES[next].name}`;
  $('play').dataset.next = next < 0 ? 0 : next;
  const dk = todayKey(), db = Save.daily(dk), dp = dailyPick(dk);
  $('daily').querySelector('span').textContent = db !== null && db !== undefined ? `${STAGES[dp.lv].name} · ${db} delivered` : `${STAGES[dp.lv].name} · ${dp.mod.name}`;
}
function startStage(i) {
  state.deep = null;
  setMod(state.daily ? state.daily.mod : null);
  if (state.chain && i === 0 && !state.daily) state.run = [];
  loadStage(i);
  state.mode = 'play';
  show('hud');
  $('coach').classList.remove('show');
  $('intro-name').textContent = S.name; $('intro-place').textContent = state.daily ? `Daily · ${state.daily.mod.name}` : S.job;
  $('intro').classList.add('show'); setTimeout(() => $('intro').classList.remove('show'), 2200);
  if (i === 0 && !Save.data.tut) setTimeout(() => { if (!Save.data.tut && state.mode === 'play') $('tut').classList.add('show'); }, 2300);
  Audio.music(i);
}

// daily: one stage a day with a twist
const MODS = [{ id: 'fast', name: 'Fast current', speed: 1.18 }, { id: 'dark', name: 'Low light', fog: 1.8 }, { id: 'thin', name: 'Small swarm', bots: -2 }, { id: 'rush', name: 'Rush', speed: 1.1, fog: 1.3 }];
function setMod(m) { MOD.speed = (m && m.speed) || 1; MOD.fog = (m && m.fog) || 1; MOD.bots = (m && m.bots) || 0; }
function todayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function dailyPick(key) { let h = 2166136261; for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return { lv: h % STAGES.length, mod: MODS[(h >>> 3) % MODS.length] }; }

const on = (id, fn) => $(id).addEventListener('click', fn);
on('play', () => { Audio.start(); state.daily = null; const n = +$('play').dataset.next; state.chain = n === 0; startStage(n); });
on('daily', () => { Audio.start(); const k = todayKey(), p = dailyPick(k); state.chain = false; state.daily = { key: k, mod: p.mod }; startStage(p.lv); });
on('card-next', () => nextStage());
on('card-retry', () => { state.failNext = false; if (state.deep) startDeep(); else startStage(state.stage); });
on('card-menu', () => toTitle());
on('again', () => { state.chain = true; startStage(0); });
on('end-menu', () => toTitle());
on('share', async () => {
  const url = 'https://rj2020bro.github.io/tiny-surgeon/';
  try { if (navigator.share) { await navigator.share({ text: state.shareText, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${state.shareText} ${url}`); $('share').textContent = 'Copied'; } catch (e) { $('share').textContent = 'Could not copy'; }
});
on('sci-open', () => show('science'));
on('sci-close', () => show('title'));
on('settings-open', () => { renderSettings(); show('settings'); });
on('settings-close', () => show('title'));
on('garage-open', () => { renderGarage(); show('garage'); });
on('garage-close', () => show('title'));
on('pause', () => togglePause());
on('resume', () => togglePause());
on('quit', () => toTitle());
on('restart', () => { state.mode = 'play'; if (state.deep) startDeep(); else startStage(state.stage); });
function togglePause() {
  if (state.mode === 'play') { state.mode = 'paused'; show('paused'); }
  else if (state.mode === 'paused') { state.mode = 'play'; show('hud'); last = performance.now(); }
}
function renderGarage() {
  const have = Save.stars(), box = $('swatches'); box.innerHTML = '';
  $('garage-stars').textContent = `${have} of ${STAGES.length * 3} stars`;
  for (const f of FINISHES) {
    const b = document.createElement('button'), open = have >= f.need;
    b.className = 'sw' + (Save.data.finish === f.id ? ' on' : '') + (open ? '' : ' locked'); b.disabled = !open;
    b.innerHTML = `<i style="--c:#${f.color.toString(16).padStart(6, '0')};--k:#${f.coil.toString(16).padStart(6, '0')}"></i><b></b><span></span>`;
    b.querySelector('b').textContent = f.name; b.querySelector('span').textContent = open ? (Save.data.finish === f.id ? 'Fitted' : 'Fit') : `★ ${f.need}`;
    b.addEventListener('click', () => { Save.setTop('finish', f.id); setFinish(f.id); Audio.snap(0.5); renderGarage(); });
    box.appendChild(b);
  }
}

// settings: every option is a segmented control or a switch
const SEG = { difficulty: ['relaxed', 'normal', 'hard'], sens: ['low', 'normal', 'high'], hand: ['right', 'left'], gfx: ['auto', 'high', 'battery'] };
function renderSettings() {
  const s = Save.settings;
  for (const k of ['sound', 'music', 'motion', 'coach', 'fps']) $('set-' + k).checked = s[k] !== false && !(k === 'fps' && !s.fps);
  for (const k of Object.keys(SEG)) for (const b of document.querySelectorAll(`#set-${k} button`)) b.classList.toggle('on', b.dataset.v === (s[k] || SEG[k][k === 'hand' ? 0 : k === 'gfx' ? 0 : 1]));
}
for (const k of ['sound', 'music', 'motion', 'coach', 'fps']) $('set-' + k).addEventListener('change', (e) => { Save.set(k, e.target.checked); applySettings(); });
for (const k of Object.keys(SEG)) for (const b of document.querySelectorAll(`#set-${k} button`)) b.addEventListener('click', () => {
  Save.set(k, b.dataset.v); renderSettings();
  if (k === 'gfx') location.reload(); else applySettings();
});
on('set-reset', () => { Save.reset(); $('set-reset').textContent = 'Progress cleared'; });
let fpsOn = false;
function applySettings() {
  const s = Save.settings;
  Audio.setMuted(s.sound === false); Audio.setMusic(s.music !== false);
  document.body.classList.toggle('lefty', s.hand === 'left');
  fpsOn = !!s.fps; $('fps').classList.toggle('show', fpsOn);
}

// ---------- input: drag anywhere moves the swarm, 1:1 with your finger ----------
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'play' || pid !== null) return;
  pid = e.pointerId; lx = e.clientX; ly = e.clientY;
  $('tut').classList.remove('show');
});
addEventListener('pointermove', (e) => {
  if (e.pointerId !== pid) return;
  const scale = (SENS[Save.settings.sens] || 1) * (S.R * 2.2) / Math.min(innerWidth, innerHeight);
  state.tx += (e.clientX - lx) * scale; state.ty -= (e.clientY - ly) * scale;
  lx = e.clientX; ly = e.clientY;
  if (!Save.data.tut && Math.abs(state.tx) + Math.abs(state.ty) > 0.3) Save.setTop('tut', true);
});
const endPtr = (e) => { if (e.pointerId === pid) pid = null; };
addEventListener('pointerup', endPtr); addEventListener('pointercancel', endPtr);
for (const b of document.querySelectorAll('.fm')) b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (state.mode === 'play') setForm(b.dataset.f); });
addEventListener('keydown', (e) => {
  input.keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Escape') togglePause();
  if (state.mode === 'play') { if (e.code === 'Digit1') setForm('swim'); if (e.code === 'Digit2') setForm('stream'); if (e.code === 'Digit3') setForm('scaffold'); }
});
addEventListener('keyup', (e) => { input.keys[e.code] = false; });
document.addEventListener('visibilitychange', () => { Audio.pauseMusic(document.hidden); if (document.hidden && state.mode === 'play') togglePause(); });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- resize / loop ----------
let resScale = 1;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.max(0.75, Math.min(devicePixelRatio || 1, TIER.dpr) * resScale));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); if (titleOn) renderTitle(); });
if (document.fonts) document.fonts.ready.then(() => { if (titleOn) renderTitle(); });

function precompile() {
  const stage = new THREE.Group();
  for (const m of [wallMat, rbcMat, wbcMat, debrisMat, valveMat]) { const o = new THREE.Mesh(wbcGeo, m); o.position.copy(camera.position); stage.add(o); }
  scene.add(stage); renderer.compile(scene, camera); scene.remove(stage);
}

// Frame pacing: physics at a fixed 60 Hz; drawing every display frame. Resolution only ever steps DOWN, and only when
// frames are slow and uneven, so a phone held at 30 fps by Low Power Mode does not keep losing sharpness.
let last = performance.now(), acc = 0, frames = 0, fpsAcc = 0, fpsNow = 60, slowWin = 0, titleSince = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1;
  frames++; fpsAcc += dt;
  if (fpsAcc > 1) {
    fpsNow = frames / fpsAcc; frames = 0; fpsAcc = 0;
    const capped = Math.abs(fpsNow - 30) < 2 || Math.abs(fpsNow - 60) < 2;
    if (gfxPref === 'auto' && state.mode === 'play' && !document.hidden && !capped && fpsNow < 50 && resScale > 0.7) { if (++slowWin >= 2) { resScale *= 0.85; resize(); slowWin = 0; } } else slowWin = 0;
  }
  Audio.update(state, S);
  if (titleOn) { if (titleSince++ > 40 && titleSince % 30) return; } else titleSince = 0;
  if (state.mode !== 'paused') {
    acc += dt; let n = 0;
    while (acc >= PHYS_DT && n < 6) { snapPrev(); physics(PHYS_DT); acc -= PHYS_DT; n++; }
    if (n === 6) acc = 0;
    drawInterpolated(dt, acc / PHYS_DT);
    if (state.mode === 'play') updateHUD(dt);
  }
  renderer.render(scene, camera);
}

// Render interpolation: physics runs at a fixed 60 Hz, but screens draw at 30 (Low Power Mode), 60, 120 or
// anything in between. Without blending, frames that run 0 or 2 physics steps make the swarm stutter.
// Each frame draws the state blended between the last two physics steps.
const _pv = { s: 0, cx: 0, cy: 0, n: -1, b: [] }, _cur = { s: 0, cx: 0, cy: 0, b: [] };
function snapPrev() {
  _pv.s = state.s; _pv.cx = state.cx; _pv.cy = state.cy; _pv.n = state.bots.length;
  for (let i = 0; i < state.bots.length; i++) { const b = state.bots[i], q = _pv.b[i] || (_pv.b[i] = { x: 0, y: 0, z: 0 }); q.x = b.x; q.y = b.y; q.z = b.z; }
}
function drawInterpolated(dt, a) {
  const ok = _pv.n === state.bots.length && Math.abs(state.s - _pv.s) < 1 && a > 0 && a < 1;
  if (!ok || window.__noInterp) return visuals(dt);
  _cur.s = state.s; _cur.cx = state.cx; _cur.cy = state.cy;
  state.s = _pv.s + (_cur.s - _pv.s) * a; state.cx = _pv.cx + (_cur.cx - _pv.cx) * a; state.cy = _pv.cy + (_cur.cy - _pv.cy) * a;
  for (let i = 0; i < state.bots.length; i++) { const b = state.bots[i], q = _pv.b[i], c = _cur.b[i] || (_cur.b[i] = { x: 0, y: 0, z: 0 });
    c.x = b.x; c.y = b.y; c.z = b.z; b.x = q.x + (c.x - q.x) * a; b.y = q.y + (c.y - q.y) * a; b.z = q.z + (c.z - q.z) * a; }
  visuals(dt);
  state.s = _cur.s; state.cx = _cur.cx; state.cy = _cur.cy;
  for (let i = 0; i < state.bots.length; i++) { const b = state.bots[i], c = _cur.b[i]; b.x = c.x; b.y = c.y; b.z = c.z; }
}

// test hooks
window.__ts = { scene, camera, TIER: () => TIER, startDeep, state, STAGES, startStage, setForm, finish, nextStage, obs: () => obs, step: (h) => { physics(h); visuals(h); }, renderer };

// boot behind the loading screen
const bootStep = (f, label) => { $('boot-bar').style.animation = 'none'; $('boot-bar').style.transform = `scaleX(${f})`; $('boot-st').textContent = label; return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };
(async () => {
  applySettings();
  await bootStep(0.4, 'Folding robots');
  resize();
  loadStage(0, true);
  visuals(0.016);
  await bootStep(0.75, 'Warming up shaders');
  precompile();
  renderer.render(scene, camera);
  await bootStep(1, 'Ready');
  show('title');
  requestAnimationFrame(loop);
  setTimeout(() => { $('boot').classList.add('out'); setTimeout(() => $('boot').remove(), 700); }, 150);
})();

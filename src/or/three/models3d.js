// Real 3D models for Operating room procedures. A procedure with a model here is staged as sculpted geometry (an
// eyeball with a glass cornea, a fundus bowl, a cut-away heart, a 3D echo volume) instead of its 2D art raised on a
// relief surface. Gameplay is untouched: each model reads the run's state (R.s, R.step, R.t) every frame and poses
// itself; guides (dashed rings, labels) still come from the procedure's draw() through the DOM overlay.
// Coordinates: models are built in design space (x right, y down, 360x640) under a root anchored at the design
// origin, so L(x, y, z) puts a point over design point (x, y) at height z toward the viewer. or3d patches every
// material here so heights run along the ray to the fixed reference camera: a raised point still lands on the screen
// pixel of its design point, which keeps touch exact.
import * as THREE from 'three';
import { W, H, TAU } from '../kit.js';
import { B2 } from './models2.js';
import { B3 } from './models3.js';
import { B4 } from './models4.js';
import { B5 } from './models5.js';
import { B6 } from './models6.js';
import { B7 } from './models7.js';
import { B8 } from './models8.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const beat = (t, period) => { const p = (t / period) % 1; return p < 0.35 ? Math.sin((p / 0.35) * Math.PI) : 0; }; // matches heart.js

// ---------- shared kit ----------
function makeKit({ env, hi, patch }) {
  const TS = hi ? 1024 : 512;
  const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
  const ctex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); const reseed = (s) => { seed = s; };
  const mats = [];
  const M = (m) => { patch(m); mats.push(m); return m; };
  const wet = (o) => M(new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.12, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffd6c8), envMap: env, envMapIntensity: env ? 0.55 : 0, ...o }));
  // reflection-only glass: black body, additive, so a cornea or a lens shows only its highlights and the room
  const glass = (o = {}) => M(new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, envMapIntensity: env ? 1.4 : 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o }));
  const planarUV = (geo, r, cx = 0, cy = 0) => { const p = geo.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - cx) / (2 * r) + 0.5; uv[i * 2 + 1] = (p.getY(i) - cy) / (2 * r) + 0.5; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo; };
  // a stick between two points (cords, sutures, catheters): unit cylinder posed per frame
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1); unitCyl.translate(0, 0.5, 0);
  const _a = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const stick = (mat, r) => { const m = new THREE.Mesh(unitCyl, mat); m.userData.r = r; m.castShadow = true; return m; };
  const pose = (m, a, b) => { _a.subVectors(b, a); const len = _a.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(_up, _a.normalize()); m.scale.set(m.userData.r, Math.max(0.01, len), m.userData.r); };
  // vessels for sclera, fundus, epicardium: recursive wandering strokes
  const vessel = (g, x, y, a, len, w, col, depth, bend = 0.3) => {
    g.strokeStyle = col; g.lineCap = 'round'; let px = x, py = y;
    for (let k = 0; k < len; k++) {
      a += (rnd() - 0.5) * bend; const nx = px + Math.cos(a) * 3, ny = py + Math.sin(a) * 3;
      g.lineWidth = Math.max(0.5, w * (1 - k / len * 0.7)); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
      if (depth > 0 && rnd() < 0.035) vessel(g, px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * 0.55, w * 0.65, col, depth - 1, bend);
    }
  };
  const noiseTex = (S, k, base, amp) => canvas(S, S, (g) => { g.fillStyle = base; g.fillRect(0, 0, S, S); for (let i = 0; i < k; i++) { const r = 1 + rnd() * S * 0.02; g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${amp * rnd()})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, r, 0, TAU); g.fill(); } });
  // a painted tissue bed over design point (cx, cy): paint(c, X, Y, k) draws in design units through X(), Y() and scale k
  const bed = ({ cx, cy, r, dome = 0, paint, rough = 0.45, coat = 0.6, bump = 1.5, seg = 120, sheen = 0.3 }) => {
    const S = TS, k = S / (2 * r), X = (x) => (x - cx) * k + S / 2, Y = (y) => (y - cy) * k + S / 2;
    const c = canvas(S, S, (g) => paint(g, X, Y, k));
    const geo = new THREE.CircleGeometry(r, seg); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getY(i)) / r; p.setZ(i, dome * (1 - d * d)); }
    geo.computeVertexNormals(); planarUV(geo, r);
    const m = new THREE.Mesh(geo, wet({ map: ctex(c), bumpMap: bump ? ctex(c, false) : null, bumpScale: bump, roughness: rough, clearcoat: coat, sheen }));
    m.position.copy(L(cx, cy)); m.receiveShadow = true; m.userData.z = (x, y) => { const d = Math.min(1, Math.hypot(x - cx, y - cy) / r); return dome * (1 - d * d); };
    return m;
  };
  // a tube along design points [x, y, z]
  const tube = (pts, r, mat, closed = false, seg = 64) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => L(x, y, z)), closed), seg, r, 16, closed), mat); m.castShadow = m.receiveShadow = true; return m; };
  const nylon = M(new THREE.MeshStandardMaterial({ color: 0x1a2a8a, roughness: 0.3, metalness: 0.05 }));
  const steelM = M(new THREE.MeshStandardMaterial({ color: 0xb8bec8, metalness: env ? 1 : 0.5, roughness: env ? 0.22 : 0.3, envMap: env, envMapIntensity: env ? 1 : 0 }));
  return { TS, canvas, ctex, rnd, reseed, wet, glass, M, mats, planarUV, stick, pose, vessel, noiseTex, env, bed, tube, nylon, steelM };
}

// ---------- the eye (cataract, cornea transplant) ----------
const ECX = 180, ECY = 330, R0 = 166, HS = 46, RS = (R0 * R0 + HS * HS) / (2 * HS), RL = 112, CAP = 50, RC = (RL * RL + 24 * 24) / 48;
const zS = (r) => Math.sqrt(Math.max(0, RS * RS - r * r)) - (RS - HS); // sclera height
const zC = (r) => Math.sqrt(Math.max(0, RC * RC - r * r)) - (RC - CAP); // cornea height
function eyeball(K, { iris = '#5a7a64', pupil = 74 }) {
  const g = new THREE.Group(); g.position.copy(L(ECX, ECY));
  K.reseed(77);
  // sclera: warm white, wet, conjunctival vessels creeping in from the rim, a soft grey limbus
  const S = K.TS, k = S / (2 * R0);
  const scl = K.canvas(S, S, (c) => {
    const gr = c.createRadialGradient(S / 2, S / 2, RL * k, S / 2, S / 2, S / 2); gr.addColorStop(0, '#f3ece4'); gr.addColorStop(0.7, '#eadcd0'); gr.addColorStop(1, '#d9b8ac'); c.fillStyle = gr; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) { const a = K.rnd() * TAU; K.vessel(c, S / 2 + Math.cos(a) * S * 0.5, S / 2 + Math.sin(a) * S * 0.5, a + Math.PI + (K.rnd() - 0.5) * 0.5, 14 + K.rnd() * 22, (1 + K.rnd() * 2.2) * k, `rgba(${170 + K.rnd() * 40 | 0},${40 + K.rnd() * 30 | 0},${40 + K.rnd() * 20 | 0},${0.35 + K.rnd() * 0.35})`, 2, 0.45); }
    const lb = c.createRadialGradient(S / 2, S / 2, RL * k * 0.98, S / 2, S / 2, RL * k * 1.12); lb.addColorStop(0, 'rgba(70,80,96,.55)'); lb.addColorStop(1, 'rgba(70,80,96,0)'); c.fillStyle = lb; c.fillRect(0, 0, S, S);
  });
  const t0 = Math.asin((RL - 2) / RS), t1 = Math.asin(R0 / RS);
  const sg = new THREE.SphereGeometry(RS, 160, 48, 0, TAU, t0, t1 - t0); sg.rotateX(Math.PI / 2); sg.translate(0, 0, -(RS - HS)); K.planarUV(sg, R0);
  const sclera = new THREE.Mesh(sg, K.wet({ map: K.ctex(scl), roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.3 }));
  // iris: radial stroma fibres, a collarette, crypts and a dark limbal ring; a shallow cone resting on the lens
  const ik = S / (2 * RL);
  const irisC = K.canvas(S, S, (c) => {
    const col = new THREE.Color(iris); const hex = (m, a = 1) => `rgba(${col.r * 255 * m | 0},${col.g * 255 * m | 0},${col.b * 255 * m | 0},${a})`;
    c.fillStyle = hex(0.85); c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2400; i++) { const a = K.rnd() * TAU, r0 = pupil * ik * (0.95 + K.rnd() * 0.3), r1 = RL * ik * (0.75 + K.rnd() * 0.25), w = (0.4 + K.rnd() * 1.4) * ik * 0.5;
      c.strokeStyle = K.rnd() < 0.5 ? hex(1.25 + K.rnd() * 0.6, 0.3) : hex(0.4, 0.3); c.lineWidth = w; c.beginPath(); c.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0);
      const b = a + (K.rnd() - 0.5) * 0.08; c.quadraticCurveTo(S / 2 + Math.cos(b) * (r0 + r1) / 2, S / 2 + Math.sin(b) * (r0 + r1) / 2, S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1); c.stroke(); }
    c.strokeStyle = hex(1.5, 0.5); c.lineWidth = 3 * ik; c.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * TAU, r = pupil * ik * 1.45 + Math.sin(a * 9) * 3 * ik; c.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); } c.stroke();
    for (let i = 0; i < 40; i++) { const a = K.rnd() * TAU, r = (pupil * 1.2 + K.rnd() * (RL - pupil * 1.3)) * ik; c.fillStyle = hex(0.22, 0.55); c.beginPath(); c.ellipse(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, (2 + K.rnd() * 3) * ik, (1 + K.rnd() * 1.5) * ik, a, 0, TAU); c.fill(); }
    const rim = c.createRadialGradient(S / 2, S / 2, RL * ik * 0.86, S / 2, S / 2, RL * ik); rim.addColorStop(0, 'rgba(10,12,16,0)'); rim.addColorStop(1, 'rgba(10,12,16,.85)'); c.fillStyle = rim; c.fillRect(0, 0, S, S);
    c.fillStyle = 'rgba(20,10,6,.9)'; c.beginPath(); c.arc(S / 2, S / 2, pupil * ik * 1.04, 0, TAU); c.fill();
  });
  const ig = new THREE.RingGeometry(pupil, RL + 1, 160, 8); const ip = ig.attributes.position;
  for (let i = 0; i < ip.count; i++) { const x = ip.getX(i), y = ip.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x); ip.setZ(i, 24 - (r - pupil) / (RL - pupil) * 5 + Math.sin(a * 37) * 0.35 + Math.sin(a * 11 + r * 0.2) * 0.4); }
  ig.computeVertexNormals(); K.planarUV(ig, RL);
  const irisM = new THREE.Mesh(ig, K.wet({ map: K.ctex(irisC), bumpMap: K.ctex(irisC, false), bumpScale: 1.2, roughness: 0.6, clearcoat: 0.1, sheen: 0.2 }));
  // behind the pupil: dark vitreous with an orange red reflex where the light comes back off the retina
  const reflex = new THREE.Mesh(new THREE.CircleGeometry(pupil + 2, 64), K.M(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.07, 0.02) })));
  reflex.position.z = 8;
  const cg = new THREE.SphereGeometry(RC, 128, 28, 0, TAU, 0, Math.asin(RL / RC)); cg.rotateX(Math.PI / 2); cg.translate(0, 0, CAP - RC);
  const cornea = new THREE.Mesh(cg, K.glass({ clearcoat: 0.12, specularIntensity: 0.3, envMapIntensity: K.env ? 0.9 : 0 })); cornea.renderOrder = 2;
  for (const m of [sclera, irisM]) { m.castShadow = false; m.receiveShadow = true; }
  g.add(sclera, irisM, reflex, cornea);
  // lid speculum: two steel wire loops holding the lids, entering the field top and bottom
  const steel = K.M(new THREE.MeshStandardMaterial({ color: 0xb8bec8, metalness: 1, roughness: 0.22, envMap: K.env, envMapIntensity: K.env ? 1 : 0 }));
  if (!K.env) Object.assign(steel, { metalness: 0.5, roughness: 0.3 });
  for (const s of [1, -1]) {
    const pts = []; for (let i = 0; i <= 30; i++) { const a = Math.PI * (0.18 + 0.64 * i / 30); pts.push(new THREE.Vector3(Math.cos(a) * 176, s * Math.sin(a) * 160, 14 + Math.sin(i / 30 * Math.PI) * 8)); }
    const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 2.4, 10), steel); w.castShadow = true; g.add(w);
  }
  return { g, sclera, iris: irisM, reflex, cornea, steel };
}

function cataractModel(K) {
  const E = eyeball(K, { iris: '#5a7a64', pupil: 74 });
  const g = E.g;
  // the cloudy lens: a nuclear brunescent core with cortical spokes, in four quarters that crack apart
  const S = K.TS / 2, k = S / 140;
  const lc = K.canvas(S, S, (c) => {
    const gr = c.createRadialGradient(S / 2 - 8 * k, S / 2 - 10 * k, 4 * k, S / 2, S / 2, 70 * k); gr.addColorStop(0, '#b98d48'); gr.addColorStop(0.5, '#c9a96c'); gr.addColorStop(1, '#ddd0aa'); c.fillStyle = gr; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) { const a = K.rnd() * TAU, r0 = (30 + K.rnd() * 20) * k; c.strokeStyle = `rgba(255,252,236,${0.15 + K.rnd() * 0.35})`; c.lineWidth = (1 + K.rnd() * 4) * k; c.beginPath(); c.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0); c.lineTo(S / 2 + Math.cos(a) * 70 * k, S / 2 + Math.sin(a) * 70 * k); c.stroke(); }
  });
  const lensMat = K.wet({ map: K.ctex(lc), roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.6, sheenColor: new THREE.Color(0xfff2d0), side: THREE.DoubleSide });
  const qGeo = new THREE.SphereGeometry(1, 40, 24, (3 * Math.PI) / 4, Math.PI / 2); qGeo.rotateX(Math.PI / 2); qGeo.scale(70, 70, 10); K.planarUV(qGeo, 70);
  const quarters = [0, 1, 2, 3].map((i) => { const q = new THREE.Group(), m = new THREE.Mesh(qGeo, lensMat); m.castShadow = true; m.receiveShadow = true; q.add(m); q.position.z = 16; g.add(q); return q; });
  const grooveMat = K.wet({ color: 0x6e5530, roughness: 0.85, clearcoat: 0.2 });
  const grooves = [0, 1].map((i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(i ? 1 : 108, i ? 108 : 1, 1), grooveMat); b.position.z = 26.2; b.visible = false; g.add(b); return b; });
  // the torn capsule edge (capsulorhexis), drawn as far round as the player has torn
  const capMat = K.wet({ color: 0xfaf6ee, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.75 });
  const cap = new THREE.Mesh(new THREE.BufferGeometry(), capMat); cap.position.z = 26.4; g.add(cap); let capA = -1;
  // the new lens: clear acrylic optic and two blue C-loop haptics, folded like a taco until it is placed
  const iol = new THREE.Group(); const optic = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16).scale(30, 30, 3), K.glass({ envMapIntensity: K.env ? 2 : 0 }));
  const opticBody = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16).scale(29.5, 29.5, 2.8), K.wet({ color: 0xcfe6ff, transparent: true, opacity: 0.18, roughness: 0.05, clearcoat: 1, depthWrite: false }));
  const hapMat = K.wet({ color: 0x2f6fd0, roughness: 0.3, clearcoat: 1, sheen: 0 });
  for (const s of [1, -1]) { const pts = []; for (let i = 0; i <= 20; i++) { const a = i / 20; pts.push(new THREE.Vector3(s * (26 + Math.sin(a * Math.PI) * 22 - a * 10), s * (-8 + a * 46), 0)); } iol.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 1.1, 8), hapMat)); }
  iol.add(opticBody, optic); iol.visible = false; g.add(iol); let unf = 0;
  return {
    root: g, keyScale: 0.4, lift: 0.5,
    zAt(x, y) { const r = Math.hypot(x - ECX, y - ECY); return r < 72 ? 27 : r < RL ? zC(r) - 4 : zS(r) + 2; },
    update(R, dt) {
      const s = R.s, st = R.step;
      // capsulorhexis
      const arc = Math.min(TAU, Math.abs(s.ang || 0)), done0 = st > 0;
      const want = done0 ? TAU : Math.round(arc / 0.04) * 0.04;
      if (want !== capA) { capA = want; cap.geometry.dispose(); cap.geometry = want > 0.02 ? new THREE.TorusGeometry(53, done0 ? 0.8 : 1.15, 6, Math.max(8, Math.round(want * 30)), want) : new THREE.BufferGeometry(); }
      cap.rotation.z = Math.PI / 2 - ((s.ang || 0) > 0 && !done0 ? want : 0);
      capMat.emissive = capMat.emissive || new THREE.Color(); capMat.emissive.setRGB(done0 ? 0 : 0.25, done0 ? 0 : 0.35, done0 ? 0 : 0.5);
      // grooves and the crack
      grooves[0].visible = grooves[1].visible = st === 1; grooves[0].scale.set(1, 3 + 6 * (s.g1 || 0), 1); grooves[1].scale.set(3 + 6 * (s.g2 || 0), 1, 1);
      grooves[0].material.opacity = 1;
      quarters.forEach((q, i) => {
        if (st < 2) { q.visible = true; q.rotation.z = -(i * TAU / 4 + TAU / 8); const sp = s.crack ? 3 : 0; q.position.x = Math.cos(q.rotation.z) * sp; q.position.y = Math.sin(q.rotation.z) * sp; q.scale.set(1, 1, 1); return; }
        const p = s.pieces[i]; if (!p || p.hp <= 0) { q.visible = false; return; }
        q.visible = true; const a = -p.a, rad = (20 + 28 * p.hp) * 1.3; q.rotation.z = a; q.position.x = Math.cos(a) * 5; q.position.y = Math.sin(a) * 5; q.scale.set(rad / 70, rad / 70, 0.7 + 0.3 * p.hp);
      });
      // red reflex brightens as the cloudy lens leaves
      const left = st < 2 ? 1 : s.pieces.reduce((a, p) => a + Math.max(0, p.hp), 0) / 4; E.reflex.material.color.setRGB(0.32 + 0.5 * (1 - left), 0.07 + 0.1 * (1 - left), 0.02);
      // the new lens
      iol.visible = st === 3; if (st === 3) { if (R.done) unf = Math.min(1, unf + dt * 2.5); iol.position.set(s.lx - ECX, -(s.ly - ECY), 22); iol.rotation.z = -0.3; iol.scale.set(1, 0.42 + 0.58 * unf, 1); iol.rotation.x = (1 - unf) * 0.5; }
    },
  };
}

function corneaModel(K) {
  const E = eyeball(K, { iris: '#6a5a44', pupil: 40 });
  const g = E.g; E.reflex.material = K.M(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.006, 0.005) }));
  // the donor button: a clear disc cut to the same curve, with its trephined edge catching the light
  const button = new THREE.Group(); g.add(button);
  const dg = new THREE.SphereGeometry(RC, 96, 20, 0, TAU, 0, Math.asin(92 / RC)); dg.rotateX(Math.PI / 2); dg.translate(0, 0, CAP - RC + 1.4);
  button.add(new THREE.Mesh(dg, K.glass({ clearcoat: 0, specularIntensity: 0.15, envMapIntensity: K.env ? 0.8 : 0 })));
  const haze = new THREE.Mesh(dg, K.wet({ color: 0xe8f2ff, transparent: true, opacity: 0.07, roughness: 0.1, depthWrite: false })); button.add(haze);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(92, 1.3, 8, 128), K.wet({ color: 0xf4f8ff, transparent: true, opacity: 0.6, roughness: 0.2, clearcoat: 1 })); edge.position.z = zC(92) + 1; button.add(edge);
  // 10-0 nylon stitches: black, each with a knot, inner end moving with the donor so a crooked order shows as strain
  const nylon = K.M(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.28, metalness: 0.1 }));
  const stitches = Array.from({ length: 8 }, () => { const m = K.stick(nylon, 0.75); const knot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), nylon); m.visible = knot.visible = false; g.add(m, knot); return { m, knot }; });
  const a0 = new THREE.Vector3(), b0 = new THREE.Vector3();
  return {
    root: g, keyScale: 0.4, lift: 0.5,
    zAt(x, y) { const r = Math.hypot(x - ECX, y - ECY); return r < RL ? zC(r) + 2 : zS(r) + 2; },
    update(R) {
      const s = R.s; let px = 0, py = 0; for (const k of s.order) { px += Math.cos(s.pos[k].a); py += Math.sin(s.pos[k].a); }
      const sx = px * 3, sy = py * 3; button.position.set(sx, -sy, 0); button.scale.set(1 + Math.abs(px) * 4 / 92, 1 + Math.abs(py) * 4 / 92, 1);
      stitches.forEach((st, i) => {
        const k = s.order[i]; if (k === undefined) { st.m.visible = st.knot.visible = false; return; }
        const p = s.pos[k], c = Math.cos(p.a), d = -Math.sin(p.a);
        a0.set(sx + c * 82, -sy + d * 82, zC(82) + 2); b0.set(c * 103, d * 103, zC(103) + 1.2);
        K.pose(st.m, a0, b0); st.knot.position.copy(a0); st.m.visible = st.knot.visible = true;
      });
    },
  };
}

// ---------- the fundus (retina laser) ----------
function retinaModel(K) {
  const CX = 180, CY = 330, RB = 420, RAD = 240;
  const g = new THREE.Group(), eye = new THREE.Group(); g.add(eye);
  const bowl = (d) => 58 - (d * d) / (2 * RB);
  K.reseed(31);
  const S = K.TS, k = S / (2 * RAD), cx = S / 2, cy = S / 2, X = (x) => cx + x * k, Y = (y) => cy + y * k; // local design offsets
  const disc = [-120, -20], mac = [-10, 10];
  const vesselsC = K.canvas(S, S, () => {});
  const fund = K.canvas(S, S, (c) => {
    const gr = c.createRadialGradient(X(mac[0]), Y(mac[1]), 10 * k, cx, cy, RAD * k); gr.addColorStop(0, '#c4501f'); gr.addColorStop(0.5, '#d86a2c'); gr.addColorStop(1, '#8e2c12'); c.fillStyle = gr; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { const x = K.rnd() * S, y = K.rnd() * S, r = (1.5 + K.rnd() * 4) * k; c.fillStyle = `rgba(${K.rnd() < 0.5 ? '120,30,10' : '240,140,80'},${0.05 + K.rnd() * 0.08})`; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    const mg = c.createRadialGradient(X(mac[0]), Y(mac[1]), 0, X(mac[0]), Y(mac[1]), 34 * k); mg.addColorStop(0, 'rgba(70,14,6,.75)'); mg.addColorStop(1, 'rgba(70,14,6,0)'); c.fillStyle = mg; c.fillRect(0, 0, S, S);
    // arcades: veins dark and wide, arteries thinner and brighter, both leaving the disc and curving round the macula
    const v = vesselsC.getContext('2d');
    for (const [art, w, col] of [[0, 3.2, 'rgba(110,14,10,.95)'], [1, 2.3, 'rgba(200,50,30,.95)']]) {
      for (const sgn of [-1, 1]) {
        for (const [a0, len] of [[sgn * (0.55 + art * 0.12), 95], [sgn * 0.15 + Math.PI, 30], [sgn * 1.25, 40]]) {
          const draw = (cc, col2, ww) => { K.reseed(1000 + art * 50 + (sgn + 1) * 7 + len); K.vessel(cc, X(disc[0]) + art * 2 * k, Y(disc[1]), a0, len, ww * k, col2, 3, 0.22); };
          draw(c, col, w); draw(v, 'rgba(255,255,255,1)', w);
        }
      }
    }
    c.save(); c.translate(X(disc[0]), Y(disc[1]));
    const dg = c.createRadialGradient(4 * k, -2 * k, 2 * k, 0, 0, 22 * k); dg.addColorStop(0, '#fff2cf'); dg.addColorStop(0.45, '#f2c890'); dg.addColorStop(1, 'rgba(220,120,60,0)'); c.fillStyle = dg; c.beginPath(); c.ellipse(0, 0, 22 * k, 24 * k, 0, 0, TAU); c.fill(); c.restore();
  });
  const bumpC = K.canvas(S, S, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.filter = `blur(${Math.max(1, k * 1.2)}px)`; c.drawImage(vesselsC, 0, 0); c.filter = 'none'; });
  const geo = new THREE.CircleGeometry(RAD, 160); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), dd = Math.hypot(x - disc[0], -y - disc[1]); p.setZ(i, bowl(Math.hypot(x, y)) + 3 * Math.exp(-dd * dd / 300) - 2 * Math.exp(-((x - mac[0]) ** 2 + (-y - mac[1]) ** 2) / 500)); }
  geo.computeVertexNormals(); K.planarUV(geo, RAD);
  const retina = new THREE.Mesh(geo, K.wet({ map: K.ctex(fund), bumpMap: K.ctex(bumpC, false), bumpScale: 2.5, roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.35, sheen: 0.15 }));
  retina.receiveShadow = true; eye.add(retina);
  // the tear: a grey horseshoe flap lifted off a dark red hole
  const tear = new THREE.Group(); eye.add(tear);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 32).scale(12, 7, 1), K.wet({ color: 0x4a0a05, roughness: 0.6, clearcoat: 0.3 })); tear.add(hole);
  const fs = new THREE.Shape(); fs.absellipse(0, 0, 14, 9, 0, Math.PI * 1.5, false); fs.absellipse(0, 0, 10, 5.5, Math.PI * 1.5, 0, true);
  const flapG = new THREE.ExtrudeGeometry(fs, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.6, bevelSegments: 2, curveSegments: 24 });
  const flap = new THREE.Mesh(flapG, K.wet({ color: 0xd8b8a4, roughness: 0.4, clearcoat: 0.6, transparent: true, opacity: 0.85 })); flap.rotation.x = 0.45; flap.position.z = 2; flap.castShadow = true; tear.add(flap);
  // laser burns: a white flash that settles into a grey-white spot with a pigmented ring
  const N = 200, spotG = new THREE.CircleGeometry(4.2, 18), ringG = new THREE.RingGeometry(4, 6.4, 18);
  const spotM = K.M(new THREE.MeshBasicMaterial({ color: 0xffffff })), ringM = K.M(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  const spots = new THREE.InstancedMesh(spotG, spotM, N), rings = new THREE.InstancedMesh(ringG, ringM, N);
  for (const m of [spots, rings]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); eye.add(m); }
  const born = []; const _o = new THREE.Object3D(), _c = new THREE.Color();
  return {
    root: g, lift: 0.6,
    zAt(x, y) { return bowl(Math.hypot(x - CX, y - CY)) + 1; },
    update(R) {
      const s = R.s, def = R.def, [ox, oy] = def.off(R);
      eye.position.copy(L(CX + ox, CY + oy));
      tear.position.set(Math.cos(s.ta) * s.tr, -Math.sin(s.ta) * s.tr, 0); tear.position.z = bowl(s.tr) + 0.3; tear.rotation.z = -s.ta;
      while (born.length < s.spots.length) born.push(R.t);
      const n = Math.min(N, s.spots.length); spots.count = rings.count = n;
      const tx = tear.position.x, ty = tear.position.y;
      for (let i = 0; i < n; i++) {
        const sp = s.spots[i], x = tx + sp.dx, y = ty - sp.dy, age = R.t - born[i];
        _o.position.set(x, y, bowl(Math.hypot(x, y)) + 0.35); _o.scale.setScalar(age < 0.15 ? 1.25 : 1); _o.updateMatrix();
        spots.setMatrixAt(i, _o.matrix); _o.position.z -= 0.1; _o.updateMatrix(); rings.setMatrixAt(i, _o.matrix);
        const f = Math.min(1, age / 0.5); if (age < 0.12) _c.setRGB(2.4, 2.2, 1.7); else _c.setRGB(0.95 - 0.12 * f, 0.9 - 0.12 * f, 0.8 - 0.1 * f); spots.setColorAt(i, _c);
        _c.setRGB(0.22, 0.07, 0.03).multiplyScalar(f); rings.setColorAt(i, _c);
      }
      for (const m of [spots, rings]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    },
  };
}

// ---------- the heart, cut away (mitral valve repair) ----------
function mitralModel(K) {
  const g = new THREE.Group(); K.reseed(5);
  const VX = 180, VY = 300, AX = 92, AY = 38, TOP = 40, FLOOR = 6, VZ = 30, PX = 180, PY = 470;
  // the heart: epicardium outside, the cut face of the muscle on top, the left ventricle opened up
  const heart = new THREE.Shape(); const hp = (x, y) => [x, -y];
  heart.moveTo(...hp(180, 168)); heart.bezierCurveTo(...hp(262, 150), ...hp(344, 196), ...hp(340, 330)); heart.bezierCurveTo(...hp(336, 470), ...hp(250, 560), ...hp(190, 606));
  heart.bezierCurveTo(...hp(120, 560), ...hp(22, 470), ...hp(22, 330)); heart.bezierCurveTo(...hp(18, 196), ...hp(98, 150), ...hp(180, 168));
  const cav = new THREE.Path(); cav.absellipse(180, -380, 116, 152, 0, TAU, true); heart.holes.push(cav);
  const S = K.TS, cut = K.canvas(S, S, (c) => { c.fillStyle = '#5e1614'; c.fillRect(0, 0, S, S); for (let i = 0; i < 1800; i++) { const x = K.rnd() * S, y = K.rnd() * S, a = Math.sin(x / S * 5) * 0.6 + 0.4; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '40,6,6' : '170,60,52'},${0.12 + K.rnd() * 0.18})`; c.lineWidth = 1 + K.rnd() * 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); c.stroke(); } });
  const epi = K.canvas(S, S, (c) => { c.fillStyle = '#9a3a30'; c.fillRect(0, 0, S, S); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(236,196,120,${0.2 + K.rnd() * 0.4})`; c.beginPath(); c.ellipse(K.rnd() * S, K.rnd() * S * 0.4, 20 + K.rnd() * 50, 8 + K.rnd() * 20, K.rnd(), 0, TAU); c.fill(); } for (let i = 0; i < 6; i++) K.vessel(c, K.rnd() * S, 0, Math.PI / 2 + (K.rnd() - 0.5), 140, 6, 'rgba(90,20,40,.6)', 3, 0.25); });
  const cutT = K.ctex(cut); cutT.wrapS = cutT.wrapT = THREE.RepeatWrapping; cutT.repeat.set(1 / 200, 1 / 200);
  const epiT = K.ctex(epi); epiT.wrapS = epiT.wrapT = THREE.RepeatWrapping; epiT.repeat.set(1 / 300, 1 / 30);
  const hg = new THREE.ExtrudeGeometry(heart, { depth: TOP - FLOOR - 8, bevelEnabled: true, bevelThickness: 8, bevelSize: 7, bevelSegments: 5, curveSegments: 48 }); hg.translate(0, 0, FLOOR);
  const heartM = new THREE.Mesh(hg, [K.wet({ map: cutT, roughness: 0.55, clearcoat: 0.3, sheen: 0.05, envMapIntensity: K.env ? 0.08 : 0 }), K.wet({ map: epiT, roughness: 0.38, clearcoat: 0.9, sheen: 0.1, envMapIntensity: K.env ? 0.35 : 0 })]); heartM.castShadow = heartM.receiveShadow = true; g.add(heartM);
  // surgical drape round the field: teal cotton with soft folds
  const weave = K.canvas(128, 128, (c) => { c.fillStyle = '#808080'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 4) { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(i, 0, 2, 128); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, i, 128, 2); } });
  const wv = K.ctex(weave, false); wv.wrapS = wv.wrapT = THREE.RepeatWrapping; wv.repeat.set(60, 110);
  const dg = new THREE.PlaneGeometry(760, 1100, 90, 140), dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), y = dp.getY(i); dp.setZ(i, -6 + 5 * Math.sin(x * 0.045 + Math.sin(y * 0.02) * 2) + 3 * Math.sin(y * 0.06 + x * 0.01)); }
  dg.computeVertexNormals();
  const drape = new THREE.Mesh(dg, K.wet({ color: 0x1c5b5d, roughness: 0.92, clearcoat: 0, sheen: 0.7, sheenColor: new THREE.Color(0x6fb0b0), bumpMap: wv, bumpScale: 0.8, envMapIntensity: 0 }));
  drape.position.set(W / 2, -H / 2, 0); drape.receiveShadow = true; g.add(drape);
  // ventricle floor: trabeculated, darker
  const floorS = new THREE.Shape(); floorS.absellipse(180, -380, 118, 154, 0, TAU);
  const trab = K.canvas(S / 2, S / 2, (c, w) => { c.fillStyle = '#4a0f0e'; c.fillRect(0, 0, w, w); for (let i = 0; i < 160; i++) { c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '110,32,28' : '24,3,3'},.35)`; c.lineWidth = 2 + K.rnd() * 7; c.beginPath(); const x = K.rnd() * w, y = K.rnd() * w, a = K.rnd() * TAU, l = 20 + K.rnd() * 60; c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.5, y + Math.sin(a + 1) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); } });
  const trabB = K.canvas(S / 2, S / 2, (c) => { c.filter = 'blur(2px)'; c.drawImage(trab, 0, 0); }); const trT = K.ctex(trabB), trB = K.ctex(trabB, false); for (const t of [trT, trB]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 120, 1 / 120); }
  const fl = new THREE.Mesh(new THREE.ShapeGeometry(floorS, 32), K.wet({ map: trT, bumpMap: trB, bumpScale: 3, roughness: 0.4, clearcoat: 0.8 })); fl.position.z = FLOOR + 1; fl.receiveShadow = true; g.add(fl);
  // papillary muscle rising from the floor
  const pm = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [30, 0], [26, 8], [17, 18], [12, 24], [8, 27], [0, 28]].map(([r, z]) => new THREE.Vector2(r, z)), 32), K.wet({ map: cutT, color: 0xd07060, roughness: 0.4, clearcoat: 0.8 }));
  pm.rotation.x = Math.PI / 2; pm.position.copy(L(PX, PY, FLOOR)); pm.scale.set(1.25, 1, 1); pm.castShadow = true; g.add(pm);
  const tipP = L(PX, PY - 6, FLOOR + 26);
  // the valve: an annuloplasty ring, two leaflets (front and the floppy back one with its three scallops)
  const ringCurve = new THREE.EllipseCurve(0, 0, AX, AY, 0, TAU); const rpts = ringCurve.getPoints(96).map((q) => new THREE.Vector3(q.x, q.y, 0));
  const knit = K.canvas(128, 128, (c) => { c.fillStyle = '#ece8e0'; c.fillRect(0, 0, 128, 128); c.strokeStyle = 'rgba(120,110,100,.5)'; for (let i = 0; i < 128; i += 6) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 20, 128); c.stroke(); } });
  const kt = K.ctex(knit); kt.wrapS = kt.wrapT = THREE.RepeatWrapping; kt.repeat.set(40, 1);
  const ring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rpts, true), 120, 4.2, 12, true), K.wet({ map: kt, roughness: 0.85, clearcoat: 0, sheen: 0.6, sheenColor: new THREE.Color(0xffffff) }));
  ring.position.copy(L(VX, VY, VZ)); ring.castShadow = true; g.add(ring);
  const NX = 44, NV = 14;
  const leafGeo = () => { const geo = new THREE.PlaneGeometry(1, 1, NX, NV); return geo; };
  const leafMat = K.wet({ color: 0xe8b48e, roughness: 0.45, clearcoat: 0.35, sheen: 0.8, sheenColor: new THREE.Color(0xffe4d0), side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
  const ant = new THREE.Mesh(leafGeo(), leafMat), post = new THREE.Mesh(leafGeo(), leafMat);
  for (const m of [ant, post]) { m.position.copy(L(VX, VY, 0)); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; g.add(m); }
  // the opening behind the valve: the atrium, dark
  const dark = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(AX - 2, AY - 2, 1), K.M(new THREE.MeshBasicMaterial({ color: 0x0a0202 }))); dark.position.copy(L(VX, VY, VZ - 14)); g.add(dark);
  // cords: native chordae to the front leaflet, white PTFE neo-chords with felt pledgets for each repaired scallop
  const chordM = K.wet({ color: 0xf6eee6, roughness: 0.45, clearcoat: 0.4 }), ptfe = K.wet({ color: 0xffffff, roughness: 0.35, clearcoat: 0.6, sheen: 0 });
  const drawM = K.wet({ color: 0x8cc0ff, roughness: 0.3, clearcoat: 0.6, emissive: new THREE.Color(0.05, 0.12, 0.25) });
  const native = Array.from({ length: 5 }, () => { const m = K.stick(chordM, 0.8); g.add(m); return m; });
  const neo = Array.from({ length: 3 }, () => { const m = K.stick(ptfe, 1.1); m.visible = false; g.add(m); return m; });
  const pledget = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 3), K.wet({ color: 0xffffff, roughness: 0.95, clearcoat: 0, sheen: 0.6 })); pledget.position.copy(tipP).add(new THREE.Vector3(0, -2, 1)); pledget.visible = false; g.add(pledget);
  const drag = K.stick(drawM, 0.9); drag.visible = false; g.add(drag);
  // saline test: water spurting back through the leak while the valve is shut
  const water = K.glass({ envMapIntensity: K.env ? 2.2 : 0 }); const drops = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), water); m.visible = false; g.add(m); return m; });
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  function edge(R, u, open, ant) { // free edge point at u in [-1, 1], in valve-local design units (x, y down)
    const s = R.s; if (ant) return [u * AX * 0.94, -2 - open * 30 * Math.sqrt(1 - u * u), -open * 14];
    let y = 2, z = -open * 18;
    for (let k = 0; k < 3; k++) { const ex = s.edge[k].x - VX, w = Math.exp(-(((u * AX) - ex) ** 2) / 500), corded = s.cords.some((c) => c.k === k);
      y += w * (open * 46 - (corded ? open * 30 : 0)); z += w * (1 - open) * (corded ? 0 : 14) - w * 3 * Math.cos(((u * AX) - ex) / 50 * Math.PI) * 0; }
    return [u * AX * 0.94, y + 3 * Math.cos((u * AX - (s.edge[0].x - VX)) / 50 * TAU) * 0.4, z];
  }
  function shapeLeaf(m, R, open, isAnt) {
    const p = m.geometry.attributes.position;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NX; i++) {
      const u = -1 + (2 * i) / NX, v = j / NV, sq = Math.sqrt(Math.max(0, 1 - u * u));
      const ay = (isAnt ? -1 : 1) * AY * sq, [ex, ey, ez] = edge(R, u * 0.98, open, isAnt);
      const x = u * AX * (1 - v) + ex * v, y = ay * (1 - v) + ey * v, bil = Math.sin(v * Math.PI) * (isAnt ? 3 : 5) * (1 - open);
      p.setXYZ(j * (NX + 1) + i, x, -y, VZ + ez * v + bil - v * v * open * 6);
    }
    p.needsUpdate = true; m.geometry.computeVertexNormals();
  }
  const toW = (vx, vy, vz) => L(VX + vx, VY + vy, vz);
  return {
    root: g, keyScale: 0.5, lift: 0.4, hide: true,
    zAt(x, y) { const dv = ((x - VX) / AX) ** 2 + ((y - VY) / AY) ** 2; if (dv < 1.6) return VZ + 2; if (Math.hypot(x - PX, y - PY) < 34) return FLOOR + 28; return ((x - 180) / 116) ** 2 + ((y - 380) / 152) ** 2 < 1 ? FLOOR + 3 : TOP + 2; },
    update(R, dt) {
      const s = R.s, b = beat(R.t, s.period), open = 1 - b;
      shapeLeaf(ant, R, open, true); shapeLeaf(post, R, open, false);
      for (let i = 0; i < native.length; i++) { const u = -0.7 + i * 0.35, [ex, ey, ez] = edge(R, u, open, true); tmpB.copy(toW(ex, ey, VZ + ez)); tmpA.copy(tipP).add(new THREE.Vector3((i - 2) * 4, 0, 0)); K.pose(native[i], tmpA, tmpB); }
      neo.forEach((m, i) => { const c = s.cords[i]; if (!c) { m.visible = false; return; } const u = (s.edge[c.k].x - VX) / (AX * 0.94), [ex, ey, ez] = edge(R, u, open, false); K.pose(m, tipP, toW(ex, ey, VZ + ez)); m.visible = true; });
      pledget.visible = s.cords.length > 0;
      if (s.drag && R.I) { const f = R.I; K.pose(drag, tipP, L(f.x, f.y, this.zAt(f.x, f.y) + 4)); drag.visible = true; } else drag.visible = false;
      const leak = s.leak * b;
      drops.forEach((d, i) => { if (leak < 0.05) { d.visible = false; return; } const k = i % 3; if (s.cords.some((c) => c.k === k)) { d.visible = false; return; } const ph = (R.t * 1.6 + i * 0.37) % 1; d.visible = true; d.position.copy(toW(s.edge[k].x - VX + Math.sin(i * 7) * 6, 2 - ph * 26, VZ + 4 + ph * 30)); d.scale.setScalar((1 - ph) * leak + 0.2); });
    },
  };
}

// ---------- 3D echo of the atrial septum (hole-in-heart closure) ----------
function septalModel(K) {
  const top = new THREE.Group(), vol = new THREE.Group(), g = new THREE.Group(); top.add(vol); vol.add(g); K.reseed(9);
  // 3D echo renders tissue as a warm bronze volume on black; a dark glass screen sits behind it
  const nz = K.noiseTex(256, 500, '#808080', 0.6), nzb = K.canvas(256, 256, (c) => { c.filter = 'blur(3px)'; c.drawImage(nz, 0, 0); }); const bump = K.ctex(nzb, false); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(1 / 90, 1 / 90);
  const bronze = K.wet({ color: 0xc8874c, roughness: 0.62, clearcoat: 0.15, sheen: 0.5, sheenColor: new THREE.Color(0xffc890), bumpMap: bump, bumpScale: 1.6, envMapIntensity: K.env ? 0.25 : 0 });
  const back = K.wet({ color: 0x5a3418, roughness: 0.8, clearcoat: 0, bumpMap: bump, bumpScale: 2, envMapIntensity: 0 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H), K.M(new THREE.MeshPhysicalMaterial({ color: 0x020202, roughness: 0.15, clearcoat: 1, envMap: K.env, envMapIntensity: K.env ? 0.4 : 0 }))); screen.position.set(W / 2, -H / 2, -1); top.add(screen);
  // the chamber's back wall: a rumpled bronze surface fading to black at the edge of the volume
  const bw = new THREE.PlaneGeometry(330, 420, 60, 80); const bp = bw.attributes.position;
  const vc = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), r = Math.hypot(x / 165, y / 210); bp.setZ(i, 4 * Math.sin(x * 0.031 + 1) * Math.cos(y * 0.027) + 1.5 * Math.sin(x * 0.07 + y * 0.05) - 18 * r * r); const f = 1 - sm(0.55, 1, r); vc[i * 3] = vc[i * 3 + 1] = vc[i * 3 + 2] = f; }
  bw.setAttribute('color', new THREE.BufferAttribute(vc, 3)); back.vertexColors = true;
  bw.computeVertexNormals(); const backM = new THREE.Mesh(bw, back); backM.position.copy(L(180, 330, 18)); backM.receiveShadow = true; g.add(backM);
  // the septum: a thick wall across the volume with a round hole through it (built in its own plane, then stood up)
  const sep = new THREE.Group(); g.add(sep);
  const mkWall = (hy) => { // in wall coordinates: sx along the design y axis, sy toward the viewer; hole at (hy, 30)
    const NR = 40, NT = 96, pos = [], col = [], idx = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NT; i++) {
      const t = (i / NT) * TAU, r = 19 + Math.pow(j / NR, 1.6) * 420;
      let sx = hy + Math.cos(t) * r, sy = 30 + Math.sin(t) * r; sx = Math.min(520, Math.max(130, sx)); sy = Math.min(160, Math.max(-40, sy));
      const n = 3.2 * Math.sin(sx * 0.06 + Math.sin(sy * 0.05) * 2) + 2 * Math.sin(sy * 0.09 + sx * 0.02) + 1.2 * Math.sin(sx * 0.21 + sy * 0.17) + 4 * Math.exp(-((r - 19) ** 2) / 120);
      pos.push(n, -sx, sy + 6); const e = Math.min(sx - 130, 520 - sx, sy + 40, 160 - sy), f = Math.min(1, e / 40); col.push(f, f, f);
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NT; i++) { const a = j * (NT + 1) + i, b = a + NT + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
  };
  bronze.vertexColors = true; bronze.side = THREE.DoubleSide;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(21, 5, 12, 48), bronze.clone()); lip.material.vertexColors = false; K.M(lip.material); lip.rotation.y = Math.PI / 2; sep.add(lip);
  let wallFor = null; const wall = new THREE.Mesh(new THREE.BufferGeometry(), bronze); wall.castShadow = wall.receiveShadow = true; sep.add(wall);
  // catheter, the device's two nitinol discs and their waist
  const cathM = K.wet({ color: 0xffe2b8, roughness: 0.35, clearcoat: 0.5, sheen: 0 });
  const cath = K.stick(cathM, 3.2); g.add(cath);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 10), cathM); g.add(tip);
  const meshT = K.canvas(256, 256, (c) => { c.fillStyle = '#f2d2a2'; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(80,40,10,.55)'; c.lineWidth = 2; for (let a = 0; a < 72; a++) { c.beginPath(); for (let r = 0; r <= 128; r += 4) { const t = a / 72 * TAU + r * 0.02; c.lineTo(128 + Math.cos(t) * r, 128 + Math.sin(t) * r); } c.stroke(); } });
  const devM = K.wet({ map: K.ctex(meshT), roughness: 0.4, clearcoat: 0.4, sheen: 0.4, metalness: 0.2 });
  const discGeo = (cup) => { const pts = []; for (let i = 0; i <= 14; i++) { const r = (i / 14) * 30; pts.push(new THREE.Vector2(r, 3 - cup * (r / 30) ** 2)); } for (let i = 14; i >= 0; i--) { const r = (i / 14) * 30; pts.push(new THREE.Vector2(Math.max(0.01, r), -1 - cup * (r / 30) ** 2)); } const geo = new THREE.LatheGeometry(pts, 40); geo.rotateZ(Math.PI / 2); return geo; };
  const discL = new THREE.Mesh(discGeo(0), devM), discR = new THREE.Mesh(discGeo(-1), devM); discL.castShadow = discR.castShadow = true; let cupNow = 0;
  const waist = K.stick(devM, 9); g.add(discL, discR, waist);
  const zc = 36, A = new THREE.Vector3(), B = new THREE.Vector3();
  return {
    root: top, hide: true, free: true, light: { dir: [-0.5, 0.75, 0.9], i: 3.2, fill: 0.55 },
    zAt() { return zc; },
    update(R) {
      const s = R.s;
      if (wallFor !== s.hy) { wallFor = s.hy; wall.geometry.dispose(); wall.geometry = mkWall(s.hy); lip.position.set(0, -s.hy, 36); }
      sep.position.x = s.wall;
      vol.position.copy(L(s.wall, s.hy, zc)); g.position.copy(vol.position).negate(); vol.rotation.set(-0.38, -0.95, 0);
      A.copy(L(352, s.hy, zc)); B.copy(L(s.tip, s.hy, zc)); K.pose(cath, A, B); tip.position.copy(B);
      const def = R.step >= 2 ? (s.ten || 0) * 6 : 0;
      if (Math.abs(def - cupNow) > 0.25) { cupNow = def; discL.geometry.dispose(); discL.geometry = discGeo(-def * 1.2); }
      discL.visible = R.step >= 2; discL.position.copy(L(s.tip + 2, s.hy, zc));
      const right = R.done && R.step >= 3 && R.result && !R.result.fail; discR.visible = right; discR.position.copy(L(s.wall + 12, s.hy, zc));
      waist.visible = R.step >= 2; if (waist.visible) K.pose(waist, L(s.tip + 2, s.hy, zc), L(right ? s.wall + 12 : Math.max(s.tip + 4, s.wall + 4), s.hy, zc));
      tip.visible = R.step < 2;
    },
  };
}

const BUILDERS = { cataract: cataractModel, cornea: corneaModel, 'retina-laser': retinaModel, mitral: mitralModel, 'septal-closure': septalModel, ...B2, ...B3, ...B4, ...B5, ...B6, ...B7, ...B8 };
export const MODEL_IDS = new Set(Object.keys(BUILDERS));

export function createModels({ env, hi, patch }) {
  const K = makeKit({ env, hi, patch });
  const cache = new Map();
  return {
    has: (id) => MODEL_IDS.has(id),
    get(id) {
      if (!MODEL_IDS.has(id)) return null;
      if (!cache.has(id)) { const m = BUILDERS[id](K); const root = new THREE.Group(); root.position.set(-W / 2, H / 2, 0); root.add(m.root); m.anchor = root; root.traverse((o) => { if (o.isMesh && o.castShadow === false && !o.material.transparent) o.receiveShadow = true; }); cache.set(id, m); }
      return cache.get(id);
    },
  };
}

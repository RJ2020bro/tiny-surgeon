// Operating room 3D models, batch 4 (through the endoscope): colon polyp, stomach ulcer bleed, swallowed coin, inhaled
// peanut, mucus plugs. A lumen is a wet tunnel sinking away from the scope; the scope's own light falls off with depth.
import * as THREE from 'three';
import { TAU, blobPts } from '../kit.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const CX = 180, CY = 330, FR = 176;

// a lumen surface over the field: zf(x, y) gives depth (negative = away), paint(c, X, Y, k) its mucosa
export function lumen(K, { zf, paint, rough = 0.3, coat = 1, bump = 2.2, seg = 170 }) {
  const S = K.TS, k = S / (2 * FR), X = (x) => (x - CX) * k + S / 2, Y = (y) => (y - CY) * k + S / 2;
  const c = K.canvas(S, S, (g) => paint(g, X, Y, k));
  const geo = new THREE.CircleGeometry(FR, seg, 0, TAU); const p = geo.attributes.position;
  // more rings near the centre where the tunnel is steep: re-space radially
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, zf(x + CX, CY - y)); }
  geo.computeVertexNormals(); K.planarUV(geo, FR);
  // the scope light dies away down the tunnel: darken with depth
  let zmin = 0; for (let i = 0; i < p.count; i++) zmin = Math.min(zmin, p.getZ(i));
  const col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const f = Math.max(0.04, 1 - 0.92 * Math.pow(p.getZ(i) / (zmin || -1), 0.75)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, K.wet({ vertexColors: true, map: K.ctex(c), bumpMap: K.ctex(c, false), bumpScale: bump, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.06, sheen: 0.3 }));
  m.position.copy(L(CX, CY)); m.receiveShadow = true; return m;
}
const funnel = (cx, cy, depth, r0 = 170, p = 2.2) => (x, y) => { const d = Math.min(1, Math.hypot(x - cx, y - cy) / r0); return -depth * Math.pow(1 - d, p); };
// mucosa painters
const mucosa = (K, base, fold, vessels = 14) => (c, X, Y, k) => {
  const S = c.canvas.width; c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '255,220,210' : '110,30,25'},${0.04 + K.rnd() * 0.05})`; c.beginPath(); c.arc(K.rnd() * S, K.rnd() * S, 1 + K.rnd() * 5, 0, TAU); c.fill(); }
  for (let i = 0; i < vessels; i++) K.vessel(c, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 50, 2.4 * k, 'rgba(160,30,40,.45)', 3, 0.35);
  if (fold) fold(c, X, Y, k, S);
};
const rings = (n, col, w) => (c, X, Y, k) => { for (let i = 0; i < n; i++) { const r = 166 - i * (150 / n); c.strokeStyle = col; c.lineWidth = w * k; c.beginPath(); c.arc(X(CX), Y(CY), r * k, 0, TAU); c.stroke(); } };

function polyp(K) {
  const g = new THREE.Group(); K.reseed(101);
  const zf = funnel(CX + 30, CY - 60, 260, 200, 2.6);
  g.add(lumen(K, { zf, paint: mucosa(K, '#d88c78', (c, X, Y, k) => { for (let i = 0; i < 7; i++) { c.strokeStyle = 'rgba(255,230,220,.25)'; c.lineWidth = 10 * k; c.beginPath(); c.arc(X(CX + 30), Y(CY - 60), (40 + i * 24) * k, Math.PI * (0.05 + i * 0.1), Math.PI * (0.95 + i * 0.1)); c.stroke(); c.strokeStyle = 'rgba(90,20,18,.25)'; c.lineWidth = 4 * k; c.beginPath(); c.arc(X(CX + 30), Y(CY - 60), (46 + i * 24) * k, Math.PI * (0.05 + i * 0.1), Math.PI * (0.95 + i * 0.1)); c.stroke(); } }) }));
  const pmat = K.wet({ color: 0xd8807a, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.6, bumpMap: K.ctex(K.noiseTex(128, 300, '#808080', 0.6), false), bumpScale: 3 });
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), pmat); head.castShadow = true; g.add(head);
  { const p = head.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), n = 1 + 0.12 * Math.sin(v.x * 7) * Math.cos(v.y * 6) + 0.08 * Math.sin(v.z * 9); p.setXYZ(i, v.x * n, v.y * n, v.z * n); } head.geometry.computeVertexNormals(); }
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), K.wet({ color: 0xbcd4ff, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.55, sheen: 0 })); g.add(cushion);
  const snare = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 64), K.steelM); g.add(snare);
  return {
    root: g, keyScale: 0.8, lift: 0.35, hide: true,
    zAt: (x, y) => zf(x, y) + 12,
    update(R) {
      const s = R.s, [sx, sy] = R.def.sway(R), x = s.px + sx, y = s.py + sy, z = zf(x, y);
      head.position.copy(L(x, y - s.lift * 10, z + 18 + s.lift * 10)); head.scale.set(22, 22, 16);
      cushion.visible = s.lift > 0; cushion.position.copy(L(x, y + 14, z + 4)); cushion.scale.set(30 + s.lift * 16, 14 + s.lift * 10, 6 + s.lift * 12);
      snare.visible = R.step >= 2 || (R.step === 1 && Math.abs(s.ang) > 0.2);
      if (R.step >= 2) { snare.position.copy(L(s.lx, s.ly, zf(s.lx, s.ly) + 16)); snare.scale.setScalar(40); } else if (R.step === 1) { snare.position.copy(L(x, y, z + 16)); snare.scale.setScalar(45); }
    },
    guides(R, o) { const s = R.s; if (R.step !== 1) return; const [sx, sy] = R.def.sway(R), x = s.px + sx, y = s.py + sy; o.strokeStyle = '#d8e2f0'; o.lineWidth = 2.5; o.beginPath(); o.arc(x, y, 45, -Math.PI / 2, -Math.PI / 2 + s.ang, s.ang < 0); o.stroke(); },
  };
}

// an endoscopic clip: a short body and two prongs, open or closed
function endoClip(K, mat) {
  const c = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 14, 16), mat); body.position.y = 10; c.add(body);
  const prongs = [-1, 1].map((sd) => { const p = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 14, 1.4), mat); m.position.y = -7; p.add(m); p.position.set(sd * 2, 3, 0); c.add(p); return p; });
  c.open = (o) => { prongs[0].rotation.z = -0.45 * o; prongs[1].rotation.z = 0.45 * o; };
  c.scale.setScalar(0.75); c.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return c;
}

function ulcer(K) {
  const g = new THREE.Group(); K.reseed(102);
  let built = false, zf = null; const clipM = K.M(new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: K.env ? 1 : 0.5, roughness: 0.25, envMap: K.env, envMapIntensity: K.env ? 1 : 0 }));
  const blood = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), K.wet({ color: 0x6a0808, roughness: 0.1, clearcoat: 1 })); g.add(blood);
  const trickle = new THREE.Mesh(new THREE.BufferGeometry(), blood.material); g.add(trickle);
  return {
    root: g, keyScale: 0.8, lift: 0.35, hide: true,
    zAt: (x, y) => (zf ? zf(x, y) : 0) + 8,
    update(R) {
      const s = R.s, ca = Math.cos(s.va), sa = Math.sin(s.va);
      if (!built) { built = true; const base = funnel(CX - 40, CY + 120, 120, 260, 2);
        zf = (x, y) => { const dx = x - s.vx, dy = y - s.vy, u = (dx * ca + dy * sa) / 66, v = (-dx * sa + dy * ca) / 52, e = u * u + v * v; return base(x, y) - 7 * Math.exp(-e * 2.2) + 3 * Math.exp(-((Math.sqrt(e) - 1) ** 2) * 18); };
        g.add(lumen(K, { zf, paint: mucosa(K, '#d8947e', (c, X, Y, k) => {
          for (let i = 0; i < 9; i++) { c.strokeStyle = 'rgba(255,235,225,.22)'; c.lineWidth = 9 * k; c.beginPath(); let x = K.rnd() * 360, y = 140 + K.rnd() * 380; c.moveTo(X(x), Y(y)); for (let j = 0; j < 20; j++) { x += 12; y += (K.rnd() - 0.5) * 14; c.lineTo(X(x), Y(y)); } c.stroke(); }
          c.save(); c.translate(X(s.vx), Y(s.vy)); c.rotate(s.va); const gr = c.createRadialGradient(0, 0, 10 * k, 0, 0, 66 * k); gr.addColorStop(0, '#f2ead6'); gr.addColorStop(0.75, '#e8dcc0'); gr.addColorStop(1, '#c06858'); c.fillStyle = gr; c.beginPath(); c.ellipse(0, 0, 66 * k, 52 * k, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(190,90,80,.8)'; c.lineWidth = 4 * k; c.stroke(); c.restore();
        }) }));
        g.add(K.tube([[s.vx - ca * 44, s.vy - sa * 44, zf(s.vx - ca * 44, s.vy - sa * 44) + 2.5], [s.vx, s.vy, zf(s.vx, s.vy) + 4], [s.vx + ca * 44, s.vy + sa * 44, zf(s.vx + ca * 44, s.vy + sa * 44) + 2.5]], 3.6, K.wet({ color: 0x7a1218, roughness: 0.2, clearcoat: 1 })));
      }
      const bleeding = s.clips.length < 2 && !R.done, pul = 0.5 + 0.5 * Math.sin(R.t * 8);
      blood.visible = trickle.visible = bleeding; blood.position.copy(L(s.vx, s.vy, zf(s.vx, s.vy) + 5)); blood.scale.set(6 + pul * 3, 6 + pul * 3, 3 + pul * 2);
      if (bleeding && !trickle.geometry.attributes.position) { const pts = []; for (let i = 0; i <= 10; i++) { const x = s.vx + i * 3, y = s.vy + i * 9; pts.push(L(x, y, zf(x, y) + 1.6)); } trickle.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 2.4, 8); }
    },
  };
}

function coin(K) {
  const g = new THREE.Group(); K.reseed(103);
  const zf = funnel(CX, CY, 340, 175, 1.7);
  g.add(lumen(K, { zf, paint: mucosa(K, '#e0a492', rings(7, 'rgba(255,235,225,.2)', 8)) }));
  const ringsM = K.wet({ color: 0xe2a896, roughness: 0.3, clearcoat: 1, sheen: 0.4 });
  const folds = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 10, 96), ringsM); g.add(m); return m; });
  const tightM = K.wet({ color: 0xa04a40, roughness: 0.35, clearcoat: 0.9, transparent: true, opacity: 0 }); const tight = new THREE.Mesh(new THREE.TorusGeometry(120, 14, 14, 96), tightM); tight.position.copy(L(CX, CY, zf(CX + 120, CY) + 6)); g.add(tight);
  const goldM = K.M(new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: K.env ? 1 : 0.6, roughness: 0.32, envMap: K.env, envMapIntensity: K.env ? 1.1 : 0 }));
  const face = K.canvas(256, 256, (c) => { c.fillStyle = '#b0904a'; c.fillRect(0, 0, 256, 256); c.strokeStyle = 'rgba(255,240,200,.7)'; c.lineWidth = 6; c.beginPath(); c.arc(128, 128, 112, 0, TAU); c.stroke(); c.fillStyle = 'rgba(80,60,20,.6)'; c.font = 'bold 120px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('5', 128, 136); });
  const faceM = K.M(new THREE.MeshStandardMaterial({ map: K.ctex(face), bumpMap: K.ctex(face, false), bumpScale: 2, metalness: K.env ? 1 : 0.6, roughness: 0.3, envMap: K.env, envMapIntensity: K.env ? 1.1 : 0 }));
  const coinM = new THREE.Mesh(new THREE.CylinderGeometry(54, 54, 6, 64), [goldM, faceM, faceM]); coinM.castShadow = true;
  const cg = new THREE.Group(); cg.add(coinM); cg.position.copy(L(CX, CY, zf(CX + 30, CY) + 20)); g.add(cg);
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: () => zf(CX + 56, CY) + 24,
    update(R) {
      const s = R.s, zz = (s.p * 3) % 1;
      folds.forEach((m, i) => { const r = 160 - i * 30 + zz * 30; m.position.copy(L(CX, CY, zf(CX + r, CY) + 3)); m.scale.setScalar(r); m.scale.z = r; });
      const t = [0.25, 0.55, 0.85].map((u) => Math.max(0, 1 - Math.abs(s.p - u) / 0.08)).reduce((a, b) => Math.max(a, b), 0); tightM.opacity = t * 0.85; tight.visible = t > 0.02;
      cg.rotation.set(Math.PI / 2 - Math.acos(20 / 54), 0, -s.tilt); cg.rotation.order = 'ZXY';
    },
  };
}

function peanut(K) {
  const g = new THREE.Group(); K.reseed(104);
  const zf = funnel(CX, CY, 300, 175, 1.9);
  g.add(lumen(K, { zf, paint: mucosa(K, '#e8b0a0', rings(8, 'rgba(255,240,235,.3)', 9), 10) }));
  const pm = K.wet({ color: 0xc89a5a, roughness: 0.55, clearcoat: 0.2, sheen: 0.5, sheenColor: new THREE.Color(0xffe8c0), bumpMap: K.ctex(K.noiseTex(128, 200, '#808080', 0.5), false), bumpScale: 1.5 });
  const nut = new THREE.Mesh(new THREE.SphereGeometry(36, 48, 24), pm); nut.scale.set(1, 1, 0.6); nut.castShadow = true;
  const seam = new THREE.Mesh(new THREE.BoxGeometry(40, 7, 6), K.M(new THREE.MeshBasicMaterial({ color: 0x140804 }))); seam.position.set(20, 0, 18);
  const ng = new THREE.Group(); ng.add(nut, seam); g.add(ng);
  const dark = new THREE.Mesh(new THREE.CircleGeometry(40, 48), K.M(new THREE.MeshBasicMaterial({ color: 0x0c0403 }))); g.add(dark);
  const balloon = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), K.wet({ color: 0x9cc4ff, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.55, sheen: 0 })); g.add(balloon);
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: (x, y) => zf(x, y) + 10,
    update(R) {
      const s = R.s, cx = R.step === 2 ? CX + Math.sin(s.p * 9) * 70 : CX;
      const z = zf(CX + 40, CY); dark.position.copy(L(cx, CY, z - 2)); ng.position.copy(L(cx, CY, z + 14)); ng.visible = !R.done;
      ng.rotation.z = -R.def.gap(R); // the seam lines up with the dashed line when the gap is open
      balloon.visible = R.step === 1; if (balloon.visible) { const r = 36 * (0.6 + s.size * 0.7); balloon.position.copy(L(cx, CY, z + 4)); balloon.scale.set(r, r, r * 0.5); }
    },
    guides(R, o, D) { if (R.step === 0) { o.setLineDash([4, 4]); o.strokeStyle = D.C.amber; o.lineWidth = 2; o.beginPath(); o.moveTo(CX, CY); o.lineTo(CX, CY - 60); o.stroke(); o.setLineDash([]); } },
  };
}

function mucus(K) {
  const g = new THREE.Group(); K.reseed(105);
  let zf = null, built = false;
  const mm = K.wet({ color: 0xcdb848, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.4 });
  const plugs = Array.from({ length: 4 }, (_, j) => { const geo = new THREE.IcosahedronGeometry(1, 4), pp = geo.attributes.position; for (let i = 0; i < pp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pp, i), n = 1 + 0.18 * Math.sin(v.x * 5 + j) * Math.cos(v.y * 4) + 0.1 * Math.sin(v.z * 8 + j * 2); pp.setXYZ(i, v.x * n, v.y * n, v.z * n); } geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mm); m.castShadow = true; g.add(m); return m; });
  return {
    root: g, keyScale: 0.8, lift: 0.3, hide: true,
    zAt: (x, y) => (zf ? zf(x, y) : 0) + 8,
    update(R) {
      const s = R.s;
      if (!built) { built = true;
        zf = (x, y) => { let z = -60 * Math.pow(Math.min(1, Math.hypot(x - CX, y - CY) / 175), 0) * 0 - 30 * (1 - Math.min(1, Math.hypot(x - CX, y - CY) / 175)); for (const [hx, hy] of s.holes) { const d = Math.hypot(x - hx, y - hy) / 36; z -= 120 * Math.exp(-d * d * 1.4); } return z; };
        g.add(lumen(K, { zf, paint: mucosa(K, '#e8b0a0', (c, X, Y, k) => { for (const [hx, hy] of s.holes) { const gr = c.createRadialGradient(X(hx), Y(hy), 4 * k, X(hx), Y(hy), 40 * k); gr.addColorStop(0, '#1a0604'); gr.addColorStop(0.6, 'rgba(120,40,30,.6)'); gr.addColorStop(1, 'rgba(120,40,30,0)'); c.fillStyle = gr; c.beginPath(); c.arc(X(hx), Y(hy), 40 * k, 0, TAU); c.fill(); for (let r = 0; r < 3; r++) { c.strokeStyle = 'rgba(255,235,225,.25)'; c.lineWidth = 3 * k; c.beginPath(); c.arc(X(hx), Y(hy), (14 + r * 8) * k, 0, TAU); c.stroke(); } } }) }));
      }
      plugs.forEach((m, i) => { const p = s.plugs[i]; m.visible = p && p.hp > 0; if (!m.visible) return; const [x, y] = s.holes[p.h], r = 12 + 12 * p.hp; m.position.copy(L(x, y, zf(x, y) + 70 + 40 * p.hp)); m.scale.set(r, r, r * 0.8); m.rotation.z = R.t * 0.3 + i; });
    },
  };
}

export const B4 = { polyp, 'ulcer-clip': ulcer, coin, peanut, 'mucus-plugs': mucus };

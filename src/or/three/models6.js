// Operating room 3D models, batch 6: bladder tumour, prostate channel, knee cartilage plugs, joint wash-out, bowel join.
import * as THREE from 'three';
import { TAU, blobPts } from '../kit.js';
import { lumen } from './models4.js';
import { drape } from './models3.js';
import { drawGrid } from '../draw.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const CX = 180, CY = 330, FR = 176;
const paintM = (K, base, extra) => (c, X, Y, k) => {
  const S = c.canvas.width; c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '255,225,215' : '110,30,25'},${0.04 + K.rnd() * 0.05})`; c.beginPath(); c.arc(K.rnd() * S, K.rnd() * S, 1 + K.rnd() * 5, 0, TAU); c.fill(); }
  for (let i = 0; i < 14; i++) K.vessel(c, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 60, 2.2 * k, 'rgba(170,40,45,.5)', 3, 0.3);
  if (extra) extra(c, X, Y, k);
};
const bowl = (depth) => (x, y) => -depth * (1 - Math.min(1, Math.hypot(x - CX, y - CY) / FR) ** 2);
const smoothBlob = (pts) => { const v = pts.map(([x, y]) => new THREE.Vector2(x, -y)), sh = new THREE.Shape(); sh.moveTo(v[0].x, v[0].y); sh.splineThru([...v.slice(1), v[0]]); return sh; };
const blobMesh = (pts, mat, z, h = 10, size = 4) => { const geo = new THREE.ExtrudeGeometry(smoothBlob(pts), { depth: 1, bevelEnabled: true, bevelThickness: h, bevelSize: size, bevelSegments: 8, curveSegments: 6 }); const m = new THREE.Mesh(geo, mat); m.position.z = z; m.castShadow = true; m.receiveShadow = true; return m; };
const deform = (geo, amp = 0.18, seed = 0) => { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + amp * Math.sin(v.x * 5 + seed) * Math.cos(v.y * 4 + seed) + amp * 0.6 * Math.sin(v.z * 8 + seed * 2); p.setXYZ(i, v.x * n, v.y * n, v.z * n); } geo.computeVertexNormals(); return geo; };

// a height field over a procedure grid: each corner averages the cells around it, rewritten from the run each frame
function gridField(G, mat) {
  const n = G.n, geo = new THREE.PlaneGeometry(G.w, G.h, n, n), col = new Float32Array((n + 1) * (n + 1) * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); mat.vertexColors = true;
  const m = new THREE.Mesh(geo, mat); m.position.copy(L(G.x0 + G.w / 2, G.y0 + G.h / 2)); m.castShadow = m.receiveShadow = true;
  const cell = new Array(n * n);
  m.set = (fn) => { // fn(k) -> [height, r, g, b] (0-1 colour) for grid cell k
    for (let k = 0; k < n * n; k++) cell[k] = fn(k);
    const p = geo.attributes.position;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      let h = 0, r = 0, gg = 0, b = 0, w = 0;
      for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const o = cell[jj * n + ii]; h += o[0]; r += o[1]; gg += o[2]; b += o[3]; w++; }
      const v = j * (n + 1) + i, edge = i === 0 || j === 0 || i === n || j === n; p.setZ(v, edge ? 0 : h / w); col[v * 3] = (r / w) ** 2.2; col[v * 3 + 1] = (gg / w) ** 2.2; col[v * 3 + 2] = (b / w) ** 2.2; // sRGB to linear
    }
    p.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeVertexNormals();
  };
  return m;
}

function bladder(K) {
  const g = new THREE.Group(); K.reseed(121);
  const zf = bowl(70);
  g.add(lumen(K, { zf, paint: paintM(K, '#e6b4a4') }));
  let field = null;
  return {
    root: g, keyScale: 0.8, lift: 0.35, hide: true,
    zAt: (x, y) => zf(x, y) + 20,
    update(R) {
      const s = R.s, G = s.G;
      if (!field) { field = gridField(G, K.wet({ color: 0xffffff, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.5 })); field.position.z = zf(CX, CY) + 1; g.add(field); }
      field.set((k) => { const m = G.mask[k], left = s.th[k] - s.dep[k];
        if (!m) return s.dep[k] > 0 ? [-3, 0.75, 0.35, 0.31] : [0, 0.9, 0.7, 0.64];
        if (left > 0) { const c = (200 - left * 18) / 255; return [left * 7, c + 0.16, c - 0.08, c - 0.1]; }
        return s.dep[k] === s.th[k] ? [0, 0.86, 0.47, 0.43] : s.dep[k] === s.th[k] + 1 ? [-3, 0.75, 0.27, 0.27] : [-7, 0.47, 0.08, 0.08]; });
    },
    guides(R, o) { if (R.I && R.I.down) { o.strokeStyle = '#e8eef6'; o.lineWidth = 2.5; o.beginPath(); o.arc(R.I.x, R.I.y, 13, Math.PI * 0.1, Math.PI * 0.9); o.stroke(); } },
  };
}

function prostate(K) {
  const g = new THREE.Group(); K.reseed(122);
  const zf = (x, y) => { const u = (x - CX) / 30, v = (y - CY) / 120; return -18 * (1 - Math.min(1, Math.hypot(x - CX, y - CY) / FR) ** 2) - 160 * Math.exp(-(u * u + v * v) * 1.2); };
  g.add(lumen(K, { zf, paint: paintM(K, '#e8b8a8') }));
  let built = false; const S = K.TS >= 1024 ? 512 : 384, dc = K.canvas(S, S, () => {}), dg = dc.getContext('2d'), dt = K.ctex(dc);
  const lobeM = K.wet({ color: 0xc8806f, bumpMap: K.ctex(K.noiseTex(256, 600, '#808080', 0.6), false), bumpScale: 3, roughness: 0.28, clearcoat: 1, sheen: 0.5 });
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(2 * FR, 2 * FR), K.wet({ map: dt, transparent: true, depthWrite: false, roughness: 0.4, clearcoat: 0.6 })); decal.position.copy(L(CX, CY, 18.5)); g.add(decal);
  const fog = new THREE.Mesh(new THREE.CircleGeometry(FR, 48), K.wet({ color: 0xf0e6e1, roughness: 0.9, clearcoat: 0, transparent: true, opacity: 0, depthWrite: false })); fog.position.copy(L(CX, CY, 60)); fog.renderOrder = 3; g.add(fog);
  return {
    root: g, keyScale: 0.8, lift: 0.35, hide: true,
    zAt: () => 20,
    update(R) {
      const s = R.s;
      if (!built) { built = true; g.add(blobMesh(s.L, lobeM, -4, 12, 6), blobMesh(s.Rb, lobeM, -4, 12, 6)); }
      const k = S / (2 * FR); dg.setTransform(1, 0, 0, 1, 0, 0); dg.clearRect(0, 0, S, S); dg.setTransform(k, 0, 0, k, S / 2 - CX * k, S / 2 - CY * k);
      drawGrid(dg, s.G, (v, m) => (m && v >= 0.95 ? [46, 12, 10, 255] : m && v > 0.05 ? [240, 200, 140, Math.floor(v * 200)] : [0, 0, 0, 0])); dt.needsUpdate = true;
      fog.material.opacity = s.cloud * 0.55;
    },
  };
}

function cartilage(K) {
  const g = new THREE.Group(); K.reseed(123);
  g.add(lumen(K, { zf: bowl(30), paint: paintM(K, '#d8a898') }));
  const cart = K.wet({ color: 0xf4efe2, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0.5, sheenColor: new THREE.Color(0xeaf4ff) });
  const condyle = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), cart); condyle.scale.set(150, 110, 40); condyle.position.copy(L(CX, CY + 30, -8)); condyle.receiveShadow = true; g.add(condyle);
  const zC = (x, y) => { const u = (x - CX) / 150, v = (y - CY - 30) / 110, e = 1 - u * u - v * v; return e > 0 ? -8 + 40 * Math.sqrt(e) : -8; };
  const donor = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16), K.wet({ color: 0xe6f0dc, roughness: 0.2, clearcoat: 1 })); donor.scale.set(90, 30, 6); donor.position.copy(L(CX, 200, zC(CX, 200) + 1)); g.add(donor);
  const pitM = K.wet({ color: 0x7a5a4a, roughness: 0.6, clearcoat: 0.4 }), plugM = K.wet({ color: 0xf8f4ea, roughness: 0.2, clearcoat: 1, sheen: 0.4 });
  const pits = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 6, 32), pitM); m.rotation.x = Math.PI / 2; g.add(m); return m; });
  const plugs = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 18, 32), plugM); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m); return m; });
  return {
    root: g, keyScale: 0.75, lift: 0.35, hide: true,
    zAt: (x, y) => zC(x, y) + 4,
    update(R) {
      const s = R.s;
      s.holes.forEach((h, i) => { const z = zC(h.x, h.y); pits[i].position.copy(L(h.x, h.y, z - 2.6)); pits[i].visible = h.h === null; const p = plugs[i]; p.visible = h.h !== null; if (p.visible) p.position.copy(L(h.x, h.y, z - 9 + h.h * 10)); });
      const c = plugs[3]; c.visible = !!s.cur; if (s.cur) c.position.copy(L(s.cur.x, s.cur.y, zC(s.cur.x, s.cur.y) + 4 + s.cur.h * 10));
    },
    guides(R, o, D) { const s = R.s; if (!s.cur) return; o.fillStyle = 'rgba(10,10,12,.88)'; o.fillRect(250, 130, 90, 60); o.fillStyle = '#c8bca8'; o.fillRect(256, 168, 78, 16); o.fillStyle = '#f8f4ea'; o.fillRect(286, 168 - s.cur.h * 14, 18, 16); o.strokeStyle = D.C.ok; o.beginPath(); o.moveTo(256, 168); o.lineTo(334, 168); o.stroke(); D.label(o, 'side view', 295, 140, D.C.txt, 9); },
  };
}

function washout(K) {
  const g = new THREE.Group(); K.reseed(124);
  g.add(lumen(K, { zf: bowl(40), paint: paintM(K, '#c89888') }));
  const cart = K.wet({ color: 0xf2ede0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0.5 });
  const lo = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 28), cart); lo.scale.set(160, 70, 34); lo.position.copy(L(CX, CY + 80, -6)); g.add(lo);
  const hi = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 28), cart); hi.scale.set(150, 60, 30); hi.position.copy(L(CX, CY - 90, -6)); g.add(hi);
  const frM = K.wet({ color: 0xffffff, roughness: 0.35, clearcoat: 0.8 });
  const frs = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(deform(new THREE.IcosahedronGeometry(1, 2), 0.3, i), frM); m.castShadow = true; g.add(m); return m; });
  const fog = new THREE.Mesh(new THREE.CircleGeometry(FR, 48), K.wet({ color: 0xc89488, roughness: 0.9, clearcoat: 0, transparent: true, opacity: 0, depthWrite: false })); fog.position.copy(L(CX, CY, 70)); fog.renderOrder = 3; g.add(fog);
  return {
    root: g, keyScale: 0.75, lift: 0.35, hide: true,
    zAt: () => 36,
    update(R) {
      const s = R.s;
      frs.forEach((m, i) => { const f = s.fr[i]; m.visible = f && f.hp > 0; if (!m.visible) return; const r = 7 + 4 * f.hp; m.position.copy(L(f.x, f.y, 30 + Math.sin(R.t * 2 + f.ph) * 4)); m.scale.set(r, r, r * 0.7); m.rotation.set(R.t * 0.7 + f.ph, R.t * 0.5, f.ph); });
      fog.material.opacity = s.cloud * 0.85;
    },
    guides(R, o) { const s = R.s; if (!s.flow) return; for (let k = 0; k < 12; k++) { const x = (R.t * 60 + k * 37) % 330 + 15, y = CY - 120 + k * 22; o.strokeStyle = 'rgba(255,255,255,.18)'; o.lineWidth = 1; o.beginPath(); o.moveTo(x, y); o.lineTo(x + 14, y); o.stroke(); } },
  };
}

function bowelJoin(K) {
  const g = new THREE.Group(); K.reseed(125); g.add(drape(K, -30));
  const ser = K.canvas(256, 256, (c) => { c.fillStyle = '#e2a8a0'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 14; i++) K.vessel(c, K.rnd() * 256, 0, Math.PI / 2 + (K.rnd() - 0.5), 60, 2.5, 'rgba(170,40,50,.5)', 2, 0.25); for (let i = 0; i < 10; i++) { c.fillStyle = 'rgba(250,220,140,.55)'; c.beginPath(); c.ellipse(K.rnd() * 256, K.rnd() * 256, 10, 5, 0, 0, TAU); c.fill(); } });
  const sm = K.wet({ map: K.ctex(ser), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.5 });
  const mkBowel = (r) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(1, 1.6, 12, 32), sm); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const lower = mkBowel(), upper = mkBowel();
  const anvM = K.M(new THREE.MeshStandardMaterial({ color: 0x7c848e, metalness: 0.85, roughness: 0.38, envMap: K.env, envMapIntensity: K.env ? 0.6 : 0 })); 
  const stapler = new THREE.Group(); const ring = new THREE.Mesh(new THREE.TorusGeometry(46, 5, 16, 64), K.steelM); const plate = new THREE.Mesh(new THREE.CylinderGeometry(41, 41, 3, 48), anvM); plate.rotation.x = Math.PI / 2; stapler.add(ring, plate); g.add(stapler);
  const anvil = new THREE.Group(); const disc = new THREE.Mesh(new THREE.CylinderGeometry(40, 36, 10, 48), K.M(new THREE.MeshStandardMaterial({ color: 0x5c646e, metalness: 0.35, roughness: 0.42 }))); disc.rotation.x = Math.PI / 2; const spike = new THREE.Mesh(new THREE.ConeGeometry(4, 26, 16), K.steelM); spike.rotation.x = -Math.PI / 2; spike.position.z = -16; const groove = new THREE.Mesh(new THREE.TorusGeometry(31, 2.2, 8, 48), anvM); groove.position.z = 5; const post = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 10, 20), anvM); post.rotation.x = Math.PI / 2; post.position.z = 8; anvil.add(disc, spike, groove, post); anvil.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(anvil);
  const sealM = K.nylon; const seals = Array.from({ length: 8 }, () => { const m = K.stick(sealM, 1); m.visible = false; g.add(m); return m; });
  return {
    root: g, keyScale: 0.45, lift: 0.45, hide: true, noGlow: true,
    zAt: () => 44,
    update(R) {
      const s = R.s;
      lower.position.copy(L(s.hx, s.hy + 130, 10)); lower.scale.set(58, 75, 34); upper.position.copy(L(s.ax, s.ay - 120, 12)); upper.scale.set(52, 70, 30);
      stapler.position.copy(L(s.hx, s.hy, 40)); const k = R.step === 1 ? s.comp : R.step >= 2 ? 1 : 0; ring.scale.setScalar(1 - k * 0.06);
      anvil.position.copy(L(s.ax, s.ay, 42 + 8 * (1 - k)));
      seals.forEach((m, i) => { const l = s.leaks[i]; m.visible = !!l && R.step === 2 && !l.on; if (m.visible) K.pose(m, L(l.x - 6, l.y, 44), L(l.x + 6, l.y, 44)); });
    },
  };
}

export const B6 = { 'bladder-tumour': bladder, prostate, cartilage, washout, 'bowel-join': bowelJoin };

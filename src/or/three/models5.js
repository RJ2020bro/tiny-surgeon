// Operating room 3D models, batch 5 (scope): sinus clear-out, vocal cord nodules, airway tumour laser, gallbladder
// removal, oesophagus stretch. Tissue that the player carves, burns or clears (a procedure's grid) is painted live onto
// the 3D surface through a decal layer.
import * as THREE from 'three';
import { TAU, clamp } from '../kit.js';
import { lumen } from './models4.js';
import { drawGrid as R3draw } from '../draw.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const FR = 176;
const funnel = (cx, cy, depth, r0 = 170, p = 2.2) => (x, y) => { const d = Math.min(1, Math.hypot(x - cx, y - cy) / r0); return -depth * Math.pow(1 - d, p); };
const paintM = (K, base, extra) => (c, X, Y, k) => {
  const S = c.canvas.width; c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '255,220,210' : '110,30,25'},${0.04 + K.rnd() * 0.05})`; c.beginPath(); c.arc(K.rnd() * S, K.rnd() * S, 1 + K.rnd() * 5, 0, TAU); c.fill(); }
  for (let i = 0; i < 12; i++) K.vessel(c, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 50, 2.4 * k, 'rgba(160,30,40,.45)', 3, 0.35);
  if (extra) extra(c, X, Y, k);
};
// a live layer over a surface mesh that shares its geometry and planar mapping (centre cx, cy, radius r)
function decal(K, base, cx, cy, r) {
  const S = K.TS >= 1024 ? 512 : 384, c = K.canvas(S, S, () => {}), g = c.getContext('2d'), t = K.ctex(c);
  const m = new THREE.Mesh(base.geometry, K.wet({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.3, clearcoat: 0.8, vertexColors: !!base.geometry.attributes.color }));
  m.position.copy(base.position); m.rotation.copy(base.rotation); m.renderOrder = 1;
  const k = S / (2 * r);
  m.paint = (fn) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.setTransform(k, 0, 0, k, S / 2 - cx * k, S / 2 - cy * k); fn(g); t.needsUpdate = true; };
  return m;
}
const blobMesh = (K, pts, mat, z, h = 10) => { const v = pts.map(([x, y]) => new THREE.Vector2(x, -y)), sh = new THREE.Shape(); sh.moveTo(v[0].x, v[0].y); sh.splineThru([...v.slice(1), v[0]]); const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: true, bevelThickness: h, bevelSize: 4, bevelSegments: 6, curveSegments: 6 }); const m = new THREE.Mesh(geo, mat); m.position.z = z; m.castShadow = true; return m; };

function sinus(K) {
  const g = new THREE.Group(); K.reseed(111); const CX = 180, CY = 326;
  const zf = (x, y) => { const u = (x - CX) / 70, v = (y - CY) / 110, e = Math.sqrt(u * u + v * v); return -220 * Math.pow(Math.max(0, 1 - e / 2.2), 2.2); };
  const base = lumen(K, { zf, paint: paintM(K, '#c8806e') }); g.add(base);
  const dec = decal(K, base, 180, 330, FR); g.add(dec);
  let built = false;
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: (x, y) => zf(x, y) + 8,
    update(R, dt) {
      const s = R.s;
      if (!built) { built = true; const pm = K.wet({ color: 0xe6d2c4, roughness: 0.25, clearcoat: 1, sheen: 0.6, transparent: true, opacity: 1 }); s.blobs.forEach((b) => { const cx = b.reduce((a, p) => a + p[0], 0) / b.length, cy = b.reduce((a, p) => a + p[1], 0) / b.length; g.add(blobMesh(K, b, pm, zf(cx, cy) + 2, 8)); }); g.userData.pm = pm; }
      // the shaver removes tissue: fade the pale polyps as the grid empties
      let tot = 0, left = 0; for (let i = 0; i < s.G.v.length; i++) if (s.G.mask[i]) { tot++; left += s.G.v[i]; } g.userData.pm.opacity = 0.15 + 0.85 * (tot ? left / tot : 0);
      dec.paint((c) => R3draw(c, s.G, (v, m) => (m && v < 0.95 && v > 0.02 ? [150, 40, 32, Math.floor((1 - v) * 230)] : [0, 0, 0, 0])));
    },
    guides(R, o, D) {
      const s = R.s, glowA = R.I && R.I.down ? clamp(1 - Math.abs(R.I.x - s.wall) / 60, 0, 1) : 0;
      o.strokeStyle = `rgba(255,220,90,${0.25 + glowA * 0.7})`; o.lineWidth = 3 + glowA * 4; o.beginPath(); o.moveTo(s.wall, 170); o.lineTo(s.wall, 480); o.stroke();
      const ix = s.side > 0 ? 40 : 250, iy = 140; o.fillStyle = 'rgba(10,10,12,.9)'; o.fillRect(ix, iy, 76, 56); o.strokeStyle = 'rgba(255,255,255,.3)'; o.strokeRect(ix, iy, 76, 56);
      o.fillStyle = '#777'; o.fillRect(ix + (s.side > 0 ? 60 : 12), iy + 6, 4, 44); if (R.I) { const px = ix + 38 + ((R.I.x - 180) / 120) * 24, py = iy + 28 + ((R.I.y - 326) / 140) * 20; D.crosshair(o, clamp(px, ix + 4, ix + 72), clamp(py, iy + 4, iy + 52), 4, glowA > 0.4 ? D.C.bad : D.C.ok); }
    },
  };
}

function vocal(K) {
  const g = new THREE.Group(); K.reseed(112); const CX = 180;
  const zf = funnel(180, 330, 160, 190, 1.6);
  g.add(lumen(K, { zf, paint: paintM(K, '#d88e80', (c, X, Y, k) => { for (const sd of [-1, 1]) { c.fillStyle = 'rgba(200,110,100,.6)'; c.beginPath(); c.ellipse(X(CX + sd * 110), Y(330), 40 * k, 120 * k, sd * 0.2, 0, TAU); c.fill(); } }) }));
  const glot = new THREE.Mesh(new THREE.BufferGeometry(), K.M(new THREE.MeshBasicMaterial({ color: 0x0a0302 }))); g.add(glot);
  const cordM = K.wet({ color: 0xf2e8de, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.7, sheenColor: new THREE.Color(0xffffff) });
  const cords = [-1, 1].map((sd) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(sd * 3, -214); sh.lineTo(sd * 27, -208); sh.lineTo(sd * 22, 4); sh.closePath(); const geo = new THREE.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: true, bevelThickness: 6, bevelSize: 4, bevelSegments: 6 }); const m = new THREE.Mesh(geo, cordM); m.castShadow = true; const p = new THREE.Group(); p.add(m); p.position.copy(L(CX, 198, zf(CX, 198) + 2)); g.add(p); return { p, sd }; });
  const nodM = K.wet({ color: 0xfaf4ea, roughness: 0.3, clearcoat: 0.8 });
  const nods = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 12), nodM); m.scale.z = 0.7; m.castShadow = true; g.add(m); return m; });
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: (x, y) => zf(x, y) + 14,
    update(R) {
      const s = R.s, o = R.def.open(R), a = 0.08 + o * 0.34, z0 = zf(CX, 260) - 4;
      cords.forEach(({ p, sd }) => { p.rotation.z = sd * a; p.position.z = z0 + 6; });
      const pts = [L(CX, 200, z0), L(CX - Math.sin(a) * 210, 200 + Math.cos(a) * 210, z0), L(CX + Math.sin(a) * 210, 200 + Math.cos(a) * 210, z0)]; glot.geometry.dispose(); glot.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      nods.forEach((m, i) => { const n = s.nods[i]; m.visible = n.on; if (!n.on) return; const [x, y] = R.def.pos(R, n); m.position.copy(L(x - n.side * 2, y, z0 + 14)); });
    },
  };
}

function airway(K) {
  const g = new THREE.Group(); K.reseed(113); const CX = 180, CY = 330;
  const zf = funnel(CX, CY, 300, 175, 1.5);
  const base = lumen(K, { zf, paint: paintM(K, '#dca092', (c, X, Y, k) => { for (let i = 0; i < 8; i++) { c.strokeStyle = 'rgba(255,240,230,.3)'; c.lineWidth = 7 * k; c.beginPath(); c.arc(X(CX), Y(CY), (160 - i * 12) * k, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); } }) }); g.add(base);
  let tum = null; const dec = decal(K, base, 180, 330, FR); g.add(dec); let tdec = null;
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: (x, y) => zf(x, y) + 20,
    update(R) {
      const s = R.s;
      if (!tum) { const tc = K.canvas(256, 256, (c) => { c.fillStyle = '#c8a0a8'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '90,50,60' : '240,210,215'},.35)`; c.beginPath(); c.arc(K.rnd() * 256, K.rnd() * 256, 2 + K.rnd() * 8, 0, TAU); c.fill(); } for (let i = 0; i < 6; i++) K.vessel(c, K.rnd() * 256, K.rnd() * 256, K.rnd() * TAU, 30, 2, 'rgba(160,30,50,.6)', 2); });
        const t = K.ctex(tc); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 80, 1 / 80);
        const cx = s.tum.reduce((a, p) => a + p[0], 0) / s.tum.length, cy = s.tum.reduce((a, p) => a + p[1], 0) / s.tum.length;
        tum = blobMesh(K, s.tum, K.wet({ map: t, bumpMap: t, bumpScale: 2, roughness: 0.4, clearcoat: 0.8 }), zf(cx, cy) + 40, 26); g.add(tum);
        // the burn layer sits on the tumour's face
        tdec = new THREE.Mesh(new THREE.PlaneGeometry(2 * FR, 2 * FR), K.wet({ map: dec.material.map, transparent: true, depthWrite: false, roughness: 0.5, clearcoat: 0.3 })); tdec.position.copy(L(180, 330, zf(cx, cy) + 40 + 27.5)); g.add(tdec); dec.visible = false;
      }
      dec.paint((c) => R3draw(c, s.G, (v, m) => (m && v >= 0.95 ? [26, 6, 4, 255] : m && v > 0.05 ? [120, 80, 60, Math.floor(v * 220)] : [0, 0, 0, 0])));
      tum.visible = true;
    },
    guides(R, o, D) { if (R.I) D.crosshair(o, R.I.x, R.I.y, 10, R.s.o2 > 0.5 ? D.C.bad : D.C.ok); },
  };
}

function gallbladder(K) {
  const g = new THREE.Group(); K.reseed(114); const CX = 180, CY = 330;
  const zf = (x, y) => -40 * Math.pow(Math.min(1, Math.hypot(x - CX, y - CY) / 176), 2);
  const base = lumen(K, { zf, rough: 0.38, paint: paintM(K, '#b85e50') }); g.add(base);
  let built = false; let gb = null, fat = null;
  const liver = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), K.wet({ color: 0x6a2224, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.3 })); liver.scale.set(200, 80, 34); liver.position.copy(L(CX, 160, 0)); g.add(liver);
  return {
    root: g, keyScale: 0.75, lift: 0.35, hide: true,
    zAt: (x, y) => 30,
    update(R) {
      const s = R.s;
      if (!built) { built = true;
        gb = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), K.wet({ color: 0x6f9a66, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0.5, sheenColor: new THREE.Color(0xd8ffd0) })); gb.castShadow = true; g.add(gb);
        for (const tb of s.tubes) g.add(K.tube(tb.pts.map(([x, y]) => [x, y, 16]), tb.id === 'cbd' ? 8 : 4.6, K.wet({ color: tb.id === 'artery' ? 0xc04040 : 0x8ab070, roughness: 0.25, clearcoat: 1 }), false, 24));
        // fatty tissue over the tubes, cleared cell by cell: a raised decal plane
        const fc = K.canvas(16, 16, () => {}); fat = decal(K, { geometry: new THREE.PlaneGeometry(2 * FR, 2 * FR, 1, 1), position: L(CX, CY, 24), rotation: new THREE.Euler() }, 180, 330, FR); fat.material.roughness = 0.3; fat.material.clearcoat = 1; fat.material.bumpMap = K.ctex(K.noiseTex(256, 700, '#808080', 0.7), false); fat.material.bumpScale = 4; fat.material.sheen = 0.6; g.add(fat); void fc;
      }
      gb.position.copy(L(CX + s.flip * 50, 260 + (R.step === 2 ? s.peel * 30 : 0), 22)); gb.scale.set(70, 44, 26); gb.rotation.z = -s.flip * 0.4;
      fat.paint((c) => R3draw(c, s.G, (v, m) => (m && v < 0.9 ? [236, 206, 120, Math.floor((1 - v) * 245)] : [0, 0, 0, 0])));
    },
    guides(R, o, D) { const s = R.s; if (R.step !== 2) return; o.setLineDash([5, 4]); o.strokeStyle = D.C.amber; o.lineWidth = 2; o.beginPath(); o.moveTo(70, 210); o.lineTo(290, 210); o.stroke(); o.setLineDash([]); o.strokeStyle = D.C.ok; o.lineWidth = 3; o.beginPath(); o.moveTo(70, 210); o.lineTo(70 + 220 * s.peel, 210); o.stroke(); },
  };
}

function oesophagus(K) {
  const g = new THREE.Group(); K.reseed(115); const CX = 180, CY = 330;
  const zf = funnel(CX, CY, 320, 175, 1.6);
  const base = lumen(K, { zf, paint: paintM(K, '#e2a898', (c, X, Y, k) => { for (let i = 0; i < 8; i++) { c.strokeStyle = 'rgba(255,235,225,.22)'; c.lineWidth = 7 * k; c.beginPath(); c.arc(X(CX), Y(CY), (156 - i * 18) * k, 0, TAU); c.stroke(); } }) }); g.add(base);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 48), K.M(new THREE.MeshBasicMaterial({ color: 0x0a0302 }))); g.add(hole);
  const bal = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), K.wet({ color: 0xa8c8ff, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.5, sheen: 0 })); g.add(bal);
  return {
    root: g, keyScale: 0.85, lift: 0.3, hide: true,
    zAt: (x, y) => zf(x, y) + 10,
    update(R) {
      const s = R.s, inf = R.I && R.I.held.inf ? 1 : 0, sq = s.sw > 0 ? Math.sin((1 - s.sw / 1.1) * Math.PI) : 0;
      const open = Math.max(10, 30 + s.size * 14 + (s.hold / 3) * 10 - sq * 14), z = zf(CX + open, CY);
      base.scale.set(1, 1, 1 + sq * 0.25);
      hole.position.copy(L(CX, CY, z - 1)); hole.scale.setScalar(open);
      bal.visible = !!inf; bal.position.copy(L(CX, CY, z + 6)); bal.scale.set(open + 6, open + 6, (open + 6) * 0.9);
    },
  };
}

export const B5 = { sinus, 'vocal-cords': vocal, 'airway-laser': airway, gallbladder, oesophagus };

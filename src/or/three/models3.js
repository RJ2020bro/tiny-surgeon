// Operating room 3D models, batch 3 (open surgery under the lamp): wound closure, skin cancer removal, deep splinter,
// tendon repair, tonsil bleed. Same contract as models3d.js.
import * as THREE from 'three';
import { TAU } from '../kit.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const CX = 180, CY = 330;

// teal cotton drape filling the view, with soft folds
export function drape(K, z = -6) {
  const weave = K.canvas(128, 128, (c) => { c.fillStyle = '#808080'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 4) { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(i, 0, 2, 128); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, i, 128, 2); } });
  const wv = K.ctex(weave, false); wv.wrapS = wv.wrapT = THREE.RepeatWrapping; wv.repeat.set(60, 110);
  const dg = new THREE.PlaneGeometry(760, 1100, 90, 140), dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), y = dp.getY(i); dp.setZ(i, z + 5 * Math.sin(x * 0.045 + Math.sin(y * 0.02) * 2) + 3 * Math.sin(y * 0.06 + x * 0.01)); }
  dg.computeVertexNormals();
  const m = new THREE.Mesh(dg, K.wet({ color: 0x1c5b5d, roughness: 0.92, clearcoat: 0, sheen: 0.7, sheenColor: new THREE.Color(0x6fb0b0), bumpMap: wv, bumpScale: 0.8, envMapIntensity: 0 }));
  m.position.copy(L(180, 330)); m.receiveShadow = true; return m;
}
// a patch of skin (a forearm, gently curved across), pores, creases and fine hairs painted in
const SKZ = (x) => 18 * (1 - ((x - CX) / 210) ** 2);
function skin(K, tone = '#c28a6a') {
  const W0 = 330, H0 = 440, S = K.TS, kx = S / W0, ky = S / H0;
  const c = K.canvas(S, S, (g) => {
    g.fillStyle = tone; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${K.rnd() < 0.5 ? '120,60,40' : '255,225,205'},${0.04 + K.rnd() * 0.06})`; g.beginPath(); g.arc(K.rnd() * S, K.rnd() * S, 0.6 + K.rnd() * 2.4, 0, TAU); g.fill(); }
    for (let i = 0; i < 1200; i++) { g.fillStyle = 'rgba(90,40,30,.25)'; g.beginPath(); g.arc(K.rnd() * S, K.rnd() * S, 0.8, 0, TAU); g.fill(); }
    for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(110,60,45,.16)'; g.lineWidth = 1; g.beginPath(); const x = K.rnd() * S, y = K.rnd() * S, a = (K.rnd() - 0.5) * 0.5; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 60, y + Math.sin(a) * 60); g.stroke(); }
    for (let i = 0; i < 160; i++) { g.strokeStyle = 'rgba(70,40,25,.35)'; g.lineWidth = 0.8; g.beginPath(); const x = K.rnd() * S, y = K.rnd() * S, a = 0.4 + K.rnd() * 0.3; g.moveTo(x, y); g.quadraticCurveTo(x + 4, y + 2, x + Math.cos(a) * 12, y + Math.sin(a) * 12); g.stroke(); }
    for (let i = 0; i < 6; i++) K.vessel(g, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 50, 3, 'rgba(110,120,170,.12)', 1, 0.2);
  });
  const geo = new THREE.PlaneGeometry(W0, H0, 80, 100), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + CX; p.setZ(i, SKZ(x)); }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, K.wet({ map: K.ctex(c), bumpMap: K.ctex(c, false), bumpScale: 1.2, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.35, sheen: 0.12, sheenColor: new THREE.Color(0xffd8c4), envMapIntensity: K.env ? 0.25 : 0 }));
  m.position.copy(L(CX, 326)); m.receiveShadow = true; return m;
}
// a fenestrated drape: cloth frame lying over the edges of the field, window w x h
function window_(K, w = 290, h = 400, z = 24) {
  const o = new THREE.Shape(); o.moveTo(-380, -560); o.lineTo(380, -560); o.lineTo(380, 560); o.lineTo(-380, 560); o.closePath();
  const r = 34, hole = new THREE.Path(); hole.moveTo(-w / 2 + r, -h / 2); hole.lineTo(w / 2 - r, -h / 2); hole.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); hole.lineTo(w / 2, h / 2 - r); hole.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); hole.lineTo(-w / 2 + r, h / 2); hole.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); hole.lineTo(-w / 2, -h / 2 + r); hole.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); o.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(o, { depth: 2, bevelEnabled: true, bevelThickness: 6, bevelSize: 10, bevelSegments: 6, curveSegments: 16 });
  const m = new THREE.Mesh(geo, K.wet({ color: 0x1f6466, roughness: 0.95, clearcoat: 0, sheen: 0.8, sheenColor: new THREE.Color(0x7ab8b8), envMapIntensity: 0 }));
  m.position.copy(L(CX, 326, z)); m.castShadow = true; m.receiveShadow = true; return m;
}
const groove = (K) => K.wet({ color: 0x5a1210, roughness: 0.45, clearcoat: 0.9 });
const lip = (K) => K.wet({ color: 0xc8786a, roughness: 0.4, clearcoat: 0.8 });
// a dynamic tube along design points, rebuilt when its point list changes
function liveTube(K, mat, r, zf) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.castShadow = true; let key = '';
  m.set = (pts) => { const k = pts.length + ':' + (pts.length ? pts[pts.length - 1].join(',') : ''); if (k === key) return; key = k; m.geometry.dispose();
    if (pts.length < 2) { m.geometry = new THREE.BufferGeometry(); return; }
    m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => L(x, y, zf(x, y)))), Math.min(200, pts.length * 4), r, 8); };
  return m;
}

function wound(K) {
  const g = new THREE.Group(); K.reseed(91); g.add(drape(K), skin(K), window_(K));
  let cut = null, edges = null;
  const st = Array.from({ length: 8 }, () => { const m = K.stick(K.nylon, 1.1), knot = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), K.nylon), t1 = K.stick(K.nylon, 0.8), t2 = K.stick(K.nylon, 0.8); m.visible = knot.visible = t1.visible = t2.visible = false; g.add(m, knot, t1, t2); return { m, knot, t1, t2 }; });
  return {
    root: g, keyScale: 0.38, lift: 0.5, hide: true,
    zAt: (x) => SKZ(x) + 2,
    update(R) {
      const s = R.s;
      if (!cut) { cut = liveTube(K, groove(K), 2.2, (x) => SKZ(x) - 0.6); cut.set(s.pts); edges = liveTube(K, lip(K), 4, (x) => SKZ(x) - 3); edges.set(s.pts); edges.scale.z = 1; g.add(edges, cut); }
      st.forEach((o, i) => { const q = s.st[i]; const on = !!q; o.m.visible = on; o.knot.visible = o.t1.visible = o.t2.visible = on && q.tied; if (!on) return;
        K.pose(o.m, L(q.x0, q.y0, SKZ(q.x0) + 0.6), L(q.x1, q.y1, SKZ(q.x1) + 0.6));
        if (q.tied) { const kp = L(q.x1 + 4, q.y1, SKZ(q.x1) + 2.4); o.knot.position.copy(kp); K.pose(o.t1, kp, L(q.x1 + 14, q.y1 - 6, SKZ(q.x1) + 1)); K.pose(o.t2, kp, L(q.x1 + 12, q.y1 + 8, SKZ(q.x1) + 1)); } });
    },
    guides(R, o) {
      const s = R.s, last = s.st[s.st.length - 1];
      if (last && !last.tied) { o.strokeStyle = '#6a9aff'; o.lineWidth = 2.5; o.beginPath(); o.arc(last.x, last.y, 24, 0, Math.abs(s.knotAng)); o.stroke(); }
      if (s.pass && s.pass.x1 !== undefined) { o.strokeStyle = '#8aa8ff'; o.lineWidth = 1.5; o.beginPath(); o.moveTo(s.pass.x0, s.pass.y0); o.lineTo(s.pass.x1, s.pass.y1); o.stroke(); }
    },
  };
}

function skinCancer(K) {
  const g = new THREE.Group(); K.reseed(92); g.add(drape(K), skin(K, '#c9927a'), window_(K));
  let mole = null; const path = liveTube(K, groove(K), 1.6, (x) => SKZ(x) - 0.3); g.add(path);
  return {
    root: g, keyScale: 0.38, lift: 0.5, hide: true,
    zAt: (x) => SKZ(x) + 2,
    update(R) {
      const s = R.s;
      if (!mole) { const sh = new THREE.Shape(s.mole.map(([x, y]) => new THREE.Vector2(x - CX, -(y - CY)))); const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 5, curveSegments: 4 });
        const mc = K.canvas(128, 128, (c) => { c.fillStyle = '#4a2a1c'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '20,8,4' : '120,70,46'},.5)`; c.beginPath(); c.arc(K.rnd() * 128, K.rnd() * 128, 1 + K.rnd() * 5, 0, TAU); c.fill(); } }); const t = K.ctex(mc); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 40, 1 / 40);
        mole = new THREE.Mesh(geo, K.wet({ map: t, roughness: 0.6, clearcoat: 0.3, sheen: 0.2 })); mole.position.copy(L(CX, CY, SKZ(CX) - 1)); mole.castShadow = true; g.add(mole); }
      path.set(s.path);
    },
    guides(R, o) {
      const s = R.s, ca = Math.cos(s.ang), sa = Math.sin(s.ang);
      for (let k = -3; k <= 3; k++) { const ox = -sa * k * 40, oy = ca * k * 40; o.strokeStyle = 'rgba(255,240,230,.16)'; o.lineWidth = 1; o.beginPath(); o.moveTo(CX + ox - ca * 140, CY + oy - sa * 140); o.lineTo(CX + ox + ca * 140, CY + oy + sa * 140); o.stroke(); }
      for (let k = -1; k <= 1; k += 2) { const x = CX + ca * 120 * k, y = CY + sa * 120 * k; o.fillStyle = 'rgba(255,240,230,.55)'; o.beginPath(); o.moveTo(x + ca * 10 * k, y + sa * 10 * k); o.lineTo(x - sa * 6, y + ca * 6); o.lineTo(x + sa * 6, y - ca * 6); o.fill(); }
    },
  };
}

function splinter(K) {
  const g = new THREE.Group(); K.reseed(93); g.add(drape(K), skin(K), window_(K));
  const wood = K.canvas(64, 256, (c) => { c.fillStyle = '#8a6438'; c.fillRect(0, 0, 64, 256); for (let i = 0; i < 30; i++) { c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '60,38,18' : '170,130,80'},.6)`; c.lineWidth = 1 + K.rnd() * 3; const x = K.rnd() * 64; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (K.rnd() - 0.5) * 6, 256); c.stroke(); } });
  const sp = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), K.wet({ map: K.ctex(wood), roughness: 0.75, clearcoat: 0.1, sheen: 0 })); sp.castShadow = true; g.add(sp);
  const open = liveTube(K, groove(K), 2.6, (x) => SKZ(x) - 0.8), edge = liveTube(K, lip(K), 4.6, (x) => SKZ(x) - 3.6); g.add(edge, open);
  const bruise = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), K.M(new THREE.MeshBasicMaterial({ color: 0x3a2214, transparent: true, opacity: 0.35, depthWrite: false }))); g.add(bruise);
  return {
    root: g, keyScale: 0.38, lift: 0.5, hide: true,
    zAt: (x) => SKZ(x) + 2,
    update(R) {
      const s = R.s, ca = Math.cos(s.a), sa = Math.sin(s.a), off = s.p * s.L;
      const a0 = [s.x0 - ca * off, s.y0 - sa * off], a1 = [s.x0 + ca * (s.L - off), s.y0 + sa * (s.L - off)];
      const mid = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2];
      sp.position.copy(L(mid[0], mid[1], SKZ(mid[0]) - (s.open > 0.9 ? 0.5 : 2.5) + s.p * 4)); sp.rotation.z = -s.a; sp.scale.set(s.L, 4.5, 3);
      sp.visible = s.open > 0.05 || s.p > 0;
      bruise.position.copy(L(s.x0 + ca * s.L / 2, s.y0 + sa * s.L / 2, SKZ(s.x0 + ca * s.L / 2) + 0.4)); bruise.rotation.z = -s.a; bruise.scale.set(s.L + 6, 9, 1); bruise.visible = s.open < 0.95;
      const pts = []; const n = Math.max(0, Math.round(s.open * 12)); for (let i = 0; i <= n; i++) { const t = (i / 12) * s.L; pts.push([s.x0 + ca * t, s.y0 + sa * t]); } open.set(pts); edge.set(pts);
    },
  };
}

function tendon(K) {
  const g = new THREE.Group(); K.reseed(94); g.add(drape(K, -16), window_(K, 300, 420, 22));
  g.add(K.bed({ cx: CX, cy: CY, r: 270, dome: 0, rough: 0.4, coat: 0.9, bump: 2, paint(c, X, Y, k) {
    c.fillStyle = '#7a2420'; c.fillRect(0, 0, 9999, 9999);
    for (let i = 0; i < 300; i++) { const y = K.rnd() * 660, x = K.rnd() * 360; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '160,60,50' : '50,10,8'},.3)`; c.lineWidth = (1 + K.rnd() * 3) * k; c.beginPath(); c.moveTo(X(x), Y(y)); c.lineTo(X(x + 70), Y(y + (K.rnd() - 0.5) * 6)); c.stroke(); }
    for (let i = 0; i < 30; i++) { c.fillStyle = 'rgba(250,220,150,.3)'; c.beginPath(); c.ellipse(X(K.rnd() * 360), Y(K.rnd() * 660), 12 * k, 6 * k, 0, 0, TAU); c.fill(); }
  } }));
  const fib = K.canvas(256, 64, (c) => { c.fillStyle = '#f4eee2'; c.fillRect(0, 0, 256, 64); for (let i = 0; i < 70; i++) { const y = K.rnd() * 64; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '200,190,170' : '255,255,250'},.7)`; c.lineWidth = 0.6 + K.rnd() * 1.6; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(80, y + Math.sin(i) * 3, 170, y - Math.sin(i) * 3, 256, y); c.stroke(); } });
  const ft = K.ctex(fib); ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
  const tmat = K.wet({ map: ft, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.9, sheenColor: new THREE.Color(0xffffff) });
  const mk = () => { const geo = new THREE.CapsuleGeometry(1, 1, 8, 24); geo.rotateZ(Math.PI / 2); const m = new THREE.Mesh(geo, tmat); m.castShadow = true; g.add(m); return m; };
  const left = mk(), right = mk();
  const suture = liveTube(K, K.nylon, 1, () => 12); g.add(suture);
  const pose = (m, x0, x1) => { const len = Math.max(4, x1 - x0); m.position.copy(L((x0 + x1) / 2, CY, 6)); m.scale.set(len / 2, 22, 9); };
  return {
    root: g, keyScale: 0.42, lift: 0.5, hide: true,
    zAt: () => 14,
    update(R) {
      const s = R.s; pose(left, 0, s.lx + 20); pose(right, s.rx - 20, 360);
      const P = R.def.pts(R); suture.set(P.slice(0, s.k));
    },
  };
}

function tonsil(K) {
  const g = new THREE.Group(); K.reseed(95); g.add(drape(K));
  const S = K.TS, k = S / 360;
  const mouth = K.canvas(S, S, (c) => { const gr = c.createRadialGradient(S / 2, S * 0.52, 20, S / 2, S / 2, S / 2); gr.addColorStop(0, '#6a1c1a'); gr.addColorStop(0.45, '#b04a42'); gr.addColorStop(1, '#e09484'); c.fillStyle = gr; c.fillRect(0, 0, S, S); for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '255,200,190' : '120,30,30'},${0.05 + K.rnd() * 0.06})`; c.beginPath(); c.arc(K.rnd() * S, K.rnd() * S, 1 + K.rnd() * 4, 0, TAU); c.fill(); } for (let i = 0; i < 12; i++) K.vessel(c, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 40, 3, 'rgba(150,30,40,.4)', 2); });
  // the throat: a deep wet hollow, rim near the viewer
  const prof = []; for (let i = 0; i <= 20; i++) { const t = i / 20; prof.push(new THREE.Vector2(Math.max(0.01, 150 * Math.sin(t * Math.PI / 2)), 70 * (1 - Math.cos(t * Math.PI / 2)) + 4)); }
  const geo = new THREE.LatheGeometry(prof, 96); geo.rotateX(Math.PI / 2); geo.scale(130 / 150, 150 / 150, 1); K.planarUV(geo, 150);
  const throat = new THREE.Mesh(geo, K.wet({ map: K.ctex(mouth), bumpMap: K.ctex(mouth, false), bumpScale: 1.5, roughness: 0.6, specularIntensity: 0.25, clearcoat: 0.15, clearcoatRoughness: 0.2, sheen: 0.1, envMapIntensity: K.env ? 0.2 : 0, side: THREE.DoubleSide })); throat.position.copy(L(CX, 330)); throat.receiveShadow = true; g.add(throat);
  const zT = (x, y) => { const d = Math.min(1, Math.hypot((x - CX) / 130, (y - 330) / 150)); return 70 * (1 - Math.cos(Math.asin(d))) + 4; };
  const uv = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), K.wet({ color: 0xe8a090, roughness: 0.3, clearcoat: 1 })); uv.scale.set(26, 40, 18); uv.position.copy(L(CX, 196, 52)); uv.castShadow = true; g.add(uv);
  const gag = new THREE.Mesh(new THREE.BoxGeometry(120, 30, 4), K.steelM); gag.position.copy(L(CX, 540, 84)); gag.castShadow = true; g.add(gag);
  const pulse = K.wet({ color: 0x5a0808, roughness: 0.2, clearcoat: 1, emissive: new THREE.Color(0, 0, 0) });
  const sealed = K.wet({ color: 0xe8d8b8, roughness: 0.7, clearcoat: 0.2 });
  const spots = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), pulse); m.visible = false; g.add(m); return m; });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), K.wet({ color: 0x3a0608, roughness: 0.15, clearcoat: 0.6, sheen: 0, envMapIntensity: K.env ? 0.25 : 0, transparent: true, opacity: 0.85 })); g.add(pool);
  return {
    root: g, keyScale: 0.3, lift: 0.4, hide: true,
    zAt: (x, y) => zT(x, y) + 2,
    update(R) {
      const s = R.s;
      spots.forEach((m, i) => { const p = s.spots[i]; m.visible = !!p; if (!p) return; const z = zT(p.x, p.y); m.position.copy(L(p.x, p.y, z)); if (p.on) { const r = 5 + 3 * p.hp + Math.sin(R.t * 9 + p.x) * 1.2; m.material = pulse; m.scale.set(r, r, r * 0.5); } else { m.material = sealed; m.scale.set(5, 5, 1); } });
      pool.visible = s.pool > 0.02; if (pool.visible) { const r = 40 + s.pool * 90; pool.position.copy(L(CX, 380, 6 + s.pool * 34)); pool.scale.set(r * 0.9, r, 1); pool.material.opacity = 0.5 + s.pool * 0.45; }
    },
  };
}

export const B3 = { wound, 'skin-cancer': skinCancer, splinter, tendon, 'tonsil-bleed': tonsil };

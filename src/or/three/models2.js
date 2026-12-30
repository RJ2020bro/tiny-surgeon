// Operating room 3D models, batch 2: glaucoma drain, ear tubes, aneurysm clip, nerve repair, tiny vessel join.
// Same contract as models3d.js: build(K) -> { root, update(R, dt), zAt(x, y), guides?(R, overlay, D), keyScale, lift }.
import * as THREE from 'three';
import { TAU } from '../kit.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const beat = (t, period) => { const p = (t / period) % 1; return p < 0.35 ? Math.sin((p / 0.35) * Math.PI) : 0; };
const lerp = (a, b, t) => a + (b - a) * t;

function glaucoma(K) {
  const g = new THREE.Group(); K.reseed(41);
  const C = [180, 640], R0 = 330, ZK = 0.32;
  const S = K.TS, k = S / (2 * R0);
  const tex = K.canvas(S, S, (c) => {
    const gr = c.createRadialGradient(S / 2, S / 2, 240 * k, S / 2, S / 2, S / 2); gr.addColorStop(0, '#efe6dc'); gr.addColorStop(1, '#d8b6aa'); c.fillStyle = gr; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 30; i++) { const a = K.rnd() * TAU; K.vessel(c, S / 2 + Math.cos(a) * S * 0.5, S / 2 + Math.sin(a) * S * 0.5, a + Math.PI, 30, 2.2 * k * 3, 'rgba(180,50,45,.45)', 2, 0.4); }
    const ir = c.createRadialGradient(S / 2, S / 2, 120 * k, S / 2, S / 2, 240 * k); ir.addColorStop(0, '#6e8c9a'); ir.addColorStop(0.9, '#2c4250'); ir.addColorStop(1, 'rgba(40,52,64,0)'); c.fillStyle = ir; c.beginPath(); c.arc(S / 2, S / 2, 244 * k, 0, TAU); c.fill();
    for (let i = 0; i < 900; i++) { const a = K.rnd() * TAU, r0 = 125 * k, r1 = (200 + K.rnd() * 40) * k; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '190,215,225' : '20,30,40'},.18)`; c.lineWidth = 1 + K.rnd() * 2; c.beginPath(); c.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0); c.lineTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1); c.stroke(); }
    c.fillStyle = '#0b0c0f'; c.beginPath(); c.arc(S / 2, S / 2, 120 * k, 0, TAU); c.fill();
  });
  const geo = new THREE.SphereGeometry(R0, 160, 60, 0, TAU, 0, Math.PI / 2); geo.rotateX(Math.PI / 2); geo.scale(1, 1, ZK); K.planarUV(geo, R0);
  const eye = new THREE.Mesh(geo, K.wet({ map: K.ctex(tex), roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06 })); eye.position.copy(L(...C)); eye.receiveShadow = true; g.add(eye);
  const cg = new THREE.SphereGeometry(R0 * 0.92, 120, 40, 0, TAU, 0, 0.9); cg.rotateX(Math.PI / 2); cg.scale(1, 1, 0.5); const cornea = new THREE.Mesh(cg, K.glass({ clearcoat: 0.2, specularIntensity: 0.3 }));
  cornea.position.copy(L(...C, R0 * ZK - R0 * 0.92 * 0.5 + 10)); g.add(cornea);
  const zEye = (x, y) => { const d = Math.hypot(x - C[0], y - C[1]); return d < R0 ? Math.sqrt(R0 * R0 - d * d) * ZK : 0; };
  const silicone = K.wet({ color: 0xeef2f4, roughness: 0.3, clearcoat: 0.8, transparent: true, opacity: 0.9 });
  const drain = K.stick(silicone, 2.6); g.add(drain);
  const plate = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 12).scale(1, 0.7, 0.2), silicone); g.add(plate);
  const drops = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), K.glass({ envMapIntensity: K.env ? 2 : 0 })); g.add(m); return m; });
  const x0 = 20, y0 = 300, x1 = 140, y1 = 470, A = new THREE.Vector3(), B = new THREE.Vector3();
  return {
    root: g, keyScale: 0.35, lift: 0.5,
    zAt: (x, y) => zEye(x, y) + 3,
    update(R) {
      const s = R.s, tx = lerp(x0, x1, s.depth), ty = lerp(y0, y1, s.depth);
      A.copy(L(x0, y0, zEye(x0, y0) + 6)); B.copy(L(tx, ty, Math.max(4, zEye(tx, ty) - 6 * s.depth))); K.pose(drain, A, B); drain.visible = s.depth > 0.01;
      plate.position.copy(L(x0 + 4, y0 - 6, zEye(x0, y0) + 4));
      const n = R.step === 1 ? Math.floor(s.flow * 6) : 0;
      drops.forEach((d, i) => { d.visible = i < n; if (!d.visible) return; const tt = (R.t * 0.8 + i / 6) % 1; d.position.lerpVectors(B, A, tt); d.position.z += 3; });
    },
    guides(R, o, D) { if (R.step === 0) D.ring(o, 70, 400, 22, 'rgba(122,255,216,.8)', 2, [4, 4]); },
  };
}

function earTubes(K) {
  const g = new THREE.Group(); K.reseed(52); const CX = 180, CY = 326;
  const S = K.TS, k = S / 360;
  const skin = K.canvas(S, S, (c) => { c.fillStyle = '#d99a80'; c.fillRect(0, 0, S, S); for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${K.rnd() < 0.5 ? '120,50,40' : '255,210,190'},${0.05 + K.rnd() * 0.08})`; c.beginPath(); c.arc(K.rnd() * S, K.rnd() * S, 1 + K.rnd() * 6, 0, TAU); c.fill(); } for (let i = 0; i < 10; i++) K.vessel(c, K.rnd() * S, K.rnd() * S, K.rnd() * TAU, 30, 2.5, 'rgba(170,40,40,.35)', 2); });
  const prof = [[128, -2], [134, 6], [146, 26], [160, 52], [172, 80], [180, 100]].map(([r, z]) => new THREE.Vector2(r, z));
  const canal = new THREE.Mesh(new THREE.LatheGeometry(prof, 120), K.wet({ map: K.ctex(skin), roughness: 0.4, clearcoat: 0.7, side: THREE.DoubleSide })); canal.rotation.x = Math.PI / 2; canal.position.copy(L(CX, CY)); g.add(canal);
  const drumC = K.canvas(S, S, (c) => { const gr = c.createRadialGradient(S * 0.42, S * 0.42, 10, S / 2, S / 2, S / 2); gr.addColorStop(0, '#c9c0bc'); gr.addColorStop(1, '#8a7e7c'); c.fillStyle = gr; c.fillRect(0, 0, S, S); for (let i = 0; i < 300; i++) { const a = K.rnd() * TAU; c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1 + K.rnd() * 2; c.beginPath(); c.moveTo(S / 2, S / 2); c.lineTo(S / 2 + Math.cos(a) * S / 2, S / 2 + Math.sin(a) * S / 2); c.stroke(); } c.strokeStyle = 'rgba(190,120,110,.5)'; c.lineWidth = 6; c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 4, 0, TAU); c.stroke(); });
  const dg = new THREE.CircleGeometry(130, 120); const dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), y = dp.getY(i), d = Math.hypot(x - 4, y + 4) / 130; dp.setZ(i, -12 * (1 - Math.min(1, d)) ** 1.4); }
  dg.computeVertexNormals(); K.planarUV(dg, 130);
  const drumM = K.wet({ map: K.ctex(drumC), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.6, sheenColor: new THREE.Color(0xfff0e8) });
  const drum = new THREE.Mesh(dg, drumM); drum.position.copy(L(CX, CY)); drum.receiveShadow = true; g.add(drum);
  const zD = (x, y) => { const d = Math.hypot(x - CX - 4, y - CY - 4) / 130; return d < 1 ? -12 * (1 - d) ** 1.4 : 0; };
  const bone = K.wet({ color: 0xf2ece2, roughness: 0.4, clearcoat: 0.6 });
  const mal = K.stick(bone, 5); K.pose(mal, L(CX - 4, CY - 100, zD(CX - 4, CY - 100) + 1.5), L(CX + 6, CY + 6, zD(CX + 6, CY + 6) + 1.5)); g.add(mal);
  const cone = new THREE.Mesh(new THREE.BufferGeometry(), K.M(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.6, 0.58), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }))); g.add(cone);
  const bub = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10).scale(1, 1, 0.4), K.glass({ envMapIntensity: K.env ? 1.6 : 0 })); g.add(m); return m; });
  const slit = new THREE.Mesh(new THREE.BoxGeometry(24, 3, 1), K.wet({ color: 0x3a1410, roughness: 0.7, clearcoat: 0.2 })); slit.visible = false; g.add(slit);
  const blue = K.wet({ color: 0x2f7ae0, roughness: 0.3, clearcoat: 1, sheen: 0 });
  const grom = new THREE.Group(); grom.add(new THREE.Mesh(new THREE.TorusGeometry(6, 2.4, 12, 32), blue)); const bar = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 8, 20, 1, true), blue); bar.rotation.x = Math.PI / 2; bar.position.z = -3; grom.add(bar); grom.visible = false; g.add(grom);
  const fluidCol = new THREE.Color(0xcf9f58), dry = new THREE.Color(0xffffff); let side = 0;
  return {
    root: g, keyScale: 0.3, lift: 0.5, hide: true,
    zAt: (x, y) => zD(x, y) + 2,
    update(R) {
      const s = R.s;
      if (side !== s.side) { side = s.side; const a = L(CX + 8, CY + 10, zD(CX + 8, CY + 10) + 0.6), b = L(CX + 30 * side, CY + 110, zD(CX + 30 * side, CY + 110) + 0.6), c = L(CX + 70 * side, CY + 95, zD(CX + 70 * side, CY + 95) + 0.6); cone.geometry.dispose(); cone.geometry = new THREE.BufferGeometry().setFromPoints([a, b, c]); }
      drumM.color.copy(dry).lerp(fluidCol, 0.8 * s.fluid);
      bub.forEach((m, i) => { m.visible = s.fluid > 0.05; const x = CX - 60 + i * 24, y = CY + 40 + (i % 2) * 18; m.position.copy(L(x, y, zD(x, y) + 0.8)); m.scale.setScalar(Math.max(0.2, s.fluid)); });
      slit.visible = !!s.cut; if (s.cut) { slit.position.copy(L(s.cut.x, s.cut.y, zD(s.cut.x, s.cut.y) + 0.4)); slit.rotation.z = -s.cut.a; slit.scale.y = 1 + (R.step === 1 ? 0.6 : 0); }
      grom.visible = R.step === 2 || R.done; grom.position.copy(L(s.tx, s.ty, zD(s.tx, s.ty) + 2));
    },
    guides(R, o) {
      const s = R.s;
      if (R.step === 0) { o.fillStyle = 'rgba(242,169,0,.16)'; o.beginPath(); o.moveTo(CX, CY); o.arc(CX, CY, 115, s.q.a0, s.q.a1); o.closePath(); o.fill(); o.strokeStyle = 'rgba(242,169,0,.6)'; o.lineWidth = 1.2; o.stroke(); }
      if (s.c0 && s.c1 && R.step === 0) { o.strokeStyle = '#ffd6c0'; o.lineWidth = 2; o.beginPath(); o.moveTo(...s.c0); o.lineTo(...s.c1); o.stroke(); }
    },
  };
}

function aneurysmClip(K) {
  const g = new THREE.Group(); K.reseed(63);
  const brain = K.bed({ cx: 180, cy: 330, r: 180, dome: 10, rough: 0.4, coat: 0.8, bump: 2.5, paint(c, X, Y, k) {
    c.fillStyle = '#d8a898'; c.fillRect(0, 0, 9999, 9999);
    for (let i = 0; i < 26; i++) { c.strokeStyle = 'rgba(120,60,55,.55)'; c.lineWidth = 3 * k; c.beginPath(); let x = K.rnd() * 360, y = 140 + K.rnd() * 380, a = K.rnd() * TAU; c.moveTo(X(x), Y(y)); for (let j = 0; j < 30; j++) { a += (K.rnd() - 0.5) * 0.9; x += Math.cos(a) * 6; y += Math.sin(a) * 6; c.lineTo(X(x), Y(y)); } c.stroke(); }
    for (let i = 0; i < 14; i++) K.vessel(c, X(K.rnd() * 360), Y(150 + K.rnd() * 360), K.rnd() * TAU, 40, 2.2 * k, 'rgba(150,30,40,.6)', 2, 0.35);
  } });
  g.add(brain);
  const art = K.wet({ color: 0xc0433f, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.5 });
  const sac = K.wet({ color: 0xd4615a, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.7, sheenColor: new THREE.Color(0xffd0c8) });
  let parent = null, branch = null, built = false;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), sac); dome.castShadow = true; g.add(dome);
  const clipG = new THREE.Group(); g.add(clipG); let clipFor = null;
  const ti = K.M(new THREE.MeshStandardMaterial({ color: 0xc9b37a, metalness: K.env ? 1 : 0.5, roughness: 0.28, envMap: K.env, envMapIntensity: K.env ? 1 : 0 }));
  const zB = (x, y) => brain.userData.z(x, y);
  return {
    root: g, keyScale: 0.5, lift: 0.5,
    zAt: (x, y) => zB(x, y) + 30,
    update(R) {
      const s = R.s, ca = Math.cos(s.na), sa = Math.sin(s.na);
      if (!built) { built = true;
        parent = K.tube([[10, s.ny + 40, 18], [180, s.ny + 40 + sa * 30, 22], [350, s.ny + 40 + sa * 60, 18]], 17, art); g.add(parent);
        if (s.branch) { branch = K.tube([[s.nx + ca * s.nw * 0.6, s.ny + 30, 24], [s.nx + 50, s.ny - 50, 26], [s.nx + 90, s.ny - 110, 20]], 9, art); g.add(branch); }
        dome.position.copy(L(s.nx, s.ny - 38, 30)); dome.scale.set(s.nw * 0.85, 52, 26); dome.rotation.z = -s.na;
      }
      if (s.clip && clipFor !== s.clip.id) { clipFor = s.clip.id; clipG.clear(); const Lh = s.clip.len / 2;
        for (const o of [-3, 3]) { const pts = []; for (let i = 0; i <= 12; i++) { const u = -Lh + (2 * Lh * i) / 12, t = (u + Lh) / (2 * Lh); pts.push(new THREE.Vector3(u, -(o - (s.clip.curve ? 22 * 4 * t * (1 - t) : 0)), 0)); } const b = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 1.8, 8), ti); b.castShadow = true; clipG.add(b); }
        const coil = new THREE.Mesh(new THREE.TorusGeometry(5, 1.6, 10, 24), ti); coil.position.x = -Lh - 4; coil.rotation.y = Math.PI / 2; clipG.add(coil); }
      clipG.visible = !!s.clip; if (s.clip) { clipG.position.copy(L(s.px, s.py, 44)); clipG.rotation.z = -s.ang; }
      const sc = 1 + 0.015 * Math.sin(R.t * 7); dome.scale.z = 26 * sc;
    },
    guides(R, o, D) {
      const s = R.s, ca = Math.cos(s.na), sa = Math.sin(s.na);
      o.setLineDash([5, 4]); o.strokeStyle = D.C.ink; o.lineWidth = 1.5; o.beginPath(); o.moveTo(s.nx - ca * s.nw / 2, s.ny - sa * s.nw / 2); o.lineTo(s.nx + ca * s.nw / 2, s.ny + sa * s.nw / 2); o.stroke(); o.setLineDash([]);
      o.strokeStyle = D.C.ink; o.lineWidth = 2; o.beginPath(); o.moveTo(40, 200); o.lineTo(80, 200); o.stroke();
    },
  };
}

function nerveRepair(K) {
  const g = new THREE.Group(); K.reseed(74);
  const epi = K.wet({ color: 0xf0d8a4, roughness: 0.45, clearcoat: 0.6, sheen: 0.6, sheenColor: new THREE.Color(0xfff4d8) });
  const face = K.wet({ color: 0xead2a0, roughness: 0.55, clearcoat: 0.4 });
  const fasM = K.wet({ color: 0xdcae62, roughness: 0.35, clearcoat: 0.9 });
  g.add(K.bed({ cx: 180, cy: 326, r: 175, dome: 0, rough: 0.4, coat: 0.8, bump: 2, paint(c, X, Y, k) {
    c.fillStyle = '#6a1e1a'; c.fillRect(0, 0, 9999, 9999);
    for (let i = 0; i < 220; i++) { const x = K.rnd() * 360, y = 150 + K.rnd() * 360; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '140,46,38' : '40,8,6'},.22)`; c.lineWidth = (1 + K.rnd() * 3) * k; c.beginPath(); c.moveTo(X(x), Y(y)); c.quadraticCurveTo(X(x + 40), Y(y + (K.rnd() - 0.5) * 30), X(x + 90), Y(y + (K.rnd() - 0.5) * 20)); c.stroke(); }
    for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(240,200,130,.18)'; c.beginPath(); c.ellipse(X(K.rnd() * 360), Y(150 + K.rnd() * 360), 14 * k, 8 * k, K.rnd(), 0, TAU); c.fill(); }
  } }));
  const ends = [100, 260].map((cx) => { const e = new THREE.Group(); e.position.copy(L(cx, 300)); const cyl = new THREE.Mesh(new THREE.CylinderGeometry(52, 54, 40, 64, 1, true), epi); cyl.rotation.x = Math.PI / 2; cyl.position.z = 20; const top = new THREE.Mesh(new THREE.CircleGeometry(51, 64), face); top.position.z = 39; e.add(cyl, top); const fas = new THREE.Group(); fas.position.z = 39; e.add(fas); g.add(e); return { e, fas }; });
  let fasBuilt = false;
  // the joined nerve, lying along the field, with fascicle stripes and the join line
  const S = K.TS / 2, stripes = K.canvas(S, S, (c) => { c.fillStyle = '#f0d8a4'; c.fillRect(0, 0, S, S); for (let i = 0; i < 40; i++) { const y = K.rnd() * S; c.strokeStyle = `rgba(${K.rnd() < 0.5 ? '200,160,90' : '255,245,220'},.5)`; c.lineWidth = 2 + K.rnd() * 6; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(S / 3, y + (K.rnd() - 0.5) * 20, S * 0.66, y + (K.rnd() - 0.5) * 20, S, y); c.stroke(); } K.vessel(c, 0, S * 0.3, 0, 80, 4, 'rgba(170,50,50,.6)', 2, 0.15); });
  const ng = new THREE.CylinderGeometry(60, 60, 280, 64, 1, true); ng.rotateZ(Math.PI / 2); ng.scale(1, 1, 0.55);
  const nerve = new THREE.Mesh(ng, K.wet({ map: K.ctex(stripes), bumpMap: K.ctex(stripes, false), bumpScale: 1.5, roughness: 0.42, clearcoat: 0.7, sheen: 0.5 })); nerve.position.copy(L(180, 330)); g.add(nerve);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(60, 2.4, 10, 64, Math.PI), K.wet({ color: 0xb08a50, roughness: 0.6 })); seam.rotation.y = Math.PI / 2; seam.scale.set(1, 1, 0.55); seam.rotation.order = 'YXZ'; seam.position.copy(L(180, 330)); g.add(seam);
  const zN = (y) => { const d = Math.abs(y - 330); return d < 60 ? Math.sqrt(3600 - d * d) * 0.55 : 0; };
  const stitches = Array.from({ length: 4 }, () => { const m = K.stick(K.nylon, 0.9); m.visible = false; g.add(m); return m; });
  return {
    root: g, keyScale: 0.32, lift: 0.5, hide: true,
    zAt(x, y) { return R_step === 0 ? 42 : zN(y) + 2; },
    update(R) {
      const s = R.s; R_step = R.step;
      if (!fasBuilt) { fasBuilt = true; for (const { fas } of ends) for (const f of s.fas) { const m = new THREE.Mesh(new THREE.CylinderGeometry(f.s, f.s, 5, 24), fasM); m.rotation.x = Math.PI / 2; m.position.z = 1.5; m.castShadow = true; fas.add(m); } }
      const st0 = R.step === 0; ends.forEach(({ e, fas }, j) => { e.visible = st0; const rot = j ? s.rot : 0; fas.children.forEach((m, i) => { const f = s.fas[i], a = f.a + rot; m.position.x = Math.cos(a) * f.r; m.position.y = -Math.sin(a) * f.r; }); });
      nerve.visible = seam.visible = !st0;
      stitches.forEach((m, i) => { const p = s.st[i]; m.visible = !st0 && p.done; if (m.visible) { const z = zN(p.y) + 0.8; K.pose(m, L(170, p.y, z), L(190, p.y, z)); } });
    },
  };
}
let R_step = 0;

function tinyVessel(K) {
  const g = new THREE.Group(); K.reseed(85); const CX = 180, CY = 330;
  const fat = K.bed({ cx: CX, cy: CY, r: 175, dome: 6, rough: 0.35, coat: 0.9, bump: 2, paint(c, X, Y, k) {
    c.fillStyle = '#e8c08c'; c.fillRect(0, 0, 9999, 9999);
    for (let i = 0; i < 160; i++) { const x = K.rnd() * 360, y = 150 + K.rnd() * 360, r = (8 + K.rnd() * 16) * k; c.fillStyle = `rgba(${K.rnd() < 0.5 ? '255,226,170' : '214,150,100'},.5)`; c.beginPath(); c.arc(X(x), Y(y), r, 0, TAU); c.fill(); c.strokeStyle = 'rgba(190,110,80,.35)'; c.lineWidth = k; c.stroke(); }
    for (let i = 0; i < 8; i++) K.vessel(c, X(K.rnd() * 360), Y(150 + K.rnd() * 360), K.rnd() * TAU, 40, 2 * k, 'rgba(170,40,40,.5)', 2, 0.35);
  } });
  g.add(fat);
  const ves = new THREE.Group(); ves.position.copy(L(CX, CY, 6)); g.add(ves);
  const wall = new THREE.Mesh(new THREE.TorusGeometry(70, 12, 32, 128), K.wet({ color: 0xc8504a, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.07, sheen: 0.6 })); wall.scale.z = 1.4; wall.castShadow = true; ves.add(wall);
  const lumen = new THREE.Mesh(new THREE.CircleGeometry(62, 64), K.wet({ color: 0x5a0e0e, roughness: 0.5, clearcoat: 0.6 })); lumen.position.z = -6; ves.add(lumen);
  const stitches = Array.from({ length: 6 }, () => { const m = K.stick(K.nylon, 0.8); m.visible = false; g.add(m); return m; });
  return {
    root: g, keyScale: 0.5, lift: 0.5,
    zAt: (x, y) => { const d = Math.hypot(x - CX, y - CY); return d < 92 ? 22 : 8; },
    update(R) {
      const s = R.s, r = 70 + beat(R.t, s.per) * 6; ves.scale.set(r / 70, r / 70, 1);
      stitches.forEach((m, i) => { const a = s.st[i]; m.visible = a !== undefined; if (m.visible) K.pose(m, L(CX + Math.cos(a) * (r - 12), CY + Math.sin(a) * (r - 12), 20), L(CX + Math.cos(a) * (r + 12), CY + Math.sin(a) * (r + 12), 20)); });
    },
    guides(R, o) { const r = 70 + beat(R.t, R.s.per) * 6; o.strokeStyle = 'rgba(255,255,255,.45)'; o.lineWidth = 1; o.setLineDash([3, 4]); o.beginPath(); o.arc(CX, CY, r, 0, TAU); o.stroke(); o.setLineDash([]); },
  };
}

export const B2 = { glaucoma, 'ear-tubes': earTubes, 'aneurysm-clip': aneurysmClip, 'nerve-repair': nerveRepair, 'tiny-vessel': tinyVessel };

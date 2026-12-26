// Operating room art: imaging views, tissue shapes and tools, drawn with Canvas 2D in the 360x640 design space.
// Stylised and bloodless on purpose: tissue reads as soft colour and shape, bleeding as a pulsing dark-red spot.
import { TAU, W, H, rng, clamp } from './kit.js';

export const C = {
  amber: '#f2a900', amberHi: '#ffd166', ink: '#0f1012', film: '#b9b7b0', txt: '#eceae4', ok: '#7affd8', bad: '#ff7a6a',
  tissue: '#d98b7a', tissueDk: '#a85a4c', mucosa: '#e8a08a', fat: '#e8cf8a', bone: '#e9e2cf', nerve: '#f0dca0',
  vessel: '#a8323a', vein: '#5a4a8a', steel: '#c9ccd2', steelDk: '#7d8189', bleed: '#8a1420',
};

const FIELD = { x: 180, y: 326, r: 168 };

// ---------- 3D mode ----------
// While the 3D renderer (three/or3d.js) has a procedure draw its frame, the helpers split by role: instruments are
// recorded as requests and become 3D meshes, glows become HDR emitters that bloom, UI marks (labels, rings,
// crosshairs, checks, the finger lead) go to an unlit overlay, and everything else paints the tissue. S is the
// tissue canvas's pixels per design unit; procedures may translate/rotate before calling a helper, so positions are
// read through the canvas transform.
export const R3 = { on: false, tools3d: false, S: 1, ov: null, ovS: 1, tools: [], glows: [] };
const xf = (g, x, y) => { const m = g.getTransform(); return [(m.a * x + m.c * y + m.e) / R3.S, (m.b * x + m.d * y + m.f) / R3.S]; };
const xa = (g) => { const m = g.getTransform(); return Math.atan2(m.b, m.a); };
const xs = (g) => { const m = g.getTransform(); return Math.hypot(m.a, m.b) / R3.S; };
function toOv(g) { const o = R3.ov, m = g.getTransform(), k = R3.ovS / R3.S; o.setTransform(m.a * k, m.b * k, m.c * k, m.d * k, m.e * k, m.f * k); return o; }
function tool3(g, k, x, y, ang, extra) { const [tx, ty] = xf(g, x, y); R3.tools.push({ k, x: tx, y: ty, a: ang + xa(g), ...extra }); }
export const field = FIELD;
let grain = null;
function grainPattern(g) {
  if (grain) return grain;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'), im = x.createImageData(96, 96), r = rng(5);
  for (let i = 0; i < im.data.length; i += 4) { const v = 110 + r() * 90; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 26; }
  x.putImageData(im, 0, 0); grain = g.createPattern(c, 'repeat'); return grain;
}

// soft tissue detail: cell-like mottling and fine vessels, made once, laid over tissue views with soft-light
let detail = null;
function detailPattern(g) {
  if (detail) return detail;
  if (typeof document === 'undefined') return null;
  const N = 192, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), r = rng(11);
  x.fillStyle = '#808080'; x.fillRect(0, 0, N, N);
  for (let k = 0; k < 260; k++) { const px = r() * N, py = r() * N, rr = 3 + r() * 9, v = 100 + r() * 60; for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) { const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, rr); gr.addColorStop(0, `rgba(${v},${v},${v},.5)`); gr.addColorStop(1, 'rgba(128,128,128,0)'); x.fillStyle = gr; x.beginPath(); x.arc(px + ox, py + oy, rr, 0, TAU); x.fill(); } }
  x.lineCap = 'round';
  for (let k = 0; k < 14; k++) { let px = r() * N, py = r() * N, a = r() * TAU; x.strokeStyle = `rgba(40,40,40,${0.25 + r() * 0.25})`; x.lineWidth = 0.6 + r() * 1.2; x.beginPath(); x.moveTo(px, py); for (let j = 0; j < 9; j++) { a += (r() - 0.5) * 0.9; px += Math.cos(a) * 9; py += Math.sin(a) * 9; x.lineTo(px, py); } x.stroke(); }
  detail = g.createPattern(c, 'repeat'); return detail;
}
const GLINTS = [[-60, -80, 18, 5, -0.5], [40, -100, 10, 3, -0.3], [-90, 20, 8, 3, 0.4], [70, 60, 12, 4, 0.8], [10, 110, 7, 2, 0.2]];


// faint anatomy behind x-ray scenes, so each film reads as a real part of the body. Bone is light, soft tissue dark,
// everything soft-edged by stacking wide faint strokes.
function softStroke(g, path, w, col, n = 3) { for (let k = n; k >= 1; k--) { g.lineWidth = w * (1 + k * 0.5); g.strokeStyle = col.replace('A', (0.5 / n).toFixed(3)); path(); g.stroke(); } g.lineWidth = w; g.strokeStyle = col.replace('A', '0.5'); path(); g.stroke(); }
const BONE = 'rgba(236,234,226,A)', SOFT = 'rgba(40,40,44,A)';
function vertebrae(g, x, y0, y1, w) { for (let y = y0; y < y1; y += w * 0.9) { g.fillStyle = 'rgba(236,234,226,.22)'; roundRect(g, x - w / 2, y, w, w * 0.72, 5); g.fill(); g.fillStyle = 'rgba(236,234,226,.12)'; g.fillRect(x - w * 0.9, y + w * 0.25, w * 1.8, w * 0.18); } }
export function anatomy(g, kind, t) {
  g.save(); g.lineCap = 'round';
  if (kind === 'chest') {
    const gr = g.createRadialGradient(150, 360, 20, 160, 360, 150); gr.addColorStop(0, 'rgba(40,40,44,.42)'); gr.addColorStop(1, 'rgba(40,40,44,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(160, 370, 150, 130, -0.3, 0, TAU); g.fill();
    vertebrae(g, 180, 60, 600, 30);
    for (let k = 0; k < 8; k++) { const y = 120 + k * 52; for (const sd of [-1, 1]) softStroke(g, () => { g.beginPath(); g.moveTo(180 + sd * 16, y); g.bezierCurveTo(180 + sd * 120, y - 30, 180 + sd * 175, y + 10, 180 + sd * 150, y + 60); }, 6, BONE, 2); }
    softStroke(g, () => { g.beginPath(); g.moveTo(10, 560); g.quadraticCurveTo(100, 470, 180, 540); g.quadraticCurveTo(260, 480, 350, 560); }, 8, BONE, 2);
  } else if (kind === 'abdomen') {
    vertebrae(g, 180, 40, 520, 34);
    softStroke(g, () => { g.beginPath(); g.moveTo(40, 640); g.quadraticCurveTo(70, 520, 150, 560); g.moveTo(320, 640); g.quadraticCurveTo(290, 520, 210, 560); }, 14, BONE, 2);
    for (let k = 0; k < 7; k++) { const x = 70 + ((k * 97) % 220), y = 180 + ((k * 61) % 300); g.fillStyle = 'rgba(30,30,34,.16)'; g.beginPath(); g.ellipse(x, y, 16 + (k % 3) * 6, 10, k, 0, TAU); g.fill(); }
    for (const sd of [-1, 1]) { g.fillStyle = 'rgba(40,40,44,.12)'; g.beginPath(); g.ellipse(180 + sd * 92, 230, 34, 58, sd * 0.25, 0, TAU); g.fill(); }
    for (let k = 0; k < 3; k++) for (const sd of [-1, 1]) softStroke(g, () => { g.beginPath(); g.moveTo(180 + sd * 18, 60 + k * 40); g.quadraticCurveTo(180 + sd * 140, 50 + k * 40, 180 + sd * 170, 120 + k * 46); }, 5, BONE, 2);
  } else if (kind === 'head') {
    softStroke(g, () => { g.beginPath(); g.ellipse(180, 330, 168, 210, 0, 0, TAU); }, 12, BONE, 3);
    softStroke(g, () => { g.beginPath(); g.ellipse(180, 330, 150, 192, 0, 0, TAU); }, 3, BONE, 1);
    softStroke(g, () => { g.beginPath(); g.moveTo(40, 470); g.quadraticCurveTo(180, 400, 320, 470); }, 9, BONE, 2);
    g.fillStyle = 'rgba(236,234,226,.14)'; g.beginPath(); g.ellipse(120, 500, 40, 26, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(240, 500, 40, 26, 0, 0, TAU); g.fill();
  } else if (kind === 'leg') {
    softStroke(g, () => { g.beginPath(); g.moveTo(130, -10); g.lineTo(150, 650); }, 34, BONE, 3);
    g.fillStyle = 'rgba(40,40,44,.08)'; g.fillRect(40, 0, 280, 640);
  } else if (kind === 'pelvis') {
    vertebrae(g, 180, -10, 200, 34);
    softStroke(g, () => { g.beginPath(); g.ellipse(180, 380, 150, 120, 0, Math.PI * 1.05, Math.PI * 1.95); g.moveTo(60, 380); g.quadraticCurveTo(60, 520, 140, 560); g.moveTo(300, 380); g.quadraticCurveTo(300, 520, 220, 560); }, 14, BONE, 3);
    for (const sd of [-1, 1]) softStroke(g, () => { g.beginPath(); g.arc(180 + sd * 110, 560, 34, 0, TAU); }, 8, BONE, 2);
  }
  g.restore();
}
// angiogram-style vessel: a main channel with tapering side branches, all soft-edged
export function vesselTree(g, pts, w, alpha, seed, col = '40,40,44') {
  if (alpha <= 0.01) return;
  const r = rng(seed); g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  const branch = (x, y, a, len, bw, depth) => { const p = [[x, y]]; let cx = x, cy = y; for (let k = 0; k < 6; k++) { a += (r() - 0.5) * 0.5; cx += Math.cos(a) * len / 6; cy += Math.sin(a) * len / 6; p.push([cx, cy]); }
    for (let k = 2; k >= 0; k--) { g.strokeStyle = `rgba(${col},${(alpha * (k ? 0.18 : 0.8)).toFixed(3)})`; g.lineWidth = bw * (1 + k * 0.6); poly(g, p, false); g.stroke(); }
    if (depth > 0) for (let k = 0; k < 2; k++) { const q = p[2 + k * 2]; branch(q[0], q[1], a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), len * 0.55, bw * 0.6, depth - 1); } };
  for (let i = 4; i < pts.length - 2; i += 5) { const [x, y] = pts[i], [x2, y2] = pts[i + 1], a = Math.atan2(y2 - y, x2 - x) + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.6); branch(x, y, a, 50 + r() * 50, w * 0.45, 1); }
  for (let k = 2; k >= 0; k--) { g.strokeStyle = `rgba(${col},${(alpha * (k ? 0.2 : 0.85)).toFixed(3)})`; g.lineWidth = w * (1 + k * 0.35); poly(g, pts, false); g.stroke(); }
  g.strokeStyle = `rgba(255,255,255,${(alpha * 0.08).toFixed(3)})`; g.lineWidth = w * 0.25; poly(g, pts, false); g.stroke();
  g.restore();
}

// views: background, then a clip for the content, then end() adds the vignette and frame
// The open-surgery backdrop is static, so it is painted once to an offscreen
// canvas: woven green drape with folds, iodine prep around the window, skin with
// pores, freckles and fine creases, and the sheen of an adhesive incise film.
let openBg = null;
function openBackdrop() {
  if (openBg !== null) return openBg;
  if (typeof document === 'undefined') return (openBg = false);
  const S = 2, c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const g = c.getContext('2d'); g.scale(S, S); const r = rng(7);
  const dg = g.createLinearGradient(0, 0, W, H); dg.addColorStop(0, '#2a7276'); dg.addColorStop(0.5, '#1f5f63'); dg.addColorStop(1, '#16484c');
  g.fillStyle = dg; g.fillRect(0, 0, W, H);
  g.lineWidth = 0.6;
  for (let y = 0; y < H; y += 3) { g.strokeStyle = `rgba(255,255,255,${0.025 + r.range(0, 0.025)})`; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + 1.5); g.stroke(); }
  for (let x = 0; x < W; x += 3) { g.strokeStyle = `rgba(0,0,0,${0.03 + r.range(0, 0.03)})`; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 1.5, H); g.stroke(); }
  for (let k = 0; k < 5; k++) { // soft folds
    const x0 = r.range(-60, W), w = r.range(18, 46), sl = r.range(-0.5, 0.5);
    const fg = g.createLinearGradient(x0, 0, x0 + w, 0); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, `rgba(0,0,0,${r.range(0.06, 0.13)})`); fg.addColorStop(0.62, 'rgba(255,255,255,.02)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.translate(x0, 0); g.transform(1, 0, sl, 1, 0, 0); g.translate(-x0, 0); g.fillStyle = fg; g.fillRect(x0, -40, w, H + 80); g.restore();
  }
  for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(0,0,0,${0.05 + k * 0.025})`; roundRect(g, 18 - k * 2, 108 - k * 2, 324 + k * 4, 436 + k * 4, 30); g.fill(); }
  // drape edge: a thin folded hem
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 3; roundRect(g, 20, 110, 320, 432, 29); g.stroke();
  g.save(); roundRect(g, 26, 116, 308, 420, 26); g.clip();
  const sk = g.createRadialGradient(170, 300, 30, 180, 330, 260); sk.addColorStop(0, '#f2c8b0'); sk.addColorStop(0.7, '#dca88e'); sk.addColorStop(1, '#b8846c');
  g.fillStyle = sk; g.fillRect(26, 116, 308, 420);
  for (let k = 0; k < 9; k++) { const x = r.range(40, 320), y = r.range(130, 520), rr = r.range(40, 110); const m = g.createRadialGradient(x, y, 0, x, y, rr); m.addColorStop(0, `rgba(${r.int(170, 210)},${r.int(110, 140)},${r.int(90, 120)},.10)`); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(26, 116, 308, 420); }
  for (let k = 0; k < 2600; k++) { const x = r.range(26, 334), y = r.range(116, 536); g.fillStyle = r.range(0, 1) < 0.5 ? 'rgba(120,60,40,.07)' : 'rgba(255,235,220,.07)'; g.fillRect(x, y, 0.8, 0.8); }
  for (let k = 0; k < 340; k++) { const x = r.range(30, 330), y = r.range(120, 532); g.fillStyle = 'rgba(110,55,40,.16)'; g.beginPath(); g.arc(x, y, r.range(0.4, 0.9), 0, TAU); g.fill(); }
  for (let k = 0; k < 14; k++) { const x = r.range(40, 320), y = r.range(130, 520); g.fillStyle = `rgba(140,80,50,${r.range(0.12, 0.25)})`; g.beginPath(); g.arc(x, y, r.range(0.8, 1.8), 0, TAU); g.fill(); }
  g.lineWidth = 0.5; for (let k = 0; k < 40; k++) { const x = r.range(30, 330), y = r.range(120, 530), a = r.range(-0.4, 0.4) + (k % 2 ? Math.PI / 2 : 0), l = r.range(8, 26); g.strokeStyle = 'rgba(120,70,50,.09)'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r.range(-2, 2), y + Math.sin(a) * l * 0.5 + r.range(-2, 2), x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let k = 0; k < 10; k++) { // iodine prep soaking in from the window edge
    g.strokeStyle = `rgba(165,80,25,${0.045 - k * 0.003})`; g.lineWidth = 6 + k * 5; roundRect(g, 26, 116, 308, 420, 26); g.stroke();
  }
  g.globalCompositeOperation = 'lighter'; // incise film sheen
  for (const [x, w, a] of [[90, 26, 0.07], [220, 14, 0.05], [270, 40, 0.035]]) { const sh = g.createLinearGradient(x, 0, x + w, 0); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, `rgba(255,255,255,${a})`); sh.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(x, 330); g.rotate(-0.35); g.translate(-x, -330); g.fillStyle = sh; g.fillRect(x, 60, w, 560); g.restore(); }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1.6; roundRect(g, 27, 117, 306, 418, 25); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1; roundRect(g, 25, 115, 310, 422, 27); g.stroke();
  return (openBg = c);
}

// Fine capillary networks for scope (wet lining) and microscope (paler tissue)
// views, painted once and laid over the lit field.
const mucosaCache = {};
function mucosa(view) {
  if (view in mucosaCache) return mucosaCache[view];
  if (typeof document === 'undefined') return (mucosaCache[view] = false);
  const R0 = FIELD.r, S = 2, c = document.createElement('canvas'); c.width = c.height = R0 * 2 * S;
  const g = c.getContext('2d'); g.scale(S, S); const r = rng(view === 'scope' ? 11 : 23);
  const col = view === 'scope' ? [150, 40, 40] : [170, 70, 60];
  const branch = (x, y, a, len, w, depth) => {
    let px = x, py = y;
    const steps = Math.max(3, Math.floor(len / 6));
    g.lineWidth = w; g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.10 + w * 0.06})`; g.lineCap = 'round';
    g.beginPath(); g.moveTo(px, py);
    for (let k = 0; k < steps; k++) { a += r.range(-0.35, 0.35); px += Math.cos(a) * 6; py += Math.sin(a) * 6; g.lineTo(px, py); if (depth > 0 && r() < 0.18) { g.stroke(); branch(px, py, a + r.sign() * r.range(0.5, 1.1), len * 0.55, w * 0.65, depth - 1); g.lineWidth = w; g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.10 + w * 0.06})`; g.beginPath(); g.moveTo(px, py); } }
    g.stroke();
  };
  for (let k = 0; k < 9; k++) { const a = r.range(0, TAU), d = r.range(R0 * 0.4, R0 * 1.05); branch(R0 + Math.cos(a) * d, R0 + Math.sin(a) * d, a + Math.PI + r.range(-0.6, 0.6), r.range(70, 150), r.range(1.2, 2.2), 3); }
  if (view === 'scope') { // mucosal folds: soft light/dark arcs
    for (let k = 0; k < 6; k++) { const rr = R0 * r.range(0.35, 0.95), a0 = r.range(0, TAU), sp = r.range(0.6, 1.4);
      g.lineWidth = r.range(5, 10); g.strokeStyle = 'rgba(90,20,15,.07)'; g.beginPath(); g.arc(R0, R0, rr, a0, a0 + sp); g.stroke();
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,220,210,.08)'; g.beginPath(); g.arc(R0, R0, rr - 4, a0, a0 + sp); g.stroke(); }
  }
  return (mucosaCache[view] = c);
}

// the field shape a view's content is clipped to (scope and microscope circle, ultrasound/MRI window); xray, CT and
// open surgery draw edge to edge
export function clipField(g, view) {
  if (view === 'xray' || view === 'ct' || view === 'open') return;
  g.beginPath(); if (view === 'ultra' || view === 'mri') fanPath(g, view); else g.arc(FIELD.x, FIELD.y, FIELD.r, 0, TAU); g.clip();
}
export const FIELD_GEOM = FIELD;
export function begin(g, R, view) {
  g.save();
  if (R.shake > 0 && !R3.on) g.translate((Math.sin(R.t * 61) * 6) * R.shake, (Math.cos(R.t * 47) * 6) * R.shake);
  if (view === 'xray' || view === 'ct') {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, view === 'ct' ? '#2a2b2e' : '#a9a7a0'); gr.addColorStop(1, view === 'ct' ? '#1a1b1d' : '#8d8b84');
    g.fillStyle = gr; g.fillRect(-20, -20, W + 40, H + 40);
    if (R.def.scene) anatomy(g, R.def.scene, R.t);
  } else if (view === 'open') {
    const bg = openBackdrop();
    if (bg) g.drawImage(bg, 0, 0, W, H); else { g.fillStyle = '#1f5f63'; g.fillRect(-20, -20, W + 40, H + 40); }
    // overhead lamp: a soft warm hotspot that drifts a touch as the light is nudged
    if (!R3.on) { // in 3D the lamp is a real light
      const lx = 176 + Math.sin(R.t * 0.21) * 10, ly = 300 + Math.cos(R.t * 0.17) * 8;
      const lamp = g.createRadialGradient(lx, ly, 10, lx, ly, 230); lamp.addColorStop(0, 'rgba(255,246,228,.16)'); lamp.addColorStop(1, 'rgba(255,246,228,0)');
      g.fillStyle = lamp; roundRect(g, 26, 116, 308, 420, 26); g.fill();
    }
    for (const [x, y, a] of [[40, 330, 0], [320, 330, Math.PI]]) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = 'rgba(0,0,0,.25)'; roundRect(g, -28, -22, 36, 54, 7); g.fill();
      const st = g.createLinearGradient(0, -26, 0, 26); st.addColorStop(0, '#c9ced6'); st.addColorStop(0.45, '#8d939c'); st.addColorStop(1, '#5d626a');
      g.fillStyle = st; roundRect(g, -30, -26, 34, 52, 6); g.fill();
      g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(-28, -22, 30, 3);
      g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = -16; k <= 16; k += 8) g.fillRect(-22, k, 18, 2);
      g.restore();
    }
  } else {
    g.fillStyle = view === 'micro' ? '#0e130f' : '#050505'; g.fillRect(-20, -20, W + 40, H + 40);
    g.beginPath();
    if (view === 'ultra' || view === 'mri') fanPath(g, view); else g.arc(FIELD.x, FIELD.y, FIELD.r, 0, TAU);
    const gr = g.createRadialGradient(FIELD.x, FIELD.y - 30, 10, FIELD.x, FIELD.y, FIELD.r * 1.05);
    if (view === 'scope') { gr.addColorStop(0, '#f6b4a0'); gr.addColorStop(0.6, '#d9806c'); gr.addColorStop(1, '#6a2a22'); }
    else if (view === 'micro') { gr.addColorStop(0, '#fff1e2'); gr.addColorStop(0.7, '#f1c9b2'); gr.addColorStop(1, '#9a6a58'); }
    else if (view === 'mri') { gr.addColorStop(0, '#6c6c6c'); gr.addColorStop(1, '#2c2c2c'); }
    else { gr.addColorStop(0, '#454545'); gr.addColorStop(0.55, '#2a2a2a'); gr.addColorStop(1, '#0e0e0e'); }
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    if (view === 'scope' || view === 'micro') { const t = mucosa(view); if (t) g.drawImage(t, FIELD.x - FIELD.r, FIELD.y - FIELD.r, FIELD.r * 2, FIELD.r * 2); }
  }
}
// monitor overlays: the small readouts real imaging screens carry (drawn on the unlit overlay in 3D)
export function readouts(g, R, view) {
  g.save(); g.font = '600 9px "Spline Sans Mono", ui-monospace, monospace'; g.textBaseline = 'middle';
  const tc = (txt, x, y, al = 'left', a = 0.55, col = '255,255,255') => { g.textAlign = al; g.fillStyle = `rgba(${col},${a})`; g.fillText(txt, x, y); };
  const clock = (t) => { const m = Math.floor(t / 60), ss = Math.floor(t % 60), cs = Math.floor((t * 100) % 100); return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`; };
  if (view === 'xray') { tc('AP', 14, 106, 'left', 0.55, '20,20,22'); tc('FLUORO  80 kV  4.2 mA', 14, 566, 'left', 0.5, '20,20,22'); tc(clock(R.t), 346, 566, 'right', 0.5, '20,20,22'); g.fillStyle = 'rgba(20,20,22,.45)'; for (let k = 0; k <= 5; k++) g.fillRect(340, 200 + k * 30, k % 5 ? 4 : 8, 1); }
  else if (view === 'ultra') { for (let k = 0; k <= 8; k++) { const y = 120 + k * 50; g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(8, y, k % 2 ? 4 : 8, 1); if (!(k % 2)) tc(String(k / 2), 20, y, 'left', 0.45); } tc('MI 0.9  TIS 0.4', 346, 106, 'right'); tc('12L  B-MODE', 14, 566); g.fillStyle = 'rgba(122,255,216,.7)'; g.beginPath(); g.arc(160, 116, 3, 0, TAU); g.fill(); }
  else if (view === 'mri') { tc('T2  AX  3.0T', 24, 150); tc('SL 14/28', 336, 150, 'right'); tc('R', 26, 330); tc('L', 334, 330, 'right'); tc('TEMP MAP', 336, 510, 'right', 0.45); }
  else if (view === 'ct') { tc('W 400  L 40', 14, 106); tc('SE 2  IM 63', 346, 106, 'right'); tc(clock(R.t), 346, 566, 'right', 0.45); }
  else if (view === 'scope') { tc(clock(R.t), 300, 548, 'right', 0.5); tc('WL', 70, 548, 'left', 0.5); }
  else if (view === 'micro') { g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1; for (let k = 0; k < 36; k++) { const a = (k / 36) * TAU, r0 = FIELD.r - (k % 3 ? 6 : 12); g.beginPath(); g.moveTo(FIELD.x + Math.cos(a) * r0, FIELD.y + Math.sin(a) * r0); g.lineTo(FIELD.x + Math.cos(a) * (FIELD.r - 2), FIELD.y + Math.sin(a) * (FIELD.r - 2)); g.stroke(); } tc('×16', 346, 548, 'right', 0.5); }
  g.restore();
}

export function end(g, R, view) {
  if (view === 'scope' || view === 'micro' || view === 'open') {
    const p = detailPattern(g);
    if (p) { g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = view === 'open' ? 0.35 : 0.5; g.fillStyle = p; if (view === 'open') { roundRect(g, 26, 116, 308, 420, 26); g.fill(); } else g.fillRect(0, 0, W, H); g.restore(); }
    if (view === 'scope' && !R3.on) { // wet glints that drift a little as the scope breathes
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const [dx, dy, rx, ry, a] of GLINTS) { const x = FIELD.x + dx + Math.sin(R.t * 0.6 + dx) * 4, y = FIELD.y + dy + Math.cos(R.t * 0.5 + dy) * 3; const gr = g.createRadialGradient(x, y, 0, x, y, rx); gr.addColorStop(0, 'rgba(255,250,245,.55)'); gr.addColorStop(1, 'rgba(255,250,245,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); }
      g.restore();
    }
  }
  if (!(view === 'xray' || view === 'ct' || view === 'open')) {
    if (view === 'ultra') { const p = grainPattern(g); if (p) { g.fillStyle = p; g.globalAlpha = 0.9; g.fillRect(0, 0, W, H); g.globalAlpha = 1; } }
    const v = g.createRadialGradient(FIELD.x, FIELD.y, FIELD.r * 0.6, FIELD.x, FIELD.y, FIELD.r);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, view === 'micro' ? 'rgba(20,10,5,.55)' : 'rgba(0,0,0,.7)');
    if (!R3.on || view === 'ultra' || view === 'mri') { g.fillStyle = v; g.fillRect(0, 0, W, H); }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.beginPath();
    if (view === 'ultra' || view === 'mri') fanPath(g, view); else g.arc(FIELD.x, FIELD.y, FIELD.r, 0, TAU);
    g.stroke();
    if (view === 'scope' || view === 'micro') { // lens rim: a faint colour fringe and a highlight arc, like real optics
      g.lineWidth = 1.5; g.strokeStyle = 'rgba(120,180,255,.18)'; g.beginPath(); g.arc(FIELD.x - 1, FIELD.y, FIELD.r - 2, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,140,110,.16)'; g.beginPath(); g.arc(FIELD.x + 1, FIELD.y, FIELD.r - 3, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 3; g.beginPath(); g.arc(FIELD.x, FIELD.y, FIELD.r - 6, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    }
  } else if (view !== 'open') {
    const p = grainPattern(g); if (p) { g.fillStyle = p; g.fillRect(0, 0, W, H); }
  }
  if (!R3.on) readouts(g, R, view);
  if (R3.on) { g.restore(); return; } // the post chain grades; particles are 3D emitters
  // colour grade: cool shadows, warm highlights, very light
  const gg = g.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, 'rgba(255,214,170,.10)'); gg.addColorStop(1, 'rgba(70,120,170,.12)');
  g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = gg; g.fillRect(-20, -20, W + 40, H + 40); g.restore();
  // particles glow
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const q of R.parts) { g.globalAlpha = clamp(q.life * 2, 0, 1); g.fillStyle = q.color; g.beginPath(); g.arc(q.x, q.y, 2.2, 0, TAU); g.fill(); }
  g.restore(); g.globalAlpha = 1;
  g.restore();
}
function fanPath(g, view) {
  if (view === 'mri') { g.rect(18, 140, 324, 380); return; }
  g.moveTo(150, 110); g.lineTo(210, 110); g.lineTo(344, 520); g.quadraticCurveTo(180, 580, 16, 520); g.closePath();
}

export function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export function poly(g, pts, close = true) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); }
// smooth closed shape through points
export function smoothPoly(g, pts) {
  const n = pts.length; g.beginPath();
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(a[0], a[1], mx, my); }
  const a = pts[0], b = pts[1 % n]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.closePath();
}
export function blob(g, pts, fill, edge = null, shade = true) {
  smoothPoly(g, pts); g.fillStyle = fill; g.fill();
  if (shade && !R3.on) { let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length; let r = 0; for (const p of pts) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy));
    const gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1); gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(0.6, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = gr; g.fill(); }
  if (edge) { g.strokeStyle = edge; g.lineWidth = 1.5; g.stroke(); }
}
// a tube along a polyline (vessel, duct, airway); width can be a number or a function of u
export function tube(g, pts, w, color, edge = null) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (edge) { g.strokeStyle = edge; g.lineWidth = w + 4; poly(g, pts, false); g.stroke(); }
  g.strokeStyle = color; g.lineWidth = w; poly(g, pts, false); g.stroke();
  if (R3.on) return; // lit for real in 3D
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = Math.max(1, w * 0.22); g.save(); g.translate(-w * 0.18, -w * 0.18); poly(g, pts, false); g.stroke(); g.restore();
}
export function ring(g, x, y, r, color = C.amber, w = 2.5, dash = null) { if (R3.on) g = toOv(g); g.strokeStyle = color; g.lineWidth = w; if (dash) g.setLineDash(dash); g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.setLineDash([]); }
export function dot(g, x, y, r, color) { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
export function glow(g, x, y, r, color = 'rgba(255,190,90,') {
  if (R3.on) { const [tx, ty] = xf(g, x, y); R3.glows.push({ x: tx, y: ty, r: r * xs(g), c: color }); return; }
  const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, color + '0.9)'); gr.addColorStop(0.35, color + '0.35)'); gr.addColorStop(1, color + '0)');
  const op = g.globalCompositeOperation; g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.globalCompositeOperation = op;
}
// tools cast a soft shadow onto the tissue, which is what makes them read as sitting above it
function withShadow(g, fn) { g.save(); g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = 7; g.shadowOffsetX = 4; g.shadowOffsetY = 6; fn(); g.restore(); }
const steelGrad = (g, x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, '#f4f6fa'); gr.addColorStop(0.45, '#a9aeb7'); gr.addColorStop(0.55, '#d8dce3'); gr.addColorStop(1, '#6d727b'); return gr; };
export function label(g, text, x, y, color = C.txt, size = 12, align = 'center') {
  if (R3.on) g = toOv(g);
  g.font = `700 ${size}px "Atkinson Hyperlegible", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
}
export function check(g, x, y, s = 9, color = C.ok) { if (R3.on) g = toOv(g); g.strokeStyle = color; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s * 0.3, y + s * 0.7); g.lineTo(x + s, y - s * 0.7); g.stroke(); }
// a pulsing bleeding point: dark red, soft, no spray
export function bleedSpot(g, x, y, t, r = 9) {
  const k = 0.75 + 0.25 * Math.sin(t * 9);
  glow(g, x, y, r * 2.6 * k, 'rgba(150,20,30,'); dot(g, x, y, r * 0.7, C.bleed);
}
// heat / dose field drawn from a grid into a small offscreen canvas, scaled up smooth
const fieldCache = new Map();
// Grids are simulated coarse (n×n) but drawn smooth: the field values are
// upsampled ×F with bilinear filtering and coloured per pixel, so colour
// thresholds become smooth contours; a light 3×3 blur and a fixed tissue grain
// make them read as soft organic stains instead of blocks.
function boxPass(src, dst, N, R, horiz) {
  const w = 1 / (2 * R + 1);
  for (let line = 0; line < N; line++) {
    let r = 0, g = 0, b = 0, a = 0;
    const at = (p) => (horiz ? line * N + Math.min(N - 1, Math.max(0, p)) : Math.min(N - 1, Math.max(0, p)) * N + line) * 4;
    for (let p = -R; p <= R; p++) { const q = at(p); r += src[q]; g += src[q + 1]; b += src[q + 2]; a += src[q + 3]; }
    for (let p = 0; p < N; p++) {
      const o = at(p); dst[o] = r * w; dst[o + 1] = g * w; dst[o + 2] = b * w; dst[o + 3] = a * w;
      const qa = at(p + R + 1), qr = at(p - R); r += src[qa] - src[qr]; g += src[qa + 1] - src[qr + 1]; b += src[qa + 2] - src[qr + 2]; a += src[qa + 3] - src[qr + 3];
    }
  }
}
const gridF = (n) => (n >= 32 ? 3 : 4);
export function drawGrid(g, G, color) {
  if (typeof document === 'undefined') return;
  const n = G.n, GF = gridF(n), N = n * GF;
  let e = fieldCache.get(n);
  if (!e) {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const grain = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) { let h = (k * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; grain[k] = 0.84 + ((h & 255) / 255) * 0.16; }
    e = { c, x: c.getContext('2d'), im: null, owner: null, prev: new Float32Array(n * n * 4), src: new Float32Array(n * n * 4), up: new Float32Array(N * N * 4), grain };
    e.im = e.x.createImageData(N, N); fieldCache.set(n, e);
  }
  const { src, up, grain, im } = e;
  for (let k = 0; k < n * n; k++) {
    const [r, gg, b, a] = color(G.v[k], G.mask[k], k); const al = a / 255;
    src[k * 4] = r * al; src[k * 4 + 1] = gg * al; src[k * 4 + 2] = b * al; src[k * 4 + 3] = a;
  }
  // most frames the field hasn't changed: reuse the last upsampled image
  let same = e.owner === G;
  if (same) for (let k = 0; k < src.length; k++) if (src[k] !== e.prev[k]) { same = false; break; }
  if (same) { g.save(); g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high'; g.drawImage(e.c, G.x0, G.y0, G.w, G.h); g.restore(); return; }
  e.prev.set(src); e.owner = G;
  // upsample the field itself (not its colours) so thresholds become smooth contours
  const V = G.v, M = G.mask;
  for (let Y = 0; Y < N; Y++) {
    const fy = clamp((Y + 0.5) / GF - 0.5, 0, n - 1), y0 = Math.floor(fy), y1 = Math.min(n - 1, y0 + 1), ty = fy - y0, yn = Math.round(fy);
    for (let X = 0; X < N; X++) {
      const fx = clamp((X + 0.5) / GF - 0.5, 0, n - 1), x0 = Math.floor(fx), x1 = Math.min(n - 1, x0 + 1), tx = fx - x0;
      const i00 = y0 * n + x0, i10 = y0 * n + x1, i01 = y1 * n + x0, i11 = y1 * n + x1;
      const v = (V[i00] * (1 - tx) + V[i10] * tx) * (1 - ty) + (V[i01] * (1 - tx) + V[i11] * tx) * ty;
      const m = ((M[i00] ? 1 : 0) * (1 - tx) + (M[i10] ? 1 : 0) * tx) * (1 - ty) + ((M[i01] ? 1 : 0) * (1 - tx) + (M[i11] ? 1 : 0) * tx) * ty;
      const k = yn * n + Math.round(fx), [r, gg, bb, al] = color(v, m >= 0.5 ? 1 : 0, k), o = (Y * N + X) * 4, f = al / 255;
      up[o] = r * f; up[o + 1] = gg * f; up[o + 2] = bb * f; up[o + 3] = al;
    }
  }
  // a box pass about one cell wide plus a small one (close to a gaussian) round off the
  // cell corners; a gentle alpha curve then firms the rounded edges back up
  const tmp = e.tmp || (e.tmp = new Float32Array(N * N * 4)), Rb = GF;
  boxPass(up, tmp, N, Rb, true); boxPass(tmp, up, N, Rb, false); boxPass(up, tmp, N, 1, true); boxPass(tmp, up, N, 1, false);
  const d = im.data;
  for (let k = 0, o = 0; k < N * N; k++, o += 4) {
    const a = up[o + 3];
    if (a < 1) { d[o + 3] = 0; continue; }
    const t = a / 255, c = t * t * (3 - 2 * t), a2 = 255 * c * c * (3 - 2 * c), inv = 1 / a, gr = grain[k];
    d[o] = up[o] * inv * 255 * gr; d[o + 1] = up[o + 1] * inv * 255 * gr; d[o + 2] = up[o + 2] * inv * 255 * gr; d[o + 3] = a2;
  }
  e.x.putImageData(im, 0, 0);
  g.save(); g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
  g.drawImage(e.c, G.x0, G.y0, G.w, G.h); g.restore();
}
export const heatColor = (v) => v <= 0.02 ? [0, 0, 0, 0] : v < 0.5 ? [255, 180, 60, Math.floor(v * 2 * 150)] : v < 1 ? [255, 120 - (v - 0.5) * 140, 40, 170] : [255, 60, 40, 190];

// ---------- tools ----------
export function needle(g, x, y, ang = -0.6, thread = null) { if (R3.on && R3.tools3d) { tool3(g, 'needle', x, y, ang); if (thread) { g.strokeStyle = '#6aa8ff'; g.lineWidth = 1.6; poly(g, thread, false); g.stroke(); } return; } withShadow(g, () => needle0(g, x, y, ang, thread)); }
function needle0(g, x, y, ang, thread) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.strokeStyle = C.steel; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.arc(-12, 0, 12, -Math.PI * 0.05, Math.PI * 0.85); g.stroke();
  g.fillStyle = C.steel; g.beginPath(); g.moveTo(0, 0); g.lineTo(-3, -4); g.lineTo(-2, 2); g.fill();
  g.restore();
  if (thread) { g.strokeStyle = '#6aa8ff'; g.lineWidth = 1.6; poly(g, thread, false); g.stroke(); }
}
export function laser(g, x, y, ang, on, len = 120) { if (R3.on && R3.tools3d) { tool3(g, 'laser', x, y, ang, { on: !!on }); if (on) glow(g, x, y, 22, 'rgba(120,255,160,'); return; } withShadow(g, () => laser0(g, x, y, ang, len)); if (on) { glow(g, x, y, 22, 'rgba(120,255,160,'); dot(g, x, y, 3, '#eaffef'); } else dot(g, x, y, 2.5, '#58e08a'); }
function laser0(g, x, y, ang, len) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.strokeStyle = '#9fa4ac'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, len); g.lineTo(0, 8); g.stroke();
  g.strokeStyle = '#e8eaee'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, len); g.lineTo(0, 2); g.stroke();
  g.restore();
}
export function grasper(g, x, y, ang, open = 0.5, color = C.steel) { if (R3.on && R3.tools3d) return tool3(g, 'grasper', x, y, ang, { open, color }); withShadow(g, () => grasper0(g, x, y, ang, open, color)); }
function grasper0(g, x, y, ang, open, color) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.strokeStyle = steelGrad(g, -4, 0, 4, 0); g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 20); g.lineTo(0, 200); g.stroke();
  g.strokeStyle = color; g.lineWidth = 4;
  const o = 0.12 + open * 0.55;
  for (const s of [-1, 1]) { g.save(); g.rotate(s * o); g.beginPath(); g.moveTo(0, 18); g.lineTo(0, -4); g.stroke(); g.restore(); }
  g.restore();
}
export function clipTool(g, x, y, ang, open = 1, color = C.steel) { if (R3.on && R3.tools3d) return tool3(g, 'clip', x, y, ang, { open, color }); withShadow(g, () => clip0(g, x, y, ang, open, color)); }
function clip0(g, x, y, ang, open, color) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const o = 0.05 + open * 0.42; g.strokeStyle = color; g.lineWidth = 3.5; g.lineCap = 'round';
  for (const s of [-1, 1]) { g.save(); g.rotate(s * o); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -22); g.stroke(); g.restore(); }
  g.restore();
}
export function scalpel(g, x, y, ang) { if (R3.on && R3.tools3d) return tool3(g, 'scalpel', x, y, ang); withShadow(g, () => scalpel0(g, x, y, ang)); }
function scalpel0(g, x, y, ang) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = steelGrad(g, -2, 0, 7, 0); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(7, 10, 4, 24); g.lineTo(-2, 24); g.closePath(); g.fill();
  g.fillStyle = '#3c4048'; g.fillRect(-3, 24, 6, 70); g.restore();
}
export function probeTip(g, x, y, ang, color = C.steel, w = 5) { if (R3.on && R3.tools3d) return tool3(g, 'probe', x, y, ang, { color, w }); withShadow(g, () => probe0(g, x, y, ang, color, w)); }
function probe0(g, x, y, ang, color, w) {
  g.save(); g.translate(x, y); g.rotate(ang); g.strokeStyle = color === C.steel ? steelGrad(g, -w, 0, w, 0) : color; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 220); g.stroke(); g.restore();
}
export function crosshair(g, x, y, r = 16, color = C.amber) {
  if (R3.on) g = toOv(g);
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, TAU); g.moveTo(x - r - 6, y); g.lineTo(x - r + 5, y); g.moveTo(x + r - 5, y); g.lineTo(x + r + 6, y); g.moveTo(x, y - r - 6); g.lineTo(x, y - r + 5); g.moveTo(x, y + r - 5); g.lineTo(x, y + r + 6); g.stroke();
}
// a finger marker so the thumb never hides the tool: a faint line from finger to tip
export function lead(g, I) { if (!I || !I.down) return; if (R3.on) g = toOv(g); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(I.fx, I.fy); g.lineTo(I.x, I.y); g.stroke(); g.setLineDash([]); }

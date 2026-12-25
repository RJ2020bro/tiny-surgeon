// Route map drawn as a digital subtraction angiogram: dark contrast-filled vessels on grey film.
// Drawn once per resize into a 2D canvas; the stage markers sit on top as buttons.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Normalised anatomy (x across, y down) for a portrait body. Stage anchors are on the route.
export const ROUTE = [
  [0.40, 0.95], [0.41, 0.86], [0.43, 0.76], [0.47, 0.66], [0.49, 0.58], [0.51, 0.52], // leg -> femoral -> iliac -> vena cava -> heart
  [0.50, 0.47], [0.47, 0.43], [0.455, 0.38], [0.45, 0.33], [0.44, 0.27], // arch -> common carotid -> internal carotid -> MCA
];
export const STAGE_AT = [[0.37, 0.635], [0.41, 0.515], [0.47, 0.352], [0.43, 0.255]]; // colon, liver, molar, brain
const COLON = [[0.37, 0.71], [0.36, 0.63], [0.365, 0.56], [0.39, 0.545], [0.45, 0.565], [0.52, 0.572], [0.6, 0.55], [0.635, 0.545], [0.645, 0.6], [0.635, 0.68], [0.59, 0.72], [0.54, 0.71], [0.505, 0.745]];

function box(W, H, band) {
  // portrait: the body fills the gap between the title text and the buttons (measured from the page, so the
  // vessel tree never runs under the text); landscape: the body column sits right of centre
  if (band && W <= H) {
    const y0 = 0.05, y1 = 0.975, bh0 = (band.bot - band.top) / (y1 - y0);
    const bw = Math.min(W * 0.95, bh0 * 0.8), bh = bw / 0.8;
    const top = band.top + ((band.bot - band.top) - bh * (y1 - y0)) * 0.5;
    return { ox: (W - bw) / 2 - bw * 0.04, oy: top - y0 * bh, bw, bh };
  }
  const top = W > H ? H * 0.2 : H * 0.36, bot = W > H ? H * 0.9 : H * 0.85;
  const bh = (bot - top) / 0.78, bw = Math.min(W * 0.95, bh * 0.8);
  const ox = W > H ? W * 0.64 - bw / 2 : (W - bw) / 2 - bw * 0.04;
  return { ox, oy: top - 0.2 * bh, bw, bh };
}
export function mapPoint(W, H, p, band) { const b = box(W, H, band); return [b.ox + p[0] * b.bw, b.oy + p[1] * b.bh]; }

function vessel(ctx, pts, w0, w1) {
  // Catmull-Rom through the points, stroked in short tapering pieces so curves stay smooth
  const n = pts.length, P = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  let prev = pts[0];
  const seg = 8;
  for (let i = 0; i < n - 1; i++) for (let k = 1; k <= seg; k++) {
    const t = k / seg, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), t2 = t * t, t3 = t2 * t;
    const q = [0, 1].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3));
    ctx.lineWidth = w0 + (w1 - w0) * ((i + t) / (n - 1));
    ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    prev = q;
  }
}
function branch(ctx, x, y, ang, len, w, depth) {
  if (depth <= 0 || w < 0.35) return;
  const pts = [[x, y]];
  let a = ang, cx = x, cy = y;
  const steps = 6;
  for (let i = 0; i < steps; i++) { a += (rnd() - 0.5) * 0.35; cx += Math.cos(a) * len / steps; cy += Math.sin(a) * len / steps; pts.push([cx, cy]); }
  vessel(ctx, pts, w, w * 0.7);
  const kids = depth > 3 ? 2 : 1 + (rnd() < 0.6 ? 1 : 0);
  for (let k = 0; k < kids; k++) {
    const at = pts[2 + Math.floor(rnd() * (steps - 2))];
    branch(ctx, at[0], at[1], a + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.6), len * (0.55 + rnd() * 0.2), w * 0.66, depth - 1);
  }
  branch(ctx, cx, cy, a + (rnd() - 0.5) * 0.4, len * 0.7, w * 0.72, depth - 1);
}

function drawVessels(ctx, P, U, s, pass) {
  // main route trunk
  vessel(ctx, ROUTE.map(P), U * 0.03 * s, U * 0.016 * s);
  // other leg, subclavians, renals, opposite carotid
  vessel(ctx, [[0.58, 0.95], [0.57, 0.86], [0.55, 0.76], [0.52, 0.66], [0.51, 0.58]].map(P), U * 0.028 * s, U * 0.03 * s);
  vessel(ctx, [[0.5, 0.47], [0.42, 0.455], [0.34, 0.46], [0.28, 0.48]].map(P), U * 0.016 * s, U * 0.01 * s); // subclavians, cut at the frame edge
  vessel(ctx, [[0.5, 0.47], [0.58, 0.455], [0.66, 0.46], [0.72, 0.48]].map(P), U * 0.016 * s, U * 0.01 * s);
  vessel(ctx, [[0.505, 0.6], [0.44, 0.605], [0.4, 0.6]].map(P), U * 0.012 * s, U * 0.009 * s); // renal
  vessel(ctx, [[0.505, 0.6], [0.57, 0.605], [0.61, 0.6]].map(P), U * 0.012 * s, U * 0.009 * s);
  vessel(ctx, [[0.5, 0.47], [0.53, 0.43], [0.545, 0.38], [0.55, 0.33], [0.56, 0.27]].map(P), U * 0.017 * s, U * 0.012 * s);
  // capillary trees
  const tree = (p, ang, len, w, d) => { const [x, y] = P(p); branch(ctx, x, y, ang, U * len, U * w * s, d); };
  tree([0.44, 0.27], -2.2, 0.12, 0.011, 6); tree([0.44, 0.27], -1.2, 0.11, 0.01, 6); tree([0.56, 0.27], -1.0, 0.11, 0.01, 6); tree([0.56, 0.27], -1.9, 0.1, 0.009, 5);
  tree([0.45, 0.33], -2.6, 0.08, 0.007, 4); tree([0.55, 0.33], -0.5, 0.08, 0.007, 4);
  tree([0.41, 0.86], 2.4, 0.08, 0.008, 4); tree([0.43, 0.76], 2.8, 0.09, 0.009, 4); tree([0.57, 0.86], 0.7, 0.08, 0.008, 4); tree([0.55, 0.76], 0.3, 0.09, 0.009, 4);
  tree([0.28, 0.48], 2.0, 0.06, 0.006, 3); tree([0.72, 0.48], 1.1, 0.06, 0.006, 3); tree([0.4, 0.6], 2.6, 0.05, 0.006, 4); tree([0.61, 0.6], 0.5, 0.05, 0.006, 4);
  tree([0.51, 0.55], 0.4, 0.07, 0.008, 4); tree([0.48, 0.6], 2.6, 0.07, 0.008, 4); tree([0.5, 0.64], 0.2, 0.06, 0.007, 4);
}

export function drawAngio(canvas, band) {
  const W = canvas.clientWidth, H = canvas.clientHeight, k = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const b = box(W, H, band), P = (p) => [b.ox + p[0] * b.bw, b.oy + p[1] * b.bh], U = b.bw; // U = body width unit
  // film
  const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.75);
  g.addColorStop(0, '#c4c2bb'); g.addColorStop(0.6, '#a9a7a0'); g.addColorStop(1, '#6f6e69');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // faint bone shadows (spine, skull, pelvis) like a real subtraction image's residue
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.ellipse(...P([0.47, 0.22]), U * 0.17, U * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 16; i++) { const [x, y] = P([0.5, 0.36 + i * 0.022]); ctx.fillRect(x - U * 0.025, y, U * 0.05, U * 0.022); }
  ctx.beginPath(); ctx.ellipse(...P([0.49, 0.7]), U * 0.2, U * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  // teeth: a bright arch of enamel at the jaw
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.2, [x, y] = P([0.47 + Math.sin(a) * 0.055, 0.345 - Math.cos(a) * 0.012]);
    ctx.fillStyle = 'rgba(255,255,255,0.26)'; ctx.beginPath(); ctx.ellipse(x, y, U * 0.011, U * 0.016, a * 0.4, 0, Math.PI * 2); ctx.fill(); }
  // liver: a soft blush of contrast in the tissue
  ctx.fillStyle = 'rgba(40,36,32,0.13)';
  ctx.beginPath(); ctx.ellipse(...P([0.42, 0.505]), U * 0.13, U * 0.055, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(...P([0.4, 0.515]), U * 0.08, U * 0.05, 0.3, 0, Math.PI * 2); ctx.fill();
  // colon: a barium-filled loop with haustral notches
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(46,42,38,0.2)'; vessel(ctx, COLON.map(P), U * 0.07, U * 0.055);
  ctx.strokeStyle = 'rgba(46,42,38,0.16)'; vessel(ctx, COLON.map(P), U * 0.045, U * 0.035);
  ctx.strokeStyle = 'rgba(205,203,196,0.35)'; ctx.lineWidth = U * 0.006;
  for (let i = 0; i < COLON.length - 1; i++) for (let k = 0; k < 3; k++) {
    const t = k / 3, a = COLON[i], b = COLON[i + 1], x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    const dx = b[0] - a[0], dy = (b[1] - a[1]) * 1.25, l = Math.hypot(dx, dy) || 1, [px, py] = P([x, y]);
    ctx.beginPath(); ctx.moveTo(px - (dy / l) * U * 0.03, py + (dx / l) * U * 0.03); ctx.lineTo(px + (dy / l) * U * 0.03, py - (dx / l) * U * 0.03); ctx.stroke();
  }

  // soft halo (drawn small, then scaled up = cheap blur) under a sharp pass, so vessels read as contrast in tissue
  const q = 0.2, hc = document.createElement('canvas'); hc.width = Math.ceil(W * q); hc.height = Math.ceil(H * q);
  const hx = hc.getContext('2d'); hx.setTransform(q, 0, 0, q, 0, 0);
  for (const pass of [0, 1]) {
    const c = pass ? ctx : hx;
    c.lineCap = 'round'; c.lineJoin = 'round';
    seed = 7;
    c.strokeStyle = pass ? 'rgba(18,17,16,0.92)' : 'rgba(30,28,26,0.5)';
    const s = pass ? 1 : 3;
    drawVessels(c, P, U, s, pass);
    if (!pass) { ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 0.55; ctx.drawImage(hc, 0, 0, W, H); ctx.globalAlpha = 1; }
  }
  // the clot: contrast stops dead, the territory beyond stays pale
  const [cx, cy] = P([0.43, 0.26]);
  ctx.fillStyle = 'rgba(196,194,187,0.85)';
  ctx.beginPath(); ctx.ellipse(cx - U * 0.05, cy - U * 0.05, U * 0.06, U * 0.045, -0.6, 0, Math.PI * 2); ctx.fill();
  // film grain
  const n = ctx.createImageData(128, 128);
  for (let i = 0; i < n.data.length; i += 4) { const v = Math.random() * 255; n.data[i] = n.data[i + 1] = n.data[i + 2] = v; n.data[i + 3] = 22; }
  const gc = document.createElement('canvas'); gc.width = gc.height = 128; gc.getContext('2d').putImageData(n, 0, 0);
  ctx.fillStyle = ctx.createPattern(gc, 'repeat'); ctx.fillRect(0, 0, W, H);
  // round collimator edge
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  return STAGE_AT.map((p) => P(p));
}

// Operating room: small maths kit shared by the procedures. No DOM here, so node tests can run every procedure.
export const W = 360, H = 640;            // design space every procedure works in (portrait phone)
export const TOP = 96, BOT = 556;         // keep play between the top bar and the action buttons
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// seeded random (mulberry32): procedures never call Math.random, so a seed replays the same patient
export function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}

// a heartbeat: 0..1 squeeze, sharp systole then a small second bump
export function beat(t, period = 0.9) {
  const ph = (t / period) % 1;
  return Math.min(1, Math.exp(-Math.pow((ph - 0.1) / 0.07, 2)) + 0.35 * Math.exp(-Math.pow((ph - 0.32) / 0.05, 2)));
}
// breathing: 0 (out) .. 1 (in), smooth
export const breath = (t, period = 4) => 0.5 - 0.5 * Math.cos((t / period) * TAU);

// polylines
export function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); return L; }
export function pointAt(pts, u) { // u in 0..1 by arc length
  const L = polyLen(pts) * clamp(u, 0, 1); let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = dist(ax, ay, bx, by);
    if (acc + l >= L || i === pts.length - 1) { const k = l ? clamp((L - acc) / l, 0, 1) : 0; return [lerp(ax, bx, k), lerp(ay, by, k), Math.atan2(by - ay, bx - ax)]; }
    acc += l;
  }
  return [pts[0][0], pts[0][1], 0];
}
// nearest point on a polyline: {d, u (0..1 arc), x, y}
export function nearest(pts, x, y) {
  const L = polyLen(pts); let best = { d: 1e9, u: 0, x: pts[0][0], y: pts[0][1] }, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, l = Math.sqrt(l2);
    const k = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1), px = ax + dx * k, py = ay + dy * k, d = dist(x, y, px, py);
    if (d < best.d) best = { d, u: (acc + l * k) / (L || 1), x: px, y: py };
    acc += l;
  }
  return best;
}
export function bezierPts(p0, p1, p2, p3, n = 24) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); }
  return out;
}

// a coverage grid over a region: paint, heat, dose. cells are booleans or floats
export function grid(x0, y0, w, h, n) {
  const cw = w / n, ch = h / n, v = new Float32Array(n * n), mask = new Uint8Array(n * n);
  const g = {
    x0, y0, w, h, n, cw, ch, v, mask,
    idx(x, y) { const i = Math.floor((x - x0) / cw), j = Math.floor((y - y0) / ch); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; },
    cx(k) { return x0 + (k % n + 0.5) * cw; }, cy(k) { return y0 + (Math.floor(k / n) + 0.5) * ch; },
    setMask(fn) { for (let k = 0; k < n * n; k++) mask[k] = fn(g.cx(k), g.cy(k)) ? 1 : 0; return g; },
    // add amount to cells within radius r of (x, y), with soft falloff; returns the amount added inside the mask
    add(x, y, r, amt, cap = 1, onlyMask = false) {
      let inside = 0;
      const i0 = Math.max(0, Math.floor((x - r - x0) / cw)), i1 = Math.min(n - 1, Math.floor((x + r - x0) / cw));
      const j0 = Math.max(0, Math.floor((y - r - y0) / ch)), j1 = Math.min(n - 1, Math.floor((y + r - y0) / ch));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i, d = dist(x, y, g.cx(k), g.cy(k)); if (d > r) continue;
        if (onlyMask && !mask[k]) continue;
        const a = amt * (1 - (d / r) * (d / r)); const before = v[k]; v[k] = Math.min(cap, v[k] + a); if (mask[k]) inside += v[k] - before;
      }
      return inside;
    },
    // fraction of mask cells at or above level
    cover(level = 0.99) { let a = 0, b = 0; for (let k = 0; k < n * n; k++) if (mask[k]) { b++; if (v[k] >= level) a++; } return b ? a / b : 0; },
    // max value among cells where test(x,y) is true
    maxWhere(test) { let m = 0; for (let k = 0; k < n * n; k++) if (v[k] > m && test(g.cx(k), g.cy(k))) m = v[k]; return m; },
    sumOutside(level = 0.5) { let a = 0; for (let k = 0; k < n * n; k++) if (!mask[k] && v[k] >= level) a++; return a; },
  };
  return g;
}

// point inside a closed polygon
export function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) c = !c;
  }
  return c;
}
// a wobbly closed blob as a polygon (stable for a seed)
export function blobPts(cx, cy, r, seed, n = 28, wob = 0.18, sx = 1, sy = 1) {
  const R = rng(seed), ph = [R() * TAU, R() * TAU, R() * TAU], out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, k = 1 + wob * (0.55 * Math.sin(a * 2 + ph[0]) + 0.3 * Math.sin(a * 3 + ph[1]) + 0.15 * Math.sin(a * 5 + ph[2]));
    out.push([cx + Math.cos(a) * r * k * sx, cy + Math.sin(a) * r * k * sy]);
  }
  return out;
}

// scoring helper: weighted parts, each 0..1
export function weigh(parts) { let s = 0, w = 0; for (const [v, k] of parts) { s += clamp(v, 0, 1) * k; w += k; } return w ? (100 * s) / w : 0; }

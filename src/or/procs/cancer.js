// Cancer
import { clamp, lerp, dist, smooth, weigh, TAU, grid, blobPts, inPoly, nearest } from '../kit.js';

const CX = 180, CY = 330;

export const CANCER = [
  // 48 --------------------------------------------------------------------------------------------
  {
    id: 'seeds', name: 'Radioactive seeds', spec: 'cancer', view: 'ultra', diff: 3, time: 80, offset: false,
    goal: 'Place tiny radiation seeds so the whole prostate gets a dose, but the urine tube and bowel don\'t', sig: 'dose planning: each seed glows a dose around it; cover the target, spare the neighbours',
    steps: ['Plan the seeds'],
    init(R) {
      const s = R.s; s.pr = blobPts(CX, CY, 86, R.seed * 9 + 4, 24, 0.12, 1.15, 0.85); s.ure = { x: CX + R.rng.range(-8, 8), y: CY - 6, r: 11 }; s.rec = { y: CY + 96 };
      s.G = grid(60, 230, 240, 200, 36).setMask((x, y) => inPoly(s.pr, x, y) && dist(x, y, s.ure.x, s.ure.y) > 22); s.holes = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) s.holes.push({ x: CX - 90 + i * 30, y: CY - 60 + j * 30, seed: false });
      R.actions = [{ id: 'done', label: 'Done' }]; R.setStep(0, 'Tap template holes to drop seeds. Fill the outlined gland with dose. Keep the centre tube and the bowel line below cool.');
    },
    dose(R, x, y) { let d = 0; for (const h of R.s.holes) if (h.seed) { const r = dist(x, y, h.x, h.y); d += 0.78 * Math.exp(-(r * r) / (2 * 30 * 30)); } return d; },
    stats(R) { const s = R.s, G = s.G; let a = 0, b = 0; for (let k = 0; k < G.n * G.n; k++) if (G.mask[k]) { b++; if (this.dose(R, G.cx(k), G.cy(k)) >= 1) a++; } return { cov: a / b, ure: this.dose(R, s.ure.x, s.ure.y), rec: Math.max(...[-60, -30, 0, 30, 60].map((dx) => this.dose(R, CX + dx, s.rec.y))) }; },
    update(R, dt, I) {
      const s = R.s;
      if (I.tap) { const h = s.holes.find((q) => dist(I.tap.x, I.tap.y, q.x, q.y) < 14); if (h) { h.seed = !h.seed; R.play('tick'); s.dirty = true; } }
      if (s.dirty || !s.st) { s.st = this.stats(R); s.dirty = false; }
      const { cov, ure, rec } = s.st, n = s.holes.filter((h) => h.seed).length;
      R.partial = Math.max(0, cov * 60 - Math.max(0, ure - 1.4) * 40); R.meter = { label: `Covered ${Math.round(cov * 100)}%`, v: cov, lo: 0.9, hi: 1 };
      if (I.act === 'done') R.finish(100 * smooth(0.6, 0.93, cov) * (1 - 0.7 * smooth(1.6, 2.2, ure)) * (1 - 0.7 * smooth(0.8, 1.2, rec)) * (1 - smooth(14, 26, n) * 0.3), cov < 0.85 ? 'Parts of the gland would miss the dose.' : ure > 1.7 ? 'Good cover, but the urine tube gets too much.' : rec > 1 ? 'Good cover, but the bowel gets too much.' : 'Even dose over the gland, neighbours spared.');
    },
    draw(R, g, D) {
      const s = R.s, G = s.G;
      if (!D.R3.solid) { g.fillStyle = '#4a4a4a'; D.smoothPoly(g, s.pr); g.fill(); } g.strokeStyle = '#ff9a5a'; g.lineWidth = 1.5; g.setLineDash([4, 3]); D.smoothPoly(g, s.pr); g.stroke(); g.setLineDash([]);
      if (!s.vis || s.dirty !== false || (R.t * 10 | 0) % 3 === 0) { s.vis = true; for (let k = 0; k < G.n * G.n; k++) G.v[k] = this.dose(R, G.cx(k), G.cy(k)); }
      D.drawGrid(g, G, (v) => (v < 0.3 ? [0, 0, 0, 0] : v < 1 ? [80, 160, 255, Math.floor(v * 110)] : v < 1.6 ? [120, 255, 160, 120] : [255, 120, 80, 150]));
      D.ring(g, s.ure.x, s.ure.y, s.ure.r, '#e0e0e0', 2); D.label(g, 'urine tube', s.ure.x, s.ure.y - 20, '#ddd', 9);
      g.strokeStyle = 'rgba(200,200,200,.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(60, s.rec.y); g.quadraticCurveTo(CX, s.rec.y + 14, 300, s.rec.y); g.stroke(); D.label(g, 'bowel', 300, s.rec.y + 14, '#ddd', 9);
      for (const h of s.holes) { if (h.seed) { D.dot(g, h.x, h.y, 3.5, '#fff'); D.glow(g, h.x, h.y, 8, 'rgba(180,255,200,'); } else D.dot(g, h.x, h.y, 2, 'rgba(255,255,255,.35)'); }
    },
    bot(R, t) {
      const s = R.s; if (s.plan === undefined) { // greedy: add the hole that gains most coverage while keeping the tube and bowel safe
        s.plan = []; const G = s.G; void G; const pick = () => { let best = null, bg = 0; for (const h of s.holes) { if (h.seed) continue; h.seed = true; const st = this.stats(R); let gain = 0; for (let k = 0; k < G.n * G.n; k += 2) if (G.mask[k]) gain += Math.min(1, this.dose(R, G.cx(k), G.cy(k))); h.seed = false; if (st.ure > 1.55 || st.rec > 0.9) continue; gain -= 30 * st.ure + 20 * st.rec; if (best === null || gain > bg) { bg = gain; best = h; } } return best; };
        for (let k = 0; k < 22; k++) { const h = pick(); if (!h) break; h.seed = true; s.plan.push(h); if (this.stats(R).cov > 0.95) break; } for (const h of s.plan) h.seed = false; void G; }
      const next = s.plan.find((h) => !h.seed); if (!next) return { down: false, x: 0, y: 0, act: t - (s.lastSeed || 0) > 1 ? 'done' : null };
      s.ph = (s.ph || 0) + 1; if (s.ph % 20 === 5) s.lastSeed = t; return { down: s.ph % 20 < 5, x: next.x, y: next.y };
    },
  },
  // 49 --------------------------------------------------------------------------------------------
  {
    id: 'liver-heat', name: 'Liver tumour heat', spec: 'cancer', view: 'ultra', diff: 2, time: 60,
    goal: 'Place two heat needles so their burn zones cover a liver tumour with a margin', sig: 'overlap puzzle: two oval burn zones must cover the tumour, away from the bile duct',
    steps: ['Place the needles', 'Burn'],
    init(R) {
      const s = R.s; s.tc = { x: CX + R.rng.range(-30, 30), y: CY + R.rng.range(-10, 30) }; s.tum = blobPts(s.tc.x, s.tc.y, 34, R.seed * 3 + 2, 20, 0.18, 1.35, 0.85);
      const sd = R.rng.sign(); s.duct = [[s.tc.x + sd * 84, 200], [s.tc.x + sd * 70, 520]]; s.ves = { x: s.tc.x - 90 * Math.sign(s.duct[0][0] - s.tc.x || 1), y: s.tc.y + 20, r: 22 };
      s.G = grid(40, 200, 280, 300, 40).setMask((x, y) => { const ring = [...s.tum, s.tum[0]]; return inPoly(s.tum, x, y) || nearest(ring, x, y).d < 9; });
      s.n = [null, null]; s.sel = 0; s.entry = [180, 112];
      R.actions = [{ id: 'n1', label: 'Needle 1' }, { id: 'n2', label: 'Needle 2' }, { id: 'burn', label: 'Burn' }]; R.setStep(0, 'Drag to place each needle\'s tip. The orange ovals show the burn. Cover the tumour and its margin, keep off the bile duct, then Burn.');
    },
    inZone(R, n, x, y, k = 1) { if (!n) return false; const s = R.s, a = Math.atan2(n.y - s.entry[1], n.x - s.entry[0]), cx = n.x - Math.cos(a) * 14, cy = n.y - Math.sin(a) * 14, dx = x - cx, dy = y - cy, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a); if (dist(x, y, s.ves.x, s.ves.y) < s.ves.r + 12) return false; return (u / (38 * k)) ** 2 + (v / (26 * k)) ** 2 <= 1; },
    cov(R) { const s = R.s, G = s.G; let a = 0, b = 0; for (let k = 0; k < G.n * G.n; k++) if (G.mask[k]) { b++; if (this.inZone(R, s.n[0], G.cx(k), G.cy(k)) || this.inZone(R, s.n[1], G.cx(k), G.cy(k))) a++; } return a / b; },
    ductHit(R, sc = 1) { const s = R.s; for (let k = 0; k <= 40; k++) { const x = lerp(s.duct[0][0], s.duct[1][0], k / 40), y = lerp(s.duct[0][1], s.duct[1][1], k / 40); if (this.inZone(R, s.n[0], x, y, sc) || this.inZone(R, s.n[1], x, y, sc)) return true; } return false; },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.act === 'n1') s.sel = 0; if (I.act === 'n2') s.sel = 1;
        if (I.down && I.y > 150) s.n[s.sel] = { x: I.x, y: I.y };
        if (I.released && s.sel === 0 && s.n[0] && !s.n[1]) s.sel = 1;
        s.c = this.cov(R); R.meter = { label: `Covered ${Math.round(s.c * 100)}%`, v: s.c, lo: 0.95, hi: 1 };
        if (I.act === 'burn' && s.n[0]) { if (this.ductHit(R)) { R.fail('the burn zone reached the bile duct'); return; } R.setStep(1, 'Burning...'); s.bt = 0; R.actions = []; }
      } else { s.bt += dt; if (s.bt > 2) R.finish(weigh([[s.c / 0.96, 9], [s.n[1] ? 1 : 1.0, 1]]), s.c > 0.95 ? 'Tumour and margin fully cooked.' : 'Part of the tumour edge was missed.'); }
      R.partial = (s.c || 0) * 60;
    },
    draw(R, g, D) {
      const s = R.s;
      if (!D.R3.solid) { g.fillStyle = '#5a5a5a'; g.beginPath(); g.ellipse(CX, CY + 40, 170, 150, 0, 0, TAU); g.fill();
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(...s.duct[0]); g.lineTo(...s.duct[1]); g.stroke(); } D.label(g, 'bile duct', s.duct[0][0], s.duct[0][1] - 12, '#ddd', 9);
      if (!D.R3.solid) { g.fillStyle = '#141414'; g.beginPath(); g.arc(s.ves.x, s.ves.y, s.ves.r, 0, TAU); g.fill(); } D.label(g, 'vein (cools)', s.ves.x, s.ves.y + s.ves.r + 12, '#ccc', 9);
      if (!D.R3.solid) { g.fillStyle = '#8a8a8a'; D.smoothPoly(g, s.tum); g.fill(); } g.strokeStyle = 'rgba(255,200,120,.5)'; g.setLineDash([3, 3]); g.lineWidth = 1; { const r2 = s.tum.map(([x, y]) => [s.tc.x + (x - s.tc.x) * 1.28, s.tc.y + (y - s.tc.y) * 1.28]); D.smoothPoly(g, r2); g.stroke(); } g.setLineDash([]);
      s.n.forEach((n, i) => { if (!n) return; const a = Math.atan2(n.y - s.entry[1], n.x - s.entry[0]); g.save(); g.translate(n.x - Math.cos(a) * 14, n.y - Math.sin(a) * 14); g.rotate(a); g.fillStyle = R.step === 1 ? `rgba(255,120,40,${0.3 + 0.3 * Math.sin(R.t * 8)})` : 'rgba(255,150,60,.25)'; g.beginPath(); g.ellipse(0, 0, 38, 26, 0, 0, TAU); g.fill(); g.strokeStyle = i === s.sel && R.step === 0 ? D.C.amber : 'rgba(255,170,90,.7)'; g.lineWidth = 2; g.stroke(); g.restore();
        g.strokeStyle = '#eee'; g.lineWidth = 2; g.beginPath(); g.moveTo(...s.entry); g.lineTo(n.x, n.y); g.stroke(); D.label(g, String(i + 1), n.x + 10, n.y + 10, '#fff', 10); });
    },
    bot(R, t) {
      const s = R.s;
      if (!s.plan) { // try tip pairs along the tumour's long axis and keep the best duct-safe one
        let best = null, bc = -1; const save = s.n.slice();
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (const sp of [16, 22, 28]) { s.n = [{ x: s.tc.x - sp + i * 3, y: s.tc.y + 10 + j * 4 }, { x: s.tc.x + sp + i * 3, y: s.tc.y + 10 + j * 4 }]; if (this.ductHit(R, 1.3)) continue; const c = this.cov(R); if (c > bc) { bc = c; best = s.n.map((q) => ({ ...q })); } }
        s.n = save; s.plan = best || [{ x: s.tc.x - 20, y: s.tc.y + 10 }, { x: s.tc.x + 20, y: s.tc.y + 10 }]; s.k = 0; }
      if (s.k < 2) { const p = s.plan[s.k]; if (s.sel !== s.k) return { down: false, x: 0, y: 0, act: s.k ? 'n2' : 'n1' }; const n = s.n[s.k]; if (n && dist(n.x, n.y, p.x, p.y) < 2.5) { s.w = (s.w || 0) + 1; if (s.w > 14) { s.w = 0; s.k++; } return { down: false, x: p.x, y: p.y }; } return { down: true, x: p.x, y: p.y }; }
      return { down: false, x: 0, y: 0, act: 'burn' };
    },
  },
  // 50 --------------------------------------------------------------------------------------------
  {
    id: 'lymph-node', name: 'Lymph node biopsy', spec: 'cancer', view: 'ultra', diff: 2, time: 55, offset: false,
    goal: 'Steer a fine needle into a swollen lymph node and take a sample', sig: 'fan passes: rock the needle in and out inside the node to gather enough cells',
    steps: ['Reach the node', 'Take the sample'],
    init(R) {
      const s = R.s; s.nd = { x: CX - 20 + R.rng.range(-20, 20), y: CY + R.rng.range(-10, 30), rx: 40, ry: 26 }; s.art = { x: s.nd.x + R.rng.range(-10, 30), y: s.nd.y - 52 * R.rng.sign(), r: 16 };
      s.entry = [330, 200]; s.tip = [300, 220]; s.passes = 0; s.dir = 0; s.ext = 0; s.outs = 0;
      R.setStep(0, 'Drag the needle tip into the node. The pulsing circle is an artery: keep the whole needle clear of it.');
    },
    inNode(R, x, y) { const s = R.s; return ((x - s.nd.x) / s.nd.rx) ** 2 + ((y - s.nd.y) / s.nd.ry) ** 2 < 1; },
    hitsArt(R) { const s = R.s, n = nearest([s.entry, s.tip], s.art.x, s.art.y); return n.d < s.art.r * (1 + 0.15 * Math.max(0, Math.sin(R.t * 7))); },
    update(R, dt, I) {
      const s = R.s;
      if (I.down) { const nx = lerp(s.tip[0], I.x, 0.3), ny = lerp(s.tip[1], I.y, 0.3); const ax = s.tip[0] - s.entry[0], ay = s.tip[1] - s.entry[1], L = Math.hypot(ax, ay) || 1, mv = ((nx - s.tip[0]) * ax + (ny - s.tip[1]) * ay) / L; s.tip = [nx, ny];
        if (R.step === 1) { if (!this.inNode(R, nx, ny)) { s.outT = (s.outT || 0) + dt; if (s.outT > 0.25) { s.outs++; s.outT = -1; R.pop('Came out of the node', 'bad'); } } else s.outT = 0;
          const d = Math.sign(mv); if (Math.abs(mv) > 0.4) { if (d !== s.dir && s.ext > 10) { s.passes += 0.5; s.ext = 0; R.play('tick'); } if (d !== s.dir) s.ext = 0; s.dir = d; s.ext += Math.abs(mv); } } }
      if (this.hitsArt(R)) { R.fail('the needle went into the artery'); return; }
      if (R.step === 0 && this.inNode(R, ...s.tip)) { R.setStep(1, 'Now rock the needle in and out inside the node, short strokes along the needle, six times.'); R.play('step'); }
      if (R.step === 1 && s.passes >= 6) R.finish(weigh([[1 - s.outs / 3, 6], [1 - R.t / 55, 4]]), s.outs ? 'Sample taken, though the needle slipped out of the node.' : 'Plenty of cells in the sample.');
      R.partial = R.step * 20 + s.passes * 5; R.meter = R.step === 1 ? { label: 'Passes', v: s.passes / 6, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s, pul = 1 + 0.15 * Math.max(0, Math.sin(R.t * 7));
      if (!D.R3.solid) { g.fillStyle = '#585858'; g.fillRect(20, 150, 320, 380);
      g.fillStyle = '#2a2a2a'; g.beginPath(); g.ellipse(s.nd.x, s.nd.y, s.nd.rx, s.nd.ry, 0, 0, TAU); g.fill(); g.fillStyle = '#6a6a6a'; g.beginPath(); g.ellipse(s.nd.x + 4, s.nd.y - 2, s.nd.rx * 0.4, s.nd.ry * 0.4, 0, 0, TAU); g.fill();
      g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(s.art.x, s.art.y, s.art.r * pul, 0, TAU); g.fill(); } g.beginPath(); g.arc(s.art.x, s.art.y, s.art.r * pul, 0, TAU); g.strokeStyle = 'rgba(255,90,90,.6)'; g.lineWidth = 2; g.stroke();
      g.strokeStyle = '#f0f0f0'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(...s.entry); g.lineTo(...s.tip); g.stroke(); D.glow(g, s.tip[0], s.tip[1], 7, 'rgba(255,255,255,');
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { // aim at the node from the side away from the artery
        const tx = s.nd.x + 6, ty = s.nd.y + (s.art.y < s.nd.y ? 6 : -6); return { down: true, x: tx, y: ty }; }
      const ax = s.tip[0] - s.entry[0], ay = s.tip[1] - s.entry[1], L = Math.hypot(ax, ay), ph = Math.sin(t * 4.5) * 13; return { down: true, x: s.nd.x + 6 + (ax / L) * ph, y: s.nd.y + (s.art.y < s.nd.y ? 6 : -6) + (ay / L) * ph };
    },
  },
];

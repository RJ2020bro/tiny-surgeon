// Kidney & bladder
import { clamp, lerp, dist, smooth, weigh, TAU, grid, blobPts, inPoly, breath } from '../kit.js';

const CX = 180, CY = 330;

export const KIDNEY = [
  // 34 --------------------------------------------------------------------------------------------
  {
    id: 'kidney-stones', scene: 'abdomen', name: 'Kidney stones', spec: 'kidney', view: 'xray', diff: 2, time: 60, offset: false,
    goal: 'Break a kidney stone with shock waves from outside the body', sig: 'track a breathing target: keep the crosshair on the stone as the kidney rises and falls',
    steps: ['Break the stone'],
    init(R) {
      const s = R.s; s.per = R.rng.range(3.6, 4.6); s.base = { x: CX + R.rng.range(-30, 30), y: CY }; s.cx = CX; s.cy = CY + 120; s.cool = 0; s.bruise = 0; s.hits = 0;
      s.st = [{ dx: 0, dy: 0, hp: 6, r: 16 }]; R.actions = [{ id: 'fire', label: 'Fire' }];
      R.setStep(0, 'Drag to keep the crosshair on the stone as it moves with breathing. Tap Fire when you\'re on it. Misses bruise the kidney.');
    },
    off(R) { return (breath(R.t, R.s.per) - 0.5) * 70; },
    update(R, dt, I) {
      const s = R.s, oy = this.off(R); s.cool -= dt;
      if (I.down) { s.cx = lerp(s.cx, I.x, 0.35); s.cy = lerp(s.cy, I.y, 0.35); }
      if (I.act === 'fire' && s.cool <= 0) {
        s.cool = 0.8; R.play('bump'); R.shake = 0.25;
        const hit = s.st.find((q) => q.hp > 0 && dist(s.cx, s.cy, s.base.x + q.dx, s.base.y + oy + q.dy) < q.r + 4);
        if (hit) { hit.hp--; s.hits++; R.burst(s.base.x + hit.dx, s.base.y + oy + hit.dy, 8, '#ffffff', 40); if (hit.hp === 3 && hit.r > 12) { hit.r = 10; hit.hp = 2; s.st.push({ dx: hit.dx + 18, dy: hit.dy + 10, hp: 2, r: 10 }); hit.dx -= 10; R.pop('It cracked in two'); } else if (hit.hp <= 0) R.pop('Dust'); }
        else { s.bruise++; R.pop('Missed: bruising', 'bad'); if (s.bruise >= 6) { R.fail('too many misses bruised the kidney'); return; } }
      }
      R.partial = Math.min(70, s.hits * 9);
      if (s.st.every((q) => q.hp <= 0)) R.finish(weigh([[1 - s.bruise / 6, 6], [1 - R.t / 60, 4]]), s.bruise ? 'Stone is dust, with a little bruising.' : 'Stone broken to dust without a single miss.');
    },
    draw(R, g, D) {
      const s = R.s, oy = this.off(R);
      g.fillStyle = 'rgba(60,60,64,.35)'; g.beginPath(); g.ellipse(s.base.x + 6, s.base.y + oy, 70, 110, 0.2, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(30,30,30,.3)'; g.lineWidth = 6; g.beginPath(); g.moveTo(s.base.x - 30, s.base.y + oy + 30); g.quadraticCurveTo(s.base.x - 40, s.base.y + oy + 160, CX - 20, 560); g.stroke();
      for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(230,230,230,.35)'; g.fillRect(40 + k * 4, 140 + k * 100, 280, 14); }
      for (const q of s.st) if (q.hp > 0) { g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(s.base.x + q.dx, s.base.y + oy + q.dy, q.r * (0.6 + 0.4 * q.hp / 6), 0, TAU); g.fill(); }
      D.crosshair(g, s.cx, s.cy, 20, s.cool > 0 ? 'rgba(242,169,0,.4)' : D.C.amber);
    },
    bot(R, t) {
      const s = R.s, oy = (breath(t + 0.2, s.per) - 0.5) * 70, q = s.st.find((p) => p.hp > 0); if (!q) return null;
      const x = s.base.x + q.dx, y = s.base.y + oy + q.dy, on = dist(s.cx, s.cy, x, y) < q.r - 5;
      return { down: true, x, y, act: on && s.cool <= -0.05 ? 'fire' : null };
    },
  },
  // 35 --------------------------------------------------------------------------------------------
  {
    id: 'bladder-tumour', name: 'Bladder tumour', spec: 'kidney', view: 'scope', diff: 3, time: 70,
    goal: 'Shave a growth off the bladder wall layer by layer, taking a sample of muscle under it', sig: 'layer by layer: shave it flat, then make one deep cut in the thickest spot for the lab',
    steps: ['Shave the growth'],
    init(R) {
      const s = R.s; s.tum = blobPts(CX, CY, 70, R.seed * 11 + 3, 22, 0.2, 1.2, 0.85);
      s.G = grid(70, 250, 220, 160, 20).setMask((x, y) => inPoly(s.tum, x, y)); s.th = new Float32Array(400); s.dep = new Float32Array(400); s.touched = new Uint8Array(400); s.perf = 0;
      for (let k = 0; k < 400; k++) if (s.G.mask[k]) { const d = dist(s.G.cx(k), s.G.cy(k), CX, CY); s.th[k] = Math.max(1, Math.round(4 - d / 26)); }
      R.actions = [{ id: 'deep', label: 'Deep cut' }]; R.setStep(0, 'Sweep the loop across the growth: each sweep shaves one layer. When it\'s flat, tap Deep cut and sweep once through the thick middle for a muscle sample.');
    },
    update(R, dt, I) {
      const s = R.s, G = s.G;
      if (I.act === 'deep') { s.deepMode = true; R.say('Deep cut armed: one sweep through the thickest middle part.'); }
      if (I.pressed) s.touched.fill(0);
      if (I.released && s.deepMode) s.deepMode = false;
      if (I.down) { for (let k = 0; k < 400; k++) { if (s.touched[k] || !G.mask[k]) continue; if (dist(G.cx(k), G.cy(k), I.x, I.y) < 8) { s.touched[k] = 1;
        if (s.dep[k] < s.th[k]) s.dep[k]++;
        else if (s.deepMode) { s.dep[k]++; if (s.th[k] < 3 || s.dep[k] > s.th[k] + 1) { s.perf++; R.pop('Too deep: thin wall here', 'bad'); R.play('bump'); if (s.perf >= 6) { R.fail('the deep cut went through the bladder wall'); return; } } } } } }
      let cleared = 0, tot = 0, muscle = 0; for (let k = 0; k < 400; k++) if (G.mask[k]) { tot++; if (s.dep[k] >= s.th[k]) cleared++; if (s.dep[k] === s.th[k] + 1 && s.th[k] >= 3) muscle++; }
      const cov = cleared / tot; R.partial = cov * 70; R.meter = { label: 'Growth removed', v: cov, lo: 0.95, hi: 1 };
      if (cov >= 0.97 && muscle >= 2) R.finish(weigh([[cov, 6], [1 - s.perf / 6, 4]]), s.perf ? 'Removed, but the deep cut strayed onto thin wall.' : 'Removed fully, with a muscle sample for the lab.');
      else if (cov >= 0.97 && !s.deepMode) R.say('All shaved. Tap Deep cut, then one sweep through the middle for the muscle sample.');
    },
    draw(R, g, D) {
      const s = R.s, G = s.G;
      g.fillStyle = '#e6b4a4'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      for (let k = 0; k < 6; k++) { g.strokeStyle = 'rgba(160,40,40,.25)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(30, 200 + k * 50); g.bezierCurveTo(120, 180 + k * 60, 240, 240 + k * 40, 340, 210 + k * 50); g.stroke(); }
      D.drawGrid(g, G, (v, m, k) => { if (!m) return s.dep[k] > 0 ? [190, 90, 80, 200] : [0, 0, 0, 0]; const left = s.th[k] - s.dep[k]; if (left > 0) { const c = 200 - left * 18; return [c + 30, c, c - 30, 255]; } return s.dep[k] === s.th[k] ? [220, 120, 110, 255] : s.dep[k] === s.th[k] + 1 ? [190, 70, 70, 255] : [120, 20, 20, 255]; });
      if (R.I && R.I.down) { g.strokeStyle = '#e8eef6'; g.lineWidth = 2.5; g.beginPath(); g.arc(R.I.x, R.I.y, 13, Math.PI * 0.1, Math.PI * 0.9); g.stroke(); D.glow(g, R.I.x, R.I.y + 10, 10, 'rgba(180,210,255,'); }
    },
    bot(R, t) {
      const s = R.s, G = s.G;
      // sweep bands left to right, one stroke per sweep, only across the cells that still need it; then one centre sweep for muscle
      const rows = []; for (let y = 262; y <= 410; y += 24) rows.push(y);
      const span = (y) => { let a = 1e9, b = -1e9, my = 0, n = 0; for (let k = 0; k < 400; k++) if (G.mask[k] && Math.abs(G.cy(k) - y) < 13 && s.dep[k] < s.th[k]) { a = Math.min(a, G.cx(k)); b = Math.max(b, G.cx(k)); my += G.cy(k); n++; } return a < 1e9 ? [a - 3, b + 3, my / n] : null; };
      if (s.lift > 0) { s.lift--; return { down: false, x: s.x, y: s.y }; }
      if (!s.sw) { let y = rows.find((r) => span(r)); let sp = y !== undefined ? span(y) : null;
        if (!sp) { if (s.musc) return null; s.musc = true; s.lift = 14; s.sw = { y: CY, x0: CX - 12, x1: CX + 12 }; s.x = CX - 12; s.y = CY; return { down: false, x: CX, y: CY, act: 'deep' }; }
        s.sw = { y, x0: sp[0], x1: sp[1] }; s.x = sp[0]; s.y = sp[2] ?? y; }
      s.x += 2.6; if (s.x > s.sw.x1) { s.sw = null; s.lift = 4; }
      return { down: true, x: s.x, y: s.y };
    },
  },
  // 36 --------------------------------------------------------------------------------------------
  {
    id: 'ureter-stent', scene: 'pelvis', name: 'Ureter stent', spec: 'kidney', view: 'xray', diff: 2, time: 55,
    goal: 'Thread a soft tube from the bladder up to the kidney so urine can drain', sig: 'two curls: push until the top curls in the kidney and the bottom sits in the bladder',
    steps: ['Push up', 'Pull the wire'],
    init(R) { const s = R.s; s.kink = R.rng.range(0.4, 0.6); s.pos = 0; s.stall = 0; s.wire = 1; s.twists = 0; R.actions = [{ id: 'push', label: 'Push', hold: true }, { id: 'twist', label: 'Twist' }]; R.setStep(0, 'Hold Push. If it stalls at the bend, tap Twist. Let go when the top is in the kidney and the bottom in the bladder.'); },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.held.push) { if (Math.abs(s.pos - s.kink) < 0.02 && !s.passed) { s.stall += dt; if (s.stall > 2.5) { R.fail('pushing against the bend tore the ureter'); return; } } else s.pos = Math.min(1.2, s.pos + dt * 0.13); }
        if (I.act === 'twist') { if (Math.abs(s.pos - s.kink) < 0.03) { s.passed = true; s.pos += 0.03; R.play('tick'); } else s.twists++; }
        if (!I.held.push && s.pos > 0.6) { const top = s.pos, ok = top > 0.86 && top < 1.02; s.place = ok ? 1 - smooth(0.02, 0.08, Math.abs(top - 0.94)) : 0.2; R.setStep(1, 'Hold Pull wire to draw the wire out so the ends can curl.'); R.actions = [{ id: 'wire', label: 'Pull wire', hold: true }]; }
      } else { if (I.held.wire) s.wire = Math.max(0, s.wire - dt / 2); if (s.wire <= 0) R.finish(weigh([[s.place, 7], [1 - smooth(0.5, 2.5, s.stall), 2], [1 - s.twists / 6, 1]]), s.place > 0.6 ? 'Both curls in place: the kidney drains.' : s.pos > 1.02 ? 'Pushed too far: the bottom curl is up in the ureter.' : 'Not far enough: the top curl is short of the kidney.'); }
      R.partial = R.step * 25 + s.pos * 10;
      R.meter = R.step === 0 && Math.abs(s.pos - s.kink) < 0.02 && !s.passed ? { label: 'Stalled', v: s.stall / 2.5, lo: 0, hi: 0 } : R.step === 1 ? { label: 'Wire', v: 1 - s.wire, lo: 1, hi: 1 } : null;
    },
    path(u) { return [CX - 30 + Math.sin(u * 5) * 26, 520 - u * 330]; },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = 'rgba(60,60,64,.3)'; g.beginPath(); g.ellipse(CX - 30, 170, 64, 50, 0.3, 0, TAU); g.fill(); g.beginPath(); g.ellipse(CX, 540, 90, 50, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(50,50,54,.35)'; g.lineWidth = 12; g.beginPath(); for (let u = 0; u <= 1; u += 0.02) { const [x, y] = this.path(u); u ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      const [kx, ky] = this.path(s.kink); D.ring(g, kx, ky, 10, 'rgba(30,30,30,.4)', 2, [2, 3]);
      g.fillStyle = 'rgba(122,255,216,.25)'; g.fillRect(CX - 70, 150, 80, 28); g.fillRect(CX - 60, 530, 120, 20);
      const L = 0.82, top = s.pos, bot = top - L; g.strokeStyle = '#141416'; g.lineWidth = 3; g.beginPath();
      for (let u = Math.max(-0.1, bot); u <= Math.min(1.08, top); u += 0.01) { const [x, y] = u < 0 ? [CX - 30 + u * 200, 520 + u * -60] : this.path(u); u === Math.max(-0.1, bot) ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
      if (R.step === 1 || R.done) { const curl = 1 - s.wire; const [tx, ty] = this.path(Math.min(top, 1.08)); g.beginPath(); g.arc(tx + 8, ty, 8, Math.PI, Math.PI + curl * TAU * 0.9); g.stroke(); const [bx, by] = bot < 0 ? [CX - 30 + bot * 200, 520] : this.path(bot); g.beginPath(); g.arc(bx + 8, by + 4, 8, Math.PI, Math.PI + curl * TAU * 0.9); g.stroke(); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const stalled = Math.abs(s.pos - s.kink) < 0.02 && !s.passed; if (stalled && t - (s.lt || 0) > 0.6) { s.lt = t; return { down: false, x: 0, y: 0, held: { push: true }, act: 'twist' }; } return { down: false, x: 0, y: 0, held: s.pos < 0.915 ? { push: true } : {} }; }
      return { down: false, x: 0, y: 0, held: { wire: true } };
    },
  },
  // 37 --------------------------------------------------------------------------------------------
  {
    id: 'prostate', name: 'Prostate channel', spec: 'kidney', view: 'scope', diff: 2, time: 75,
    goal: 'Clear an enlarged prostate that is squeezing the urine channel', sig: 'keep it even: work both sides in balance, and flush when the bubbles cloud your view',
    steps: ['Open the channel'],
    init(R) {
      const s = R.s; s.L = blobPts(CX - 62, CY, 58, R.seed + 2, 18, 0.18, 0.9, 1.3); s.Rb = blobPts(CX + 62, CY, 58, R.seed + 7, 18, 0.18, 0.9, 1.3);
      s.G = grid(60, 220, 240, 220, 32).setMask((x, y) => inPoly(s.L, x, y) || inPoly(s.Rb, x, y)); s.cloud = 0; s.worst = 0; s.blind = 0;
      R.actions = [{ id: 'flush', label: 'Flush' }]; R.setStep(0, 'Drag the laser over both lobes. Keep the two sides even. Tap Flush when bubbles cloud the view.');
    },
    side(R, left) { const s = R.s, G = s.G; let a = 0, b = 0; for (let k = 0; k < G.n * G.n; k++) if (G.mask[k] && (G.cx(k) < CX) === left) { b++; if (G.v[k] >= 0.95) a++; } return b ? a / b : 0; },
    update(R, dt, I) {
      const s = R.s;
      if (I.act === 'flush') { s.cloud = 0; R.play('tick'); }
      if (I.down) { s.G.add(I.x, I.y, 22, dt * 3.6 * (1 - s.cloud * 0.6), 1, true); s.cloud = Math.min(1, s.cloud + dt * 0.14); if (s.cloud > 0.75) s.blind += dt; }
      const l = this.side(R, true), r = this.side(R, false), diff = Math.abs(l - r); if (l + r > 0.3) s.worst = Math.max(s.worst, diff);
      R.partial = Math.min(l, r) * 70; R.meter = { label: `Left ${Math.round(l * 100)}% · Right ${Math.round(r * 100)}%`, v: Math.min(l, r), lo: 0.88, hi: 1 };
      if (l >= 0.9 && r >= 0.9) R.finish(weigh([[1 - smooth(0.15, 0.45, s.worst), 5], [1 - smooth(0.5, 4, s.blind), 3], [1 - R.t / 75, 2]]), s.worst > 0.3 ? 'Open, but one side was cut much deeper than the other.' : 'Wide, even channel: urine flows freely.');
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#e8b8a8'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      g.fillStyle = '#1a0604'; g.beginPath(); g.ellipse(CX, CY, 30, 120, 0, 0, TAU); g.fill();
      D.blob(g, s.L, '#d8988c'); D.blob(g, s.Rb, '#d8988c');
      D.drawGrid(g, s.G, (v, m) => (m && v >= 0.95 ? [36, 10, 8, 255] : m && v > 0.05 ? [240, 200, 140, Math.floor(v * 200)] : [0, 0, 0, 0]));
      if (s.cloud > 0.05) { for (let k = 0; k < 30; k++) { const x = CX + Math.sin(k * 7.3 + R.t * 0.8) * 140, y = CY + Math.cos(k * 3.1 + R.t * 0.6) * 140; D.ring(g, x, y, 4 + (k % 3) * 2, `rgba(255,255,255,${s.cloud * 0.5})`, 1.5); } g.fillStyle = `rgba(240,230,225,${s.cloud * 0.55})`; g.fillRect(0, 0, 360, 640); }
      if (R.I && R.I.down) D.glow(g, R.I.x, R.I.y, 12, 'rgba(120,255,160,');
    },
    bot(R, t) {
      const s = R.s, G = s.G, n = G.n; if (s.cloud > 0.6 && t - (s.lf || 0) > 1) { s.lf = t; return { down: false, x: CX, y: CY, act: 'flush' }; }
      const want = this.side(R, true) <= this.side(R, false); let best = null, bd = 1e9; const bx = s.bx ?? CX, by = s.by ?? CY;
      for (let k = 0; k < n * n; k++) if (G.mask[k] && G.v[k] < 0.95 && (G.cx(k) < CX) === want) { const d = dist(G.cx(k), G.cy(k), bx, by); if (d < bd) { bd = d; best = k; } }
      if (best === null) return { down: false, x: CX, y: CY }; s.bx = lerp(bx, G.cx(best), 0.14); s.by = lerp(by, G.cy(best), 0.14); return { down: true, x: s.bx, y: s.by };
    },
  },
];

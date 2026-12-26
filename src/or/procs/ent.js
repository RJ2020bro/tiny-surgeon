// Ear, nose & throat
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff, grid, blobPts, inPoly, breath } from '../kit.js';

const CX = 180, CY = 326;

export const ENT = [
  // 19 --------------------------------------------------------------------------------------------
  {
    id: 'ear-tubes', name: 'Ear tubes', spec: 'ent', view: 'micro', diff: 1, time: 50, offset: 55,
    goal: 'Let trapped fluid out of a child\'s middle ear and fit a tiny vent tube', sig: 'know the map: the cut goes in one safe quarter of the eardrum',
    steps: ['Small cut', 'Drain', 'Fit the tube'],
    init(R) {
      const s = R.s; s.side = R.rng.sign(); s.fluid = 1; s.cut = null; s.tx = 290; s.ty = 480;
      s.q = { a0: s.side > 0 ? Math.PI * 0.05 : Math.PI * 0.55, a1: s.side > 0 ? Math.PI * 0.45 : Math.PI * 0.95 };
      R.setStep(0, 'Drag a short cut inside the highlighted quarter (front and low on the eardrum).');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.pressed) s.c0 = [I.x, I.y]; if (I.down && s.c0) s.c1 = [I.x, I.y];
        if (I.released && s.c0 && s.c1) { const L = dist(...s.c0, ...s.c1); if (L < 8) { s.c0 = s.c1 = null; return; }
          const mx = (s.c0[0] + s.c1[0]) / 2, my = (s.c0[1] + s.c1[1]) / 2, r = dist(mx, my, CX, CY), a = (Math.atan2(my - CY, mx - CX) + TAU) % TAU;
          if (r > 128) { R.fail('the cut slipped onto the ear canal wall'); return; }
          const inQ = a >= s.q.a0 && a <= s.q.a1 && r > 30 && r < 115;
          s.cut = { x: mx, y: my, a: Math.atan2(s.c1[1] - s.c0[1], s.c1[0] - s.c0[0]), q: inQ ? 1 - smooth(14, 40, Math.abs(L - 26)) : 0.1 };
          if (!inQ) R.pop('Risky spot for a cut', 'bad'); R.setStep(1, 'Hold the suction tip on the cut to draw the fluid out.'); R.play('tick'); }
      } else if (R.step === 1) {
        if (I.down && dist(I.x, I.y, s.cut.x, s.cut.y) < 18) s.fluid = Math.max(0, s.fluid - dt / 2.2);
        if (s.fluid <= 0) { R.setStep(2, 'Drag the little tube onto the cut, then tap Fit.'); R.actions = [{ id: 'fit', label: 'Fit' }]; }
      } else {
        if (I.down) { s.tx = lerp(s.tx, I.x, 0.3); s.ty = lerp(s.ty, I.y, 0.3); }
        if (I.act === 'fit') { const d = dist(s.tx, s.ty, s.cut.x, s.cut.y); if (d > 22) { R.pop('Not on the cut', 'bad'); return; } R.finish(weigh([[s.cut.q, 5], [1 - smooth(2, 16, d), 4], [1 - R.t / 50, 1]]), s.cut.q > 0.6 ? 'Fluid out, vent tube in the safe quarter.' : 'The tube works, but the cut was in a riskier spot.'); }
      }
      R.partial = R.step * 22;
      R.meter = R.step === 1 ? { label: 'Fluid', v: s.fluid, lo: 0, hi: 0 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#e8b49a'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      const gr = g.createRadialGradient(CX - 30, CY - 30, 10, CX, CY, 130); gr.addColorStop(0, '#dcd6d2'); gr.addColorStop(1, '#a89a98'); g.fillStyle = gr; g.beginPath(); g.arc(CX, CY, 128, 0, TAU); g.fill();
      if (s.fluid > 0) { g.fillStyle = `rgba(214,170,80,${0.4 * s.fluid})`; g.beginPath(); g.arc(CX, CY + 20, 118, 0, Math.PI); g.fill(); for (let k = 0; k < 6; k++) D.ring(g, CX - 60 + k * 24, CY + 40 + (k % 2) * 18, 6, `rgba(255,240,200,${0.4 * s.fluid})`, 1); }
      g.strokeStyle = '#efe8e0'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(CX - 4, CY - 100); g.lineTo(CX + 6, CY + 6); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(CX + 8, CY + 10); g.lineTo(CX + 30 * s.side, CY + 110); g.lineTo(CX + 70 * s.side, CY + 95); g.fill();
      if (R.step === 0) { g.fillStyle = 'rgba(242,169,0,.14)'; g.beginPath(); g.moveTo(CX, CY); g.arc(CX, CY, 115, s.q.a0, s.q.a1); g.closePath(); g.fill(); }
      if (s.c0 && s.c1 && R.step === 0) { g.strokeStyle = '#5a1a14'; g.lineWidth = 2; g.beginPath(); g.moveTo(...s.c0); g.lineTo(...s.c1); g.stroke(); }
      if (s.cut) { g.strokeStyle = '#3a1a14'; g.lineWidth = 3; g.beginPath(); g.moveTo(s.cut.x - Math.cos(s.cut.a) * 12, s.cut.y - Math.sin(s.cut.a) * 12); g.lineTo(s.cut.x + Math.cos(s.cut.a) * 12, s.cut.y + Math.sin(s.cut.a) * 12); g.stroke(); }
      if (R.step === 2 || R.done) { g.fillStyle = '#3a8aff'; g.beginPath(); g.arc(s.tx, s.ty, 8, 0, TAU); g.fill(); g.fillStyle = '#0a1a30'; g.beginPath(); g.arc(s.tx, s.ty, 3.5, 0, TAU); g.fill(); }
      if (R.I && R.step === 0) D.scalpel(g, R.I.x, R.I.y, -0.4);
      if (R.I && R.step === 1 && R.I.down) D.probeTip(g, R.I.x, R.I.y, 0.4, '#b8bcc4', 6);
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const a = (s.q.a0 + s.q.a1) / 2, x = CX + Math.cos(a) * 75, y = CY + Math.sin(a) * 75; if (t < 0.4) return { down: false, x, y }; const k = clamp((t - 0.5) / 0.6, 0, 1); if (t > 1.3) return { down: false, x, y }; return { down: true, x: x - 13 + 26 * k, y }; }
      if (R.step === 1) return { down: true, x: s.cut.x, y: s.cut.y };
      const there = dist(s.tx, s.ty, s.cut.x, s.cut.y) < 3; if (there && (s.ok = s.ok || t) && t - s.ok > 0.5) return { down: false, x: 0, y: 0, act: 'fit' }; return { down: !there, x: s.cut.x, y: s.cut.y };
    },
  },
  // 20 --------------------------------------------------------------------------------------------
  {
    id: 'sinus', name: 'Sinus clear-out', spec: 'ent', view: 'scope', diff: 2, time: 55,
    goal: 'Shave away swollen tissue blocking the sinuses', sig: 'image guidance: a live scan shows how close you are to the thin bone by the eye',
    steps: ['Clear the polyps'],
    init(R) {
      const s = R.s; s.side = R.rng.sign(); s.wall = CX + s.side * 120; s.blobs = [];
      for (let k = 0; k < 7; k++) s.blobs.push(blobPts(CX + R.rng.range(-70, 70), CY + R.rng.range(-80, 80), R.rng.range(26, 38), R.seed * 50 + k, 18, 0.25));
      s.G = grid(40, 186, 280, 280, 36).setMask((x, y) => s.blobs.some((b) => inPoly(b, x, y))); s.close = 0; s.warnT = 0;
      R.setStep(0, 'Drag the shaver over the pale tissue. The scan in the corner warns you as you get near the eye wall.');
    },
    update(R, dt, I) {
      const s = R.s, near = Math.abs(I.x - s.wall);
      if (I.down) { s.G.add(I.x, I.y, 16, dt * 3, 1, true); if (near < 34) { s.warnT += dt; s.close = Math.max(s.close, 1 - near / 34); } if (near < 10) { R.fail('the shaver went through the thin bone by the eye'); return; } }
      const cov = s.G.cover(0.95); R.partial = cov * 80; R.meter = { label: 'Cleared', v: cov, lo: 0.9, hi: 1 };
      if (cov >= 0.94) R.finish(weigh([[cov, 7], [1 - smooth(0.3, 2.5, s.warnT), 3]]), s.warnT > 1 ? 'Clear, but you spent a while very near the eye.' : 'Sinuses open and the eye wall untouched.');
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = 'rgba(120,40,30,.45)'; g.beginPath(); g.ellipse(CX, CY, 70, 110, 0, 0, TAU); g.fill();
      for (const b of s.blobs) D.blob(g, b, '#e6d2c4', 'rgba(150,120,110,.6)');
      D.drawGrid(g, s.G, (v, m) => (m && v >= 0.95 ? [130, 40, 30, 255] : m && v > 0.1 ? [200, 130, 110, Math.floor(v * 200)] : [0, 0, 0, 0]));
      const glowA = R.I && R.I.down ? clamp(1 - Math.abs(R.I.x - s.wall) / 60, 0, 1) : 0;
      g.strokeStyle = `rgba(255,220,90,${0.25 + glowA * 0.7})`; g.lineWidth = 4 + glowA * 4; g.beginPath(); g.moveTo(s.wall, 170); g.lineTo(s.wall, 480); g.stroke(); D.label(g, 'eye wall', s.wall - s.side * 30, 180, '#ffe08a', 11);
      // guidance inset
      const ix = s.side > 0 ? 40 : 250, iy = 140; g.fillStyle = 'rgba(10,10,12,.9)'; g.fillRect(ix, iy, 76, 56); g.strokeStyle = 'rgba(255,255,255,.3)'; g.strokeRect(ix, iy, 76, 56);
      g.fillStyle = '#777'; g.fillRect(ix + (s.side > 0 ? 60 : 12), iy + 6, 4, 44); if (R.I) { const px = ix + 38 + ((R.I.x - CX) / 120) * 24 * 1, py = iy + 28 + ((R.I.y - CY) / 140) * 20; D.crosshair(g, clamp(px, ix + 4, ix + 72), clamp(py, iy + 4, iy + 52), 4, glowA > 0.4 ? D.C.bad : D.C.ok); }
      if (R.I && R.I.down) { D.probeTip(g, R.I.x, R.I.y, 0.35, '#c4c8d0', 8); D.dot(g, R.I.x, R.I.y, 5, '#9aa0a8'); }
    },
    bot(R, t) {
      const s = R.s, G = s.G, n = G.n; let best = null, bd = 1e9; const bx = s.bx ?? CX, by = s.by ?? CY;
      for (let k = 0; k < n * n; k++) if (G.mask[k] && G.v[k] < 0.95 && Math.abs(G.cx(k) - s.wall) > 30) { const d = dist(G.cx(k), G.cy(k), bx, by); if (d < bd) { bd = d; best = k; } }
      if (best === null) return { down: false, x: CX, y: CY };
      const tx = G.cx(best), ty = G.cy(best); s.bx = lerp(bx, tx, 0.12); s.by = lerp(by, ty, 0.12); return { down: true, x: s.bx, y: s.by };
    },
  },
  // 21 --------------------------------------------------------------------------------------------
  {
    id: 'tonsil-bleed', name: 'Tonsil bleed', spec: 'ent', view: 'open', diff: 2, time: 60, offset: 60,
    goal: 'Seal small bleeding points after a tonsil operation before they hide your view', sig: 'seal and suction: holding the sealer and clearing the view compete for your time',
    steps: ['Seal the bleeding points'],
    init(R) { const s = R.s; s.spots = []; s.next = 0.6; s.made = 0; s.pool = 0; s.burns = 0; s.maxPool = 0; R.actions = [{ id: 'suck', label: 'Suction', hold: true }]; R.setStep(0, 'Hold the sealer on each pulsing dark spot until it fades. Hold Suction when the view starts to fill.'); },
    update(R, dt, I) {
      const s = R.s; s.next -= dt;
      if (s.next <= 0 && s.made < 7) { const a = R.rng.range(0, TAU), r = R.rng.range(0, 70); s.spots.push({ x: CX + Math.cos(a) * r * 1.3, y: 330 + Math.sin(a) * r, hp: 1, on: true }); s.made++; s.next = R.rng.range(2.2, 4); }
      const live = s.spots.filter((p) => p.on);
      s.pool = clamp(s.pool + live.length * dt * 0.035 - (I.held.suck ? dt * 0.3 : 0), 0, 1); s.maxPool = Math.max(s.maxPool, s.pool);
      if (I.down && !I.held.suck) { const p = live.find((q) => dist(I.x, I.y, q.x, q.y) < 16); if (p) { p.hp -= dt / (0.7 + s.pool * 1.2); if (p.hp <= 0) { p.on = false; R.play('tick'); R.burst(p.x, p.y, 8, '#ffcf8a', 30); } } else { s.burns += dt; } }
      R.partial = (s.spots.filter((p) => !p.on).length / 7) * 70;
      if (s.made >= 7 && !live.length) R.finish(weigh([[1 - s.maxPool, 5], [1 - smooth(0.5, 4, s.burns), 3], [1 - R.t / 60, 2]]), s.maxPool > 0.7 ? 'Sealed, but the view got very cloudy.' : 'All bleeding points sealed with a clear view.');
      R.meter = { label: 'View', v: 1 - s.pool, lo: 0.4, hi: 1 };
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#b8524a'; g.beginPath(); g.ellipse(CX, 330, 130, 150, 0, 0, TAU); g.fill();
      g.fillStyle = '#d27a6c'; g.beginPath(); g.ellipse(CX, 330, 104, 96, 0, 0, TAU); g.fill(); D.glow(g, CX - 30, 290, 60, 'rgba(255,220,200,');
      g.fillStyle = '#e8a090'; g.beginPath(); g.ellipse(CX, 190, 30, 44, 0, 0, TAU); g.fill();
      for (const p of s.spots) { if (p.on) D.bleedSpot(g, p.x, p.y, R.t + p.x, 6 + 3 * p.hp); else D.dot(g, p.x, p.y, 5, 'rgba(240,220,190,.7)'); }
      if (s.pool > 0.02) { g.fillStyle = `rgba(110,20,25,${s.pool * 0.75})`; g.fillRect(26, 116, 308, 420); }
      if (R.I && R.I.down && !R.I.held.suck) { D.probeTip(g, R.I.x, R.I.y, 0.4, '#cfd3da', 5); D.glow(g, R.I.x, R.I.y, 10, 'rgba(160,200,255,'); }
    },
    bot(R, t) {
      const s = R.s, p = s.spots.find((q) => q.on);
      if (s.pool > 0.45 || (s.suckOn && s.pool > 0.1)) { s.suckOn = true; return { down: false, x: CX, y: CY, held: { suck: true } }; } s.suckOn = false;
      if (!p) return { down: false, x: CX, y: CY }; return { down: true, x: p.x, y: p.y };
    },
  },
  // 22 --------------------------------------------------------------------------------------------
  {
    id: 'vocal-cords', name: 'Vocal cord nodules', spec: 'ent', view: 'scope', diff: 2, time: 50, offset: false,
    goal: 'Snip small bumps off the vocal cords', sig: 'timing: the cords open and shut as the patient breathes, so only snip when open',
    steps: ['Snip the bumps'],
    init(R) { const s = R.s; s.per = R.rng.range(2.2, 2.8); s.nods = [0, 1, 2].map((k) => ({ side: k % 2 ? 1 : -1, u: 0.3 + k * 0.2 + R.rng.range(-0.04, 0.04), on: true })); s.nicks = 0; R.setStep(0, 'Tap a bump to snip it, but only while the cords are wide open. Snipping when they close nicks the other cord.'); },
    open(R) { return breath(R.t, R.s.per); },
    pos(R, n) { const o = this.open(R), a = 0.08 + o * 0.34, L = 210 * n.u; return [CX + n.side * Math.sin(a) * L, 200 + Math.cos(a) * L]; },
    update(R, dt, I) {
      const s = R.s;
      if (I.tap) { const n = s.nods.find((q) => q.on && dist(I.tap.x, I.tap.y, ...this.pos(R, q)) < 22); if (n) { if (this.open(R) > 0.6) { n.on = false; R.play('tick'); R.burst(...this.pos(R, n), 6, '#fff0e0', 25); } else { s.nicks++; R.pop('Nicked the other cord', 'bad'); R.play('bump'); if (s.nicks >= 3) { R.fail('too much damage to the cords'); return; } } } }
      R.partial = s.nods.filter((n) => !n.on).length * 22;
      if (s.nods.every((n) => !n.on)) R.finish(weigh([[1 - s.nicks / 3, 6], [1 - R.t / 50, 4]]), s.nicks ? 'Bumps gone, with a small nick to heal.' : 'Smooth cords: the voice will come back clear.');
    },
    draw(R, g, D) {
      const s = R.s, o = this.open(R), a = 0.08 + o * 0.34;
      g.fillStyle = '#1a0806'; g.beginPath(); g.moveTo(CX, 200); g.lineTo(CX - Math.sin(a) * 210, 200 + Math.cos(a) * 210); g.lineTo(CX + Math.sin(a) * 210, 200 + Math.cos(a) * 210); g.closePath(); g.fill();
      for (const sd of [-1, 1]) { g.fillStyle = '#f0e6dc'; g.beginPath(); g.moveTo(CX, 196); g.lineTo(CX + sd * Math.sin(a) * 214, 200 + Math.cos(a) * 214); g.lineTo(CX + sd * (Math.sin(a) * 214 + 24), 200 + Math.cos(a) * 214 - 6); g.lineTo(CX + sd * 20, 192); g.closePath(); g.fill(); }
      for (const n of s.nods) if (n.on) { const [x, y] = this.pos(R, n); D.dot(g, x - n.side * 2, y, 7, '#f8f2e8'); D.ring(g, x - n.side * 2, y, 8, 'rgba(160,120,100,.6)', 1); }
      D.label(g, o > 0.6 ? 'OPEN' : 'closing', 300, 150, o > 0.6 ? D.C.ok : D.C.txt, 12);
    },
    bot(R, t) {
      const s = R.s, n = s.nods.find((q) => q.on); if (!n) return null; const fut = breath(t + 0.2, s.per);
      const [x, y] = this.pos({ ...R, t: t + 0.2 }, n); s.ph = (s.ph || 0) + 1; const go = fut > 0.8; if (go && !s.gt) s.gt = s.ph; if (!go) s.gt = 0;
      return { down: go && s.ph - s.gt < 5, x, y };
    },
  },
  // 23 --------------------------------------------------------------------------------------------
  {
    id: 'peanut', name: 'Inhaled peanut', spec: 'ent', view: 'scope', diff: 3, time: 60,
    goal: 'Get a peanut out of a child\'s airway without pushing it deeper', sig: 'slip past it, open a balloon behind it, then steer it out round the bends',
    steps: ['Slip past', 'Open the balloon', 'Draw it out'],
    init(R) { const s = R.s; s.strikes = 0; s.size = 0; s.p = 0; s.slips = 0; s.spin = R.rng.range(1.3, 1.8); R.actions = [{ id: 'push', label: 'Push past' }]; R.setStep(0, 'The peanut wobbles. Tap Push past when its gap lines up with the dashed line.'); },
    gap(R) { return (R.t * R.s.spin) % TAU; },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0 && I.act === 'push') { const d = Math.abs(angDiff(this.gap(R), -Math.PI / 2)); if (d < 0.35) { R.setStep(1, 'Hold Inflate. Let go when the balloon is just wider than the peanut.'); R.actions = [{ id: 'inf', label: 'Inflate', hold: true }]; R.play('step'); } else { s.strikes++; R.pop('Pushed it deeper', 'bad'); R.play('bump'); if (s.strikes >= 3) { R.fail('the peanut is wedged too deep now'); return; } } }
      else if (R.step === 1) { if (I.held.inf) { s.size += dt * 0.4; if (s.size > 1) { R.fail('the balloon stretched the airway too far'); return; } } else if (s.size > 0.2) { s.fit = 1 - smooth(0.05, 0.22, Math.abs(s.size - 0.62)); R.setStep(2, 'Drag down slowly to draw it out. Keep your finger on the airway\'s centre as it bends.'); R.actions = []; } }
      else if (R.step === 2) {
        const cx = CX + Math.sin(s.p * 9) * 70;
        if (I.down) { const off = Math.abs(I.x - cx); if (I.dy > 0) s.p = Math.min(1, s.p + I.dy / 900); if (off > 34 && I.dy > 0) { s.slipT = (s.slipT || 0) + dt; if (s.slipT > 0.5) { s.slips++; s.slipT = 0; s.p = Math.max(0, s.p - 0.12); R.pop('It slipped back', 'bad'); R.play('bump'); } } else s.slipT = 0; }
        if (s.p >= 1) R.finish(weigh([[1 - s.strikes / 3, 2], [s.fit, 3], [1 - s.slips / 4, 4], [1 - R.t / 60, 1]]), 'Peanut out. The child can breathe freely.');
      }
      R.partial = R.step * 18 + s.p * 20;
      R.meter = R.step === 1 ? { label: 'Balloon', v: s.size, lo: 0.52, hi: 0.72 } : R.step === 2 ? { label: 'Out', v: s.p, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s, cx = R.step === 2 ? CX + Math.sin(s.p * 9) * 70 : CX, z = R.step === 2 ? (s.p * 9) % 1 : 0;
      for (let k = 6; k >= 0; k--) { const r = 160 - k * 22 + z * 22; g.strokeStyle = `rgba(255,220,210,${0.12 + 0.08 * (6 - k) / 6})`; g.lineWidth = 6; g.beginPath(); g.arc(lerp(CX, cx, k / 6), CY, Math.max(8, r), 0, TAU); g.stroke(); }
      g.fillStyle = '#1a0806'; g.beginPath(); g.arc(cx, CY, 40, 0, TAU); g.fill();
      if (!R.done) { const gp = this.gap(R); g.fillStyle = '#c89a5a'; g.beginPath(); g.arc(cx, CY, 36, gp + 0.35, gp - 0.35 + TAU); g.lineTo(cx, CY); g.fill(); g.fillStyle = 'rgba(255,240,210,.3)'; g.beginPath(); g.arc(cx - 10, CY - 10, 12, 0, TAU); g.fill(); }
      if (R.step === 0) { g.setLineDash([4, 4]); g.strokeStyle = D.C.amber; g.lineWidth = 2; g.beginPath(); g.moveTo(CX, CY); g.lineTo(CX, CY - 60); g.stroke(); g.setLineDash([]); }
      if (R.step === 1) D.ring(g, cx, CY, 36 * (0.6 + s.size * 0.7), '#8ab8ff', 3);
      if (R.step === 2) { D.ring(g, cx, CY, 30, 'rgba(255,255,255,.25)', 1.5, [3, 4]); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const fut = ((t + 0.2) * s.spin) % TAU; return { down: false, x: 0, y: 0, act: Math.abs(angDiff(fut, -Math.PI / 2)) < 0.1 ? 'push' : null }; }
      if (R.step === 1) return { down: false, x: 0, y: 0, held: s.size < 0.56 ? { inf: true } : {} };
      s.by = (s.by ?? 200) + 2; if (s.by > 500) s.by = 200; const cx = CX + Math.sin(Math.min(1, s.p + 0.004) * 9) * 70; return { down: s.by > 202, x: cx, y: s.by };
    },
  },
];

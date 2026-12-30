// Women's health
import { clamp, lerp, dist, smooth, weigh, TAU, pointAt, bezierPts } from '../kit.js';

const CX = 180, CY = 330;

export const WOMEN = [
  // 46 --------------------------------------------------------------------------------------------
  {
    id: 'fallopian', scene: 'pelvis', name: 'Fallopian tube', spec: 'women', view: 'xray', diff: 2, time: 55,
    goal: 'Ease a soft wire past a blockage in a fallopian tube', sig: 'wiggle, don\'t force: rock the wire side to side to work it through the blockage',
    steps: ['Reach the blockage', 'Work it through', 'Check the flow'],
    init(R) {
      const s = R.s; s.pts = bezierPts([60, 470], [140, R.rng.range(360, 420)], [220, R.rng.range(200, 260)], [310, 190], 40);
      s.u = 0.05; s.block = R.rng.range(0.45, 0.58); s.res = 1; s.p = 0; s.peak = 0; s.side = 0; s.cool = 0; s.flow = 0;
      R.actions = [{ id: 'L', label: '◀ Rock' }, { id: 'push', label: 'Push' }, { id: 'R', label: 'Rock ▶' }];
      R.setStep(0, 'Tap Push to feed the wire up the tube.');
    },
    update(R, dt, I) {
      const s = R.s; s.cool -= dt; s.p = Math.max(0, s.p - dt * 0.25);
      const atBlock = s.u >= s.block - 0.01 && s.res > 0.3;
      if (I.act === 'push' && s.cool <= 0) { s.cool = 0.12; R.play('tick');
        if (atBlock) { s.p += 0.12 + s.res * 0.1; s.peak = Math.max(s.peak, s.p); if (s.p > 1) { R.fail('forcing the wire pushed through the tube wall'); return; } if (R.step === 0) R.setStep(1, 'It\'s stuck. Rock left and right, one after the other, to loosen it. Push gently. Keep the pressure low.'); }
        else s.u = Math.min(1, s.u + 0.02); }
      if ((I.act === 'L' || I.act === 'R') && atBlock) { const d = I.act === 'L' ? -1 : 1; if (d !== s.side) { s.res = Math.max(0, s.res - 0.09); s.side = d; R.play('tick'); } else R.pop('Rock the other way', 'small'); }
      if (s.u >= 1) { if (R.step < 2) R.setStep(2, 'Through! Dye flows into the belly: the tube is open.'); s.flow += dt; if (s.flow > 1.4) R.finish(weigh([[1 - smooth(0.4, 0.95, s.peak), 7], [1 - R.t / 55, 3]]), s.peak > 0.8 ? 'Open, but you came close to pushing through the wall.' : 'Tube open with gentle pressure.'); }
      R.partial = Math.max(0, s.u - 0.05) * 50;
      R.meter = R.step === 1 ? { label: 'Pressure', v: s.p, lo: 0, hi: 0.6 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = 'rgba(50,50,54,.4)'; g.beginPath(); g.moveTo(20, 420); g.quadraticCurveTo(60, 560, 120, 540); g.lineTo(80, 440); g.fill();
      const reach = s.res > 0.3 ? s.block : 1; g.lineCap = 'round'; g.strokeStyle = 'rgba(50,50,54,.55)'; g.lineWidth = 12; D.poly(g, s.pts.filter((_, i) => i / 40 <= reach), false); g.stroke();
      g.strokeStyle = 'rgba(50,50,54,.18)'; D.poly(g, s.pts.filter((_, i) => i / 40 >= reach - 0.03), false); g.stroke();
      const [bx, by] = pointAt(s.pts, s.block); if (s.res > 0.3) { g.fillStyle = `rgba(160,158,150,${0.5 + s.res * 0.4})`; g.beginPath(); g.ellipse(bx, by, 10, 7, 0.5, 0, TAU); g.fill(); }
      const wp = []; for (let k = 0; k <= 30; k++) wp.push(pointAt(s.pts, Math.min(s.u, s.res > 0.3 ? s.block : 1) * k / 30)); g.strokeStyle = '#111'; g.lineWidth = 1.8; D.poly(g, wp.map((p) => [p[0] + (k(p) * s.side * 3), p[1]]), false); g.stroke();
      function k(p) { return dist(p[0], p[1], bx, by) < 30 ? 1 : 0; }
      if (s.flow > 0) for (let i = 0; i < 12; i++) { const a = i * 0.52, r = s.flow * 40 * (0.5 + (i % 3) * 0.3); D.dot(g, 310 + Math.cos(a) * r, 190 + Math.sin(a) * r, 4, 'rgba(40,40,44,.5)'); }
    },
    bot(R, t) {
      const s = R.s, atBlock = s.u >= s.block - 0.01 && s.res > 0.3; s.c = (s.c || 0) + 1;
      if (!atBlock) return { down: false, x: 0, y: 0, act: s.c % 9 === 0 ? 'push' : null };
      if (s.res > 0.32) return { down: false, x: 0, y: 0, act: s.c % 9 === 0 ? (s.side === 1 ? 'L' : 'R') : null };
      return { down: false, x: 0, y: 0, act: s.c % 12 === 0 && s.p < 0.4 ? 'push' : null };
    },
  },
  // 47 --------------------------------------------------------------------------------------------
  {
    id: 'fibroid', name: 'Fibroid focused ultrasound', spec: 'women', view: 'mri', diff: 3, time: 80, offset: false,
    goal: 'Shrink a fibroid in the womb with focused ultrasound guided by MRI, without any cut', sig: 'cooldown planning: neighbouring spots need time to cool, and the bowel drifts into the beam',
    steps: ['Treat every spot'],
    init(R) {
      const s = R.s; s.spots = []; for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) s.spots.push({ x: CX - 66 + i * 44 + (j % 2) * 10, y: CY - 44 + j * 44, done: false, cool: 0 });
      s.heat = null; s.burns = 0; R.setStep(0, 'Tap a spot to treat it. Spots next to one you just did need a few seconds to cool. Never fire through the bowel loop.');
    },
    bowel(R) { return { x: CX + Math.sin(R.t * 0.35) * 150, y: CY - 70, rx: 46, ry: 26 }; },
    covered(R, sp) { const b = this.bowel(R); return ((sp.x - b.x) / (b.rx + 14)) ** 2 + ((sp.y - b.y) / (b.ry + 30)) ** 2 < 1 || (Math.abs(sp.x - b.x) < b.rx && sp.y > b.y); },
    update(R, dt, I) {
      const s = R.s; for (const sp of s.spots) sp.cool = Math.max(0, sp.cool - dt);
      if (s.heat) { s.heat.t += dt; if (s.heat.t >= 2.2) { s.heat.sp.done = true; s.heat.sp.cool = 5; s.heat = null; R.play('tick'); } }
      if (I.tap && !s.heat) { const sp = s.spots.find((q) => !q.done && dist(I.tap.x, I.tap.y, q.x, q.y) < 20); if (sp) {
        if (this.covered(R, sp)) { R.fail('fired through the bowel'); return; }
        const hot = s.spots.some((q) => q !== sp && q.cool > 0 && dist(q.x, q.y, sp.x, sp.y) < 64); if (hot) { s.burns++; R.pop('Too soon next to a warm spot: skin burn', 'bad'); R.play('bump'); }
        s.heat = { sp, t: 0 }; } }
      const d = s.spots.filter((q) => q.done).length; R.partial = (d / 12) * 70; R.meter = { label: 'Treated', v: d / 12, lo: 1, hi: 1 };
      if (d === 12) R.finish(weigh([[1 - s.burns / 4, 6], [1 - R.t / 80, 4]]), s.burns ? 'Treated, with small skin burns from rushing.' : 'Whole fibroid treated, skin and bowel safe.');
    },
    draw(R, g, D) {
      const s = R.s, b = this.bowel(R);
      if (!D.R3.solid) { g.fillStyle = '#6a6a6a'; g.beginPath(); g.ellipse(CX, CY + 20, 150, 130, 0, 0, TAU); g.fill();
      g.fillStyle = '#3a3a3a'; g.beginPath(); g.ellipse(CX, CY, 104, 84, 0, 0, TAU); g.fill(); }
      for (const sp of s.spots) { if (sp.done) D.dot(g, sp.x, sp.y, 15, `rgba(255,140,60,${0.35 + 0.4 * sp.cool / 5})`); else D.ring(g, sp.x, sp.y, 14, this.covered(R, sp) ? D.C.bad : '#cfd2d6', 1.6, sp.cool > 0 ? null : [3, 3]); if (sp.cool > 0) D.ring(g, sp.x, sp.y, 30, `rgba(255,170,80,${0.4 * sp.cool / 5})`, 1); }
      if (s.heat) { const sp = s.heat.sp; g.strokeStyle = 'rgba(255,200,120,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(sp.x - 40, 540); g.lineTo(sp.x, sp.y); g.lineTo(sp.x + 40, 540); g.stroke(); D.glow(g, sp.x, sp.y, 10 + s.heat.t * 8, 'rgba(255,150,60,'); }
      if (!D.R3.solid) { g.fillStyle = 'rgba(150,150,150,.85)'; g.beginPath(); g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, TAU); g.fill(); } D.label(g, 'bowel', b.x, b.y, '#222', 10);
    },
    bot(R, t) {
      const s = R.s; if (s.heat) return { down: false, x: 0, y: 0 };
      const fut = { ...R, t: t + 0.6 }; const sp = s.spots.find((q) => !q.done && !this.covered(R, q) && !this.covered(fut, q) && !s.spots.some((o) => o !== q && o.cool > 0 && dist(o.x, o.y, q.x, q.y) < 64)); if (!sp) return { down: false, x: 0, y: 0 };
      s.ph = (s.ph || 0) + 1; return { down: s.ph % 20 < 5, x: sp.x, y: sp.y };
    },
  },
];

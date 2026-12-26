// Eye
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff } from '../kit.js';

const CX = 180, CY = 330;
function eyeBase(g, D, t, irisCol = '#4a6a8a', pupil = 70) {
  g.fillStyle = '#f4ece6'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
  for (let k = 0; k < 7; k++) { g.strokeStyle = 'rgba(200,70,70,.25)'; g.lineWidth = 1.2; g.beginPath(); const a = k * 0.9 + 0.3; g.moveTo(CX + Math.cos(a) * 165, CY + Math.sin(a) * 165); g.quadraticCurveTo(CX + Math.cos(a + 0.2) * 140, CY + Math.sin(a + 0.2) * 140, CX + Math.cos(a + 0.1) * 118, CY + Math.sin(a + 0.1) * 118); g.stroke(); }
  const gr = g.createRadialGradient(CX, CY, pupil, CX, CY, 112); gr.addColorStop(0, irisCol); gr.addColorStop(1, '#1d2a36'); g.fillStyle = gr; g.beginPath(); g.arc(CX, CY, 112, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; for (let k = 0; k < 48; k++) { const a = (k / 48) * TAU; g.beginPath(); g.moveTo(CX + Math.cos(a) * (pupil + 4), CY + Math.sin(a) * (pupil + 4)); g.lineTo(CX + Math.cos(a) * 108, CY + Math.sin(a) * 108); g.stroke(); }
  g.fillStyle = '#0c0d10'; g.beginPath(); g.arc(CX, CY, pupil, 0, TAU); g.fill();
}

export const EYE = [
  // 15 --------------------------------------------------------------------------------------------
  {
    id: 'cataract', name: 'Cataract surgery', spec: 'eye', view: 'micro', diff: 3, time: 90,
    goal: 'Swap a cloudy lens for a clear new one', sig: 'four stages: tear a round opening, crack the lens, clear the pieces, centre the new lens',
    steps: ['Round opening', 'Crack the lens', 'Clear the pieces', 'New lens'],
    init(R) {
      const s = R.s; s.ang = 0; s.lastA = null; s.tear = 0; s.inBand = 0; s.g1 = 0; s.g2 = 0; s.pieces = []; s.capsule = 0; s.lx = 300; s.ly = 470;
      R.setStep(0, 'Drag a full circle inside the dashed band to open the lens bag. Stay in the band: outside it the tear runs.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.down) { const r = dist(I.x, I.y, CX, CY), a = Math.atan2(I.y - CY, I.x - CX);
          if (r > 74) { s.tear += dt; if (s.tear > 0.6) { R.fail('the tear ran out to the edge'); return; } }
          if (s.lastA !== null && r > 36 && r < 74) { const d = angDiff(a, s.lastA); if (Math.abs(d) < 0.3) { s.ang += d; if (r >= 44 && r <= 62) s.inBand += Math.abs(d); } }
          s.lastA = a; } else s.lastA = null;
        if (Math.abs(s.ang) >= TAU) { s.round = clamp(s.inBand / Math.abs(s.ang), 0, 1); R.setStep(1, 'Drag across the lens to cut a groove side to side, then another top to bottom. Tap Crack when both are deep.'); R.actions = [{ id: 'crack', label: 'Crack' }]; }
      } else if (R.step === 1) {
        if (I.down && dist(I.x, I.y, CX, CY) < 56) { if (Math.abs(I.y - CY) < 12) s.g1 = Math.min(1, s.g1 + Math.abs(I.dx) / 260); if (Math.abs(I.x - CX) < 12) s.g2 = Math.min(1, s.g2 + Math.abs(I.dy) / 260); }
        if (I.act === 'crack') { if (s.g1 > 0.85 && s.g2 > 0.85) { s.crack = 1; for (let k = 0; k < 4; k++) s.pieces.push({ a: k * (TAU / 4) + TAU / 8, r: 22, hp: 1 }); R.setStep(2, 'Hold the tip on each piece to break it up and draw it out. Don\'t hold on the empty bag.'); R.actions = []; R.play('step'); } else { R.pop('Grooves too shallow', 'bad'); R.play('bump'); s.early = (s.early || 0) + 1; } }
      } else if (R.step === 2) {
        for (const p of s.pieces) { p.a += dt * 0.25; }
        if (I.down && dist(I.x, I.y, CX, CY) < 64) { const p = s.pieces.find((q) => q.hp > 0 && dist(I.x, I.y, CX + Math.cos(q.a) * q.r, CY + Math.sin(q.a) * q.r) < 20); if (p) { p.hp -= dt / 0.8; if (p.hp <= 0) { R.play('tick'); R.burst(CX + Math.cos(p.a) * p.r, CY + Math.sin(p.a) * p.r, 6, '#f2efe0', 25); } } else { s.capsule += dt; if (s.capsule > 2.5) { R.fail('the tip broke the back of the lens bag'); return; } } }
        if (s.pieces.every((p) => p.hp <= 0)) { R.setStep(3, 'Drag the folded new lens to the centre, then tap Unfold.'); R.actions = [{ id: 'unfold', label: 'Unfold' }]; }
      } else {
        if (I.down) { s.lx = lerp(s.lx, I.x, 0.3); s.ly = lerp(s.ly, I.y, 0.3); }
        if (I.act === 'unfold') { const c = 1 - smooth(3, 22, dist(s.lx, s.ly, CX, CY)); R.finish(weigh([[s.round, 3], [1 - (s.early || 0) * 0.3, 1], [1 - s.capsule / 2.5, 2], [c, 3], [1 - R.t / 90, 1]]), c > 0.7 ? 'Clear new lens, nicely centred.' : 'The new lens sits off centre.'); }
      }
      R.partial = R.step * 18;
      R.meter = R.step === 0 ? { label: 'Opening', v: Math.abs(s.ang) / TAU, lo: 1, hi: 1 } : R.step === 1 ? { label: 'Grooves', v: Math.min(s.g1, s.g2), lo: 0.85, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s; eyeBase(g, D, R.t, '#5a7a64', 74);
      if (R.step < 3) {
        if (R.step < 2) { const gr = g.createRadialGradient(CX - 12, CY - 14, 6, CX, CY, 70); gr.addColorStop(0, '#f6f0dc'); gr.addColorStop(1, '#c9bd94'); g.fillStyle = gr; g.beginPath(); g.arc(CX, CY, 70, 0, TAU); g.fill(); }
        if (R.step === 0) { D.ring(g, CX, CY, 44, 'rgba(255,255,255,.4)', 1.2, [4, 4]); D.ring(g, CX, CY, 62, 'rgba(255,255,255,.4)', 1.2, [4, 4]); g.strokeStyle = '#6aa8ff'; g.lineWidth = 2.5; g.beginPath(); g.arc(CX, CY, 53, -Math.PI / 2, -Math.PI / 2 + s.ang, s.ang < 0); g.stroke(); }
        if (R.step === 1) { g.strokeStyle = `rgba(120,100,60,${0.3 + s.g1 * 0.6})`; g.lineWidth = 3 + s.g1 * 5; g.beginPath(); g.moveTo(CX - 54, CY); g.lineTo(CX + 54, CY); g.stroke(); g.strokeStyle = `rgba(120,100,60,${0.3 + s.g2 * 0.6})`; g.lineWidth = 3 + s.g2 * 5; g.beginPath(); g.moveTo(CX, CY - 54); g.lineTo(CX, CY + 54); g.stroke(); }
        if (R.step === 2) for (const p of s.pieces) if (p.hp > 0) { const x = CX + Math.cos(p.a) * p.r, y = CY + Math.sin(p.a) * p.r; g.fillStyle = '#e8dfc0'; g.beginPath(); g.moveTo(CX + Math.cos(p.a) * 4, CY + Math.sin(p.a) * 4); g.arc(CX, CY, 20 + 28 * p.hp, p.a - 0.7, p.a + 0.7); g.closePath(); g.fill(); void x; void y; }
      } else { g.save(); g.translate(s.lx, s.ly); g.fillStyle = 'rgba(220,240,255,.55)'; g.beginPath(); g.ellipse(0, 0, 30, 14, 0.3, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.stroke(); g.restore(); D.ring(g, CX, CY, 6, D.C.amber, 1.5); }
      if (R.I && R.I.down && R.step < 3) { D.probeTip(g, R.I.x, R.I.y, 0.5, '#d8dce2', 3); D.glow(g, R.I.x, R.I.y, 8, 'rgba(255,255,255,'); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { s.ba = (s.ba ?? -Math.PI / 2) + 0.05; return { down: true, x: CX + Math.cos(s.ba) * 53, y: CY + Math.sin(s.ba) * 53 }; }
      if (R.step === 1) { if (s.g1 > 0.95 && s.g2 > 0.95) return { down: false, x: 0, y: 0, act: 'crack' }; const ph = (t * 1.4) % 2, k = ph < 1 ? ph : 2 - ph; return s.g1 < 0.95 ? { down: true, x: CX - 46 + 92 * k, y: CY } : { down: true, x: CX, y: CY - 46 + 92 * k }; }
      if (R.step === 2) { const p = s.pieces.find((q) => q.hp > 0); if (!p) return null; const a = p.a + 0.25 * 0.2; return { down: true, x: CX + Math.cos(a) * 26, y: CY + Math.sin(a) * 26 }; }
      const there = dist(s.lx, s.ly, CX, CY) < 3; if (there && (s.ok = s.ok || t) && t - s.ok > 0.5) return { down: false, x: 0, y: 0, act: 'unfold' }; return { down: !there, x: CX, y: CY };
    },
  },
  // 16 --------------------------------------------------------------------------------------------
  {
    id: 'retina-laser', name: 'Retina laser', spec: 'eye', view: 'micro', diff: 2, time: 50, offset: 60,
    goal: 'Seal a small retina tear with a ring of laser spots', sig: 'one stroke: the laser fires spots as you draw a ring round the tear',
    steps: ['Ring of spots'],
    init(R) {
      const s = R.s; s.ta = R.rng.range(0, TAU); s.tr = R.rng.range(96, 120); s.spots = []; s.cool = 0; s.mac = { x: CX - 10, y: CY + 10 };
      R.actions = [{ id: 'done', label: 'Done' }]; R.setStep(0, 'Draw a ring of spots around the tear. Keep a gap off the tear itself, and stay well clear of the dark centre.');
    },
    off(R) { return [Math.sin(R.t * 0.7) * 8 + Math.sin(R.t * 2.3) * 3, Math.cos(R.t * 0.6) * 6]; },
    tear(R) { const s = R.s, [ox, oy] = this.off(R); return [CX + Math.cos(s.ta) * s.tr + ox, CY + Math.sin(s.ta) * s.tr + oy]; },
    score(R) {
      const s = R.s; let bins = new Array(24).fill(0), bad = 0;
      for (const p of s.spots) { const d = Math.hypot(p.dx, p.dy); if (d < 18) bad++; else if (d <= 40) bins[Math.floor(((Math.atan2(p.dy, p.dx) + TAU) % TAU) / TAU * 24)] = 1; }
      return { cov: bins.reduce((a, b) => a + b, 0) / 24, bad };
    },
    update(R, dt, I) {
      const s = R.s; s.cool -= dt;
      const [tx, ty] = this.tear(R), [ox, oy] = this.off(R);
      if (I.down && s.cool <= 0) { s.cool = 0.12; const p = { dx: I.x - tx, dy: I.y - ty }; s.spots.push(p); R.play('tick');
        if (dist(I.x, I.y, s.mac.x + ox, s.mac.y + oy) < 30) { R.fail('a laser spot hit the centre of vision'); return; } }
      const { cov, bad } = this.score(R);
      R.partial = cov * 60; R.meter = { label: 'Ring sealed', v: cov, lo: 0.95, hi: 1 };
      if (cov >= 1 || I.act === 'done') R.finish(weigh([[cov, 7], [1 - bad / 6, 2], [1 - smooth(40, 90, s.spots.length), 1]]), bad ? 'Some spots landed on the tear itself.' : cov > 0.95 ? 'The tear is walled off all round.' : 'There are gaps in the ring.');
    },
    draw(R, g, D) {
      const s = R.s, [ox, oy] = this.off(R), [tx, ty] = this.tear(R);
      const gr = g.createRadialGradient(CX + ox, CY + oy, 20, CX + ox, CY + oy, 200); gr.addColorStop(0, '#e8803c'); gr.addColorStop(1, '#8a2a14'); g.fillStyle = gr; g.fillRect(0, 0, 360, 640);
      for (let k = 0; k < 6; k++) { g.strokeStyle = 'rgba(150,20,10,.6)'; g.lineWidth = 3 - k * 0.3; g.beginPath(); g.moveTo(CX - 120 + ox, CY - 20 + oy); g.bezierCurveTo(CX - 40 + ox, CY - 60 + k * 30 + oy, CX + 60 + ox, CY - 100 + k * 40 + oy, CX + 170 + ox, CY - 140 + k * 55 + oy); g.stroke(); }
      g.fillStyle = '#f2c890'; g.beginPath(); g.arc(CX - 120 + ox, CY - 20 + oy, 22, 0, TAU); g.fill();
      g.fillStyle = 'rgba(60,10,6,.55)'; g.beginPath(); g.arc(s.mac.x + ox, s.mac.y + oy, 22, 0, TAU); g.fill();
      g.fillStyle = '#b04020'; g.beginPath(); g.ellipse(tx, ty, 13, 8, s.ta, 0, Math.PI * 1.5); g.fill(); g.strokeStyle = '#ffd0a0'; g.lineWidth = 1.5; g.stroke();
      D.ring(g, tx, ty, 18, 'rgba(255,255,255,.25)', 1, [3, 3]); D.ring(g, tx, ty, 40, 'rgba(255,255,255,.25)', 1, [3, 3]);
      for (const p of s.spots) { D.dot(g, tx + p.dx, ty + p.dy, 4, 'rgba(255,245,220,.85)'); }
      if (R.I && R.I.down) D.glow(g, R.I.x, R.I.y, 10, 'rgba(120,255,140,'); else if (R.I) D.dot(g, R.I.x, R.I.y, 2, '#7aff9a');
    },
    bot(R, t) {
      const s = R.s, [tx, ty] = this.tear({ ...R, t: t + 0.18 }); s.ba = (s.ba ?? 0) + 0.022; if (s.ba > TAU + 0.5) return { down: false, x: 0, y: 0, act: 'done' };
      return { down: true, x: tx + Math.cos(s.ba) * 29, y: ty + Math.sin(s.ba) * 29 };
    },
  },
  // 17 --------------------------------------------------------------------------------------------
  {
    id: 'glaucoma', name: 'Glaucoma drain', spec: 'eye', view: 'micro', diff: 2, time: 60, offset: false,
    goal: 'Fit a tiny drain so fluid can leave the eye, then keep its pressure safe', sig: 'pressure keeping: balance the drain against blinks and fluid surges',
    steps: ['Fit the drain', 'Balance the pressure'],
    init(R) { const s = R.s; s.depth = 0; s.p = 32; s.flow = 0.2; s.inBand = 0; s.held = 0; R.actions = [{ id: 'ins', label: 'Insert', hold: true }]; R.setStep(0, 'Hold Insert to slide the drain in. Let go when its tip sits in the green angle zone.'); },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.held.ins) { s.depth = Math.min(1.1, s.depth + dt * 0.35); if (s.depth > 1.05) { R.fail('the drain touched the lens'); return; } }
        else if (s.depth > 0.25) { s.place = 1 - smooth(0.05, 0.2, Math.abs(s.depth - 0.62)); R.setStep(1, 'Keep the eye pressure in the green for 12 seconds. Open the drain for more flow, close it for less.'); R.actions = [{ id: 'close', label: 'Close' }, { id: 'open', label: 'Open' }]; }
      } else {
        if (I.act === 'open') s.flow = Math.min(1, s.flow + 0.08); if (I.act === 'close') s.flow = Math.max(0, s.flow - 0.08);
        const make = 2.2 + Math.sin(R.t * 0.9) * 1.4 + (Math.sin(R.t * 2.7) > 0.96 ? 6 : 0);
        s.p += (make - s.flow * s.p * 0.18 * (0.5 + s.place)) * dt * 1.6; s.p = clamp(s.p, 2, 50);
        s.held += dt; if (s.p >= 10 && s.p <= 21) s.inBand += dt;
        if (s.p < 4) { R.fail('the eye went soft: too much drainage'); return; }
        if (s.held >= 12) R.finish(weigh([[s.place, 4], [s.inBand / 12, 6]]), s.inBand > 10 ? 'Pressure steady in the safe range.' : 'Pressure swung out of range.');
      }
      R.partial = R.step * 20 + s.inBand * 3;
      R.meter = R.step === 1 ? { label: `${s.p.toFixed(0)} mmHg`, v: s.p / 40, lo: 10 / 40, hi: 21 / 40 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#f4ece6'; g.beginPath(); g.arc(180, 640, 330, Math.PI, TAU); g.fill();
      const gr = g.createRadialGradient(180, 640, 120, 180, 640, 240); gr.addColorStop(0, '#5a7a8a'); gr.addColorStop(1, '#22323e'); g.fillStyle = gr; g.beginPath(); g.arc(180, 640, 240, Math.PI, TAU); g.fill();
      g.fillStyle = 'rgba(190,225,255,.25)'; g.beginPath(); g.arc(180, 640, 300, Math.PI * 1.1, Math.PI * 1.9); g.fill();
      g.fillStyle = 'rgba(122,255,216,.35)'; g.beginPath(); g.arc(70, 400, 22, 0, TAU); g.fill();
      const x0 = 20, y0 = 300, x1 = 140, y1 = 470, k = s.depth; g.strokeStyle = '#eef2f6'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(lerp(x0, x1, k), lerp(y0, y1, k)); g.stroke();
      if (R.step === 1) { const n = Math.floor(s.flow * 6); for (let i = 0; i < n; i++) { const tt = (R.t * 0.8 + i / 6) % 1; D.dot(g, lerp(lerp(x0, x1, s.depth), x0, tt), lerp(lerp(y0, y1, s.depth), y0, tt), 2.5, 'rgba(160,210,255,.8)'); } const bulge = clamp((s.p - 15) / 25, -0.3, 1); D.ring(g, 180, 640, 330 + bulge * 10, s.p > 21 ? D.C.bad : s.p < 10 ? '#7ab0ff' : D.C.ok, 2); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) return { down: false, x: 0, y: 0, held: s.depth < 0.56 ? { ins: true } : {} };
      s.bc = (s.bc || 0) + 1; if (s.bc % 6) return null; return { down: false, x: 0, y: 0, act: s.p > 17 ? 'open' : s.p < 13 ? 'close' : null };
    },
  },
  // 18 --------------------------------------------------------------------------------------------
  {
    id: 'cornea', name: 'Cornea transplant', spec: 'eye', view: 'micro', diff: 2, time: 60, offset: false,
    goal: 'Stitch a clear donor cornea in place without warping it', sig: 'stitch order: always go opposite the last stitch, or the new cornea pulls crooked',
    steps: ['Stitch it in'],
    init(R) { const s = R.s; s.pos = Array.from({ length: 8 }, (_, k) => ({ a: (k / 8) * TAU - Math.PI / 2, done: false })); s.order = []; s.miss = 0; R.setStep(0, 'Tap a dot on the rim to stitch it. Each next stitch goes straight across from the last one, then fill the gaps.'); },
    pull(R) { const s = R.s; let x = 0, y = 0; for (const k of s.order) { x += Math.cos(s.pos[k].a); y += Math.sin(s.pos[k].a); } return [x, y]; },
    update(R, dt, I) {
      const s = R.s, [px, py] = this.pull(R), sx = px * 3, sy = py * 3;
      if (I.tap) { const k = s.pos.findIndex((p) => !p.done && dist(I.tap.x, I.tap.y, CX + sx + Math.cos(p.a) * 92, CY + sy + Math.sin(p.a) * 92) < 26);
        if (k >= 0) { s.pos[k].done = true; s.order.push(k); R.play('tick'); const [qx, qy] = this.pull(R); s.worst = Math.max(s.worst || 0, Math.hypot(qx, qy) * (s.order.length < 8 ? 1 : 0)); } else s.miss++; }
      R.partial = s.order.length * 8;
      if (s.order.length === 8) { const w = s.worst || 0; R.finish(weigh([[1 - smooth(1.05, 2.2, w), 8], [1 - s.miss / 8, 2]]), w < 1.2 ? 'Even tension all round: the new cornea is clear and round.' : 'Stitch order pulled the cornea crooked.'); }
    },
    draw(R, g, D) {
      const s = R.s, [px, py] = this.pull(R), sx = px * 3, sy = py * 3;
      eyeBase(g, D, R.t, '#6a5a44', 40);
      g.fillStyle = 'rgba(230,245,255,.35)'; g.beginPath(); g.ellipse(CX + sx, CY + sy, 92 + Math.abs(px) * 4, 92 + Math.abs(py) * 4, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.stroke();
      for (let i = 0; i < s.order.length; i++) { const p = s.pos[s.order[i]]; const x = CX + sx + Math.cos(p.a) * 92, y = CY + sy + Math.sin(p.a) * 92; g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - Math.cos(p.a) * 10, y - Math.sin(p.a) * 10); g.lineTo(x + Math.cos(p.a) * 10, y + Math.sin(p.a) * 10); g.stroke(); }
      for (const p of s.pos) if (!p.done) D.ring(g, CX + sx + Math.cos(p.a) * 92, CY + sy + Math.sin(p.a) * 92, 6, D.C.amber, 2);
      if (s.order.length) { const p = s.pos[s.order[s.order.length - 1]]; D.label(g, 'last', CX + sx + Math.cos(p.a) * 118, CY + sy + Math.sin(p.a) * 118, D.C.ink, 10); }
      if (R.I) D.needle(g, R.I.x, R.I.y, -0.5);
    },
    bot(R, t) {
      const s = R.s, plan = [0, 4, 2, 6, 1, 5, 3, 7], k = plan.find((i) => !s.pos[i].done); if (k === undefined) return null;
      const [px, py] = this.pull(R), p = s.pos[k]; s.ph = (s.ph || 0) + 1; return { down: s.ph % 30 < 6, x: CX + px * 3 + Math.cos(p.a) * 92, y: CY + py * 3 + Math.sin(p.a) * 92 };
    },
  },
];

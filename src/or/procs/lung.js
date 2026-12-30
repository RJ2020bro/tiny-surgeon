// Lungs
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff, grid, blobPts, inPoly, breath } from '../kit.js';

const CX = 180, CY = 330;

export const LUNG = [
  // 24 --------------------------------------------------------------------------------------------
  {
    id: 'lung-biopsy', name: 'Lung biopsy', spec: 'lung', view: 'ct', diff: 2, time: 60, offset: false,
    goal: 'Guide a needle between the ribs into a small spot in the lung', sig: 'breath-hold: only push the needle while the patient holds their breath',
    steps: ['Aim between the ribs', 'Advance on breath-hold'],
    init(R) {
      const s = R.s; s.side = R.rng.sign(); s.nod = { x: CX + s.side * R.rng.range(40, 70), y: R.rng.range(290, 380) }; s.ribs = [];
      for (let k = 0; k < 6; k++) s.ribs.push({ y: 205 + k * 50 + R.rng.range(-4, 4) });
      s.entry = null; s.ang = 0; s.depth = 0; s.bad = 0; s.cyc = 0;
      R.setStep(0, 'Press on the chest wall and drag toward the spot. The line must pass between two ribs.');
    },
    phase(R) { const c = R.t % 6.5; return c < 2.2 ? 'in' : c < 4.6 ? 'hold' : 'out'; },
    nodY(R) { const s = R.s, c = R.t % 6.5, b = c < 2.2 ? c / 2.2 : c < 4.6 ? 1 : 1 - (c - 4.6) / 1.9; return s.nod.y + b * 16; },
    wallX(R) { return CX + R.s.side * 140; },
    update(R, dt, I) {
      const s = R.s, wx = this.wallX(R);
      if (R.step === 0) {
        if (I.pressed && Math.abs(I.x - wx) < 40) s.entry = [wx, clamp(I.y, 190, 470)];
        if (I.down && s.entry) s.ang = Math.atan2(I.y - s.entry[1], I.x - s.entry[0]);
        if (I.released && s.entry) { const y = s.entry[1]; const hit = s.ribs.some((r) => Math.abs(r.y - y) < 12); if (hit) { R.pop('That path hits a rib', 'bad'); R.play('bump'); s.entry = null; return; }
          R.setStep(1, 'Hold Advance only while the screen says HOLD (the spot sits lowest then). Let go when the tip is in the spot.'); R.actions = [{ id: 'adv', label: 'Advance', hold: true }]; }
      } else {
        if (I.held.adv) { s.depth += dt * 42; if (this.phase(R) !== 'hold') { s.bad += dt; if (s.bad > 1.2) { R.fail('the lung partly collapsed from moving while breathing'); return; } } }
        else if (s.depth > 20 && s.wasHeld) { const tx = s.entry[0] + Math.cos(s.ang) * s.depth, ty = s.entry[1] + Math.sin(s.ang) * s.depth, d = dist(tx, ty, s.nod.x, this.nodY(R));
          if (d < 30 || s.depth > 220) R.finish(weigh([[1 - smooth(4, 24, d), 7], [1 - s.bad / 1.2, 3]]), d < 12 ? 'Sample taken from the centre of the spot.' : d < 24 ? 'Sample taken from the edge of the spot.' : 'The needle missed the spot.'); }
        s.wasHeld = !!I.held.adv;
        if (s.depth > 240) R.fail('the needle went past the target');
      }
      R.partial = R.step * 20;
    },
    draw(R, g, D) {
      const s = R.s, ph = this.phase(R);
      if (!D.R3.solid) { g.fillStyle = '#5a5b5f'; g.beginPath(); g.ellipse(CX, CY, 152, 150, 0, 0, TAU); g.fill();
      for (const sd of [-1, 1]) { g.fillStyle = '#1b1c1e'; g.beginPath(); g.ellipse(CX + sd * 64, CY + 6, 62, 120, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#8a8b8f'; g.beginPath(); g.ellipse(CX - 8, CY + 30, 34, 40, 0, 0, TAU); g.fill();
      for (const r of s.ribs) for (const sd of [-1, 1]) { g.fillStyle = '#e6e6e6'; g.beginPath(); g.ellipse(CX + sd * 138, r.y, 12, 8, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#bfc0c4'; g.beginPath(); g.arc(s.nod.x, this.nodY(R), 13, 0, TAU); g.fill(); }
      if (s.entry) { const L = R.step === 0 ? 240 : s.depth; g.strokeStyle = R.step === 0 ? 'rgba(242,169,0,.6)' : '#fff'; g.lineWidth = R.step === 0 ? 1.5 : 2.5; if (R.step === 0) g.setLineDash([5, 4]); g.beginPath(); g.moveTo(...s.entry); g.lineTo(s.entry[0] + Math.cos(s.ang) * L, s.entry[1] + Math.sin(s.ang) * L); g.stroke(); g.setLineDash([]); }
      if (R.step === 1) D.label(g, ph === 'hold' ? 'HOLD' : ph === 'in' ? 'breathing in' : 'breathing out', CX, 150, ph === 'hold' ? D.C.ok : D.C.bad, 16);
    },
    bot(R, t) {
      const s = R.s, wx = this.wallX(R);
      if (R.step === 0) { const gap = (s.ribs[2].y + s.ribs[3].y) / 2, y = clamp(gap, s.nod.y - 10, s.nod.y + 10) === gap ? gap : (s.ribs.map((r, i) => i < 5 ? (r.y + s.ribs[i + 1].y) / 2 : null).filter(Boolean).reduce((a, b) => (Math.abs(b - s.nod.y) < Math.abs(a - s.nod.y) ? b : a)));
        if (t < 0.4) return { down: false, x: wx, y }; if (t < 1.4) return { down: true, x: lerp(wx, s.nod.x, (t - 0.4)), y: lerp(y, s.nod.y + 16, (t - 0.4)) }; return { down: false, x: s.nod.x, y: s.nod.y }; }
      const fut = { ...R, t: t + 0.2 }, hold = this.phase(fut) === 'hold' && this.phase(R) === 'hold';
      const tx = s.entry[0] + Math.cos(s.ang) * (s.depth + 8), ty = s.entry[1] + Math.sin(s.ang) * (s.depth + 8), d = dist(tx, ty, s.nod.x, this.nodY(R));
      return { down: false, x: 0, y: 0, held: hold && d > 6 ? { adv: true } : {} };
    },
  },
  // 25 --------------------------------------------------------------------------------------------
  {
    id: 'mucus-plugs', name: 'Mucus plugs', spec: 'lung', view: 'scope', diff: 2, time: 55,
    goal: 'Suction thick plugs out of the airways so the lungs can fill', sig: 'coughs: let go when a cough is coming, or the scope scrapes the airway',
    steps: ['Clear the airways'],
    init(R) {
      const s = R.s; s.holes = [[CX - 70, CY - 20], [CX + 66, CY - 30], [CX, CY + 70], [CX - 20, CY - 100]]; s.plugs = [0, 1, 2, 3].map((k) => ({ h: k, hp: 1 }));
      s.nextCough = R.rng.range(4, 6); s.warn = 0; s.scrape = 0; s.cough = 0;
      R.setStep(0, 'Hold the suction tip on a yellow plug to draw it out. When COUGH flashes, lift your finger.');
    },
    update(R, dt, I) {
      const s = R.s; s.nextCough -= dt; s.cough = Math.max(0, s.cough - dt);
      if (s.nextCough < 0.9 && s.nextCough > 0) s.warn = 1; else s.warn = 0;
      if (s.nextCough <= 0) { s.cough = 0.6; R.shake = 0.8; s.nextCough = R.rng.range(4, 6.5); for (const p of s.plugs) if (p.hp > 0 && R.rng() < 0.6) p.h = (p.h + 1 + Math.floor(R.rng() * 3)) % 4; R.play('bump'); if (I.down) { s.scrape++; R.pop('Scraped the airway', 'bad'); } }
      if (I.down && s.cough <= 0) { const p = s.plugs.find((q) => q.hp > 0 && dist(I.x, I.y, ...s.holes[q.h]) < 26); if (p) { p.hp -= dt / 1.4; if (p.hp <= 0) { R.play('tick'); R.burst(...s.holes[p.h], 8, '#f0e08a', 30); } } }
      const left = s.plugs.filter((p) => p.hp > 0).length; R.partial = (4 - left) * 18;
      if (!left) R.finish(weigh([[1 - s.scrape / 3, 6], [1 - R.t / 55, 4]]), s.scrape ? 'Airways clear, with some scraping to heal.' : 'Airways clear: oxygen levels climbing.');
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#e8b0a0'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      for (const [x, y] of s.holes) { const gr = g.createRadialGradient(x, y, 4, x, y, 34); gr.addColorStop(0, '#1a0604'); gr.addColorStop(1, 'rgba(120,40,30,.2)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 34, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,230,220,.35)'; g.lineWidth = 3; g.stroke(); }
      for (const p of s.plugs) if (p.hp > 0) { const [x, y] = s.holes[p.h]; D.blob(g, blobPts(x, y, 12 + 12 * p.hp, p.h * 3 + 1, 14, 0.25), '#e8d47a', 'rgba(150,130,60,.6)'); }
      if (s.warn) D.label(g, 'COUGH!', CX, 150, D.C.bad, 22);
      if (R.I && R.I.down) { D.probeTip(g, R.I.x, R.I.y, 0.3, '#c4c8d0', 7); D.ring(g, R.I.x, R.I.y, 4, '#202020', 2); }
    },
    bot(R, t) {
      const s = R.s; if (s.nextCough < 1.15 || s.cough > 0) return { down: false, x: CX, y: CY };
      const p = s.plugs.find((q) => q.hp > 0); if (!p) return null; const [x, y] = s.holes[p.h]; return { down: true, x, y };
    },
  },
  // 26 --------------------------------------------------------------------------------------------
  {
    id: 'airway-laser', name: 'Airway tumour laser', spec: 'lung', view: 'scope', diff: 3, time: 70,
    goal: 'Burn back a tumour blocking the windpipe, without starting a fire', sig: 'oxygen balance: the laser is only safe with the oxygen turned down, but the patient needs it',
    steps: ['Open the airway'],
    init(R) {
      const s = R.s; s.o2 = 1; s.sat = 0.97; s.tum = blobPts(CX + R.rng.range(-20, 20), CY + R.rng.range(-10, 20), 80, R.seed * 3 + 9, 26, 0.22);
      s.G = grid(60, 210, 240, 240, 32).setMask((x, y) => inPoly(s.tum, x, y) && dist(x, y, CX, CY) < 140); s.lowT = 0;
      R.actions = [{ id: 'o2', label: 'Oxygen' }, { id: 'fire', label: 'Laser', hold: true }];
      R.setStep(0, 'Turn the oxygen down before firing (a laser in high oxygen can light a fire). Turn it back up if the blood oxygen drops. Drag to aim.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (I.act === 'o2') { s.o2 = s.o2 > 0.5 ? 0.3 : 1; R.play('tick'); }
      const cov = s.G.cover(0.95), open = cov;
      s.sat = clamp(s.sat + ((s.o2 > 0.5 ? 0.985 : 0.87 + open * 0.08) - s.sat) * dt * 0.28, 0.7, 1);
      if (I.held.fire && I.down) {
        if (s.o2 > 0.5) { R.fail('the laser lit a fire in high oxygen'); return; }
        s.G.add(I.x, I.y, 24, dt * 2.6, 1, true); if (R.rng() < dt * 10) R.burst(I.x, I.y, 2, '#ffd27a', 40);
      }
      if (s.sat < 0.88) { s.lowT += dt; if (s.sat < 0.8) { R.fail('blood oxygen fell too low'); return; } }
      R.partial = cov * 75; R.meter = { label: `Blood O₂ ${Math.round(s.sat * 100)}%`, v: (s.sat - 0.7) / 0.3, lo: (0.9 - 0.7) / 0.3, hi: 1 };
      if (cov >= 0.9) R.finish(weigh([[cov / 0.9, 6], [1 - smooth(0.5, 6, s.lowT), 4]]), s.lowT > 2 ? 'Airway open, but oxygen dipped for a while.' : 'Airway open and oxygen kept safe.');
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#e0a898'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      for (let k = 0; k < 5; k++) { g.strokeStyle = 'rgba(255,240,230,.25)'; g.lineWidth = 5; g.beginPath(); g.arc(CX, CY, 150 - k * 14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      g.fillStyle = '#1a0604'; g.beginPath(); g.arc(CX, CY, 96, 0, TAU); g.fill();
      D.blob(g, s.tum, '#c8a0a8', 'rgba(110,70,80,.6)');
      D.drawGrid(g, s.G, (v, m) => (m && v >= 0.95 ? [26, 6, 4, 255] : m && v > 0.05 ? [120, 80, 60, Math.floor(v * 220)] : [0, 0, 0, 0]));
      if (R.I) { const on = R.I.held.fire && R.I.down; D.crosshair(g, R.I.x, R.I.y, 10, s.o2 > 0.5 ? D.C.bad : D.C.ok); if (on) D.glow(g, R.I.x, R.I.y, 16, 'rgba(120,255,160,'); }
      D.label(g, s.o2 > 0.5 ? 'OXYGEN HIGH: no laser' : 'Oxygen low: laser safe', CX, 150, s.o2 > 0.5 ? D.C.bad : D.C.ok, 13);
    },
    bot(R, t) {
      const s = R.s, G = s.G, n = G.n;
      const can = t - (s.lastTog ?? -9) > 1;
      if (s.o2 > 0.5 && s.sat > 0.955 && can) { s.lastTog = t; return { down: false, x: CX, y: CY, act: 'o2' }; }
      if (s.o2 < 0.5 && s.sat < 0.905 && can) { s.lastTog = t; return { down: false, x: CX, y: CY, act: 'o2' }; }
      if (s.o2 > 0.5 || t - (s.lastTog ?? -9) < 0.5) return { down: false, x: CX, y: CY };
      let best = null, bd = 1e9; const bx = s.bx ?? CX, by = s.by ?? CY; for (let k = 0; k < n * n; k++) if (G.mask[k] && G.v[k] < 0.95) { const d = dist(G.cx(k), G.cy(k), bx, by); if (d < bd) { bd = d; best = k; } }
      if (best === null) return null; s.bx = lerp(bx, G.cx(best), 0.1); s.by = lerp(by, G.cy(best), 0.1);
      return { down: true, x: s.bx, y: s.by, held: { fire: true } };
    },
  },
];

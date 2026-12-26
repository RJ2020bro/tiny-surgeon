// Bones & joints
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff, blobPts, nearest } from '../kit.js';

const CX = 180, CY = 330;

export const BONE = [
  // 38 --------------------------------------------------------------------------------------------
  {
    id: 'fracture', scene: 'leg', name: 'Fracture fixation', spec: 'bone', view: 'xray', diff: 2, time: 70,
    goal: 'Set a broken bone straight and fix it with a screw', sig: 'drill by feel: stop the moment the bit breaks through the far side',
    steps: ['Set the bone', 'Drill', 'Pick the screw'],
    init(R) {
      const s = R.s; s.fx = CX + R.rng.range(25, 45) * R.rng.sign(); s.fy = 420 + R.rng.range(10, 30); s.fa = R.rng.range(0.25, 0.45) * R.rng.sign(); s.mode = 'move'; s.depth = 0; s.through = 0; s.w = R.rng.range(36, 48);
      R.actions = [{ id: 'move', label: 'Move' }, { id: 'turn', label: 'Turn' }, { id: 'set', label: 'Set' }]; R.setStep(0, 'Line the lower piece up with the dashed outline: Move to slide it, Turn to rotate it. Then tap Set.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.act === 'move') s.mode = 'move'; if (I.act === 'turn') s.mode = 'turn';
        if (I.down) { if (s.mode === 'move') { s.fx += I.dx * 0.8; s.fy += I.dy * 0.8; } else s.fa = clamp(s.fa + I.dx * 0.006, -1, 1); }
        if (I.act === 'set') { const e = dist(s.fx, s.fy, CX, 400) + Math.abs(s.fa) * 80; s.align = 1 - smooth(3, 24, e); R.setStep(1, 'Hold Drill. Feel the near side, the soft middle, then the far side. Let go right as it breaks through.'); R.actions = [{ id: 'drill', label: 'Drill', hold: true }]; }
      } else if (R.step === 1) {
        if (I.held.drill) { const d = s.depth, hard = d < 8 || (d > s.w - 8 && d < s.w); s.depth += dt * (hard ? 6 : 18); if (d < s.w && s.depth >= s.w) { s.bt = R.t; R.play('tick'); R.shake = 0.3; } if (s.depth > s.w) s.through = s.depth - s.w; if (s.through > 14) { R.fail('the drill plunged into the soft tissue beyond'); return; } }
        else if (s.depth > s.w * 0.9) { s.dq = s.depth >= s.w ? 1 - smooth(1.5, 9, s.through) : 0.2; s.meas = Math.round(s.w / 2) * 2; R.setStep(2, `The depth gauge reads ${s.meas} mm. Pick the screw that matches.`); { const d = R.rng.pick([[-4, 0, 2], [-2, 0, 4], [-4, -2, 0], [0, 2, 4]]); s.opts = d.map((k) => s.meas + k); } R.actions = s.opts.map((v) => ({ id: 's' + v, label: v + ' mm' })); }
      } else if (I.act && I.act[0] === 's') { const v = +I.act.slice(1), q = 1 - smooth(0.5, 4, Math.abs(v - s.meas)); R.finish(weigh([[s.align, 4], [s.dq, 4], [q, 2]]), q < 0.5 ? 'Wrong length: it sticks out or doesn\'t grip.' : s.align > 0.7 ? 'Bone set straight and held firm.' : 'Fixed, but the bone heals a little crooked.'); }
      R.partial = R.step * 20;
      R.meter = R.step === 1 ? { label: 'Depth', v: clamp(s.depth / (s.w + 16), 0, 1), lo: 0, hi: 0 } : null;
    },
    draw(R, g, D) {
      const s = R.s, bone = (x, y, a, top) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(245,245,240,.85)'; g.fillRect(-s.w / 2, top ? -230 : 0, s.w, 230); g.fillStyle = 'rgba(120,120,120,.5)'; g.fillRect(-s.w / 2 + 8, top ? -230 : 0, s.w - 16, 230); g.restore(); };
      bone(CX, 400, 0, true);
      if (R.step === 0) { g.setLineDash([5, 4]); g.strokeStyle = 'rgba(20,20,20,.5)'; g.lineWidth = 1.5; g.strokeRect(CX - s.w / 2, 400, s.w, 140); g.setLineDash([]); }
      bone(s.fx, s.fy, s.fa, false);
      if (R.step >= 1) { g.fillStyle = '#1a1a1c'; g.fillRect(CX - s.w / 2 - 30, 392, 30, 6); g.fillRect(CX - s.w / 2, 393, Math.min(s.depth, s.w + 16), 4); g.fillStyle = '#c8ccd2'; g.fillRect(CX - s.w / 2 - 90, 386, 60, 18); }
      if (R.step === 2 || R.done) { g.strokeStyle = '#2a2a2e'; g.lineWidth = 6; g.beginPath(); g.moveTo(CX - s.w / 2 - 4, 395); g.lineTo(CX - s.w / 2 + (R.done ? s.w : s.depth), 395); g.stroke(); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const e = dist(s.fx, s.fy, CX, 400); if (e > 2) { if (s.mode !== 'move') return { down: false, x: 0, y: 0, act: 'move' }; s.px = s.px ?? 180; s.py = s.py ?? 450; s.px += clamp((CX - s.fx) * 0.15, -3, 3); s.py += clamp((400 - s.fy) * 0.15, -3, 3); return { down: true, x: s.px, y: s.py }; }
        if (Math.abs(s.fa) > 0.02) { if (s.mode !== 'turn') return { down: false, x: 0, y: 0, act: 'turn' }; s.px += clamp(-s.fa * 20, -2, 2); return { down: true, x: s.px, y: s.py }; }
        return { down: false, x: 0, y: 0, act: 'set' }; }
      if (R.step === 1) return { down: false, x: 0, y: 0, held: s.depth < s.w - 0.5 ? { drill: true } : {} };
      const best = s.opts.reduce((a, b) => (Math.abs(b - s.meas) < Math.abs(a - s.meas) ? b : a)); return { down: false, x: 0, y: 0, act: 's' + best };
    },
  },
  // 39 --------------------------------------------------------------------------------------------
  {
    id: 'cartilage', name: 'Knee cartilage plugs', spec: 'bone', view: 'scope', diff: 2, time: 60, offset: 60,
    goal: 'Move healthy cartilage plugs into worn holes in the knee', sig: 'press it flush: a side view shows when the plug sits level with the surface',
    steps: ['Plug 1', 'Plug 2', 'Plug 3'],
    init(R) { const s = R.s; s.holes = [0, 1, 2].map((k) => ({ x: CX - 60 + k * 60, y: CY + R.rng.range(-20, 20), h: null })); s.cur = null; s.press = 0; R.actions = [{ id: 'press', label: 'Press', hold: true }]; R.setStep(0, 'Tap the healthy area at the top to take a plug, drag it over a hole, then hold Press until it\'s level in the side view.'); },
    update(R, dt, I) {
      const s = R.s, done = s.holes.filter((h) => h.h !== null).length;
      if (!s.cur && I.tap && I.tap.y < 230) { s.cur = { x: I.tap.x, y: I.tap.y, h: 1 }; R.play('tick'); }
      if (s.cur) { if (I.down && s.cur.h > 0.95) { s.cur.x = lerp(s.cur.x, I.x, 0.35); s.cur.y = lerp(s.cur.y, I.y, 0.35); }
        const hole = s.holes.find((h) => h.h === null && dist(h.x, h.y, s.cur.x, s.cur.y) < 16);
        if (hole && I.held.press) { s.cur.x = hole.x; s.cur.y = hole.y; s.cur.h -= dt * 0.4; if (s.cur.h < -0.5) { R.fail('pressed the plug too deep and cracked the bone'); return; } }
        if (hole && !I.held.press && s.cur.h < 0.5) { hole.h = s.cur.h; s.cur = null; R.play('step'); const n = done + 1; if (n < 3) R.setStep(n, 'Next plug: take one from the top again.'); } }
      R.partial = done * 25;
      if (done === 3) { const q = s.holes.reduce((a, h) => a + (1 - smooth(0.06, 0.35, Math.abs(h.h))), 0) / 3; R.finish(weigh([[q, 8], [1 - R.t / 60, 2]]), q > 0.75 ? 'Smooth, level surface: the knee glides.' : 'Some plugs stand proud or sit low.'); }
      R.meter = s.cur ? { label: 'Height', v: clamp(0.5 + s.cur.h * 0.5, 0, 1), lo: 0.46, hi: 0.54 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#d8a898'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      g.fillStyle = '#f4efe2'; g.beginPath(); g.ellipse(CX, CY + 30, 150, 110, 0, 0, TAU); g.fill(); D.glow(g, CX - 40, CY - 20, 80, 'rgba(255,255,255,');
      g.fillStyle = 'rgba(230,240,220,.9)'; g.beginPath(); g.ellipse(CX, 200, 90, 30, 0, 0, TAU); g.fill(); D.label(g, 'healthy area', CX, 200, '#556', 10);
      for (const h of s.holes) { if (h.h === null) { g.fillStyle = '#7a5a4a'; g.beginPath(); g.arc(h.x, h.y, 14, 0, TAU); g.fill(); } else { g.fillStyle = Math.abs(h.h) < 0.08 ? '#f0ece0' : h.h > 0 ? '#fff8e8' : '#c8bca8'; g.beginPath(); g.arc(h.x, h.y, 13, 0, TAU); g.fill(); g.strokeStyle = 'rgba(0,0,0,.15)'; g.stroke(); } }
      if (s.cur) { g.fillStyle = '#f8f4ea'; g.beginPath(); g.arc(s.cur.x, s.cur.y, 13, 0, TAU); g.fill(); g.strokeStyle = '#a09888'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = 'rgba(10,10,12,.88)'; g.fillRect(250, 130, 90, 60); g.fillStyle = '#c8bca8'; g.fillRect(256, 168, 78, 16); g.fillStyle = '#f8f4ea'; g.fillRect(286, 168 - s.cur.h * 14, 18, 16); g.strokeStyle = D.C.ok; g.beginPath(); g.moveTo(256, 168); g.lineTo(334, 168); g.stroke(); D.label(g, 'side view', 295, 140, D.C.txt, 9); }
    },
    bot(R, t) {
      const s = R.s, hole = s.holes.find((h) => h.h === null); if (!hole) return null;
      if (!s.cur) { s.ph = (s.ph || 0) + 1; return { down: s.ph % 30 < 6, x: CX, y: 200 }; }
      if (dist(s.cur.x, s.cur.y, hole.x, hole.y) > 4 && s.cur.h > 0.95) return { down: true, x: hole.x, y: hole.y };
      return { down: false, x: 0, y: 0, held: s.cur.h > 0.08 ? { press: true } : {} };
    },
  },
  // 40 --------------------------------------------------------------------------------------------
  {
    id: 'washout', name: 'Joint wash-out', spec: 'bone', view: 'scope', diff: 2, time: 60,
    goal: 'Suck loose bits of cartilage out of a knee joint', sig: 'flow trade-off: rinsing keeps the view clear but sweeps the bits around',
    steps: ['Collect the fragments'],
    init(R) { const s = R.s; s.flow = true; s.cloud = 0; s.fr = []; for (let k = 0; k < 7; k++) s.fr.push({ x: CX + R.rng.range(-110, 110), y: CY + R.rng.range(-110, 110), vx: 0, vy: 0, hp: 1, ph: R.rng.range(0, TAU) }); s.scrape = 0;
      R.actions = [{ id: 'flow', label: 'Rinse' }]; R.setStep(0, 'Hold the suction tip on each white fragment. Rinse on keeps the view clear but makes them drift; rinse off stills them but clouds the view.'); },
    update(R, dt, I) {
      const s = R.s;
      if (I.act === 'flow') { s.flow = !s.flow; R.play('tick'); }
      s.cloud = clamp(s.cloud + (s.flow ? -dt * 0.5 : dt * 0.2), 0, 1);
      for (const f of s.fr) if (f.hp > 0) { const sp = s.flow ? 34 : 4; f.vx += (Math.cos(R.t * 0.7 + f.ph) * sp - f.vx) * dt; f.vy += (Math.sin(R.t * 0.9 + f.ph * 1.3) * sp - f.vy) * dt; f.x = clamp(f.x + f.vx * dt, CX - 130, CX + 130); f.y = clamp(f.y + f.vy * dt, CY - 130, CY + 130); }
      if (I.down) { const f = s.cloud < 0.7 && s.fr.find((q) => q.hp > 0 && dist(I.x, I.y, q.x, q.y) < 18); if (f) { f.hp -= dt / 0.8; f.x = lerp(f.x, I.x, 0.2); f.y = lerp(f.y, I.y, 0.2); if (f.hp <= 0) { R.play('tick'); R.burst(f.x, f.y, 6, '#ffffff', 25); } } else s.scrape += dt; }
      const left = s.fr.filter((f) => f.hp > 0).length; R.partial = (7 - left) * 10;
      if (!left) R.finish(weigh([[1 - smooth(1, 8, s.scrape), 5], [1 - R.t / 60, 5]]), s.scrape > 4 ? 'Joint clear, but the tip rubbed the cartilage a lot.' : 'Joint clear and smooth.');
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#c89888'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      g.fillStyle = '#f2ede0'; g.beginPath(); g.ellipse(CX, CY + 80, 160, 70, 0, 0, TAU); g.fill(); g.fillStyle = '#ece6d6'; g.beginPath(); g.ellipse(CX, CY - 90, 150, 60, 0, 0, TAU); g.fill();
      for (const f of s.fr) if (f.hp > 0) D.blob(g, blobPts(f.x, f.y, 7 + 4 * f.hp, Math.floor(f.ph * 10), 10, 0.35), '#ffffff', 'rgba(150,140,120,.5)');
      if (s.flow) for (let k = 0; k < 12; k++) { const x = (R.t * 60 + k * 37) % 330 + 15, y = CY - 120 + k * 22; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y); g.stroke(); }
      if (s.cloud > 0.02) { g.fillStyle = `rgba(200,150,140,${s.cloud * 0.85})`; g.fillRect(0, 0, 360, 640); }
      if (R.I && R.I.down) { D.probeTip(g, R.I.x, R.I.y, 0.4, '#c4c8d0', 7); D.ring(g, R.I.x, R.I.y, 4, '#222', 2); }
      D.label(g, s.flow ? 'Rinse ON' : 'Rinse off', 290, 150, s.flow ? D.C.ok : D.C.txt, 12);
    },
    bot(R, t) {
      const s = R.s, f = s.fr.find((q) => q.hp > 0); if (!f) return null;
      if (s.flow && t - (s.lt || -9) > 1.2) { s.lt = t; return { down: false, x: f.x, y: f.y, act: 'flow' }; }
      if (!s.flow && s.cloud > 0.55 && t - (s.lt || -9) > 1.2) { s.lt = t; return { down: false, x: f.x, y: f.y, act: 'flow' }; }
      return { down: true, x: f.x + f.vx * 0.2, y: f.y + f.vy * 0.2 };
    },
  },
  // 41 --------------------------------------------------------------------------------------------
  {
    id: 'tendon', name: 'Tendon repair', spec: 'bone', view: 'open', diff: 3, time: 60, offset: 60,
    goal: 'Pull a torn tendon\'s ends together and lock them with one continuous stitch', sig: 'one stroke: draw the whole locking stitch pattern without lifting',
    steps: ['Bring the ends together', 'One-stroke stitch'],
    init(R) { const s = R.s; s.g = R.rng.range(60, 90); s.lx = CX - 20 - s.g / 2; s.rx = CX + 20 + s.g / 2; s.k = 0; s.err = 0; s.lifts = 0; R.setStep(0, 'Drag each tendon end toward the middle until they touch.'); },
    pts(R) { const s = R.s, y = CY, a = s.lx + 20, b = s.rx - 20; return [[a - 34, y - 14], [a - 10, y - 14], [b + 10, y - 14], [b + 34, y - 14], [b + 34, y + 14], [b + 10, y + 14], [a - 10, y + 14], [a - 34, y + 14]]; },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.down) { if (I.x < CX) s.lx = clamp(s.lx + Math.max(0, I.dx), 0, CX - 22); else s.rx = clamp(s.rx + Math.min(0, I.dx), CX + 22, 400); }
        if (s.rx - s.lx < 48) { R.setStep(1, 'Draw through the dots 1 to 8 in one stroke without lifting your finger.'); R.play('step'); }
      } else {
        const P = this.pts(R);
        if (I.released && s.k > 0 && s.k < 8) { s.lifts++; R.pop('Lifted: carry on from the last dot', 'small'); }
        if (I.down) { const p = P[s.k]; if (p) { const d = dist(I.x, I.y, ...p); if (d < 14) s.min = Math.min(s.min ?? 99, d); else if (s.min !== undefined || (s.k === 7 && s.min !== undefined)) { s.err += s.min; s.min = undefined; s.k++; R.play('tick'); } } }
        if (s.k === 7 && s.min !== undefined && s.min < 4) { s.err += s.min; s.min = undefined; s.k = 8; }
        if (s.k >= 8) { const acc = 1 - smooth(2.5, 9, s.err / 8); R.finish(weigh([[acc, 5], [1 - s.lifts / 3, 4], [1 - R.t / 60, 1]]), s.lifts ? 'Joined, but the stitch was broken up: it\'s weaker.' : 'One clean locking stitch: strong enough to move early.'); }
      }
      R.partial = R.step * 25 + s.k * 4;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#f2ece0'; D.roundRect(g, 26, CY - 22, s.lx - 26 + 20, 44, 8); g.fill(); D.roundRect(g, s.rx - 20, CY - 22, 334 - s.rx + 20, 44, 8); g.fill();
      g.strokeStyle = 'rgba(180,160,130,.6)'; g.lineWidth = 1; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(30, CY + k * 7); g.lineTo(s.lx + 16, CY + k * 7); g.moveTo(s.rx - 16, CY + k * 7); g.lineTo(330, CY + k * 7); g.stroke(); }
      if (R.step === 1 || R.done) { const P = this.pts(R); P.forEach((p, i) => { if (i < s.k) return; D.ring(g, p[0], p[1], 7, i === s.k ? D.C.amber : 'rgba(0,0,0,.3)', 2); D.label(g, String(i + 1), p[0], p[1] - 16, D.C.ink, 10); });
        g.strokeStyle = '#2a5aff'; g.lineWidth = 2; g.beginPath(); P.slice(0, s.k).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); if (R.I && R.I.down && s.k) g.lineTo(R.I.x, R.I.y); g.stroke(); }
      if (R.I && R.step === 1) D.needle(g, R.I.x, R.I.y, -0.6);
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { s.ph = (s.ph || 0) + 1; const left = s.rx - s.lx > 48 && (s.ph % 120) < 60; const x = left ? s.lx - 10 + ((s.ph % 60) * 2.4) : s.rx + 10 - ((s.ph % 60) * 2.4); return { down: (s.ph % 60) > 2 && (s.ph % 60) < 58, x, y: CY }; }
      const P = this.pts(R), p = P[s.k]; if (!p) return null; const q = P[Math.max(0, s.k - 1)];
      s.u = (s.u ?? 0) + 0.035; if (s.lk !== s.k) { s.lk = s.k; s.u = 0; } const r = P[s.k + 1] || [p[0] + 30, p[1]], u = s.u; return { down: true, x: u <= 1 ? lerp(q[0], p[0], u) : lerp(p[0], r[0], u - 1), y: u <= 1 ? lerp(q[1], p[1], u) : lerp(p[1], r[1], u - 1) };
    },
  },
];

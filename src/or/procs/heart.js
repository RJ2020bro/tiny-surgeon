// Heart & vessels
import { clamp, lerp, dist, smooth, beat, nearest, pointAt, bezierPts, weigh, TAU, angDiff } from '../kit.js';

const wireFrom = (R, x0 = 70) => {
  const a = [x0, 110], b = [R.rng.range(60, 300), 250], c = [R.rng.range(60, 300), 420], d = [R.rng.range(150, 230), 540];
  return bezierPts(a, b, c, d, 40);
};
const dyeTube = (g, D, pts, w, a, narrow, seed = 1) => {
  if (a <= 0.01) return;
  D.vesselTree(g, pts, w, a, seed);
  g.globalAlpha = a; g.lineCap = 'round'; g.lineJoin = 'round';
  if (narrow) for (const n of narrow) { // narrowings: draw a lighter pinch over the dark lumen
    for (let k = -4; k <= 4; k++) { const u = n.u + (k / 4) * n.len * 0.5, [x, y, ang] = pointAt(pts, u), p = (1 - Math.abs(k) / 5) * n.depth * (n.open ? 1 - n.open : 1);
      g.fillStyle = '#a3a19a'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + Math.cos(ang + Math.PI / 2) * s * (w / 2 - p * w * 0.2), y + Math.sin(ang + Math.PI / 2) * s * (w / 2 - p * w * 0.2), w * 0.1 + p * w * 0.32, 4, ang, 0, TAU); g.fill(); } }
  }
  g.globalAlpha = 1;
};
const wire = (g, D, pts) => { g.strokeStyle = 'rgba(25,25,28,.85)'; g.lineWidth = 1.6; D.poly(g, pts, false); g.stroke(); };

export const HEART = [
  // 1 ---------------------------------------------------------------------------------------------
  {
    id: 'coronary-stent', scene: 'chest', name: 'Coronary stent', spec: 'heart', view: 'xray', diff: 1, time: 50,
    goal: 'Open a blocked heart artery with a stent', sig: 'contrast dye puffs: the artery only shows when you inject',
    steps: ['Inject dye', 'Place the stent', 'Inflate'],
    init(R) {
      const s = R.s; s.pts = wireFrom(R); s.lesion = { u: R.rng.range(0.42, 0.62), len: 0.08, depth: 1 }; s.u = 0.12; s.dye = 0; s.puffs = 0; s.p = 0; s.inflating = false;
      R.actions = [{ id: 'dye', label: 'Dye' }]; R.setStep(0, 'Tap Dye: the artery shows on x-ray for a moment.');
    },
    update(R, dt, I) {
      const s = R.s; s.dye = Math.max(0, s.dye - dt * 0.4);
      if (I.act === 'dye' && s.puffs < 4 && !s.inflating) { s.puffs++; s.dye = 1; R.play('tick'); if (R.step === 0) { R.setStep(1, 'Drag along the wire. Put the stent\'s two markers either side of the narrowing.'); R.actions = [{ id: 'dye', label: 'Dye' }, { id: 'inflate', label: 'Inflate', hold: true }]; } }
      if (R.step === 1 && I.down) { const n = nearest(s.pts, I.x, I.y); if (n.d < 60) s.u = clamp(n.u, 0.08, 0.92); }
      if (R.step >= 1 && I.held.inflate) { if (R.step === 1) R.setStep(2, 'Keep holding. Let go when the stent fills the artery wall to wall.'); s.inflating = true; s.p += dt * 0.32; if (s.p > 0.95) R.fail('the balloon tore the artery'); }
      else if (s.inflating) {
        s.inflating = false;
        const off = Math.abs(s.u - s.lesion.u), pos = 1 - smooth(0.012, 0.05, off), pr = 1 - smooth(0.06, 0.2, Math.abs(s.p - 0.7)), dye = 1 - Math.max(0, s.puffs - 2) * 0.25;
        R.finish(weigh([[pos, 5], [pr, 4], [dye, 1]]), pos > 0.8 ? 'Stent sits right across the narrowing.' : 'The stent missed part of the narrowing.');
      }
      R.partial = s.puffs ? 15 : 0;
      R.meter = R.step === 2 ? { label: 'Pressure', v: s.p, lo: 0.62, hi: 0.78 } : null;
    },
    draw(R, g, D) {
      const s = R.s; dyeTube(g, D, s.pts, 22, s.dye, [s.lesion], R.seed); wire(g, D, s.pts);
      const [x, y, a] = pointAt(s.pts, s.u), L = 0.05;
      const span = []; for (let k = -6; k <= 6; k++) span.push(pointAt(s.pts, s.u + (k / 6) * L));
      g.strokeStyle = '#1a1a1c'; g.lineWidth = 6 + s.p * 16; g.lineCap = 'butt'; D.poly(g, span.map((p) => [p[0], p[1]]), false); g.stroke();
      g.strokeStyle = 'rgba(220,220,225,.55)'; g.lineWidth = 1; for (let k = -6; k <= 6; k += 2) { const p = span[k + 6], w = 3 + s.p * 8; g.beginPath(); g.moveTo(p[0] + Math.cos(p[2] + 1.2) * w, p[1] + Math.sin(p[2] + 1.2) * w); g.lineTo(p[0] - Math.cos(p[2] + 1.2) * w, p[1] - Math.sin(p[2] + 1.2) * w); g.stroke(); }
      for (const e of [span[0], span[12]]) D.dot(g, e[0], e[1], 3.5, '#0d0d0e');
      void x; void y; void a;
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) return { down: false, x: 180, y: 300, act: t > 0.6 ? 'dye' : null };
      if (R.step === 1 && t < 4.2) { const [x, y] = pointAt(s.pts, lerp(0.12, s.lesion.u, clamp((t - 1.3) / 1.6, 0, 1))); return { down: t > 1.2, x, y, act: t > 1.0 && t < 1.05 ? 'dye' : null }; }
      return { down: false, x: 180, y: 300, held: s.p < 0.64 ? { inflate: true } : {} };
    },
  },
  // 2 ---------------------------------------------------------------------------------------------
  {
    id: 'angioplasty', scene: 'leg', name: 'Balloon angioplasty', spec: 'heart', view: 'xray', diff: 2, time: 70,
    goal: 'Pump a balloon open at three narrow spots in a leg artery', sig: 'hand pump: tap to squeeze, pressure leaks away, hold it in the window while the waist opens',
    steps: ['Move the balloon', 'Pump it open', 'Next spot'],
    init(R) {
      const s = R.s; s.pts = bezierPts([180, 104], [R.rng.range(60, 140), 260], [R.rng.range(220, 300), 400], [180, 548], 40);
      s.les = [0.26, 0.52, 0.78].map((u) => ({ u: u + R.rng.range(-0.04, 0.04), len: 0.05, depth: 1, open: 0 })); s.u = 0.08; s.p = 0; s.cool = 0; s.over = 0; s.cur = 0;
      R.actions = [{ id: 'pump', label: 'Pump' }]; R.setStep(0, 'Drag the balloon along the wire to the first narrow spot (the waist).');
    },
    update(R, dt, I) {
      const s = R.s; s.cool -= dt; s.p = Math.max(0, s.p - dt * 0.16);
      if (I.down && s.p < 0.2) { const n = nearest(s.pts, I.x, I.y); if (n.d < 60) s.u = clamp(n.u, 0.05, 0.95); }
      if (I.act === 'pump' && s.cool <= 0) { s.p += 0.13; s.cool = 0.16; R.play('tick'); }
      if (s.p > 0.97) { R.fail('too much pressure tore the artery wall'); return; }
      if (s.p > 0.85) s.over += dt;
      const L = s.les.find((l) => !l.done && Math.abs(l.u - s.u) < 0.025);
      if (L) { if (R.step !== 1) R.setStep(1, 'Tap Pump to squeeze. Keep the needle in the green while the waist opens.'); if (s.p >= 0.58 && s.p <= 0.85) L.open = Math.min(1, L.open + dt / 1.6); if (L.open >= 1) { L.done = true; R.burst(...pointAt(s.pts, L.u).slice(0, 2), 12, '#e8e2d0'); R.pop('Opened'); R.play('step'); s.cur++; R.setStep(2, s.cur < 3 ? 'Let the balloon go down, then slide to the next waist.' : ''); } }
      const opened = s.les.reduce((a, l) => a + l.open, 0) / 3;
      R.partial = opened * 80;
      if (s.les.every((l) => l.done)) R.finish(weigh([[1, 7], [1 - s.over / 3, 2], [1 - R.t / 70, 1]]), 'All three narrow spots are open.');
      R.meter = { label: 'Pressure', v: s.p, lo: 0.58, hi: 0.85 };
    },
    draw(R, g, D) {
      const s = R.s; dyeTube(g, D, s.pts, 20, 0.95, s.les, R.seed + 3); wire(g, D, s.pts);
      const span = []; for (let k = -5; k <= 5; k++) span.push(pointAt(s.pts, s.u + k * 0.006));
      const L = s.les.find((l) => !l.done && Math.abs(l.u - s.u) < 0.03), waist = L ? 1 - L.open : 0;
      g.lineCap = 'round';
      for (let k = 0; k < 10; k++) { const a = span[k], b = span[k + 1], mid = Math.abs(k - 4.5) / 5, w = (5 + s.p * 13) * (1 - waist * 0.55 * (1 - mid) * s.p); g.strokeStyle = 'rgba(30,30,34,.9)'; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      for (const l of s.les) if (l.done) { const [x, y] = pointAt(s.pts, l.u); D.check(g, x + 24, y, 6); }
    },
    bot(R, t) {
      const s = R.s, L = s.les.find((l) => !l.done); if (!L) return null;
      const there = Math.abs(L.u - s.u) < 0.012;
      if (!there) { if (s.p > 0.15) return { down: false, x: 0, y: 0 }; const [x, y] = pointAt(s.pts, lerp(s.u, L.u, 0.5)); return { down: true, x, y }; }
      return { down: false, x: 0, y: 0, act: s.p < 0.66 ? 'pump' : null };
    },
  },
  // 3 ---------------------------------------------------------------------------------------------
  {
    id: 'mitral', name: 'Mitral valve repair', spec: 'heart', view: 'open', diff: 3, time: 70, offset: 60,
    goal: 'Give a floppy heart valve new cords so it closes tight', sig: 'set cord length by letting go while the beating leaflet is shut',
    steps: ['Cord 1', 'Cord 2', 'Cord 3'],
    init(R) {
      const s = R.s; s.base = [180, 470]; s.cords = []; s.leak = 1; s.drag = null; s.period = 1.1;
      s.edge = [0, 1, 2].map((k) => ({ x: 130 + k * 50 + R.rng.range(-6, 6) })); R.setStep(0, 'Press on the muscle at the bottom, drag to the glowing leaflet edge, and let go while the valve is shut.');
    },
    edgePos(R, k) { const s = R.s, b = beat(R.t, s.period), open = 1 - b, x = s.edge[k].x; return { x, y: 300 + open * 46 + (s.cords.find((c) => c.k === k) ? -open * 30 : 0), shutY: 300 }; },
    update(R, dt, I) {
      const s = R.s, d = this;
      const k = s.cords.length;
      if (k < 3) {
        if (I.pressed && dist(I.x, I.y, s.base[0], s.base[1]) < 40) s.drag = true;
        if (s.drag && I.released) {
          s.drag = false; const e = d.edgePos(R, k), len = dist(I.x, I.y, s.base[0], s.base[1]), want = dist(e.x, e.shutY, s.base[0], s.base[1]);
          const onEdge = Math.abs(I.x - e.x) < 34 && Math.abs(I.y - e.y) < 46;
          if (!onEdge) { R.pop('Missed the edge', 'bad'); R.play('bump'); }
          else { const err = Math.abs(len - want), q = 1 - smooth(6, 34, err); s.cords.push({ k, q, len }); s.leak -= q / 3; R.pop(q > 0.75 ? 'Good length' : len > want ? 'A bit long' : 'A bit short', q > 0.75 ? 'good' : 'small'); R.play('step');
            if (s.cords.length < 3) R.setStep(s.cords.length, 'Next cord: same again on the next glowing spot.'); }
        }
      }
      R.partial = (1 - s.leak) * 100;
      if (s.cords.length === 3) R.finish(weigh([[1 - s.leak, 9], [1 - R.t / 70, 1]]), s.leak < 0.2 ? 'The valve closes tight now.' : 'The valve still leaks a little.');
    },
    draw(R, g, D) {
      const s = R.s, b = beat(R.t, s.period), open = 1 - b;
      D.blob(g, [[60, 220], [300, 220], [320, 400], [180, 520], [40, 400]], '#c86a5c');
      g.fillStyle = '#7a2a26'; g.beginPath(); g.ellipse(180, 300, 120, 18 + open * 40, 0, 0, TAU); g.fill();
      g.fillStyle = '#f0c8b0'; g.beginPath(); g.ellipse(180, 282 - open * 26, 118, 22, 0, Math.PI, TAU); g.fill();
      for (let k = 0; k < 3; k++) { const e = this.edgePos(R, k); g.fillStyle = '#ecc2aa'; g.beginPath(); g.ellipse(e.x, e.y - 6, 26, 12, 0, 0, TAU); g.fill(); if (k === s.cords.length) D.ring(g, e.x, e.y, 14 + 3 * Math.sin(R.t * 6), D.C.amber, 2); }
      const leak = s.leak * b; if (leak > 0.05) for (let j = 0; j < 5; j++) { g.strokeStyle = `rgba(110,170,255,${0.5 * leak})`; g.lineWidth = 3; g.beginPath(); const y = 270 - j * 16 - (R.t * 60) % 16; g.moveTo(170 + j * 4, y); g.quadraticCurveTo(160, y - 8, 175, y - 14); g.stroke(); }
      D.blob(g, [[150, 450], [210, 450], [215, 500], [145, 500]], '#b0574a'); D.ring(g, s.base[0], s.base[1], 18, s.drag ? D.C.ok : 'rgba(255,255,255,.4)', 2);
      for (const c of s.cords) { const e = this.edgePos(R, c.k); g.strokeStyle = '#eef3ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(s.base[0], s.base[1]); g.lineTo(e.x, e.y); g.stroke(); }
      if (s.drag && R.I) { g.strokeStyle = '#9cc6ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(s.base[0], s.base[1]); g.lineTo(R.I.x, R.I.y); g.stroke(); D.needle(g, R.I.x, R.I.y, -0.4); }
      D.label(g, open < 0.3 ? 'SHUT' : 'OPEN', 300, 140, open < 0.3 ? D.C.ok : D.C.txt, 13);
    },
    bot(R, t) {
      const s = R.s, k = s.cords.length; if (k >= 3) return null;
      const e = this.edgePos(R, k), ph = (t / s.period) % 1;
      if (!s.botT || s.botK !== k) { s.botT = t; s.botK = k; }
      const el = t - s.botT;
      if (el < 0.5) return { down: false, x: s.base[0], y: s.base[1] };
      const tx = e.x, ty = e.shutY;
      if (el < 1.6) return { down: true, x: lerp(s.base[0], tx, (el - 0.5) / 1.1), y: lerp(s.base[1], ty, (el - 0.5) / 1.1) };
      // let go so the release lands in systole (phase ~0.08-0.2), allowing for reaction delay
      const want = (ph + 0.18) % 1; return { down: !(want > 0.08 && want < 0.16), x: tx, y: ty };
    },
  },
  // 4 ---------------------------------------------------------------------------------------------
  {
    id: 'septal-closure', name: 'Hole-in-heart closure', spec: 'heart', view: 'ultra', diff: 2, time: 60, offset: false,
    goal: 'Close a hole between the top heart chambers with a folding plug', sig: 'feel the tension: pull the open disc back until it hugs the wall',
    steps: ['Cross the hole', 'Open left disc', 'Pull back', 'Open right disc'],
    init(R) { const s = R.s; s.wall = 180 + R.rng.range(-20, 20); s.hy = 330; s.tip = 300; s.ten = 0; s.ok = 0; R.actions = [{ id: 'push', label: 'Push', hold: true }]; R.setStep(0, 'Hold Push to slide the catheter left through the hole. Stop a little way past the wall, at the dashed mark.'); },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.held.push) { s.tip -= dt * 55; if (s.tip < s.wall - 70) R.fail('the catheter poked the far wall'); }
        else if (s.tip < s.wall - 8) { s.cross = s.tip; R.setStep(1, 'Tap Open to open the left disc.'); R.actions = [{ id: 'open', label: 'Open' }]; }
      } else if (R.step === 1) { if (I.act === 'open') { R.setStep(2, 'Drag right to pull back. Feel it catch on the wall, settle in the green, hold still a moment, then let go.'); R.actions = []; R.play('tick'); } }
      else if (R.step === 2) {
        if (I.down) { s.sp = lerp(s.sp || 0, Math.abs(I.dx), 0.2); s.still = s.sp < 2.5 ? (s.still || 0) + dt : 0; const pull = clamp(I.dx, -4, 6); const discEdge = s.tip + 26; if (discEdge < s.wall) s.tip += pull * 0.8; else { s.ten = clamp(s.ten + pull * 0.0045, 0, 1.2); } if (s.ten > 1) R.fail('pulled the disc right through the hole'); }
        else if (s.ten > 0.15) { s.ok = (1 - smooth(0.05, 0.18, Math.abs(s.ten - 0.55))) * (0.15 + 0.85 * smooth(0.05, 0.35, s.still || 0)); R.setStep(3, 'Tap Open to open the right disc and lock the plug.'); R.actions = [{ id: 'open2', label: 'Open' }]; }
      } else if (R.step === 3 && I.act === 'open2') {
        const cross = 1 - smooth(6, 22, Math.abs(s.cross - (s.wall - 26)));
        R.finish(weigh([[s.ok, 5], [cross, 5]]) * (0.3 + 0.7 * s.ok), s.ok > 0.7 ? 'Both discs hug the wall. Hole closed.' : 'The plug sits loose.');
      }
      R.partial = R.step * 15;
      R.meter = R.step === 2 ? { label: 'Tension', v: s.ten, lo: 0.48, hi: 0.62 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = 'rgba(200,200,200,.55)'; g.fillRect(s.wall - 9, 130, 18, s.hy - 20 - 130); g.fillRect(s.wall - 9, s.hy + 20, 18, 520 - s.hy - 20);
      if (R.step === 0) D.ring(g, s.wall - 26, s.hy, 6, D.C.amber, 2, [3, 3]);
      D.label(g, 'LEFT', 70, 160, D.C.txt, 11); D.label(g, 'RIGHT', 290, 160, D.C.txt, 11);
      const def = R.step >= 2 ? s.ten * 6 : 0;
      g.strokeStyle = '#ddd'; g.lineWidth = 3; g.beginPath(); g.moveTo(350, s.hy); g.lineTo(s.tip, s.hy); g.stroke();
      if (R.step >= 2) { g.strokeStyle = '#f4f4f4'; g.lineWidth = 4; g.beginPath(); g.moveTo(s.tip - def, s.hy - 30); g.quadraticCurveTo(s.tip + 6, s.hy, s.tip - def, s.hy + 30); g.stroke(); }
      if (R.step >= 4 || R.done) { g.beginPath(); g.moveTo(s.wall + 14, s.hy - 30); g.quadraticCurveTo(s.wall + 6, s.hy, s.wall + 14, s.hy + 30); g.stroke(); }
      D.dot(g, s.tip, s.hy, 3, '#fff');
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) return { down: false, x: 0, y: 0, held: s.tip > s.wall - 16 ? { push: true } : {} };
      if (R.step === 1) return { down: false, x: 0, y: 0, act: 'open' };
      if (R.step === 2) { if (s.ten > 0.5) { s.hold = (s.hold || 0) + 1 / 60; return s.hold < 0.5 ? { down: true, x: s.bx, y: 420 } : { down: false, x: 200, y: 400 }; } s.bx = (s.bx || 150) + 1.6; return { down: true, x: s.bx, y: 420 }; }
      return { down: false, x: 0, y: 0, act: 'open2' };
    },
  },
  // 5 ---------------------------------------------------------------------------------------------
  {
    id: 'pacemaker', scene: 'chest', name: 'Pacemaker lead', spec: 'heart', view: 'xray', diff: 3, time: 75,
    goal: 'Screw a pacing wire into the beating heart, then set its power', sig: 'capture test: find the lowest voltage that still makes the heart beat',
    steps: ['Touch the wall', 'Screw in', 'Test the power'],
    init(R) {
      const s = R.s; s.tx = 180; s.ty = 300; s.turns = 0; s.slips = 0; s.v = 5; s.thr = Math.round(R.rng.range(3, 6)) * 0.25; s.tests = [];
      s.target = { x: 150 + R.rng.range(-15, 15), y: 440 }; R.setStep(0, 'Drag the wire tip onto the dashed spot on the beating wall.');
    },
    wall(R) { const s = R.s, b = beat(R.t, 0.95); return { x: s.target.x, y: s.target.y - b * 14 }; },
    update(R, dt, I) {
      const s = R.s, w = this.wall(R);
      if (R.step <= 1 && I.down && I.y < 520) { s.tx = lerp(s.tx, I.x, 0.35); s.ty = lerp(s.ty, I.y, 0.35); }
      const touch = dist(s.tx, s.ty, w.x, w.y) < 13;
      if (R.step === 0 && touch) { R.setStep(1, 'Tap Screw while the tip touches the wall. Five turns.'); R.actions = [{ id: 'screw', label: 'Screw' }]; }
      if (R.step === 1 && I.act === 'screw') { if (touch) { s.turns++; R.play('tick'); if (s.turns >= 5) { R.setStep(2, 'Lower the voltage until a beat is missed, then set it to about twice the lowest that worked.'); R.actions = [{ id: 'down', label: '−' }, { id: 'up', label: '+' }, { id: 'set', label: 'Set' }]; } } else { s.slips++; R.pop('Slipped', 'bad'); R.play('bump'); } }
      if (R.step === 2) {
        if (I.act === 'down') s.v = Math.max(0.25, +(s.v - 0.25).toFixed(2)); if (I.act === 'up') s.v = Math.min(5, +(s.v + 0.25).toFixed(2));
        if (I.act === 'set') { const want = 2 * s.thr, q = 1 - smooth(0.25, 1.2, Math.abs(s.v - want)); R.finish(weigh([[q, 6], [1 - s.slips / 5, 3], [1 - R.t / 75, 1]]), s.v < s.thr ? 'Too low: the heart would miss beats.' : q > 0.7 ? 'Paced with a safe margin.' : 'Works, but the setting is off.'); }
      }
      R.partial = R.step * 18 + s.turns * 2;
      R.meter = R.step === 1 ? { label: 'Turns', v: s.turns / 5, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s, b = beat(R.t, 0.95), w = this.wall(R);
      g.save(); g.translate(180, 380); g.scale(1 - b * 0.05, 1 - b * 0.07); g.translate(-180, -380);
      D.blob(g, [[100, 240], [250, 230], [300, 340], [230, 470], [150, 470], [70, 340]], 'rgba(60,60,64,.35)', 'rgba(30,30,30,.6)', false); g.restore();
      if (R.step === 0) D.ring(g, w.x, w.y, 12, D.C.ink, 2, [4, 3]);
      g.strokeStyle = '#1b1b1e'; g.lineWidth = 3; g.beginPath(); g.moveTo(250, 100); g.bezierCurveTo(240, 220, s.tx + 40, s.ty - 80, s.tx, s.ty); g.stroke();
      D.dot(g, s.tx, s.ty, 4.5, '#0a0a0a'); for (let k = 0; k < s.turns; k++) D.dot(g, s.tx - 8 + k * 4, s.ty + 9, 1.4, '#0a0a0a');
      if (R.step === 2) { // ECG strip
        g.fillStyle = 'rgba(10,12,14,.85)'; g.fillRect(24, 120, 312, 70); g.strokeStyle = D.C.ok; g.lineWidth = 2; g.beginPath();
        for (let x = 0; x <= 300; x += 2) { const tt = R.t - (300 - x) / 120, ph = (tt / 0.95) % 1, cap = s.v >= s.thr; let y = 160; if (ph < 0.03) y -= 30; if (cap && ph > 0.04 && ph < 0.12) y -= 22 * Math.sin(((ph - 0.04) / 0.08) * Math.PI); g.lineTo(30 + x, y); }
        g.stroke(); D.label(g, `${s.v.toFixed(2)} V`, 300, 132, D.C.amber, 13, 'right'); D.label(g, s.v >= s.thr ? 'beats follow' : 'missed beats', 40, 132, s.v >= s.thr ? D.C.ok : D.C.bad, 11, 'left');
      }
    },
    bot(R, t) {
      const s = R.s, w = this.wall(R);
      if (R.step === 0) return { down: true, x: w.x, y: w.y + 4 };
      if (R.step === 1) { const touch = dist(s.tx, s.ty, w.x, w.y) < 9; return { down: true, x: w.x, y: w.y + 2, act: touch && Math.floor(t * 6) % 2 === 0 ? 'screw' : null }; }
      s.bc = (s.bc || 0) + 1; if (s.bc % 8) return { down: false, x: 0, y: 0 };
      const want = 2 * s.thr; return { down: false, x: 0, y: 0, act: Math.abs(s.v - want) < 0.12 ? 'set' : s.v > want ? 'down' : 'up' };
    },
  },
  // 6 ---------------------------------------------------------------------------------------------
  {
    id: 'varicose', name: 'Varicose vein seal', spec: 'heart', view: 'ultra', diff: 2, time: 60,
    goal: 'Numb along a leaky leg vein, then seal it with a laser pulled back slowly', sig: 'steady pullback: too slow scorches, too fast leaves gaps',
    steps: ['Numb the vein', 'Pull the laser back'],
    init(R) {
      const s = R.s; s.pts = bezierPts([60, 170], [R.rng.range(120, 200), 250], [R.rng.range(160, 240), 380], [290, 470], 40);
      s.spots = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9].map((u) => ({ u, done: false })); s.u = 0.04; s.seg = new Float32Array(50).fill(-1); s.last = null;
      R.setStep(0, 'Tap each dot along the vein to numb around it.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.tap) for (const sp of s.spots) { const [x, y] = pointAt(s.pts, sp.u); if (!sp.done && dist(I.tap.x, I.tap.y, x, y) < 26) { sp.done = true; R.play('tick'); } }
        if (s.spots.every((p) => p.done) || R.t > 22) R.setStep(1, 'Press on the laser tip at the far end and drag it back along the vein, slow and steady.');
      } else {
        if (I.down) { const n = nearest(s.pts, I.x, I.y); if (n.d < 40 && n.u >= s.u - 0.03 && n.u <= s.u + 0.08) {
          const du = Math.max(0, n.u - s.u); s.spd = lerp(s.spd || 0, (du * 330) / dt, 0.06); if (du > 0) { const sp = s.spd; const i0 = Math.floor(s.u * 50), i1 = Math.floor(n.u * 50); for (let i = i0; i <= i1 && i < 50; i++) if (s.seg[i] < 0) s.seg[i] = sp; } s.u = Math.max(s.u, n.u); } }
        else s.last = null;
        let good = 0, filled = 0; for (let i = 2; i < 48; i++) { if (s.seg[i] >= 0) filled++; if (s.seg[i] >= 14 && s.seg[i] <= 60) good++; }
        R.partial = (good / 46) * 70;
        if (s.u > 0.96) { const numb = s.spots.filter((p) => p.done).length / 6; R.finish(weigh([[good / 46, 7], [numb, 3]]), good > 38 ? 'Sealed end to end at a steady pace.' : 'Some parts went too fast or too slow.'); }
        void filled;
      }
    },
    draw(R, g, D) {
      const s = R.s; g.lineCap = 'round';
      if (!D.R3.solid) { g.strokeStyle = '#101010'; g.lineWidth = 18; D.poly(g, s.pts, false); g.stroke(); g.strokeStyle = 'rgba(230,230,230,.5)'; g.lineWidth = 2; D.poly(g, s.pts, false); g.stroke(); }
      for (const sp of s.spots) { const [x, y] = pointAt(s.pts, sp.u); if (sp.done) { g.fillStyle = 'rgba(30,30,30,.9)'; g.beginPath(); g.arc(x, y, 22, 0, TAU); g.fill(); g.strokeStyle = 'rgba(220,220,220,.35)'; g.stroke(); } else D.ring(g, x, y, 9, D.C.amber, 2); }
      for (let i = 0; i < 50; i++) { const v = s.seg[i]; if (v < 0) continue; const a = pointAt(s.pts, i / 50), b = pointAt(s.pts, (i + 1) / 50); g.strokeStyle = v < 14 ? '#ff6a3a' : v > 60 ? '#6a6a6a' : D.C.amber; g.lineWidth = 6; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      if (R.step === 1) { const [x, y, a] = pointAt(s.pts, s.u); D.laser(g, x, y, a - Math.PI / 2, R.I && R.I.down); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const sp = s.spots.find((p) => !p.done); if (!sp) return null; const [x, y] = pointAt(s.pts, sp.u); return { down: Math.floor(t * 4) % 2 === 0, x, y }; }
      if (!s.t1) s.t1 = t; const u = clamp(0.04 + (t - s.t1 - 0.3) * 0.105, 0.04, 1); const [x, y] = pointAt(s.pts, u); return { down: true, x, y };
    },
  },
  // 7 ---------------------------------------------------------------------------------------------
  {
    id: 'rhythm-ablation', name: 'Racing heart fix', spec: 'heart', view: 'ct', diff: 3, time: 70, offset: false,
    goal: 'Find the extra wire that makes a heart race, and burn just that spot', sig: 'hot-or-cold mapping: each probe tells you how early that spot fires',
    steps: ['Map the ring', 'Burn'],
    init(R) {
      const s = R.s; s.cx = 180; s.cy = 340; s.rx = 120; s.ry = 70; s.hid = R.rng.range(0.6, TAU - 0.6); s.node = s.hid + Math.PI + R.rng.range(-0.4, 0.4); s.probes = []; s.burn = 0; s.at = null;
      R.actions = [{ id: 'burn', label: 'Burn', hold: true }]; R.setStep(0, 'Tap points on the ring. Red fires earliest. Find the reddest spot.');
    },
    ringPt(R, a) { const s = R.s; return [s.cx + Math.cos(a) * s.rx, s.cy + Math.sin(a) * s.ry]; },
    update(R, dt, I) {
      const s = R.s;
      if (I.tap) { let best = null, bd = 34; for (let k = 0; k < 120; k++) { const a = (k / 120) * TAU, [x, y] = this.ringPt(R, a), d = dist(I.tap.x, I.tap.y, x, y); if (d < bd) { bd = d; best = a; } }
        if (best !== null) { const ms = Math.round(Math.abs(angDiff(best, s.hid)) * 60); s.probes.push({ a: best, ms }); s.at = best; R.play('tick'); } }
      if (I.held.burn && s.at !== null) {
        s.burn += dt; if (R.step === 0) R.setStep(1, 'Keep holding until the spot is sealed.');
        if (Math.abs(angDiff(s.at, s.node)) < 0.3) { R.fail('burned the heart\'s normal wiring'); return; }
        if (s.burn > 2) { const err = Math.abs(angDiff(s.at, s.hid)) * s.rx, acc = 1 - smooth(6, 26, err), pr = 1 - smooth(8, 20, s.probes.length); R.finish(weigh([[acc, 7], [pr, 2], [1 - R.t / 70, 1]]), acc > 0.7 ? 'Normal rhythm is back.' : 'Missed the extra wire. The heart still races.'); }
      } else if (s.burn > 0 && s.burn < 2) s.burn = Math.max(0, s.burn - dt);
      R.partial = s.probes.length ? 20 : 0;
      R.meter = s.burn > 0 ? { label: 'Burn', v: s.burn / 2, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      if (!D.R3.solid) { D.blob(g, [[90, 200], [270, 200], [300, 320], [240, 480], [120, 480], [60, 320]], 'rgba(160,150,150,.35)', 'rgba(220,220,220,.3)'); }
      if (!D.R3.solid) { g.strokeStyle = 'rgba(220,220,220,.5)'; g.lineWidth = 3; g.beginPath(); g.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, TAU); g.stroke(); }
      const [nx, ny] = this.ringPt(R, s.node); D.ring(g, nx, ny, 12, '#7ab0ff', 2, [3, 3]); D.label(g, 'normal wiring', nx, ny + (ny > s.cy ? 22 : -22), '#9cc4ff', 10);
      for (const p of s.probes) { const [x, y] = this.ringPt(R, p.a), k = clamp(1 - p.ms / 120, 0, 1); D.dot(g, x, y, 7, `rgb(${Math.round(60 + 195 * k)},${Math.round(90 + 40 * (1 - Math.abs(k - 0.5) * 2))},${Math.round(255 - 215 * k)})`); D.label(g, p.ms + '', x, y - 14, D.C.txt, 10); }
      if (s.at !== null) { const [x, y] = this.ringPt(R, s.at); D.crosshair(g, x, y, 12); if (s.burn > 0) D.glow(g, x, y, 10 + s.burn * 8, 'rgba(255,160,60,'); }
    },
    bot(R, t) {
      const s = R.s;
      if (s.probes.length < 5) { const a = s.probes.length < 4 ? (s.probes.length / 4) * TAU + 0.3 : s.hid; if (Math.abs(angDiff(a, s.node)) < 0.35 && s.probes.length < 4) { /* skip */ } const [x, y] = this.ringPt(R, a); return { down: Math.floor(t * 5) % 2 === 0, x, y }; }
      return { down: false, x: 0, y: 0, held: { burn: true } };
    },
  },
  // 8 ---------------------------------------------------------------------------------------------
  {
    id: 'aortic-graft', scene: 'abdomen', name: 'Aortic stent graft', spec: 'heart', view: 'xray', diff: 2, time: 70, offset: 50,
    goal: 'Measure a ballooned main artery, pick the right graft, and release it in the right place', sig: 'measure with a ruler, choose sizes, then time the release against the heartbeat',
    steps: ['Measure', 'Pick sizes', 'Release'],
    init(R) {
      const s = R.s; s.top = 210 + R.rng.range(-10, 10); s.split = s.top + R.rng.range(150, 210); s.mm = 0.5; s.meas = null; s.r0 = null; s.pick = null;
      s.opts = [100, 120, 140, 160]; R.setStep(0, 'Drag a ruler from the kidney arteries down to where the artery splits.');
    },
    update(R, dt, I) {
      const s = R.s, real = (s.split - s.top) * s.mm * 1.6;
      if (R.step === 0) {
        if (I.pressed) s.r0 = [I.x, I.y]; if (I.down && s.r0) s.r1 = [I.x, I.y];
        if (I.released && s.r0 && s.r1) { s.meas = Math.round(dist(...s.r0, ...s.r1) * s.mm * 1.6); s.mErr = Math.abs(s.r0[1] - s.top) + Math.abs(s.r1[1] - s.split) + Math.abs(s.r0[0] - 180) * 0.5 + Math.abs(s.r1[0] - 180) * 0.5;
          if (s.mErr > 45) { R.say('Start right at the kidney arteries and end where the artery splits. Try again.'); R.pop('Measure again', 'bad'); s.r0 = s.r1 = null; return; } R.setStep(1, `You measured ${s.meas} mm. Pick the graft body that fits.`); R.actions = s.opts.map((o) => ({ id: 'g' + o, label: o + ' mm' })); }
      } else if (R.step === 1) { if (I.act && I.act[0] === 'g') { s.pick = +I.act.slice(1); R.setStep(2, 'The graft moves with each heartbeat. Tap Release when its top is in the green gap.'); R.actions = [{ id: 'rel', label: 'Release' }]; } }
      else if (R.step === 2 && I.act === 'rel') {
        const gy = this.gTop(R), off = gy - (s.top + 10), q = 1 - smooth(2, 9, Math.abs(off)), best = s.opts.reduce((a, b) => (Math.abs(b - real) < Math.abs(a - real) ? b : a)), sz = s.pick === best ? 1 : 0.3, ms = 1 - smooth(8, 40, s.mErr);
        if (off < -14) { R.fail('the graft covered a kidney artery'); return; }
        R.finish(Math.min(sz < 1 ? 50 : 100, weigh([[q, 5], [sz, 4], [ms, 1]])), sz < 1 ? 'Wrong graft size: it will leak at the ends.' : q > 0.7 ? 'Sealed just below the kidney arteries.' : 'Released a little low.');
      }
      R.partial = R.step * 15;
    },
    gTop(R) { return R.s.top + 10 + Math.sin(R.t * 6.6) * 16 + Math.sin(R.t * 2.1) * 5; },
    draw(R, g, D) {
      const s = R.s;
      g.strokeStyle = 'rgba(40,40,44,.55)'; g.lineCap = 'round'; g.lineWidth = 34; g.beginPath(); g.moveTo(180, 110); g.lineTo(180, s.split); g.stroke();
      g.fillStyle = 'rgba(40,40,44,.45)'; g.beginPath(); g.ellipse(180, (s.top + s.split) / 2 + 20, 48, (s.split - s.top) / 2 - 10, 0, 0, TAU); g.fill();
      g.lineWidth = 20; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(180, s.split); g.lineTo(180 + sx * 70, 540); g.stroke(); }
      g.lineWidth = 9; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(180, s.top); g.lineTo(180 + sx * 80, s.top - 6); g.stroke(); }
      if (R.step === 2) { g.fillStyle = 'rgba(122,255,216,.35)'; g.fillRect(150, s.top + 6, 60, 8); const gy = this.gTop(R); g.strokeStyle = '#151517'; g.lineWidth = 2; g.strokeRect(160, gy, 40, s.split - s.top); for (let y = gy; y < gy + (s.split - s.top); y += 8) { g.beginPath(); g.moveTo(160, y); g.lineTo(200, y + 8); g.stroke(); } }
      if (s.r0 && s.r1 && R.step === 0) { g.strokeStyle = D.C.amber; g.lineWidth = 2; g.beginPath(); g.moveTo(...s.r0); g.lineTo(...s.r1); g.stroke(); D.label(g, Math.round(dist(...s.r0, ...s.r1) * s.mm * 1.6) + ' mm', s.r1[0] + 34, s.r1[1], D.C.amber, 12); }
      D.label(g, 'kidney arteries', 290, s.top - 20, D.C.ink, 10);
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { if (t < 0.6) return { down: false, x: 180, y: s.top }; if (t < 1.8) return { down: true, x: 180, y: lerp(s.top, s.split, clamp((t - 0.7) / 0.9, 0, 1)) }; return { down: false, x: 180, y: s.split }; }
      if (R.step === 1) { const real = (s.split - s.top) * s.mm * 1.6, best = s.opts.reduce((a, b) => (Math.abs(b - real) < Math.abs(a - real) ? b : a)); return { down: false, x: 0, y: 0, act: 'g' + best }; }
      const fut = s.top + 10 + Math.sin((t + 0.18) * 6.6) * 16 + Math.sin((t + 0.18) * 2.1) * 5; return { down: false, x: 0, y: 0, act: Math.abs(fut - (s.top + 10)) < 1.6 ? 'rel' : null };
    },
  },
];

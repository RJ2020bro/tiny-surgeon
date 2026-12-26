// Stomach & gut
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff, grid, blobPts, inPoly, nearest, pointAt, bezierPts } from '../kit.js';

const CX = 180, CY = 330;
const folds = (g, R, col = 'rgba(255,230,220,.22)') => { for (let k = 0; k < 6; k++) { g.strokeStyle = col; g.lineWidth = 7; g.beginPath(); g.arc(CX, CY, 150 - k * 22, Math.PI * (0.05 + k * 0.1), Math.PI * (0.95 + k * 0.1)); g.stroke(); } };

export const GUT = [
  // 27 --------------------------------------------------------------------------------------------
  {
    id: 'polyp', name: 'Colon polyp', spec: 'gut', view: 'scope', diff: 2, time: 55,
    goal: 'Lift a growth on the bowel wall on a cushion of fluid, then snare it off', sig: 'lift then lasso: inflate a cushion under it, loop the snare, close it as it sways',
    steps: ['Lift it', 'Loop the snare', 'Close'],
    init(R) { const s = R.s; s.px = CX + R.rng.range(-40, 40); s.py = CY + R.rng.range(-30, 30); s.lift = 0; s.ang = 0; s.last = null; s.inB = 0; R.setStep(0, 'Hold the needle on the base of the growth to lift it on fluid. Stop in the green.'); },
    sway(R) { return [Math.sin(R.t * 1.7) * 14 + Math.sin(R.t * 0.6) * 6, Math.cos(R.t * 1.3) * 8]; },
    update(R, dt, I) {
      const s = R.s, [sx, sy] = this.sway(R), x = s.px + sx, y = s.py + sy;
      if (R.step === 0) { if (I.down && dist(I.x, I.y, x, y + 26) < 18) s.lift += dt * 0.35; else if (s.lift > 0.2 && !I.down) { s.lq = 1 - smooth(0.08, 0.3, Math.abs(s.lift - 0.7)); R.setStep(1, 'Drag a full loop around the growth to lasso it.'); } if (s.lift > 1.05) { R.fail('the fluid pushed through the bowel wall'); return; } }
      else if (R.step === 1) {
        if (I.down) { const a = Math.atan2(I.y - y, I.x - x), r = dist(I.x, I.y, x, y); if (s.last !== null && r > 26 && r < 70) { const d = angDiff(a, s.last); if (Math.abs(d) < 0.4) { s.ang += d; if (r > 34 && r < 56) s.inB += Math.abs(d); } } s.last = a; } else s.last = null;
        if (Math.abs(s.ang) >= TAU) { s.loop = clamp(s.inB / Math.abs(s.ang), 0, 1); R.setStep(2, 'It sways with the bowel. Tap Close when it\'s centred in the loop.'); R.actions = [{ id: 'close', label: 'Close' }]; s.lx = x; s.ly = y; }
      } else if (I.act === 'close') { const off = dist(x, y, s.lx, s.ly); const q = 1 - smooth(4, 18, off); R.finish(weigh([[s.lq, 3], [s.loop, 3], [q, 4]]), q > 0.6 ? 'Removed whole with a clean edge.' : 'The snare caught it off centre, leaving a little behind.'); }
      R.partial = R.step * 20;
      R.meter = R.step === 0 ? { label: 'Cushion', v: s.lift, lo: 0.6, hi: 0.82 } : R.step === 1 ? { label: 'Loop', v: Math.abs(s.ang) / TAU, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s, [sx, sy] = this.sway(R), x = s.px + sx, y = s.py + sy;
      g.fillStyle = '#e8a890'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill(); folds(g, R);
      g.fillStyle = 'rgba(40,10,8,.55)'; g.beginPath(); g.arc(CX + 30, CY - 60, 40, 0, TAU); g.fill();
      if (s.lift > 0) { g.fillStyle = `rgba(150,190,255,${0.3 + s.lift * 0.3})`; g.beginPath(); g.ellipse(x, y + 20, 30 + s.lift * 16, 14 + s.lift * 10, 0, 0, TAU); g.fill(); }
      D.blob(g, blobPts(x, y - s.lift * 10, 22, 4, 16, 0.2), '#d8807a', 'rgba(120,50,40,.6)');
      if (R.step === 0) D.ring(g, x, y + 26, 8, D.C.amber, 2, [3, 3]);
      if (R.step === 1) { D.ring(g, x, y, 34, 'rgba(255,255,255,.3)', 1, [3, 4]); D.ring(g, x, y, 56, 'rgba(255,255,255,.3)', 1, [3, 4]); g.strokeStyle = '#d8e2f0'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 45, -Math.PI / 2, -Math.PI / 2 + s.ang, s.ang < 0); g.stroke(); }
      if (R.step >= 2) D.ring(g, s.lx, s.ly, 40, '#d8e2f0', 2.5);
    },
    bot(R, t) {
      const s = R.s, [sx, sy] = this.sway({ t: t + 0.18 }), x = s.px + sx, y = s.py + sy;
      if (R.step === 0) return { down: s.lift < 0.63, x, y: y + 26 };
      if (R.step === 1) { s.ba = (s.ba ?? 0) + 0.06; return { down: true, x: x + Math.cos(s.ba) * 45, y: y + Math.sin(s.ba) * 45 }; }
      return { down: false, x: 0, y: 0, act: dist(x, y, s.lx, s.ly) < 2.5 ? 'close' : null };
    },
  },
  // 28 --------------------------------------------------------------------------------------------
  {
    id: 'ulcer-clip', name: 'Stomach ulcer bleed', spec: 'gut', view: 'scope', diff: 2, time: 55,
    goal: 'Close a small bleeding vessel in an ulcer with two clips', sig: 'clip across: turn each clip square to the vessel before closing it',
    steps: ['First clip', 'Second clip'],
    init(R) { const s = R.s; s.va = R.rng.range(0, Math.PI); s.vx = CX + R.rng.range(-20, 20); s.vy = CY + R.rng.range(-20, 20); s.clips = []; s.ang = 0; s.cx = 290; s.cy = 470; s.mode = 'turn';
      R.actions = [{ id: 'turn', label: 'Turn' }, { id: 'move', label: 'Move' }, { id: 'close', label: 'Close' }]; R.setStep(0, 'Turn mode: drag around to turn the clip square across the vessel. Move mode: drag it on. Then Close.'); },
    targets(R) { const s = R.s, ca = Math.cos(s.va), sa = Math.sin(s.va); return [[s.vx - ca * 16, s.vy - sa * 16], [s.vx + ca * 16, s.vy + sa * 16]]; },
    update(R, dt, I) {
      const s = R.s;
      if (I.act === 'turn') s.mode = 'turn'; if (I.act === 'move') s.mode = 'move';
      if (I.down) { if (s.mode === 'turn') s.ang = Math.atan2(I.y - s.cy, I.x - s.cx); else { s.cx = lerp(s.cx, I.x, 0.3); s.cy = lerp(s.cy, I.y, 0.3); } }
      if (I.act === 'close') {
        const tg = this.targets(R).filter((_, i) => !s.clips.some((c) => c.i === i)); let bi = -1, bd = 1e9; this.targets(R).forEach((p, i) => { if (s.clips.some((c) => c.i === i)) return; const d = dist(p[0], p[1], s.cx, s.cy); if (d < bd) { bd = d; bi = i; } });
        void tg; const perp = Math.abs(Math.cos(angDiff(s.ang, s.va))), q = (1 - smooth(0.08, 0.5, perp)) * (1 - smooth(5, 22, bd));
        if (bd > 30) { R.pop('Not on the vessel', 'bad'); R.play('bump'); return; }
        s.clips.push({ i: bi, x: s.cx, y: s.cy, a: s.ang, q }); R.play('tick'); s.cx = 290; s.cy = 470; s.mode = 'turn';
        if (s.clips.length === 1) R.setStep(1, 'Now the second clip on the other side of the bleeding point.');
        else R.finish(weigh([[s.clips.reduce((a, c) => a + c.q, 0) / 2, 9], [1 - R.t / 55, 1]]), s.clips.every((c) => c.q > 0.6) ? 'Bleeding stopped: both clips square across the vessel.' : 'One clip sits at an angle and may slip.');
      }
      R.partial = s.clips.length * 30;
    },
    draw(R, g, D) {
      const s = R.s, ca = Math.cos(s.va), sa = Math.sin(s.va);
      g.fillStyle = '#e2a088'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill(); folds(g, R, 'rgba(255,235,225,.18)');
      g.fillStyle = '#f0e6d0'; g.beginPath(); g.ellipse(s.vx, s.vy, 66, 52, s.va, 0, TAU); g.fill(); g.strokeStyle = '#c87868'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = '#8a1a20'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(s.vx - ca * 44, s.vy - sa * 44); g.lineTo(s.vx + ca * 44, s.vy + sa * 44); g.stroke();
      if (s.clips.length < 2) D.bleedSpot(g, s.vx, s.vy, R.t, 7);
      for (const p of this.targets(R)) D.ring(g, p[0], p[1], 6, 'rgba(255,255,255,.4)', 1, [2, 3]);
      for (const c of s.clips) D.clipTool(g, c.x, c.y, c.a + Math.PI / 2, 0, '#b8c4d4');
      if (s.clips.length < 2 && !R.done) { D.clipTool(g, s.cx, s.cy, s.ang + Math.PI / 2, 1, '#dfe6f0'); if (s.mode === 'turn') D.ring(g, s.cx, s.cy, 30, 'rgba(255,255,255,.3)', 1, [3, 4]); D.label(g, s.mode === 'turn' ? 'turning' : 'moving', s.cx, s.cy + 42, D.C.txt, 10); }
    },
    bot(R, t) {
      const s = R.s, tgt = this.targets(R).find((_, i) => !s.clips.some((c) => c.i === i)); if (!tgt) return null;
      const want = s.va + Math.PI / 2, perp = Math.abs(Math.cos(angDiff(s.ang, s.va)));
      if (s.mode === 'turn') { if (perp < 0.04) return { down: false, x: 0, y: 0, act: 'move' }; return { down: true, x: s.cx + Math.cos(want) * 40, y: s.cy + Math.sin(want) * 40 }; }
      const d = dist(tgt[0], tgt[1], s.cx, s.cy); if (d < 3) { s.wait = (s.wait || 0) + 1; if (s.wait > 15) { s.wait = 0; return { down: false, x: 0, y: 0, act: 'close' }; } return { down: false, x: 0, y: 0 }; }
      return { down: true, x: tgt[0], y: tgt[1] };
    },
  },
  // 29 --------------------------------------------------------------------------------------------
  {
    id: 'gallstones', scene: 'abdomen', name: 'Bile duct stones', spec: 'gut', view: 'xray', diff: 2, time: 70,
    goal: 'Catch stones in the bile duct with a wire basket and pull them out', sig: 'basket timing: open past a stone, close round it, crush the big one',
    steps: ['Catch and remove'],
    init(R) {
      const s = R.s; s.pts = bezierPts([180, 540], [R.rng.range(120, 240), 430], [R.rng.range(120, 240), 260], [R.rng.range(140, 220), 140], 40);
      s.stones = [{ u: 0.4, r: 9 }, { u: 0.58, r: 15, big: true }, { u: 0.75, r: 10 }].map((q) => ({ ...q, u: q.u + R.rng.range(-0.03, 0.03), in: false, out: false, crushed: false }));
      s.u = 0.06; s.open = false; s.got = null; s.jams = 0; s.crush = 0;
      R.actions = [{ id: 'open', label: 'Open', hold: true }, { id: 'crush', label: 'Crush', hold: true }];
      R.setStep(0, 'Slide the basket up the duct past a stone, hold Open, drag back over it, then let go to close round it. Pull it out at the bottom.');
    },
    update(R, dt, I) {
      const s = R.s; const wasOpen = s.open; s.open = !!I.held.open;
      if (I.down) { const n = nearest(s.pts, I.x, I.y); if (n.d < 60) s.u = clamp(lerp(s.u, n.u, 0.25), 0.03, 0.95); }
      for (const st of s.stones) if (!st.in && !st.out) st.u += Math.sin(R.t * 1.3 + st.r) * dt * 0.004;
      if (wasOpen && !s.open && !s.got) { const st = s.stones.find((q) => !q.out && !q.in && q.u < s.u && q.u > s.u - 0.07); if (st) { st.in = true; s.got = st; R.play('tick'); R.pop('Caught'); } }
      if (s.open && s.got) { s.got.in = false; s.got = null; }
      if (s.got) {
        s.got.u = s.u - 0.035;
        if (s.got.big && !s.got.crushed) { if (I.held.crush) { s.crush += dt; if (s.crush > 1.5) { s.got.crushed = true; s.got.r = 8; R.play('step'); R.pop('Crushed'); } } if (s.u < 0.12) { s.u = 0.12; if (!s.jamT) { s.jams++; s.jamT = 1; R.pop('Too big: crush it first', 'bad'); R.play('bump'); } } else s.jamT = 0; }
        if (s.u <= 0.06) { s.got.out = true; s.got.in = false; s.got = null; R.play('step'); R.burst(180, 520, 8, '#e8e2d0', 30); }
      }
      const out = s.stones.filter((q) => q.out).length; R.partial = out * 25;
      if (out === 3) R.finish(weigh([[1, 6], [1 - s.jams / 3, 2], [1 - R.t / 70, 2]]), 'Duct clear: bile flows again.');
      R.meter = s.got && s.got.big && !s.got.crushed ? { label: 'Crush', v: s.crush / 1.5, lo: 1, hi: 1 } : null;
    },
    draw(R, g, D) {
      const s = R.s; g.lineCap = 'round'; D.vesselTree(g, s.pts, 30, 0.6, R.seed + 9);
      g.strokeStyle = 'rgba(50,50,54,.35)'; g.lineWidth = 20; g.beginPath(); g.moveTo(s.pts[30][0], s.pts[30][1]); g.lineTo(s.pts[30][0] + 70, s.pts[30][1] - 40); g.stroke();
      for (const st of s.stones) if (!st.out) { const [x, y] = pointAt(s.pts, st.u); g.fillStyle = 'rgba(230,228,220,.9)'; g.beginPath(); g.arc(x, y, st.r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(40,40,40,.4)'; g.stroke(); }
      const sp = []; for (let k = 0; k <= 10; k++) sp.push(pointAt(s.pts, s.u * k / 10)); g.strokeStyle = '#1a1a1c'; g.lineWidth = 2.5; D.poly(g, sp.map((p) => [p[0], p[1]]), false); g.stroke();
      const [bx, by, a] = pointAt(s.pts, s.u), w = s.open ? 16 : 5; g.strokeStyle = '#141416'; g.lineWidth = 1.6;
      for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(bx, by); const [mx, my] = pointAt(s.pts, s.u - 0.035); g.quadraticCurveTo(mx + Math.cos(a + Math.PI / 2) * w * k * 0.5, my + Math.sin(a + Math.PI / 2) * w * k * 0.5, ...pointAt(s.pts, s.u - 0.07).slice(0, 2)); g.stroke(); }
    },
    bot(R, t) {
      const s = R.s, ph = s.ph || 'go';
      if (s.got) { if (s.got.big && !s.got.crushed) return { down: false, x: 0, y: 0, held: { crush: true } }; const [x, y] = pointAt(s.pts, Math.max(0.03, s.u - 0.08)); return { down: true, x, y }; }
      const st = s.stones.filter((q) => !q.out).sort((a, b) => a.u - b.u)[0]; if (!st) return null;
      if (ph === 'go') { const [x, y] = pointAt(s.pts, st.u + 0.06); if (Math.abs(s.u - (st.u + 0.05)) < 0.01) { s.ph = 'open'; s.pt = t; } return { down: true, x, y }; }
      if (ph === 'open') { if (t - s.pt > 0.4) { s.ph = 'back'; } return { down: false, x: 0, y: 0, held: { open: true } }; }
      if (ph === 'back') { const want = st.u + 0.035, [x, y] = pointAt(s.pts, want); if (Math.abs(s.u - want) < 0.008) { s.ph = 'close'; s.pt = t; } return { down: true, x, y, held: { open: true } }; }
      if (t - s.pt > 0.3) s.ph = 'go'; return { down: false, x: 0, y: 0 };
    },
  },
  // 30 --------------------------------------------------------------------------------------------
  {
    id: 'gallbladder', name: 'Gallbladder removal', spec: 'gut', view: 'scope', diff: 3, time: 75,
    goal: 'Take out an inflamed gallbladder through a keyhole without harming the main bile duct', sig: 'safety check: clear the fat until you can tell which tubes really go into the gallbladder',
    steps: ['Clear the fat', 'Clip the right tubes', 'Peel it free'],
    init(R) {
      const s = R.s; s.flip = R.rng.sign();
      s.tubes = [{ id: 'duct', pts: [[CX + s.flip * 10, 330], [CX - s.flip * 40, 420]], ok: true }, { id: 'artery', pts: [[CX + s.flip * 30, 320], [CX + s.flip * 90, 250]], ok: true }, { id: 'cbd', pts: [[CX - s.flip * 120, 380], [CX + s.flip * 120, 470]], ok: false }];
      s.G = grid(60, 270, 240, 220, 32).setMask((x, y) => dist(x, y, CX, 380) < 100); s.clips = []; s.peel = 0; s.tear = 0; s.spd = 0;
      R.setStep(0, 'Drag to clear the fatty tissue until you can see each tube clearly.');
    },
    update(R, dt, I) {
      const s = R.s, cov = s.G.cover(0.9);
      if (R.step === 0) { if (I.down) s.G.add(I.x, I.y, 24, dt * 3, 1, true); if (cov > 0.85) { R.setStep(1, 'Clip only the two tubes that run into the gallbladder. The big tube passing underneath must stay open.'); R.actions = [{ id: 'done', label: 'Done' }]; } }
      else if (R.step === 1) {
        if (I.tap) { let best = null, bd = 16; for (const tb of s.tubes) { const n = nearest(tb.pts, I.tap.x, I.tap.y); if (n.d < bd) { bd = n.d; best = tb; } } if (best && !s.clips.find((c) => c.id === best.id)) { if (!best.ok) { R.fail('clipped the main bile duct'); return; } s.clips.push({ id: best.id, x: I.tap.x, y: I.tap.y }); R.play('tick'); } }
        if (s.clips.length === 2 || I.act === 'done') { s.clipQ = s.clips.length / 2; R.setStep(2, 'Drag along the dashed line to peel it off the liver. Smooth and steady.'); R.actions = []; }
      } else {
        const line = [[70, 210], [290, 210]];
        if (I.down) { const n = nearest(line, I.x, I.y); if (n.d < 40 && n.u > s.peel - 0.05) { const du = Math.max(0, n.u - s.peel); s.spd = lerp(s.spd, (du * 220) / dt, 0.08); s.peel = Math.max(s.peel, n.u); if (s.spd > 120) { s.tear += dt; } } }
        if (s.peel > 0.97) R.finish(weigh([[s.clipQ, 5], [1 - smooth(0.2, 1.5, s.tear), 3], [1 - R.t / 75, 2]]) * (s.clipQ < 1 ? 0.6 : 1), s.clipQ < 1 ? 'A tube was left unclipped and will leak.' : s.tear > 0.5 ? 'Out, but the liver bed oozed where you pulled fast.' : 'Out cleanly, main duct untouched.');
      }
      R.partial = R.step * 18;
      R.meter = R.step === 0 ? { label: 'Cleared', v: cov, lo: 0.85, hi: 1 } : R.step === 2 ? { label: 'Peel speed', v: clamp(s.spd / 160, 0, 1), lo: 0.1, hi: 0.75 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#c86a58'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      g.fillStyle = '#7a2a2a'; g.beginPath(); g.ellipse(CX, 170, 200, 80, 0, 0, TAU); g.fill();
      g.fillStyle = '#7aa070'; g.beginPath(); g.ellipse(CX + s.flip * 50, 260 + (R.step === 2 ? s.peel * 30 : 0), 70, 44, s.flip * 0.4, 0, TAU); g.fill(); D.glow(g, CX + s.flip * 30, 245, 30, 'rgba(230,255,220,');
      for (const tb of s.tubes) { D.tube(g, tb.pts, tb.id === 'cbd' ? 16 : 9, tb.id === 'artery' ? '#c04040' : '#8ab070', 'rgba(60,40,30,.4)'); }
      D.drawGrid(g, s.G, (v, m) => (m && v < 0.9 ? [236, 206, 120, Math.floor((1 - v) * 245)] : [0, 0, 0, 0]));
      for (const c of s.clips) D.clipTool(g, c.x, c.y, 0.5, 0, '#dfe6f0');
      if (R.step === 2) { g.setLineDash([5, 4]); g.strokeStyle = D.C.amber; g.lineWidth = 2; g.beginPath(); g.moveTo(70, 210); g.lineTo(290, 210); g.stroke(); g.setLineDash([]); g.strokeStyle = D.C.ok; g.lineWidth = 3; g.beginPath(); g.moveTo(70, 210); g.lineTo(70 + 220 * s.peel, 210); g.stroke(); }
      if (R.I && R.I.down) D.grasper(g, R.I.x, R.I.y, 0.6, 0.3);
    },
    bot(R, t) {
      const s = R.s, G = s.G, n = G.n;
      if (R.step === 0) { let best = null, bd = 1e9; const bx = s.bx ?? CX, by = s.by ?? 380; for (let k = 0; k < n * n; k++) if (G.mask[k] && G.v[k] < 0.9) { const d = dist(G.cx(k), G.cy(k), bx, by); if (d < bd) { bd = d; best = k; } } if (best === null) return null; s.bx = lerp(bx, G.cx(best), 0.12); s.by = lerp(by, G.cy(best), 0.12); return { down: true, x: s.bx, y: s.by }; }
      if (R.step === 1) { const tb = s.tubes.find((q) => q.ok && !s.clips.find((c) => c.id === q.id)); if (!tb) return { down: false, x: 0, y: 0, act: 'done' }; const [x, y] = [(tb.pts[0][0] * 0.4 + tb.pts[1][0] * 0.6), (tb.pts[0][1] * 0.4 + tb.pts[1][1] * 0.6)]; s.ph = (s.ph || 0) + 1; return { down: s.ph % 30 < 6, x, y }; }
      if (!s.t2) s.t2 = t; const u = clamp((t - s.t2 - 0.3) * 0.38, 0, 1); return { down: true, x: 70 + 220 * u, y: 210 };
    },
  },
  // 31 --------------------------------------------------------------------------------------------
  {
    id: 'oesophagus', name: 'Oesophagus stretch', spec: 'gut', view: 'scope', diff: 2, time: 70,
    goal: 'Gently widen a narrowed food pipe with a balloon, size by size', sig: 'swallow waves: the patient swallows against the balloon, so pause through each one',
    steps: ['Size 1', 'Size 2', 'Size 3'],
    init(R) { const s = R.s; s.size = 0; s.hold = 0; s.nextSw = 3.2; s.sw = 0; s.pain = 0; s.skip = 0; R.actions = [{ id: 'inf', label: 'Inflate', hold: true }, { id: 'up', label: 'Next size' }]; R.setStep(0, 'Hold Inflate for 3 seconds at each size. Let go when SWALLOW shows, then carry on.'); },
    update(R, dt, I) {
      const s = R.s; s.nextSw -= dt; s.sw = Math.max(0, s.sw - dt);
      if (s.nextSw <= 0) { s.sw = 1.1; s.nextSw = R.rng.range(3.2, 4.6); }
      const warn = s.nextSw < 0.7 || s.sw > 0;
      if (I.held.inf) { s.hold += dt; if (s.sw > 0) { s.pain += dt; R.shake = 0.3; if (s.pain > 1.6) { R.fail('the swallow against the balloon tore the lining'); return; } } }
      if (I.act === 'up') { if (s.hold < 3) { s.skip++; R.pop('Skipped ahead too soon', 'bad'); } s.size++; s.hold = 0; R.play('tick'); if (s.size < 3) R.setStep(s.size, 'Next size up. Same again: 3 seconds, pausing for swallows.'); else R.finish(weigh([[1 - s.pain / 1.6, 5], [1 - s.skip / 2, 4], [1 - R.t / 70, 1]]) * (1 - 0.3 * Math.min(2, s.skip)), s.skip ? 'Widened, but skipping sizes risks a tear.' : 'Food pipe widened gently, size by size.'); }
      if (s.size < 3) R.say(warn ? 'SWALLOW coming: let go!' : s.hold >= 3 ? 'Good. Tap Next size.' : 'Hold Inflate.');
      R.partial = s.size * 20; R.meter = { label: 'This size', v: s.hold / 3, lo: 1, hi: 1 };
    },
    draw(R, g, D) {
      const s = R.s, inf = R.I && R.I.held.inf ? 1 : 0, sq = s.sw > 0 ? Math.sin((1 - s.sw / 1.1) * Math.PI) : 0;
      g.fillStyle = '#e8b0a0'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      for (let k = 0; k < 7; k++) { g.strokeStyle = 'rgba(255,235,225,.22)'; g.lineWidth = 6; g.beginPath(); g.arc(CX, CY, 150 - k * 18 - sq * 12, 0, TAU); g.stroke(); }
      const open = 30 + s.size * 14 + (s.hold / 3) * 10 - sq * 14; g.fillStyle = '#1a0604'; g.beginPath(); g.arc(CX, CY, Math.max(10, open), 0, TAU); g.fill();
      if (inf) { g.fillStyle = 'rgba(160,200,255,.45)'; g.beginPath(); g.arc(CX, CY, open + 6, 0, TAU); g.fill(); }
      if (s.nextSw < 0.7 || s.sw > 0) D.label(g, 'SWALLOW', CX, 150, D.C.bad, 20);
      D.label(g, `${12 + s.size * 3} mm`, 300, 470, D.C.txt, 13);
    },
    bot(R, t) {
      const s = R.s, warn = s.nextSw < 0.95 || s.sw > 0;
      if (t < (s.wait || 0)) return null;
      if (s.hold >= 3.05) { s.wait = t + 0.6; return { down: false, x: 0, y: 0, act: 'up' }; }
      return { down: false, x: 0, y: 0, held: warn ? {} : { inf: true } };
    },
  },
  // 32 --------------------------------------------------------------------------------------------
  {
    id: 'bowel-join', name: 'Bowel join', spec: 'gut', view: 'open', diff: 2, time: 60,
    goal: 'Join two ends of bowel with a round stapler and check it doesn\'t leak', sig: 'align, squeeze, fire, then an air test to find any leak',
    steps: ['Line up', 'Squeeze and fire', 'Leak test'],
    init(R) { const s = R.s; s.hx = CX; s.hy = 400; s.ax = CX + R.rng.range(-80, 80); s.ay = 230; s.comp = 0; s.leaks = []; R.setStep(0, 'Drag the small anvil end down onto the stapler head until the rings line up.'); },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) { if (I.down) { s.ax = lerp(s.ax, I.x, 0.3); s.ay = lerp(s.ay, I.y, 0.3); } if (!I.down && dist(s.ax, s.ay, s.hx, s.hy) < 14 && R.I.released) { s.align = 1 - smooth(1, 12, dist(s.ax, s.ay, s.hx, s.hy)); s.ax = s.hx; s.ay = s.hy; R.setStep(1, 'Hold Squeeze to press the ends together. Stop in the green, then Fire.'); R.actions = [{ id: 'sq', label: 'Squeeze', hold: true }, { id: 'fire', label: 'Fire' }]; } }
      else if (R.step === 1) {
        if (I.held.sq) { s.comp += dt * 0.3; if (s.comp > 1) { R.fail('crushed the bowel ends'); return; } }
        if (I.act === 'fire') { s.cq = 1 - smooth(0.06, 0.25, Math.abs(s.comp - 0.68)); const n = Math.round((1 - s.cq * 0.7 - s.align * 0.3) * 4); for (let k = 0; k < n; k++) { const a = R.rng.range(0, TAU); s.leaks.push({ x: s.hx + Math.cos(a) * 46, y: s.hy + Math.sin(a) * 46, on: true }); } R.play('step'); R.setStep(2, s.leaks.length ? 'Air test: bubbles show leaks. Tap each one to add a stitch.' : 'Air test: no bubbles. Tap Finish.'); R.actions = [{ id: 'fin', label: 'Finish' }]; }
      } else {
        if (I.tap) { const l = s.leaks.find((q) => q.on && dist(I.tap.x, I.tap.y, q.x, q.y) < 22); if (l) { l.on = false; R.play('tick'); } }
        if (I.act === 'fin') { const open = s.leaks.filter((l) => l.on).length; R.finish(weigh([[s.align, 3], [s.cq, 4], [1 - open / 2, 3]]) - open * 15, open ? 'It still leaks: that needs fixing before closing.' : s.leaks.length ? 'Leaks found and stitched. Sealed.' : 'Perfect join, no leaks.'); }
      }
      R.partial = R.step * 20;
      R.meter = R.step === 1 ? { label: 'Squeeze', v: s.comp, lo: 0.6, hi: 0.78 } : null;
    },
    draw(R, g, D) {
      const s = R.s;
      g.fillStyle = '#e2a8a0'; g.beginPath(); g.ellipse(s.hx, s.hy + 60, 60, 110, 0, 0, TAU); g.fill();
      g.fillStyle = '#e8b4ac'; g.beginPath(); g.ellipse(s.ax, s.ay - 50, 54, 96, 0, 0, TAU); g.fill();
      D.ring(g, s.hx, s.hy, 46, '#a06a64', 10); D.ring(g, s.hx, s.hy, 46, '#c4ccd6', 3);
      g.fillStyle = '#dfe6f0'; g.beginPath(); g.arc(s.ax, s.ay, 40, 0, TAU); g.fill(); g.strokeStyle = '#8a929c'; g.lineWidth = 2; g.stroke(); D.glow(g, s.ax - 12, s.ay - 12, 16, 'rgba(255,255,255,');
      if (R.step === 1) { const k = s.comp; g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 2; g.beginPath(); g.arc(s.hx, s.hy, 46 - k * 6, 0, TAU); g.stroke(); }
      if (R.step === 2) for (const l of s.leaks) { if (l.on) { for (let k = 0; k < 3; k++) D.ring(g, l.x + k * 4, l.y - ((R.t * 30 + k * 10) % 30), 4, 'rgba(220,240,255,.8)', 1.5); } else { g.strokeStyle = '#3a6aff'; g.lineWidth = 2; g.beginPath(); g.moveTo(l.x - 6, l.y); g.lineTo(l.x + 6, l.y); g.stroke(); } }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const d = dist(s.ax, s.ay, s.hx, s.hy); return { down: d > 2, x: s.hx, y: s.hy }; }
      if (R.step === 1) { if (s.comp >= 0.64) return { down: false, x: 0, y: 0, act: 'fire' }; return { down: false, x: 0, y: 0, held: { sq: true } }; }
      const l = s.leaks.find((q) => q.on); if (!l) return { down: false, x: 0, y: 0, act: 'fin' }; s.ph = (s.ph || 0) + 1; return { down: s.ph % 24 < 6, x: l.x, y: l.y };
    },
  },
  // 33 --------------------------------------------------------------------------------------------
  {
    id: 'coin', name: 'Swallowed coin', spec: 'gut', view: 'scope', diff: 1, time: 50,
    goal: 'Grab a stuck coin by its edge and ease it back up the food pipe', sig: 'match the angle: the jaws only hold if they meet the tilted coin edge-on',
    steps: ['Grab the edge', 'Ease it out'],
    init(R) { const s = R.s; s.tilt = R.rng.range(-1, 1); s.ang = 0; s.p = 0; s.scr = 0; s.spd = 0; R.actions = [{ id: 'grab', label: 'Grab' }]; R.setStep(0, 'Drag around to turn the jaws until they line up with the coin\'s edge, then tap Grab.'); },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) { if (I.down) s.ang = Math.atan2(I.y - CY, I.x - CX); if (I.act === 'grab') { const d = Math.abs(angDiff(s.ang, s.tilt)), dd = Math.min(d, Math.PI - d); if (dd < 0.15) { s.gq = 1 - smooth(0.04, 0.15, dd); R.setStep(1, 'Drag down to pull it up. Slow down at the three tight rings.'); R.actions = []; R.play('step'); } else { R.pop('Slipped off', 'bad'); R.play('bump'); s.slips = (s.slips || 0) + 1; } } }
      else { if (I.down && !I.pressed && I.dy > 0) { const dy = Math.min(I.dy, 12); s.p = Math.min(1, s.p + dy / 700); s.spd = lerp(s.spd, dy / dt, 0.1); } else s.spd = lerp(s.spd, 0, 0.1);
        const tight = [0.25, 0.55, 0.85].some((u) => Math.abs(s.p - u) < 0.05); if (tight && s.spd > 90) { s.scr += dt; if (R.rng() < dt * 4) R.pop('Scraping', 'bad'); }
        if (s.p >= 1) R.finish(weigh([[s.gq, 3], [1 - (s.slips || 0) / 3, 2], [1 - smooth(0.1, 1.2, s.scr), 5]]) * Math.max(0.3, 1 - 0.25 * (s.slips || 0)) * (0.5 + 0.5 * s.gq), s.scr > 0.4 ? 'Out, with some scraping on the way.' : 'Coin out without a scratch.'); }
      R.partial = R.step * 10 + s.p * 25;
      R.meter = R.step === 1 ? { label: 'Speed', v: clamp(s.spd / 180, 0, 1), lo: 0, hi: 0.5 } : null;
    },
    draw(R, g, D) {
      const s = R.s, z = (s.p * 3) % 1;
      g.fillStyle = '#e8b0a0'; g.beginPath(); g.arc(CX, CY, 166, 0, TAU); g.fill();
      for (let k = 0; k < 6; k++) { const r = 160 - k * 26 + z * 26; g.strokeStyle = 'rgba(255,235,225,.22)'; g.lineWidth = 6; g.beginPath(); g.arc(CX, CY, r, 0, TAU); g.stroke(); }
      const tight = [0.25, 0.55, 0.85].map((u) => 1 - smooth(0.02, 0.08, Math.abs(s.p - u))).reduce((a, b) => Math.max(a, b), 0); if (tight > 0) { g.strokeStyle = `rgba(150,60,50,${tight * 0.6})`; g.lineWidth = 30; g.beginPath(); g.arc(CX, CY, 120, 0, TAU); g.stroke(); }
      g.save(); g.translate(CX, CY); g.rotate(s.tilt); g.fillStyle = '#c8a050'; g.beginPath(); g.ellipse(0, 0, 54, 20, 0, 0, TAU); g.fill(); g.fillStyle = '#e8c878'; g.beginPath(); g.ellipse(0, -4, 48, 15, 0, 0, TAU); g.fill(); g.restore();
      D.grasper(g, CX + Math.cos(s.ang) * 56, CY + Math.sin(s.ang) * 56, s.ang + Math.PI / 2, R.step === 0 ? 0.8 : 0.1);
      if (R.step === 0) D.ring(g, CX, CY, 56, 'rgba(255,255,255,.25)', 1, [3, 4]);
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const d = Math.abs(angDiff(s.ang, s.tilt)); if (d < 0.03 && (s.ok = s.ok || t) && t - s.ok > 0.4) return { down: false, x: 0, y: 0, act: 'grab' }; return { down: true, x: CX + Math.cos(s.tilt) * 60, y: CY + Math.sin(s.tilt) * 60 }; }
      const tight = [0.25, 0.55, 0.85].some((u) => Math.abs(s.p + 0.03 - u) < 0.07); s.by = (s.by ?? 200) + (tight ? 0.9 : 2.6); if (s.by > 500) s.by = 200; return { down: s.by > 203, x: CX, y: s.by };
    },
  },
];

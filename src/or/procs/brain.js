// Brain & nerves
import { clamp, lerp, dist, smooth, nearest, pointAt, bezierPts, weigh, TAU, angDiff, grid, inPoly, blobPts } from '../kit.js';

export const BRAIN = [
  // 9 ---------------------------------------------------------------------------------------------
  {
    id: 'stroke-clot', scene: 'head', name: 'Stroke clot removal', spec: 'brain', view: 'xray', diff: 2, time: 60,
    goal: 'Catch a clot in a brain artery with a mesh stent and draw it out', sig: 'unsheath across the clot, wait for it to grip, then pull slow',
    steps: ['Cross the clot', 'Unsheath', 'Let it grip', 'Pull back'],
    init(R) {
      const s = R.s; s.pts = bezierPts([40, 300], [R.rng.range(110, 150), R.rng.range(180, 260)], [R.rng.range(210, 250), R.rng.range(360, 440)], [330, 330], 40);
      s.c0 = R.rng.range(0.42, 0.5); s.c1 = s.c0 + 0.12; s.tip = 0.15; s.sheath = 0.15; s.grip = 0; s.cu = 0; s.frag = 0; s.waitOk = 1; s.spd = 0;
      R.actions = [{ id: 'push', label: 'Push', hold: true }]; R.setStep(0, 'Hold Push to thread the catheter through the clot. Stop a little past its far end.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.held.push) { s.tip += dt * 0.11; s.sheath = s.tip; if (s.tip > s.c1 + 0.1) R.fail('the wire pushed too far into a small branch'); }
        else if (s.tip > s.c1) { R.setStep(1, 'Hold Unsheath. The stent opens as the catheter backs off. Let go once it spans the whole clot.'); R.actions = [{ id: 'un', label: 'Unsheath', hold: true }]; }
      } else if (R.step === 1) {
        if (I.held.un) s.sheath = Math.max(0.1, s.sheath - dt * 0.09);
        else if (s.sheath < s.tip - 0.04) { s.span = s.sheath < s.c0 ? 1 : 1 - smooth(0, 0.06, s.sheath - s.c0); s.tipOk = 1 - smooth(0.04, 0.12, s.tip - s.c1); R.setStep(2, 'Wait while the stent grips the clot.'); R.actions = [{ id: 'pull', label: 'Pull' }]; }
      } else if (R.step === 2) {
        s.grip = Math.min(1, s.grip + dt / 3);
        if (I.act === 'pull' || I.down) { if (s.grip < 1) { s.waitOk = s.grip; R.pop('Too soon: it slipped a bit', 'bad'); } R.setStep(3, 'Drag left, slowly, to draw the clot back into the catheter.'); R.actions = []; }
        else if (s.grip >= 1) R.say('Gripped. Tap Pull, then drag left slowly.');
      } else {
        if (I.down) { const v = Math.max(0, -I.dx) / dt; s.spd = lerp(s.spd, v, 0.08); s.cu = Math.min(1, s.cu + Math.max(0, -I.dx) / 260); if (s.spd > 95 && R.rng() < dt * 2.5) { s.frag++; R.pop('A piece broke off', 'bad'); R.play('bump'); } }
        if (s.cu >= 1) { const flow = 1 - smooth(0, 3, s.frag); R.finish(weigh([[s.span, 3], [s.tipOk, 1], [s.waitOk, 2], [flow, 4]]) * (0.25 + 0.75 * s.span * s.waitOk), flow > 0.6 && s.span > 0.7 ? 'Blood flows to the brain again.' : 'Some of the clot stayed behind.'); }
      }
      R.partial = R.step * 15 + s.cu * 20;
      R.meter = R.step === 2 ? { label: 'Grip', v: s.grip, lo: 1, hi: 1 } : R.step === 3 ? { label: 'Pull speed', v: clamp(s.spd / 140, 0, 1), lo: 0.1, hi: 0.68 } : null;
    },
    draw(R, g, D) {
      const s = R.s, back = R.step === 3 ? s.cu * 0.4 : 0;
      g.lineCap = 'round'; D.vesselTree(g, s.pts, 18, R.done ? 0.85 : 0.3, R.seed + 5);
      if (!R.done) { g.strokeStyle = 'rgba(40,40,44,.6)'; g.lineWidth = 18; D.poly(g, s.pts.filter((_, i) => i / 40 <= s.c0 - back), false); g.stroke(); }
      const seg = (u0, u1, w, col) => { const p = []; for (let k = 0; k <= 12; k++) p.push(pointAt(s.pts, lerp(u0, u1, k / 12))); g.strokeStyle = col; g.lineWidth = w; D.poly(g, p.map((q) => [q[0], q[1]]), false); g.stroke(); };
      if (!R.done) seg(s.c0 - back, s.c1 - back, 16, '#141416');
      if (R.step >= 1) { seg(Math.max(s.sheath, s.c0 - 0.2) - back, s.tip - back, 10 + s.grip * 4, 'rgba(230,230,235,.45)'); for (let u = s.sheath; u < s.tip; u += 0.012) { const [x, y, a] = pointAt(s.pts, u - back); g.strokeStyle = 'rgba(20,20,22,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + Math.cos(a + 1) * 6, y + Math.sin(a + 1) * 6); g.lineTo(x - Math.cos(a + 1) * 6, y - Math.sin(a + 1) * 6); g.stroke(); } }
      seg(0, s.sheath - back, 4, '#0b0b0c'); const [tx, ty] = pointAt(s.pts, s.tip - back); D.dot(g, tx, ty, 3, '#0b0b0c');
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) return { down: false, x: 0, y: 0, held: s.tip < s.c1 + 0.02 ? { push: true } : {} };
      if (R.step === 1) return { down: false, x: 0, y: 0, held: s.sheath > s.c0 - 0.01 ? { un: true } : {} };
      if (R.step === 2) return { down: false, x: 0, y: 0, act: s.grip >= 1 ? 'pull' : null };
      s.bx = (s.bx ?? 300) - 0.9; if (s.bx < 60) s.bx = 300; return { down: s.bx < 299, x: s.bx, y: 420 };
    },
  },
  // 10 --------------------------------------------------------------------------------------------
  {
    id: 'coils', scene: 'head', name: 'Aneurysm coils', spec: 'brain', view: 'xray', diff: 2, time: 60, offset: false,
    goal: 'Pack a weak bulge in a brain artery with soft coils so it can\'t burst', sig: 'packing puzzle: fit big, medium and small coils into an odd shape',
    steps: ['Frame coil', 'Fill', 'Finish'],
    init(R) {
      const s = R.s, n = 9; s.n = n; s.cs = 26; s.x0 = 180 - (n * s.cs) / 2; s.y0 = 170;
      const blob = blobPts(180, 170 + 4.2 * s.cs, s.cs * 3.6, R.seed * 13 + 5, 28, 0.2);
      s.cells = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = s.x0 + (i + 0.5) * s.cs, y = s.y0 + (j + 0.5) * s.cs; s.cells.push({ i, j, x, y, sac: inPoly(blob, x, y) && j < n - 1, art: j === n - 1, fill: 0 }); }
      const neck = s.cells.filter((c) => c.j === n - 2 && c.sac); for (const c of s.cells) if (c.j === n - 1) c.art = true;
      s.neckI = neck.map((c) => c.i); for (const c of s.cells) if (c.j === n - 1 && !s.neckI.includes(c.i)) c.art = false;
      for (const c of s.cells) if (c.j === n - 1 && c.art) c.art = true;
      s.size = 3; s.spill = 0; s.placed = 0; s.first = null; s.total = s.cells.filter((c) => c.sac).length;
      R.actions = [{ id: 'L', label: 'Big' }, { id: 'M', label: 'Med' }, { id: 'S', label: 'Small' }, { id: 'done', label: 'Done' }];
      R.setStep(0, 'Start with a big frame coil: tap where it fits inside the bulge.');
    },
    shape(size) { return size === 3 ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] : size === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]; },
    cell(R, i, j) { const s = R.s; return i < 0 || j < 0 || i >= s.n || j >= s.n ? null : s.cells[j * s.n + i]; },
    fits(R, ci, cj, size) {
      let spill = 0; for (const [a, b] of this.shape(size)) { const c = this.cell(R, ci + a, cj + b); if (!c || c.fill) return -1; if (!c.sac) { if (c.art) spill++; else return -1; } } return spill;
    },
    place(R, ci, cj, size) {
      const s = R.s, f = this.fits(R, ci, cj, size); if (f < 0) { R.pop("Won't fit there", 'small'); R.play('bump'); return; }
      for (const [a, b] of this.shape(size)) { const c = this.cell(R, ci + a, cj + b); c.fill = c.sac ? size : -1; }
      if (f) { s.spill += f; R.pop('Coil loop in the artery', 'bad'); R.play('miss'); } else R.play('tick');
      if (s.first === null) { s.first = size; R.setStep(1, 'Now fill the gaps. Keep coils out of the artery below.'); }
      s.placed++;
    },
    update(R, dt, I) {
      const s = R.s;
      if (I.act === 'L') s.size = 3; if (I.act === 'M') s.size = 2; if (I.act === 'S') s.size = 1;
      if (I.tap) { const ci = Math.floor((I.tap.x - s.x0) / s.cs), cj = Math.floor((I.tap.y - s.y0) / s.cs); if (ci >= -1 && cj >= -1 && ci <= s.n && cj <= s.n) this.place(R, s.size === 2 ? Math.round((I.tap.x - s.x0) / s.cs - 1) : ci, s.size === 2 ? Math.round((I.tap.y - s.y0) / s.cs - 1) : cj, s.size); }
      const fill = s.cells.filter((c) => c.sac && c.fill > 0).length / s.total;
      R.partial = Math.max(0, fill * 70 - s.spill * 20);
      R.meter = { label: 'Packed', v: fill, lo: 0.9, hi: 1 };
      if (I.act === 'done' || fill >= 0.999) { const frame = s.first === 3 ? 1 : 0.4; R.finish(Math.max(0, weigh([[fill / 0.92, 7], [frame, 1], [1 - s.placed / 30, 2]]) - s.spill * 22), s.spill ? 'A coil loop sticks into the artery.' : fill > 0.88 ? 'Packed tight. The bulge is sealed off.' : 'Some space left: it could still fill with blood.'); }
    },
    draw(R, g, D) {
      const s = R.s;
      g.strokeStyle = 'rgba(40,40,44,.6)'; g.lineWidth = s.cs * 1.4; g.lineCap = 'butt'; g.beginPath(); g.moveTo(10, s.y0 + (s.n - 0.5) * s.cs); g.lineTo(350, s.y0 + (s.n - 0.5) * s.cs); g.stroke();
      for (const c of s.cells) {
        if (c.sac) { g.fillStyle = 'rgba(40,40,44,.55)'; g.fillRect(c.x - s.cs / 2, c.y - s.cs / 2, s.cs, s.cs); }
        if (c.fill) { g.strokeStyle = c.fill < 0 ? '#ff6a5a' : '#17171a'; g.lineWidth = 1.6; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(c.x + (k - 1) * 3, c.y + ((k * 5) % 3 - 1) * 3, s.cs * 0.28, 0, TAU); g.stroke(); } }
      }
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; for (let i = 0; i <= s.n; i++) { g.beginPath(); g.moveTo(s.x0 + i * s.cs, s.y0); g.lineTo(s.x0 + i * s.cs, s.y0 + s.n * s.cs); g.stroke(); g.beginPath(); g.moveTo(s.x0, s.y0 + i * s.cs); g.lineTo(s.x0 + s.n * s.cs, s.y0 + i * s.cs); g.stroke(); }
      D.label(g, `Coil: ${s.size === 3 ? 'big' : s.size === 2 ? 'medium' : 'small'}`, 180, s.y0 - 22, D.C.ink, 13);
    },
    bot(R, t) {
      const s = R.s; if (s.cool && t < s.cool) return { down: false, x: 0, y: 0 };
      const fill = s.cells.filter((c) => c.sac && c.fill > 0).length / s.total; if (fill > 0.97) return { down: false, x: 0, y: 0, act: 'done' };
      for (const size of [3, 2, 1]) for (const c of s.cells) {
        const ci = c.i, cj = c.j; if (this.fits(R, ci, cj, size) !== 0) continue;
        if (s.size !== size) return { down: false, x: 0, y: 0, act: size === 3 ? 'L' : size === 2 ? 'M' : 'S' };
        if (!s.tapPh) { s.tapPh = t; } const ph = t - s.tapPh;
        const x = size === 2 ? s.x0 + (ci + 1) * s.cs : c.x, y = size === 2 ? s.y0 + (cj + 1) * s.cs : c.y;
        if (ph > 0.12) { s.tapPh = 0; s.cool = t + 0.45; } return { down: ph < 0.12, x, y };
      }
      return { down: false, x: 0, y: 0, act: 'done' };
    },
  },
  // 11 --------------------------------------------------------------------------------------------
  {
    id: 'aneurysm-clip', name: 'Aneurysm clip', spec: 'brain', view: 'micro', diff: 3, time: 60,
    goal: 'Pick the right clip and close off a bulge without pinching the branch beside it', sig: 'choose a clip by eye, then set its angle with a one-finger turn',
    steps: ['Choose a clip', 'Turn it', 'Slide on and close'],
    init(R) {
      const s = R.s; s.nx = 180; s.ny = 330; s.nw = R.rng.range(34, 52); s.na = R.rng.range(-0.5, 0.5); s.branch = R.rng() < 0.5; s.ang = s.na + R.rng.sign() * R.rng.range(0.7, 1.2); s.px = 180; s.py = 470;
      s.clips = [{ id: 'c40', label: 'Short', len: 40, curve: 0 }, { id: 'c56', label: 'Medium', len: 56, curve: 0 }, { id: 'c72', label: 'Long', len: 72, curve: 0 }, { id: 'cv', label: 'Curved', len: 56, curve: 1 }];
      s.want = s.branch ? 'cv' : s.nw < 38 ? 'c40' : s.nw < 52 ? 'c56' : 'c72'; if (!s.branch && s.want === 'c40' && s.nw > 36) s.want = 'c56';
      R.actions = s.clips.map((c) => ({ id: c.id, label: c.label })); R.setStep(0, 'Pick a clip a little longer than the neck. If the branch hugs the neck, a curved clip goes round it.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0 && I.act) { s.clip = s.clips.find((c) => c.id === I.act); if (s.clip) { R.setStep(1, 'Drag around the clip to turn it until it lines up with the dashed neck line.'); R.actions = [{ id: 'ok', label: 'Next' }]; R.play('tick'); } }
      else if (R.step === 1) { if (I.down) { const a = Math.atan2(I.y - s.py, I.x - s.px); s.ang = a; } if (I.act === 'ok') { R.setStep(2, 'Drag the clip up onto the neck, then tap Close.'); R.actions = [{ id: 'close', label: 'Close' }]; } }
      else if (R.step === 2) {
        if (I.down) { s.px = lerp(s.px, I.x, 0.3); s.py = lerp(s.py, I.y, 0.3); }
        if (I.act === 'close') {
          const angE = Math.abs(angDiff(s.ang, s.na)), angE2 = Math.min(angE, Math.PI - angE), posE = dist(s.px, s.py, s.nx, s.ny);
          const choice = s.clip.id === s.want ? 1 : (s.clip.len >= s.nw && !(s.branch && !s.clip.curve)) ? 0.5 : 0;
          if (s.branch && !s.clip.curve && posE < 30) { R.fail('the straight clip pinched the branch artery'); return; }
          const q = (1 - smooth(0.08, 0.35, angE2)) * (1 - smooth(6, 26, posE));
          R.finish(weigh([[q, 6], [choice, 4]]), q > 0.7 && choice === 1 ? 'Neck closed. The branch still fills.' : choice < 1 ? 'That clip was a poor fit for this neck.' : 'The clip sits crooked on the neck.');
        }
      }
      R.partial = R.step * 12;
    },
    draw(R, g, D) {
      const s = R.s, ca = Math.cos(s.na), sa = Math.sin(s.na);
      D.tube(g, [[20, s.ny + 40], [340, s.ny + 40 + sa * 60]], 34, '#c0433f', '#7a2420');
      if (s.branch) D.tube(g, [[s.nx + ca * s.nw * 0.6, s.ny + 30], [s.nx + 90, s.ny - 110]], 18, '#c0433f', '#7a2420');
      g.fillStyle = '#d4615a'; g.beginPath(); g.ellipse(s.nx, s.ny - 38, s.nw * 0.85, 52, s.na, 0, TAU); g.fill(); D.glow(g, s.nx - 10, s.ny - 52, 26, 'rgba(255,220,200,');
      g.setLineDash([5, 4]); g.strokeStyle = D.C.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.nx - ca * s.nw / 2, s.ny - sa * s.nw / 2); g.lineTo(s.nx + ca * s.nw / 2, s.ny + sa * s.nw / 2); g.stroke(); g.setLineDash([]);
      g.strokeStyle = D.C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(40, 200); g.lineTo(80, 200); g.stroke(); D.label(g, '40', 60, 188, D.C.ink, 10);
      if (s.clip) { g.save(); g.translate(s.px, s.py); g.rotate(s.ang); g.strokeStyle = '#f2f4f8'; g.lineWidth = 4; g.lineCap = 'round'; const L = s.clip.len / 2;
        for (const o of [-3, 3]) { g.beginPath(); if (s.clip.curve) { g.moveTo(-L, o); g.quadraticCurveTo(0, o - 22, L, o); } else { g.moveTo(-L, o); g.lineTo(L, o); } g.stroke(); }
        g.restore(); if (R.step === 1) D.ring(g, s.px, s.py, 46, 'rgba(255,255,255,.35)', 1.5, [4, 5]); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) return { down: false, x: 0, y: 0, act: s.want };
      if (R.step === 1) { const ok = Math.abs(angDiff(s.ang, s.na)) < 0.05; if (ok && (s.okT = s.okT || t) && t - s.okT > 0.4) return { down: false, x: 0, y: 0, act: 'ok' }; return { down: true, x: s.px + Math.cos(s.na) * 46, y: s.py + Math.sin(s.na) * 46 }; }
      const there = dist(s.px, s.py, s.nx, s.ny) < 4; if (there && (s.okT2 = s.okT2 || t) && t - s.okT2 > 0.5) return { down: false, x: 0, y: 0, act: 'close' }; return { down: !there, x: s.nx, y: s.ny };
    },
  },
  // 12 --------------------------------------------------------------------------------------------
  {
    id: 'brain-laser', name: 'Brain tumour laser', spec: 'brain', view: 'mri', diff: 3, time: 70,
    goal: 'Heat a tumour from inside with a laser fibre while a live MRI map shows the heat', sig: 'shape the burn: move the tip along the fibre and fire in bursts',
    steps: ['Heat the tumour'],
    init(R) {
      const s = R.s; s.a = -Math.PI / 2 + R.rng.range(-0.35, 0.35); s.cx = 180; s.cy = 330;
      s.tum = blobPts(s.cx, s.cy, 46, R.seed * 7 + 1, 24, 0.18, 0.55, 1.35).map(([x, y]) => { const dx = x - s.cx, dy = y - s.cy, c = Math.cos(s.a + Math.PI / 2), sn = Math.sin(s.a + Math.PI / 2); return [s.cx + dx * c - dy * sn, s.cy + dx * sn + dy * c]; });
      s.G = grid(80, 200, 200, 260, 40).setMask((x, y) => inPoly(s.tum, x, y)); s.d = 0.5; s.T = new Uint8Array(40 * 40); s.H = new Uint8Array(40 * 40); { const ring = [...s.tum, s.tum[0]]; for (let k = 0; k < 1600; k++) if (!s.G.mask[k] && nearest(ring, s.G.cx(k), s.G.cy(k)).d > 12) s.H[k] = 1; } s.strip = { x: s.cx + 86 * R.rng.sign(), w: 16 };
      R.actions = [{ id: 'fire', label: 'Fire', hold: true }]; R.setStep(0, 'Drag along the fibre to move the tip. Hold Fire to heat. Cover the outlined tumour; keep heat off the yellow band.');
    },
    tip(R) { const s = R.s, L = 150; return [s.cx - Math.cos(s.a) * (L * (s.d - 0.5) * -1) , s.cy + Math.sin(s.a) * L * (s.d - 0.5)].map((v, i) => i ? s.cy + Math.sin(s.a) * L * (0.5 - s.d) * -1 : s.cx + Math.cos(s.a) * L * (s.d - 0.5)); },
    update(R, dt, I) {
      const s = R.s;
      if (I.down) { const L = 150, dx = I.x - s.cx, dy = I.y - s.cy, u = (dx * Math.cos(s.a) + dy * Math.sin(s.a)) / L + 0.5; s.d = lerp(s.d, clamp(u, 0, 1), 0.3); }
      const [tx, ty] = [s.cx + Math.cos(s.a) * 150 * (s.d - 0.5), s.cy + Math.sin(s.a) * 150 * (s.d - 0.5)]; s.tx = tx; s.ty = ty;
      if (I.held.fire) { s.G.add(tx, ty, 30, dt * 2.6, 1.6); if (R.rng() < dt * 8) R.play('tick'); }
      s.acc = (s.acc || 0) + dt;
      while (s.acc > 1 / 15) { s.acc -= 1 / 15; const G = s.G, n = G.n, v = G.v, nv = s.nv || (s.nv = new Float32Array(n * n));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, a = (v[k - 1] ?? 0) * (i > 0) + (v[k + 1] ?? 0) * (i < n - 1) + (v[k - n] ?? 0) * (j > 0) + (v[k + n] ?? 0) * (j < n - 1); nv[k] = Math.max(0, v[k] + 0.4 * (a / 4 - v[k]) - 0.005); }
        v.set(nv); for (let k = 0; k < n * n; k++) if (v[k] >= 0.6) s.T[k] = 1; }
      const strip = s.G.maxWhere((x) => Math.abs(x - s.strip.x) < s.strip.w / 2);
      if (strip > 0.95) { R.fail('heat reached the movement strip'); return; }
      s.warn = strip > 0.45;
      let a = 0, b = 0, out = 0; for (let k = 0; k < s.T.length; k++) { if (s.G.mask[k]) { b++; if (s.T[k]) a++; } else if (s.T[k] && s.H[k]) out++; } const cov = a / b;
      R.partial = Math.max(0, cov * 75 - out * 0.4); R.meter = { label: 'Tumour treated', v: cov, lo: 0.92, hi: 1 };
      if (cov >= 0.93) R.finish(weigh([[cov / 0.93, 7], [1 - strip, 1]]) * (1 - clamp(out / 110, 0, 0.75)), out > 40 ? 'Tumour treated, but healthy brain around it was heated too.' : 'Tumour treated with a clean edge.');
    },
    draw(R, g, D) {
      const s = R.s;
      if (!D.R3.solid) { g.fillStyle = '#8b8b8b'; g.beginPath(); g.ellipse(180, 330, 150, 175, 0, 0, TAU); g.fill(); g.fillStyle = '#a3a3a3'; g.beginPath(); g.ellipse(180, 330, 120, 140, 0, 0, TAU); g.fill(); }
      g.fillStyle = s.warn ? 'rgba(255,200,60,.55)' : 'rgba(255,220,90,.3)'; g.fillRect(s.strip.x - s.strip.w / 2, 190, s.strip.w, 280); D.label(g, 'movement strip', s.strip.x, 182, '#ffe08a', 10);
      if (!D.R3.solid) { g.fillStyle = '#5d5d5d'; D.smoothPoly(g, s.tum); g.fill(); }
      D.drawGrid(g, s.G, (v, m, k) => (s.T[k] && v < 0.3 ? [120, 70, 40, 120] : D.heatColor(v)));
      g.strokeStyle = '#ff9a5a'; g.lineWidth = 2; g.setLineDash([4, 3]); D.smoothPoly(g, s.tum); g.stroke(); g.setLineDash([]);
      const e = [s.cx - Math.cos(s.a) * 200, s.cy - Math.sin(s.a) * 200]; g.strokeStyle = '#eee'; g.lineWidth = 3; g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(s.tx, s.ty); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(s.tx, s.ty); g.lineTo(s.cx + Math.cos(s.a) * 80, s.cy + Math.sin(s.a) * 80); g.stroke();
      D.glow(g, s.tx, s.ty, R.I && R.I.held.fire ? 16 : 6, 'rgba(120,255,160,');
    },
    bot(R, t) {
      const s = R.s;
      // walk the fibre from one end to the other, firing while tumour near the tip is still untreated
      let need = false; const n = s.G.n; for (let k = 0; k < n * n; k++) if (s.G.mask[k] && !s.T[k] && dist(s.G.cx(k), s.G.cy(k), s.tx, s.ty) < 36) { need = true; break; }
      const hot = s.G.maxWhere((x) => Math.abs(x - s.strip.x) < s.strip.w / 2) > 0.4 || s.G.maxWhere((x, y) => dist(x, y, s.tx, s.ty) < 8) > 1.45;
      if (s.bd === undefined) s.bd = 0.08;
      if (!need || hot) { s.bd += 0.003 * (s.dir || (s.dir = 1)); if (s.bd > 0.95 || s.bd < 0.05) s.dir = -s.dir; }
      const x = s.cx + Math.cos(s.a) * 150 * (s.bd - 0.5), y = s.cy + Math.sin(s.a) * 150 * (s.bd - 0.5);
      return { down: true, x, y, held: need && !hot && dist(s.tx, s.ty, x, y) < 10 ? { fire: true } : {} };
    },
  },
  // 13 --------------------------------------------------------------------------------------------
  {
    id: 'dbs', name: 'Brain stimulator lead', spec: 'brain', view: 'ct', diff: 3, time: 80,
    goal: 'Aim a thin lead deep in the brain to calm a tremor', sig: 'read the neurons: the firing pattern tells you when you\'re in the right spot',
    steps: ['Aim', 'Advance', 'Set the stimulation'],
    init(R) {
      const s = R.s; s.t1 = [R.rng.range(140, 220), R.rng.range(220, 260)]; s.t2 = [R.rng.range(140, 220), R.rng.range(420, 460)]; s.a1 = [180, 240]; s.a2 = [180, 440];
      s.depth = 0; s.stn = [0.62, 0.78]; s.amp = 0; s.thr = R.rng.range(0.35, 0.5); s.side = s.thr + R.rng.range(0.25, 0.35);
      R.actions = [{ id: 'lock', label: 'Lock aim' }]; R.setStep(0, 'Drag each crosshair onto the small target in both scans, then Lock aim.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.down) { const which = I.y < 340 ? 'a1' : 'a2'; s[which] = [lerp(s[which][0], I.x, 0.35), lerp(s[which][1], I.y, 0.35)]; }
        if (I.act === 'lock') { s.err = dist(...s.a1, ...s.t1) + dist(...s.a2, ...s.t2); const sh = smooth(6, 40, s.err) * 0.14; s.stn = [0.62 + sh, 0.78 - sh]; R.setStep(1, 'Hold Advance. Watch the firing: stop where it turns into a dense, busy crackle.'); R.actions = [{ id: 'adv', label: 'Advance', hold: true }, { id: 'back', label: 'Back' }, { id: 'stop', label: 'Stop here' }]; }
      } else if (R.step === 1) {
        if (I.held.adv) s.depth = Math.min(1, s.depth + dt * 0.07); if (I.act === 'back') s.depth = Math.max(0, s.depth - 0.03);
        if (s.depth > 0.98) { R.fail('the lead went too deep'); return; }
        if (I.act === 'stop') { const [a, b] = s.stn, c = (a + b) / 2; s.dq = b > a ? 1 - smooth((b - a) * 0.25, (b - a) * 0.7, Math.abs(s.depth - c)) : 0; R.setStep(2, 'Tap + to raise the stimulation until the hand stops shaking. Stop before the tingling warning.'); R.actions = [{ id: 'minus', label: '−' }, { id: 'plus', label: '+' }, { id: 'set', label: 'Set' }]; }
      } else {
        if (I.act === 'plus') s.amp = Math.min(1, s.amp + 0.05); if (I.act === 'minus') s.amp = Math.max(0, s.amp - 0.05);
        if (I.act === 'set') { const eff = s.dq; const calm = s.amp >= s.thr ? 1 : s.amp / s.thr, side = s.amp >= s.side ? 0 : 1, low = 1 - smooth(0.05, 0.3, s.amp - s.thr);
          R.finish(weigh([[1 - smooth(6, 40, s.err), 2], [eff, 4], [calm * side, 3], [low, 1]]), side < 1 ? 'Too strong: it causes tingling.' : calm < 1 ? 'The tremor isn\'t fully calm.' : eff > 0.6 ? 'Tremor gone at a gentle setting.' : 'It helps, but the lead isn\'t centred.'); }
      }
      R.partial = R.step * 15;
      R.meter = R.step === 1 ? { label: 'Depth', v: s.depth, lo: 0, hi: 0 } : R.step === 2 ? { label: 'Stimulation', v: s.amp, lo: 0, hi: 0 } : null;
    },
    zone(R) { const s = R.s, d = s.depth; return d < 0.35 ? 'quiet' : d < 0.55 ? 'regular' : d >= s.stn[0] && d <= s.stn[1] ? 'busy' : d > s.stn[1] && d < 0.9 ? 'fast' : 'quiet'; },
    draw(R, g, D) {
      const s = R.s;
      for (const [cy, t, a] of [[240, s.t1, s.a1], [440, s.t2, s.a2]]) {
        if (!D.R3.solid) { g.fillStyle = '#3a3b3e'; g.beginPath(); g.ellipse(180, cy, 130, 88, 0, 0, TAU); g.fill(); g.fillStyle = '#56575b'; g.beginPath(); g.ellipse(180, cy, 100, 64, 0, 0, TAU); g.fill(); }
        g.fillStyle = '#9c9da2'; g.beginPath(); g.ellipse(t[0], t[1], 9, 6, 0.4, 0, TAU); g.fill(); if (R.step === 0) D.crosshair(g, a[0], a[1], 12, D.C.amber); else D.dot(g, a[0], a[1], 3, D.C.amber);
      }
      if (R.step >= 1) {
        g.fillStyle = 'rgba(10,12,14,.92)'; g.fillRect(20, 330, 320, 70); const z = this.zone(R), rate = { quiet: 1, regular: 6, busy: 26, fast: 14 }[z];
        g.strokeStyle = D.C.ok; g.lineWidth = 1.4; g.beginPath();
        for (let x = 0; x < 310; x += 1.5) { const tt = R.t * 2 - x / 140, n = Math.sin(tt * 97.3) * Math.sin(tt * 13.1 + x), spike = z === 'regular' ? Math.sin(tt * rate * TAU) > 0.97 : n > 1 - rate / 30; g.moveTo(25 + x, 365); g.lineTo(25 + x, 365 - (spike ? 24 : 3 * Math.sin(tt * 40))); }
        g.stroke(); D.label(g, `depth ${(s.depth * 20).toFixed(1)} mm`, 330, 342, D.C.amber, 11, 'right');
      }
      if (R.step === 2) { const sh = s.amp >= s.thr ? 0 : (1 - s.amp / s.thr) * 6; g.save(); g.translate(300 + Math.sin(R.t * 40) * sh, 140); g.fillStyle = '#e0c4a8'; g.fillRect(-12, -6, 24, 30); for (let k = 0; k < 4; k++) g.fillRect(-12 + k * 6.5, -22, 5, 18); g.restore(); if (s.amp >= s.side) D.label(g, 'tingling!', 300, 190, D.C.bad, 13); D.label(g, `${(s.amp * 4).toFixed(1)} V`, 60, 140, D.C.amber, 13); }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { const d1 = dist(...s.a1, ...s.t1), d2 = dist(...s.a2, ...s.t2); if (d1 < 3 && d2 < 3) return { down: false, x: 0, y: 0, act: 'lock' }; const tg = d1 >= 3 ? s.t1 : s.t2; return { down: true, x: tg[0], y: tg[1] }; }
      if (R.step === 1) { const c = (s.stn[0] + s.stn[1]) / 2; return { down: false, x: 0, y: 0, held: s.depth < c - 0.012 ? { adv: true } : {}, act: s.depth >= c - 0.012 && s.depth < s.stn[1] ? 'stop' : s.depth > s.stn[1] ? 'back' : null }; }
      s.bc = (s.bc || 0) + 1; if (s.bc % 10) return null; return { down: false, x: 0, y: 0, act: s.amp < s.thr ? 'plus' : 'set' };
    },
  },
  // 14 --------------------------------------------------------------------------------------------
  {
    id: 'nerve-repair', name: 'Nerve repair', spec: 'brain', view: 'micro', diff: 2, time: 60,
    goal: 'Line up the bundles inside a cut nerve and join it with tiny stitches', sig: 'turn one end until its bundle pattern matches the other, then stitch through a hand tremor',
    steps: ['Match the bundles', 'Stitch'],
    init(R) {
      const s = R.s; s.fas = []; for (let k = 0; k < 6; k++) s.fas.push({ a: R.rng.range(0, TAU), r: R.rng.range(10, 34), s: R.rng.range(6, 11) });
      s.rot = R.rng.sign() * R.rng.range(1.2, 2.6); s.st = [-1.2, -0.4, 0.4, 1.2].map((y) => ({ y: 330 + y * 26, done: false, err: 0 }));
      R.actions = [{ id: 'join', label: 'Join' }]; R.setStep(0, 'Drag around the right nerve end to turn it until its bundles match the left end. Then tap Join.');
    },
    update(R, dt, I) {
      const s = R.s;
      if (R.step === 0) {
        if (I.down && dist(I.x, I.y, 260, 300) < 90 && dist(I.x, I.y, 260, 300) > 10) { const a = Math.atan2(I.y - 300, I.x - 260); if (s.ga !== undefined && I.dx + I.dy !== 0) s.rot += angDiff(a, s.ga); s.ga = a; } else s.ga = undefined;
        if (I.act === 'join') { s.match = 1 - smooth(0.06, 0.4, Math.abs(angDiff(s.rot, 0))); R.setStep(1, 'Your hand shakes a little under the microscope. Tap each dot on the join when the needle is on it.'); R.actions = []; }
      } else {
        const tr = this.tremor(R);
        if (I.tap) { const x = I.tap.x + tr[0], y = I.tap.y + tr[1]; const st = s.st.find((p) => !p.done && Math.abs(p.y - y) < 18); if (st) { st.done = true; st.err = dist(x, y, 180, st.y); R.play('tick'); R.burst(180, st.y, 6, '#bcd8ff', 30); } }
        if (s.st.every((p) => p.done)) { const acc = s.st.reduce((a, p) => a + (1 - smooth(3, 14, p.err)), 0) / 4; R.finish(weigh([[s.match, 5], [acc, 5]]), s.match > 0.7 ? 'Bundles lined up: feeling can grow back along them.' : 'The bundles were twisted, so recovery will be patchy.'); }
      }
      R.partial = R.step * 25 + s.st.filter((p) => p.done).length * 8;
    },
    tremor(R) { const t = R.t; return [Math.sin(t * 7.1) * 5 + Math.sin(t * 13.3) * 3, Math.sin(t * 6.3 + 1) * 5 + Math.sin(t * 11.7) * 3]; },
    draw(R, g, D) {
      const s = R.s;
      if (R.step === 0) {
        for (const [cx, rot] of [[100, 0], [260, s.rot]]) { g.fillStyle = '#f2dca8'; g.beginPath(); g.arc(cx, 300, 52, 0, TAU); g.fill(); g.strokeStyle = '#c9a868'; g.lineWidth = 3; g.stroke();
          for (const f of s.fas) { const a = f.a + rot; g.fillStyle = '#e0b870'; g.beginPath(); g.arc(cx + Math.cos(a) * f.r, 300 + Math.sin(a) * f.r, f.s, 0, TAU); g.fill(); g.strokeStyle = '#a8803e'; g.lineWidth = 1.2; g.stroke(); } }
        D.ring(g, 260, 300, 72, 'rgba(255,255,255,.3)', 1.5, [4, 6]); D.label(g, 'match this', 100, 380, D.C.ink, 11); D.label(g, 'turn this', 260, 380, D.C.ink, 11);
      } else {
        g.fillStyle = '#f2dca8'; g.fillRect(40, 270, 280, 120); g.strokeStyle = '#c9a868'; g.lineWidth = 2; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(40, 285 + k * 18); g.lineTo(320, 285 + k * 18); g.stroke(); }
        g.strokeStyle = '#b08a50'; g.lineWidth = 3; g.beginPath(); g.moveTo(180, 266); g.lineTo(180, 394); g.stroke();
        for (const p of s.st) { if (p.done) { g.strokeStyle = '#5a8cff'; g.lineWidth = 2; g.beginPath(); g.moveTo(170, p.y); g.lineTo(190, p.y); g.stroke(); } else D.ring(g, 180, p.y, 5, D.C.amber, 2); }
        if (R.I) { const tr = this.tremor(R); D.needle(g, R.I.x + tr[0], R.I.y + tr[1], -0.7); }
      }
    },
    bot(R, t) {
      const s = R.s;
      if (R.step === 0) { if (Math.abs(angDiff(s.rot, 0)) < 0.03) return { down: false, x: 0, y: 0, act: 'join' }; s.ba = (s.ba ?? Math.atan2(-60, 0)) - Math.sign(angDiff(s.rot, 0)) * Math.min(0.03, 0.12 * Math.abs(angDiff(s.rot, 0))); return { down: true, x: 260 + Math.cos(s.ba) * 60, y: 300 + Math.sin(s.ba) * 60 }; }
      const st = s.st.find((p) => !p.done); if (!st) return null; const tr = this.tremor({ t: t + 0.18 }); // aim where the needle will be after reacting
      s.ph = (s.ph || 0) + 1; return { down: s.ph % 12 < 4, x: 180 - tr[0], y: st.y - tr[1] };
    },
  },
];

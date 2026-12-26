// Skin & repair
import { clamp, lerp, dist, smooth, weigh, TAU, angDiff, blobPts, inPoly, nearest, bezierPts, beat } from '../kit.js';

const CX = 180, CY = 330;

export const SKIN = [
  // 42 --------------------------------------------------------------------------------------------
  {
    id: 'wound', name: 'Wound closure', spec: 'skin', view: 'open', diff: 1, time: 70, offset: 60,
    goal: 'Close a cut with neat, evenly spaced stitches and tie each one', sig: 'draw the knot: each stitch is tied with a little loop you draw beside it',
    steps: ['Stitch and tie'],
    init(R) {
      const s = R.s; s.pts = bezierPts([70, 220], [R.rng.range(120, 240), R.rng.range(260, 320)], [R.rng.range(120, 240), R.rng.range(340, 400)], [290, 460], 30);
      s.st = []; s.pass = null; s.knotAng = 0; s.knotLast = null; R.setStep(0, 'Drag across the cut, side to side, to make a stitch. Then draw a small loop next to it to tie the knot. Six stitches, evenly spaced.');
    },
    update(R, dt, I) {
      const s = R.s, last = s.st[s.st.length - 1];
      if (last && !last.tied) {
        if (I.down) { const a = Math.atan2(I.y - last.y, I.x - last.x), r = dist(I.x, I.y, last.x, last.y); if (s.knotLast !== null && r > 8 && r < 40) { const d = angDiff(a, s.knotLast); if (Math.abs(d) < 0.5) s.knotAng += d; } s.knotLast = a; } else s.knotLast = null;
        if (Math.abs(s.knotAng) >= TAU * 0.9) { last.tied = true; s.knotAng = 0; R.play('step'); R.pop('Tied'); }
      } else {
        if (I.pressed) s.pass = { x0: I.x, y0: I.y }; if (I.down && s.pass) { s.pass.x1 = I.x; s.pass.y1 = I.y; }
        if (I.released && s.pass && s.pass.x1 !== undefined) {
          const p = s.pass, n0 = nearest(s.pts, p.x0, p.y0), n1 = nearest(s.pts, p.x1, p.y1), mx = (p.x0 + p.x1) / 2, my = (p.y0 + p.y1) / 2, nm = nearest(s.pts, mx, my);
          const crossed = n0.d > 10 && n1.d > 10 && nm.d < 14 && Math.sign((p.x0 - nm.x) * (p.y1 - nm.y) - (p.y0 - nm.y) * (p.x1 - nm.x)) !== 0 && dist(p.x0, p.y0, p.x1, p.y1) > 24 && dist(p.x0, p.y0, p.x1, p.y1) < 80;
          if (crossed) { const [, , ta] = [0, 0, Math.atan2(s.pts[Math.min(29, Math.round(nm.u * 29) + 1)][1] - s.pts[Math.max(0, Math.round(nm.u * 29) - 1)][1], s.pts[Math.min(29, Math.round(nm.u * 29) + 1)][0] - s.pts[Math.max(0, Math.round(nm.u * 29) - 1)][0])];
            const pa = Math.atan2(p.y1 - p.y0, p.x1 - p.x0), perp = Math.abs(Math.sin(angDiff(pa, ta)));
            s.st.push({ u: nm.u, x: nm.x, y: nm.y, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, perp, tied: false }); R.play('tick'); }
          else { R.pop('Go across the cut', 'small'); }
          s.pass = null;
        }
      }
      const tied = s.st.filter((q) => q.tied).length; R.partial = tied * 9;
      if (tied >= 6) {
        const us = s.st.map((q) => q.u).sort((a, b) => a - b), gaps = []; for (let i = 1; i < us.length; i++) gaps.push(us[i] - us[i - 1]); gaps.push(us[0]); gaps.push(1 - us[us.length - 1]);
        const mean = 1 / 7, sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length), even = 1 - smooth(0.02, 0.08, sd), perp = s.st.reduce((a, q) => a + q.perp, 0) / s.st.length;
        R.finish(weigh([[even, 5], [smooth(0.6, 0.95, perp), 3], [1 - R.t / 70, 2]]), even > 0.7 ? 'Neat, even stitches: it will heal with a thin scar.' : 'Closed, but the stitches are bunched in places.');
      }
    },
    draw(R, g, D) {
      const s = R.s;
      g.strokeStyle = '#a84a3c'; g.lineWidth = 6; g.lineCap = 'round'; D.poly(g, s.pts, false); g.stroke(); g.strokeStyle = '#d88a78'; g.lineWidth = 2; D.poly(g, s.pts, false); g.stroke();
      for (const q of s.st) { g.strokeStyle = '#2a3a8a'; g.lineWidth = 2; g.beginPath(); g.moveTo(q.x0, q.y0); g.lineTo(q.x1, q.y1); g.stroke(); if (q.tied) { D.ring(g, q.x1 + 4, q.y1, 4, '#2a3a8a', 2); } else { D.ring(g, q.x, q.y, 26, 'rgba(42,58,138,.35)', 1, [3, 4]); } }
      const last = s.st[s.st.length - 1]; if (last && !last.tied) { g.strokeStyle = '#2a5aff'; g.lineWidth = 2; g.beginPath(); g.arc(last.x, last.y, 24, 0, Math.abs(s.knotAng)); g.stroke(); }
      if (s.pass && s.pass.x1 !== undefined) { g.strokeStyle = '#5a7aff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.pass.x0, s.pass.y0); g.lineTo(s.pass.x1, s.pass.y1); g.stroke(); }
      if (R.I) D.needle(g, R.I.x, R.I.y, -0.6);
    },
    bot(R, t) {
      const s = R.s, last = s.st[s.st.length - 1];
      if (last && !last.tied) { s.ka = (s.ka ?? 0) + 0.09; return { down: true, x: last.x + Math.cos(s.ka) * 24, y: last.y + Math.sin(s.ka) * 24 }; }
      s.ka = 0; const k = s.st.length; if (k >= 6) return null; const u = (k + 1) / 7, n = Math.round(u * 29), a = s.pts[Math.max(0, n - 1)], b = s.pts[Math.min(29, n + 1)], c = s.pts[n], ta = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
      if (s.bk !== k) { s.bk = k; s.bt = t; } const e = t - s.bt; if (e < 0.3) return { down: false, x: c[0] - Math.cos(ta) * 22, y: c[1] - Math.sin(ta) * 22 };
      if (e < 0.9) { const w = (e - 0.3) / 0.6; return { down: true, x: c[0] + Math.cos(ta) * (-22 + 44 * w), y: c[1] + Math.sin(ta) * (-22 + 44 * w) }; }
      return { down: false, x: c[0] + Math.cos(ta) * 22, y: c[1] + Math.sin(ta) * 22 };
    },
  },
  // 43 --------------------------------------------------------------------------------------------
  {
    id: 'skin-cancer', name: 'Skin cancer removal', spec: 'skin', view: 'open', diff: 2, time: 45, offset: 60,
    goal: 'Cut out a suspicious mole with a safe margin, shaped to close neatly', sig: 'draw the cut: a long, pointed oval along the skin\'s natural lines with a clear margin',
    steps: ['Trace the cut'],
    init(R) { const s = R.s; s.ang = R.rng.range(-0.8, 0.8); s.mole = blobPts(CX, CY, 22, R.seed * 5 + 2, 20, 0.3); s.path = []; R.setStep(0, 'Draw one closed cut around the mole: a pointed oval, about three times as long as wide, lying along the arrows, with a clear gap round the mole.'); },
    update(R, dt, I) {
      const s = R.s;
      if (I.pressed) s.path = [];
      if (I.down) { const l = s.path[s.path.length - 1]; if (!l || dist(l[0], l[1], I.x, I.y) > 3) s.path.push([I.x, I.y]); }
      if (I.released && s.path.length > 20) {
        const P = s.path, closed = dist(...P[0], ...P[P.length - 1]) < 24, enc = s.mole.every(([x, y]) => inPoly(P, x, y));
        if (!closed || !enc) { R.pop(!closed ? 'Close the loop' : 'The cut crosses the mole', 'bad'); R.play('bump'); s.path = []; s.tries = (s.tries || 0) + 1; if (s.tries >= 4) R.finish(10, 'The cut was never closed round the mole.'); return; }
        let mx = 0, my = 0; for (const p of P) { mx += p[0]; my += p[1]; } mx /= P.length; my /= P.length; let sxx = 0, syy = 0, sxy = 0; for (const p of P) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), l1 = (sxx + syy) / 2 + Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy), l2 = (sxx + syy) / 2 - Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy), ratio = Math.sqrt(l1 / Math.max(1, l2));
        let margin = 1e9; const ring = [...P, P[0]]; for (const [x, y] of s.mole) margin = Math.min(margin, nearest(ring, x, y).d);
        const ori = 1 - smooth(0.12, 0.5, Math.abs(Math.sin(th - s.ang))), shape = 1 - smooth(0.5, 1.6, Math.abs(ratio - 3)), mg = smooth(4, 10, margin) * (1 - smooth(40, 70, margin));
        R.finish(weigh([[mg, 4], [ori, 3], [shape, 3]]), mg < 0.5 ? 'The margin is too tight to be sure it\'s all out.' : ori < 0.5 ? 'Clear margin, but across the skin lines the scar will stretch.' : 'Clear margin, shaped to close into a fine line.');
      }
      R.partial = 0;
    },
    draw(R, g, D) {
      const s = R.s, ca = Math.cos(s.ang), sa = Math.sin(s.ang);
      for (let k = -3; k <= 3; k++) { const ox = -sa * k * 40, oy = ca * k * 40; g.strokeStyle = 'rgba(150,90,70,.25)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(CX + ox - ca * 140, CY + oy - sa * 140); g.lineTo(CX + ox + ca * 140, CY + oy + sa * 140); g.stroke(); }
      for (let k = -1; k <= 1; k += 2) { const x = CX + ca * 120 * k, y = CY + sa * 120 * k; g.fillStyle = 'rgba(150,90,70,.5)'; g.beginPath(); g.moveTo(x + ca * 10 * k, y + sa * 10 * k); g.lineTo(x - sa * 6, y + ca * 6); g.lineTo(x + sa * 6, y - ca * 6); g.fill(); }
      D.blob(g, s.mole, '#5a3a2a', 'rgba(40,20,10,.6)');
      if (s.path.length > 1) { g.strokeStyle = '#3a1a18'; g.lineWidth = 2; D.poly(g, s.path, false); g.stroke(); }
      if (R.I && R.I.down) D.scalpel(g, R.I.x, R.I.y, -0.4);
    },
    bot(R, t) {
      const s = R.s, ca = Math.cos(s.ang), sa = Math.sin(s.ang); if (t < 0.4) return { down: false, x: CX + ca * 122, y: CY + sa * 122 };
      const u = clamp((t - 0.4) / 3, 0, 1.02) * TAU; if (u > TAU * 1.01) return { down: false, x: 0, y: 0 };
      const a = 122 * Math.cos(u), b = 46 * Math.sin(u) * (1 - 0.35 * Math.cos(u) ** 2); return { down: true, x: CX + ca * a - sa * b, y: CY + sa * a + ca * b };
    },
  },
  // 44 --------------------------------------------------------------------------------------------
  {
    id: 'tiny-vessel', name: 'Tiny vessel join', spec: 'skin', view: 'micro', diff: 3, time: 60, offset: false,
    goal: 'Join two ends of a vessel thinner than spaghetti under the microscope', sig: 'triangulate: three anchor stitches a third of the way round first, placed between pulses',
    steps: ['Three anchors', 'Fill the gaps'],
    init(R) { const s = R.s; s.st = []; s.tears = 0; s.per = R.rng.range(0.85, 1.05); R.setStep(0, 'Place three anchor stitches a third of the way round from each other. Only stitch between pulses, when the vessel is still.'); },
    still(R) { return beat(R.t, R.s.per) < 0.2; },
    update(R, dt, I) {
      const s = R.s, r = 70 + beat(R.t, s.per) * 6;
      if (I.tap) { const d = dist(I.tap.x, I.tap.y, CX, CY); if (Math.abs(d - r) < 16) {
        if (!this.still(R)) { s.tears++; R.pop('It pulsed: small tear', 'bad'); R.play('bump'); if (s.tears >= 4) { R.fail('the vessel wall tore'); return; } }
        else { const a = Math.atan2(I.tap.y - CY, I.tap.x - CX); if (s.st.some((q) => Math.abs(angDiff(q, a)) < 0.3)) { R.pop('Too close to another stitch', 'small'); return; } s.st.push(a); R.play('tick'); if (s.st.length === 3) { const sorted = [...s.st].sort((x, y) => x - y), gaps = [sorted[1] - sorted[0], sorted[2] - sorted[1], TAU - (sorted[2] - sorted[0])]; s.tri = 1 - smooth(0.12, 0.6, Math.max(...gaps.map((g) => Math.abs(g - TAU / 3)))); R.setStep(1, 'Now one stitch in the middle of each gap.'); } } } }
      R.partial = s.st.length * 9;
      if (s.st.length >= 6) { const sorted = [...s.st].sort((x, y) => x - y), gaps = sorted.map((a, i) => (i ? a - sorted[i - 1] : TAU - (sorted[sorted.length - 1] - a))), even = 1 - smooth(0.1, 0.5, Math.max(...gaps.map((g) => Math.abs(g - TAU / 6))));
        R.finish(weigh([[s.tri, 4], [even, 3], [1 - s.tears / 4, 3]]), s.tri > 0.7 && even > 0.6 ? 'Round, even join: blood flows through it.' : 'Joined, but uneven: it may narrow.'); }
    },
    draw(R, g, D) {
      const s = R.s, b = beat(R.t, s.per), r = 70 + b * 6;
      g.fillStyle = '#e8b4a4'; g.beginPath(); g.arc(CX, CY, 150, 0, TAU); g.fill();
      g.fillStyle = '#c8504a'; g.beginPath(); g.arc(CX, CY, r + 12, 0, TAU); g.fill(); g.fillStyle = '#8a2020'; g.beginPath(); g.arc(CX, CY, r - 10, 0, TAU); g.fill(); D.glow(g, CX - 20, CY - 24, 30, 'rgba(255,200,190,');
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.arc(CX, CY, r, 0, TAU); g.stroke(); g.setLineDash([]);
      for (const a of s.st) { g.strokeStyle = '#1a2a8a'; g.lineWidth = 2; g.beginPath(); g.moveTo(CX + Math.cos(a) * (r - 12), CY + Math.sin(a) * (r - 12)); g.lineTo(CX + Math.cos(a) * (r + 12), CY + Math.sin(a) * (r + 12)); g.stroke(); }
      D.label(g, this.still(R) ? 'still' : 'pulse', 300, 150, this.still(R) ? D.C.ok : D.C.bad, 13);
      if (R.I) D.needle(g, R.I.x, R.I.y, -0.5);
    },
    bot(R, t) {
      const s = R.s, base = s.ba ?? (s.ba = 0.3), plan = [0, 1, 2, 0.5, 1.5, 2.5].map((k) => base + (k * TAU) / 3), k = s.st.length; if (k >= 6) return null;
      const a = plan[k], fut = beat(t + 0.18, s.per) < 0.12 && beat(t + 0.18 + 0.12, s.per) < 0.2;
      s.ph = (s.ph || 0) + 1; if (fut && !s.go && s.ph > (s.next || 0)) { s.go = s.ph; } if (s.go && s.ph - s.go > 5) { s.go = 0; s.next = s.ph + 30; }
      return { down: !!s.go, x: CX + Math.cos(a) * 70, y: CY + Math.sin(a) * 70 };
    },
  },
  // 45 --------------------------------------------------------------------------------------------
  {
    id: 'splinter', name: 'Deep splinter', spec: 'skin', view: 'open', diff: 1, time: 45, offset: 60,
    goal: 'Open the skin over a deep splinter and draw it out in one piece', sig: 'pull along its line: tug at an angle and it snaps',
    steps: ['Open over it', 'Draw it out'],
    init(R) { const s = R.s; s.a = R.rng.range(-0.6, 0.6) + (R.rng() < 0.5 ? 0 : Math.PI); s.L = 120; s.x0 = CX - Math.cos(s.a) * 60; s.y0 = CY - Math.sin(s.a) * 60; s.open = 0; s.p = 0; s.err = 0; R.setStep(0, 'Drag the needle tip along the dark line to open the skin over the splinter.'); },
    update(R, dt, I) {
      const s = R.s, ca = Math.cos(s.a), sa = Math.sin(s.a);
      if (R.step === 0) { if (I.down) { const u = ((I.x - s.x0) * ca + (I.y - s.y0) * sa) / s.L, off = Math.abs(-(I.x - s.x0) * sa + (I.y - s.y0) * ca); if (off < 10 && u > s.open - 0.05 && u <= s.open + 0.1) s.open = Math.max(s.open, clamp(u, 0, 1)); else if (off > 18 && u > 0 && u < 1) s.err += dt; }
        if (s.open > 0.95) { R.setStep(1, 'Grab the exposed end and drag it straight out along its own line.'); R.play('step'); } }
      else {
        if (I.pressed) s.grab = dist(I.x, I.y, s.x0 - ca * s.p * s.L, s.y0 - sa * s.p * s.L) < 26;
        if (I.down && s.grab && (I.dx || I.dy)) { const along = -(I.dx * ca + I.dy * sa), side = Math.abs(-I.dx * sa + I.dy * ca); if (along > 0) { s.p = Math.min(1, s.p + along / s.L); s.sideAcc = (s.sideAcc || 0) * 0.9 + side; if (s.sideAcc > 26) { R.fail('pulled at an angle and the splinter snapped'); return; } } }
        if (s.p >= 1) R.finish(weigh([[1 - smooth(0.3, 2, s.err), 4], [1 - smooth(4, 24, s.sideAcc || 0), 4], [1 - R.t / 45, 2]]), 'Out in one piece.');
      }
      R.partial = R.step * 20 + s.p * 20;
    },
    draw(R, g, D) {
      const s = R.s, ca = Math.cos(s.a), sa = Math.sin(s.a), off = s.p * s.L;
      g.strokeStyle = 'rgba(80,50,30,.45)'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(s.x0 - ca * off, s.y0 - sa * off); g.lineTo(s.x0 + ca * (s.L - off), s.y0 + sa * (s.L - off)); g.stroke();
      if (s.open > 0) { g.strokeStyle = '#b8584a'; g.lineWidth = 3; g.beginPath(); g.moveTo(s.x0, s.y0); g.lineTo(s.x0 + ca * s.L * s.open, s.y0 + sa * s.L * s.open); g.stroke(); }
      if (R.step === 1) { g.strokeStyle = '#6a4a2a'; g.lineWidth = 5; g.beginPath(); g.moveTo(s.x0 - ca * off, s.y0 - sa * off); g.lineTo(s.x0 - ca * (off - 20), s.y0 - sa * (off - 20)); g.stroke(); D.ring(g, s.x0 - ca * off, s.y0 - sa * off, 12, D.C.amber, 2, [3, 3]); }
      if (R.I) R.step === 0 ? D.needle(g, R.I.x, R.I.y, -0.4) : D.grasper(g, R.I.x, R.I.y, s.a + Math.PI / 2, R.I.down ? 0.1 : 0.6);
    },
    bot(R, t) {
      const s = R.s, ca = Math.cos(s.a), sa = Math.sin(s.a);
      if (R.step === 0) { s.u = Math.min(1.02, (s.u ?? 0) + 0.012); return { down: true, x: s.x0 + ca * s.L * s.u, y: s.y0 + sa * s.L * s.u }; }
      if (!s.t1) s.t1 = t; const e = t - s.t1; if (e < 0.4) return { down: false, x: s.x0, y: s.y0 };
      const w = clamp((e - 0.5) * 0.7, 0, 1.1); return { down: true, x: s.x0 - ca * s.L * w, y: s.y0 - sa * s.L * w };
    },
  },
];

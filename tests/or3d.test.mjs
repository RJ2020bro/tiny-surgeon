// 3D staging helpers that can be checked without a GPU: the layer split in the 2D helpers and the plane mapping
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/or/draw.js';
import { homography, applyH, invertH } from '../src/or/three/or3d.js';

function fakeCtx(m = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) {
  const calls = [];
  return new Proxy({ calls, getTransform: () => m, setTransform() { calls.push('setTransform'); } }, {
    get(t, k) { if (k in t) return t[k]; return (...a) => { calls.push(String(k)); return { addColorStop() {} }; }; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

test('in 3D, instruments become requests, glows become emitters and UI marks go to the overlay', () => {
  const g = fakeCtx(), ov = fakeCtx();
  Object.assign(D.R3, { on: true, tools3d: true, S: 2, ov, ovS: 3, tools: [], glows: [] });
  try {
    D.grasper(g, 100, 200, 0.3, 0.5); D.laser(g, 50, 60, 0, true); D.probeTip(g, 10, 20, 0.4, '#c4c8d0', 7);
    D.label(g, 'hi', 5, 5); D.ring(g, 10, 10, 4); D.glow(g, 30, 40, 12);
    assert.deepEqual(D.R3.tools.map((r) => r.k), ['grasper', 'laser', 'probe']);
    assert.deepEqual([D.R3.tools[0].x, D.R3.tools[0].y], [100, 200]); // read back through the canvas scale
    assert.equal(D.R3.glows.length, 2); // the laser's own glow and the explicit one
    assert.ok(!g.calls.includes('stroke') && !g.calls.includes('fillText'), 'nothing drawn on the tissue');
    assert.ok(ov.calls.includes('fillText') && ov.calls.includes('stroke'), 'label and ring on the overlay');
  } finally { Object.assign(D.R3, { on: false, tools3d: false, ov: null, tools: [], glows: [] }); }
});

test('the plane homography round-trips design points through the screen', () => {
  const src = [[0, 0], [360, 0], [360, 640], [0, 640]], dst = [[31, 70], [358, 74], [389, 790], [2, 786]];
  const h = homography(src, dst), hi = invertH(h);
  for (const [x, y] of [[0, 0], [180, 320], [359, 1], [17, 600], [250, 96]]) {
    const [sx, sy] = applyH(h, x, y), [bx, by] = applyH(hi, sx, sy);
    assert.ok(Math.abs(bx - x) < 1e-6 && Math.abs(by - y) < 1e-6, `${x},${y} -> ${bx},${by}`);
  }
  for (let i = 0; i < 4; i++) { const [sx, sy] = applyH(h, ...src[i]); assert.ok(Math.abs(sx - dst[i][0]) < 1e-6 && Math.abs(sy - dst[i][1]) < 1e-6); }
});

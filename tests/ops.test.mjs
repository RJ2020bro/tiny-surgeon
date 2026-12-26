// Operating room checks (no browser): every procedure is well formed, distinct, beatable by a bot that reacts like a
// person (a fifth of a second late, with a slightly shaky finger), and NOT beatable by doing nothing or random tapping.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROCS, SPECIALTIES } from '../src/or/procedures.js';
import { runHeadless, createRun, update } from '../src/or/engine.js';

const VIEWS = new Set(['xray', 'ct', 'open', 'scope', 'micro', 'ultra', 'mri']);

test('fifty procedures, unique ids, every specialty used', () => {
  assert.equal(PROCS.length, 50);
  assert.equal(new Set(PROCS.map((p) => p.id)).size, 50, 'ids are unique');
  for (const sp of SPECIALTIES) assert.ok(PROCS.some((p) => p.spec === sp.id), `${sp.id} has procedures`);
});

test('every procedure is well formed', () => {
  for (const p of PROCS) {
    assert.ok(p.name && p.goal && p.sig, `${p.id}: text`);
    assert.ok(SPECIALTIES.some((s) => s.id === p.spec), `${p.id}: specialty`);
    assert.ok(VIEWS.has(p.view), `${p.id}: view ${p.view}`);
    assert.ok([1, 2, 3].includes(p.diff), `${p.id}: difficulty`);
    assert.ok(p.time >= 30 && p.time <= 120, `${p.id}: time`);
    assert.ok(Array.isArray(p.steps) && p.steps.length >= 1, `${p.id}: steps`);
    for (const f of ['init', 'update', 'draw', 'bot']) assert.equal(typeof p[f], 'function', `${p.id}: ${f}`);
  }
});

test('each procedure has its own signature mechanic', () => {
  assert.equal(new Set(PROCS.map((p) => p.sig)).size, 50);
});

test('procedures never use Math.random (a seed replays the same patient)', () => {
  const real = Math.random; Math.random = () => { throw new Error('Math.random used'); };
  try { for (const p of PROCS) { const R = createRun(p, { seed: 3 }); for (let k = 0; k < 120 && !R.done; k++) update(R, 1 / 60, { down: k % 20 < 10, x: 180, y: 330 }); } }
  finally { Math.random = real; }
});

for (const p of PROCS) {
  test(`${p.id}: a person-like bot passes, idling and mashing don't`, () => {
    const bot = [1, 2, 3, 4].map((seed) => runHeadless(p, { seed }).result.score);
    const idle = runHeadless(p, { seed: 1, policy: 'idle' }).result.score;
    const mash = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => runHeadless(p, { seed, policy: 'mash' }).result.score);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    assert.ok(Math.min(...bot) >= 60 && mean(bot) >= 70, `bot scores ${bot}`);
    assert.ok(idle < 40, `idle scored ${idle}`);
    assert.ok(Math.max(...mash) < 70 && mean(mash) < 35, `mash scores ${mash}`);
  });
}

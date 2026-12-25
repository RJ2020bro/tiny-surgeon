// Stage data checks: every obstacle fits the vessel and every leg of Deep dive is fair and repeatable.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, makeLeg } from '../src/stages.js';

const KINDS = new Set(['plaque', 'wbc', 'valve', 'sten', 'debris', 'collapse', 'pickup']);
const vesselLength = (st) => st.points[st.points.length - 1][2];

function checkStage(st, label) {
  assert.ok(st.R > 0.5 && st.R <= 1.2, `${label}: radius ${st.R}`);
  assert.ok(st.speed > 0, `${label}: speed`);
  const L = vesselLength(st);
  assert.ok(st.goal.s <= L, `${label}: goal at ${st.goal.s} is past the vessel end ${L}`);
  let last = -Infinity;
  for (const o of st.obstacles) {
    const where = `${label} ${o.t}@${o.s}`;
    assert.ok(KINDS.has(o.t), `${where}: unknown obstacle`);
    assert.ok(o.s >= last, `${where}: obstacles out of order`);
    last = o.s;
    assert.ok(o.s > 0 && o.s + (o.len || 0) < st.goal.s, `${where}: outside the run`);
    if (o.t === 'wbc' || o.t === 'debris') assert.ok(Math.hypot(o.x, o.y) + o.r < st.R, `${where}: sticks out of the vessel`);
    if (o.t === 'pickup') assert.ok(Math.hypot(o.x, o.y) < st.R * 0.8, `${where}: pickup out of reach`);
    if (o.t === 'plaque') assert.ok(o.h < st.R * 0.7, `${where}: plaque closes the vessel`);
    if (o.t === 'valve') assert.ok(Math.abs(o.o) + o.gap < st.R, `${where}: slit outside the vessel`);
    if (o.t === 'sten') assert.ok(o.r > 0.15 && o.r < st.R, `${where}: narrowing radius ${o.r}`);
  }
  if (st.goal.kind === 'ring') assert.ok(Math.hypot(st.goal.x, st.goal.y) + st.goal.r <= st.R + 1e-9, `${label}: ring outside the vessel`);
}

test('five story stages, each with a goal', () => {
  assert.equal(STAGES.length, 5);
  for (const st of STAGES) {
    assert.ok(st.id && st.name && st.place && st.job, `${st.id}: missing text`);
    assert.ok(['ring', 'brace'].includes(st.goal.kind), `${st.id}: goal kind ${st.goal.kind}`);
  }
  assert.equal(new Set(STAGES.map((s) => s.id)).size, STAGES.length, 'stage ids are unique');
});

for (const st of STAGES) test(`stage ${st.id} fits the vessel`, () => checkStage(st, st.id));

test('Deep dive legs fit the vessel for many seeds and depths', () => {
  for (let seed = 1; seed <= 40; seed++) for (let k = 0; k < 12; k++) checkStage(makeLeg(k, seed), `leg ${k} seed ${seed}`);
});

test('Deep dive is repeatable from its seed and differs between seeds', () => {
  assert.deepEqual(makeLeg(3, 1234), makeLeg(3, 1234));
  assert.notDeepEqual(makeLeg(3, 1234).obstacles, makeLeg(3, 1235).obstacles);
});

test('Deep dive gets harder but stays playable', () => {
  const a = makeLeg(0, 7), b = makeLeg(10, 7);
  assert.ok(b.speed > a.speed && b.speed <= 4.2);
  assert.ok(b.R <= a.R && b.R >= 0.86);
  for (let k = 0; k <= 6; k++) assert.ok(makeLeg(k, 7).obstacles.some((o) => o.t === 'pickup'), `leg ${k} offers a spare robot`);
});

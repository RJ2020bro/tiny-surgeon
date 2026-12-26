// Quality tiers and the frame-time governor (src/quality.js): fed simulated frame times, no browser needed.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, pickTier, detectTier, makeGovernor, governorSteps } from '../src/quality.js';

const IDLE = { visible: true, active: false, idle: true };
const PLAY = { visible: true, active: true, valveNear: true };

// feed frames of `ms` (a number or a function of the governor's state) for `sec` seconds
function feed(gov, ms, sec, ctx = PLAY) {
  for (let t = 0; t < sec * 1000;) { const d = typeof ms === 'function' ? ms(gov.G) : ms; gov.frame(d, ctx); t += d; }
}
// boot: the display's own rate on the (light) title screen, then play
function boot(tier, displayMs, opts = {}) {
  const log = [];
  const gov = makeGovernor(tier, (G) => log.push({ ...G }), opts);
  feed(gov, displayMs, 3, IDLE);
  return { gov, log };
}
const stepsOff = (gov) => gov.dropped;

test('a phone held at 30 fps by Low Power Mode keeps every effect', () => {
  const { gov, log } = boot(TIERS.medium, 33.33);
  assert.ok(Math.abs(gov.s.base - 33.33) < 0.5, `baseline ${gov.s.base}`);
  feed(gov, 33.33, 120);
  assert.deepEqual(log, []);
  assert.deepEqual(stepsOff(gov), []);
});

test('30 fps cap with ordinary jitter stays put too', () => {
  const { gov, log } = boot(TIERS.medium, 33.33);
  let i = 0; feed(gov, () => 33.33 + ((i++ % 7) - 3) * 1.5, 120);
  assert.deepEqual(log, []);
});

test('a 90 Hz screen at its own rate stays put; a 120 Hz phone running a smooth 60 in play stays put', () => {
  const a = boot(TIERS.high, 11.11); feed(a.gov, 11.11, 120); assert.deepEqual(a.log, []);
  const b = boot(TIERS.medium, 8.33); feed(b.gov, 16.67, 120); assert.deepEqual(b.log, []);
  const c = boot(TIERS.high, 6.94); feed(c.gov, 6.94, 60); assert.deepEqual(c.log, []);
});

test('real GPU overload at 60 Hz drops one step at a time, in order', () => {
  const { gov, log } = boot(TIERS.medium, 16.67);
  feed(gov, 30, 60);
  assert.deepEqual(stepsOff(gov), ['refl', 'bloom', 'res85', 'post', 'res72']);
  // each apply differs from the previous state by exactly one step
  let prev = { refl: true, bloom: true, post: true, res: 1 };
  for (const G of log) {
    const changed = ['refl', 'bloom', 'post', 'res'].filter((k) => G[k] !== prev[k]);
    assert.equal(changed.length, 1, `one step per change: ${JSON.stringify(prev)} -> ${JSON.stringify(G)}`);
    prev = G;
  }
  assert.equal(log.at(-1).res, 0.72);
});

test('overload on a 30 fps capped phone still drops (relative to its own baseline)', () => {
  const { gov } = boot(TIERS.medium, 33.33);
  feed(gov, 50, 6);
  assert.ok(stepsOff(gov).length >= 1);
});

test('slow frames with no valve in range skip the mirror step (it would gain nothing)', () => {
  const { gov } = boot(TIERS.high, 16.67);
  feed(gov, 26, 5, { ...PLAY, valveNear: false });
  assert.deepEqual(stepsOff(gov), ['bloom']);
  assert.equal(gov.G.refl, true);
  feed(gov, 26, 5, PLAY);
  assert.deepEqual(stepsOff(gov), ['bloom', 'refl']);
});

test('steps come back one at a time once frames are fast again, never above the starting tier', () => {
  const { gov, log } = boot(TIERS.medium, 16.67);
  feed(gov, 30, 20);
  const n = stepsOff(gov).length; assert.ok(n >= 3);
  feed(gov, 16.67, 600);
  assert.deepEqual(stepsOff(gov), []);
  assert.deepEqual(gov.G, { refl: true, bloom: true, post: true, res: 1 });
  // low tier has no effects to bring back: it only ever moves resolution
  const low = boot(TIERS.low, 16.67); feed(low.gov, 30, 30); feed(low.gov, 16.67, 600);
  assert.deepEqual(low.gov.G, { refl: false, bloom: false, post: false, res: 1 });
  assert.ok(log.length > n);
});

test('no oscillation: a step that has to go twice stays off for the session', () => {
  // cost model: 60 Hz display; bloom costs 9 ms, the mirror 0.5 ms, resolution scales the rest. Everything on is just
  // too slow (22 ms); without bloom it's fast, so bloom is tried again once and then stays off.
  const cost = (G) => (G.bloom && G.post ? 9 : 0) + (G.refl && G.post ? 0.5 : 0) + 12.5 * G.res * G.res;
  const { gov, log } = boot(TIERS.medium, 16.67);
  feed(gov, cost, 1800);
  const changes = log.length;
  assert.ok(changes <= 8, `${changes} changes in 30 minutes`);
  assert.deepEqual(gov.locked, ['bloom'], 'bloom was dropped twice and stays off');
  assert.equal(gov.G.refl, true, 'the cheap mirror came back');
  const before = log.length; feed(gov, cost, 600); assert.equal(log.length, before, 'settled');
  assert.ok(cost(gov.G) <= 1.25 * 16.67, `settled frame ${cost(gov.G)} ms`);
});

test('single long frames (shader compile, tab switch) are ignored', () => {
  const { gov, log } = boot(TIERS.high, 16.67);
  let t = 0; feed(gov, () => ((t += 16.67) % 2500 < 16.67 ? 250 : 16.67), 120);
  assert.deepEqual(log, []);
});

test('play starts with a few seconds of grace', () => {
  const { gov, log } = boot(TIERS.high, 16.67);
  feed(gov, 40, 2.9);
  assert.deepEqual(log, []);
  feed(gov, 40, 3);
  assert.ok(log.length >= 1);
});

test('the settled state is saved per session, and a phone that started low can recover', () => {
  let saved = null; const store = { load: () => saved, save: (v) => { saved = v; } };
  const a = boot(TIERS.medium, 16.67, { store }); feed(a.gov, 30, 12);
  assert.ok(saved && saved.dropped.length >= 2 && saved.tier === 'medium');
  const b = makeGovernor(TIERS.medium, () => {}, { store });
  assert.deepEqual(b.dropped, saved.dropped);
  assert.equal(b.G.refl, false);
  feed(b, 16.67, 3, IDLE); feed(b, 16.67, 900);
  assert.deepEqual(b.G, { refl: true, bloom: true, post: true, res: 1 });
  // a save from another tier or mode is ignored
  const c = makeGovernor(TIERS.high, () => {}, { store }); assert.deepEqual(c.dropped, []);
});

test('Sharp keeps its effects and only steps resolution', () => {
  const { gov } = boot(TIERS.high, 16.67, { mode: 'res' });
  feed(gov, 35, 30);
  assert.deepEqual(stepsOff(gov), ['res85', 'res72']);
  assert.equal(gov.G.bloom, true); assert.equal(gov.G.post, true); assert.equal(gov.G.refl, true);
});

test('a forced tier has no governor', () => {
  const { gov, log } = boot(TIERS.high, 16.67, { mode: null });
  feed(gov, 60, 30);
  assert.deepEqual(log, []);
  assert.deepEqual(governorSteps(TIERS.high, null), []);
});

const QS = (s) => new URLSearchParams(s);
const PHONE = { mem: 0, cores: 6, dpr: 3, minSide: 390 }, DESK = { mem: 8, cores: 8, dpr: 2, minSide: 1080 };

test('tiers: phones medium, desktops high, weak devices low', () => {
  assert.equal(detectTier(true, PHONE), 'medium');
  assert.equal(detectTier(false, DESK), 'high');
  assert.equal(detectTier(true, { mem: 2, cores: 8, dpr: 2, minSide: 400 }), 'low');
  assert.equal(detectTier(true, { mem: 0, cores: 4, dpr: 1.5, minSide: 400 }), 'low');
  assert.equal(detectTier(false, { mem: 0, cores: 2, dpr: 1, minSide: 900 }), 'low');
});

test('pickTier: Auto, Sharp, Battery, ?quality and old ?gfx values', () => {
  let p = pickTier(QS(''), 'auto', true, PHONE);
  assert.equal(p.tier.name, 'medium'); assert.equal(p.govern, 'full'); assert.equal(p.auto, true);
  p = pickTier(QS(''), undefined, false, DESK); assert.equal(p.tier.name, 'high'); assert.equal(p.govern, 'full');
  p = pickTier(QS(''), 'high', true, PHONE);
  assert.equal(p.tier.name, 'high'); assert.equal(p.govern, 'res', 'Sharp on a phone keeps the resolution governor');
  p = pickTier(QS(''), 'battery', true, PHONE);
  assert.equal(p.tier.name, 'battery'); assert.equal(p.tier.lite, true); assert.equal(p.tier.post, false); assert.equal(p.tier.dpr, 1); assert.equal(p.govern, null);
  p = pickTier(QS('quality=LOW'), 'high', false, DESK); assert.equal(p.tier.name, 'low'); assert.equal(p.govern, null);
  p = pickTier(QS('quality=medium'), 'auto', false, DESK); assert.equal(p.tier.name, 'medium'); assert.equal(p.govern, null);
  p = pickTier(QS('gfx=phone'), 'auto', false, DESK); assert.equal(p.tier.name, 'medium');
  p = pickTier(QS('gfx=high'), 'auto', true, PHONE); assert.equal(p.tier.name, 'high'); assert.equal(p.govern, 'res');
  // the tier handed out is a copy: the fallback for missing float targets must not change the shared table
  p = pickTier(QS(''), 'auto', true, PHONE); p.tier.post = false; assert.equal(TIERS.medium.post, true);
});

test('phone tiers cost what the old phone path did: 1.25x, no MSAA', () => {
  assert.equal(TIERS.medium.dpr, 1.25); assert.equal(TIERS.medium.msaa, 0);
  assert.equal(TIERS.low.dpr, 1.25); assert.equal(TIERS.low.post, false); assert.equal(TIERS.low.lite, true);
});

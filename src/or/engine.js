// Operating room engine: runs one procedure. No DOM here: the UI feeds it finger input and draws what it holds,
// and node tests drive it with bots. Coordinates are the 360x640 design space from kit.js.
import { W, H, clamp, rng, dist } from './kit.js';

export const starsFor = (score) => (score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0);

export function createRun(def, opts = {}) {
  const seed = opts.seed ?? 1;
  const R = {
    def, W, H, t: 0, rng: rng(seed * 7919 + def.id.length * 131), seed,
    step: 0, hint: '', meter: null, actions: [], offset: def.offset === false ? 0 : (def.offset ?? 70),
    done: false, result: null, partial: 0, shake: 0, sfx: [], pops: [], parts: [], s: {},
    _prev: { down: false, x: 0, y: 0, t0: 0, x0: 0, y0: 0, moved: 0 },
    setStep(i, hint) { R.step = i; if (hint) R.hint = hint; R.sfx.push('step'); },
    say(h) { R.hint = h; },
    play(name) { R.sfx.push(name); },
    pop(text, kind = 'good') { R.pops.push({ text, kind }); },
    burst(x, y, n = 10, color = '#ffd2a0', speed = 60) {
      for (let k = 0; k < n; k++) { const a = R.rng() * 6.283, v = speed * (0.3 + R.rng()); R.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + R.rng() * 0.3, color }); }
      if (R.parts.length > 120) R.parts.splice(0, R.parts.length - 120);
    },
    finish(score, note = '') {
      if (R.done) return; R.done = true; const sc = Math.round(clamp(Number.isFinite(score) ? score : 0, 0, 100));
      R.result = { score: sc, stars: starsFor(sc), note, fail: false }; R.sfx.push(sc >= 40 ? 'win' : 'miss');
    },
    // a complication ends the procedure early; the score is capped so it can't earn more than one star
    fail(note, score = R.partial * 0.5) {
      if (R.done) return; R.done = true; const sc = Math.round(clamp(Math.min(score, 45), 0, 100));
      R.result = { score: sc, stars: starsFor(sc), note: 'Complication: ' + note, fail: true }; R.sfx.push('miss'); R.shake = 1;
    },
    // input for this frame, built in update()
    I: null,
  };
  def.init(R);
  return R;
}

// raw: { down, x, y (finger, design space), act: id tapped this frame or null, held: { id: true } }
export function update(R, dt, raw) {
  if (R.done) return;
  R.t += dt;
  const p = R._prev, I = {
    down: !!raw.down, fx: raw.x, fy: raw.y, x: raw.x, y: raw.y - (raw.down || p.down ? R.offset : 0),
    pressed: !!raw.down && !p.down, released: !raw.down && p.down, tap: null,
    act: raw.act || null, held: raw.held || {}, dx: 0, dy: 0, speed: 0,
  };
  if (I.pressed) { p.t0 = R.t; p.x0 = raw.x; p.y0 = raw.y; p.moved = 0; }
  if (raw.down && p.down) { I.dx = raw.x - p.x; I.dy = raw.y - p.y; p.moved += Math.hypot(I.dx, I.dy); I.speed = Math.hypot(I.dx, I.dy) / Math.max(dt, 1e-3); }
  if (I.released && R.t - p.t0 < 0.3 && p.moved < 22) I.tap = { x: p.x, y: p.y - R.offset, fx: p.x, fy: p.y };
  if (!raw.down) { I.x = p.down ? p.x : raw.x; I.y = (p.down ? p.y : raw.y) - R.offset; }
  p.down = !!raw.down; if (raw.down) { p.x = raw.x; p.y = raw.y; }
  R.I = I;
  R.shake = Math.max(0, R.shake - dt * 2);
  for (let i = R.parts.length - 1; i >= 0; i--) { const q = R.parts[i]; q.life -= dt; if (q.life <= 0) { R.parts.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.9; q.vy *= 0.9; }
  R.def.update(R, dt, I);
  if (!R.done && R.t > R.def.time) { if (R.def.timeout) R.def.timeout(R); if (!R.done) R.finish(R.partial, 'Out of time'); }
}

// ---------- bots: the same runs, driven by a policy instead of a finger ----------
// bot output: { down, x, y (tool tip), act, held }. human: reaction delay and finger noise, so a pass means a person
// could do it too. mash: random tapping and holding, which must NOT pass.
// a driver turns a policy into finger input, one frame at a time (used by tests and the in-browser check)
export function makeDriver(R, { seed = 1, policy = 'bot', human = true, delay = 0.18, noise = 5 } = {}) {
  const def = R.def, N = rng(seed * 31 + 7), queue = [];
  let mash = { down: false, x: 180, y: 320, until: 0 }, nx = 0, ny = 0;
  return () => {
    let out;
    if (policy === 'idle') out = { down: false, x: 180, y: 320 };
    else if (policy === 'mash') {
      if (R.t >= mash.until) mash = { down: N() < 0.6, x: N() * W, y: 100 + N() * 460, until: R.t + 0.08 + N() * 0.5, act: R.actions.length && N() < 0.35 ? R.actions[Math.floor(N() * R.actions.length)].id : null, hold: N() < 0.3 };
      out = { down: mash.down, x: mash.x + (N() - 0.5) * 30, y: mash.y + (N() - 0.5) * 30, act: mash.act && N() < 0.2 ? mash.act : null, held: mash.hold && mash.act ? { [mash.act]: true } : {} };
    } else out = def.bot(R, R.t) || { down: false, x: 180, y: 320 };
    // finger position: the bot aims the tool tip, the finger sits below it
    let raw = { down: !!out.down, x: out.x, y: out.y + (out.down ? R.offset : 0), act: out.act || null, held: out.held || {} };
    if (human && policy === 'bot') {
      queue.push({ t: R.t + delay, raw });
      while (queue.length > 1 && queue[1].t <= R.t) queue.shift();
      raw = { ...(queue[0].t <= R.t ? queue[0].raw : { down: false, x: raw.x, y: raw.y, act: null, held: {} }) };
      if (queue[0].t <= R.t && queue[0].raw.act) queue[0].raw = { ...queue[0].raw, act: null };
      nx += (N() - 0.5) * noise * 0.6 - nx * 0.08; ny += (N() - 0.5) * noise * 0.6 - ny * 0.08; // slow hand drift
      raw.x += nx + (N() - 0.5) * noise * 0.4; raw.y += ny + (N() - 0.5) * noise * 0.4;
    }
    return raw;
  };
}
// bots: the same runs, driven by a policy instead of a finger. human: reaction delay and finger noise, so a pass means
// a person could do it too. mash: random tapping and holding, which must NOT pass.
export function runHeadless(def, opts = {}) {
  const R = createRun(def, { seed: opts.seed ?? 1 }), drive = makeDriver(R, opts), dt = opts.dt || 1 / 60, maxT = def.time + 2;
  while (!R.done && R.t < maxT) update(R, dt, drive());
  if (!R.done) R.finish(R.partial, 'Out of time');
  return R;
}

// helpers procedures use often
export const near = (I, x, y, r) => dist(I.x, I.y, x, y) <= r;

// Quality tiers and the frame-time governor. Pure logic with no three.js or DOM at import time, so Node tests can
// load it (tests/quality.test.mjs). gfx.js holds the rendering side; gameplay never reads anything in here.

// high: desktops. medium: phones and tablets, kept close to the old phone path's cost (1.25x, no MSAA, one merged
// grade + output pass). low: weak devices, the old phone path itself (Phong, one forward pass, no post, 1.25x).
export const TIERS = {
  high:   { name: 'high',   dpr: 2,    cells: 360, platelets: 160, nodules: 12, motes: 300, radial: 56, beam: true,  lite: false, phys: true,  post: true,  bloomScale: 1,   msaa: 4, refl: 0.4,  tex: 512 },
  medium: { name: 'medium', dpr: 1.25, cells: 110, platelets: 60,  nodules: 7,  motes: 0,   radial: 40, beam: false, lite: false, phys: false, post: true,  bloomScale: 0.5, msaa: 0, refl: 0.25, tex: 512 },
  low:    { name: 'low',    dpr: 1.25, cells: 110, platelets: 0,   nodules: 0,  motes: 0,   radial: 40, beam: false, lite: true,  phys: false, post: false, bloomScale: 0,   msaa: 0, refl: 0,    tex: 256 },
};

function deviceSignals() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const scr = typeof screen !== 'undefined' ? screen : {};
  const w = typeof innerWidth !== 'undefined' ? innerWidth : 1280, h = typeof innerHeight !== 'undefined' ? innerHeight : 720;
  return { mem: nav.deviceMemory || 0, cores: nav.hardwareConcurrency || 0, dpr: (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1,
    minSide: Math.min(scr.width || w, scr.height || h) };
}

// Device signals only: touch + screen size, pixel ratio, CPU cores and memory (Chrome/Android report memory; Safari does not).
export function detectTier(isTouch, env = deviceSignals()) {
  const { mem, cores, dpr } = env, small = env.minSide < 820;
  if ((mem && mem <= 2) || (cores && cores <= 2)) return 'low';
  if (isTouch || small) {
    if ((mem && mem <= 3) || (cores && cores <= 4 && dpr < 2)) return 'low';
    return 'medium';
  }
  if (cores && cores < 4) return 'medium';
  return 'high';
}

// ?quality=low|medium|high wins (no governor), then the old ?gfx= values and the Graphics setting (Auto / Sharp /
// Battery). govern: 'full' lets the governor shed effects and resolution (Auto), 'res' only resolution (Sharp keeps
// every effect the player asked for, but a phone that can't hold it still steps its resolution down), null nothing.
export function pickTier(qs, pref, isTouch, env) {
  const q = (qs.get('quality') || '').toLowerCase();
  if (TIERS[q]) return { tier: { ...TIERS[q] }, auto: false, govern: null };
  const g = qs.get('gfx') || pref || 'auto';
  if (g === 'high') return { tier: { ...TIERS.high }, auto: false, govern: 'res' };
  if (g === 'battery') return { tier: { ...TIERS.low, name: 'battery', dpr: 1, cells: 50, radial: 32 }, auto: false, govern: null };
  if (g === 'phone') return { tier: { ...TIERS.medium }, auto: false, govern: null };
  return { tier: { ...TIERS[detectTier(isTouch, env)] }, auto: true, govern: 'full' };
}

// ---------- governor ----------
// Steps it can drop, cheapest-to-lose first. Each drop is one step: an effect or one resolution cut, never both.
export const STEP_ORDER = ['refl', 'bloom', 'res85', 'post', 'res72'];
export function governorSteps(tier, mode) {
  if (!mode) return [];
  if (mode === 'res') return ['res85', 'res72'];
  return STEP_ORDER.filter((k) => (k === 'refl' ? tier.refl > 0 : k === 'bloom' || k === 'post' ? !!tier.post : true));
}
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

// frame(dtms, ctx) once per animation frame. ctx: { visible, active (in play), idle (the previous frame drew
// nothing, e.g. the throttled title screen), valveNear (a valve is in mirror range) }.
//  - Baseline: the display's own frame interval, the median rAF delta over a short warm-up right after boot
//    (skipping the first 0.5 s of shader-compile hitches), refreshed from idle frames on the title screen. A steady
//    cap (iPhone Low Power Mode at 30 fps, 90/120/144 Hz screens, opts.capMs) is therefore normal, not slow.
//  - Slow: smoothed frame time over 1.25 x max(baseline, capMs) for 2 s of play. capMs is the frame rate the tier
//    aims for, 60 fps by default, so a 90/120 Hz phone running a smooth 60 in play keeps its effects. Single long frames are clamped
//    and can't trigger it; play starts (and resumes) with a few seconds of grace.
//  - One step per drop; a step dropped twice stays off for the session; steps come back only after a long run of
//    frames at the baseline, never above the starting tier; the state is saved per session (opts.store).
export function makeGovernor(tier, apply, opts = {}) {
  const mode = opts.mode === undefined ? 'full' : opts.mode;
  const steps = governorSteps(tier, mode), capMs = opts.capMs ?? 1000 / 60, store = opts.store || null;
  const G = { refl: tier.refl > 0, bloom: !!tier.post, post: !!tier.post, res: 1 };
  let dropped = [], drops = {}, locked = new Set();
  const saved = store && mode ? store.load() : null;
  if (saved && saved.tier === tier.name && saved.mode === mode) {
    dropped = (saved.dropped || []).filter((k) => steps.includes(k));
    drops = { ...(saved.drops || {}) };
    locked = new Set((saved.locked || []).filter((k) => steps.includes(k)));
  }
  const derive = () => {
    const off = new Set(dropped);
    G.refl = tier.refl > 0 && !off.has('refl'); G.bloom = !!tier.post && !off.has('bloom'); G.post = !!tier.post && !off.has('post');
    G.res = off.has('res72') ? 0.72 : off.has('res85') ? 0.85 : 1;
  };
  derive();
  const persist = () => { if (store) store.save({ tier: tier.name, mode, dropped: [...dropped], drops: { ...drops }, locked: [...locked] }); };
  const GRACE = opts.grace ?? 3, WARM_SKIP = 0.5, WARM_LEN = 1.5;
  const s = { t: 0, base: 0, warm: [], idle: [], ft: 0, slow: 0, good: 0, cool: GRACE, wait: opts.wait ?? 10, lastUp: -1e9, upStep: null, wasActive: false };
  const interval = () => Math.max(s.base || 1000 / 60, capMs);
  // (before the warm-up ends the display is assumed to be 60 Hz)
  const threshold = () => 1.25 * interval();
  function setBase(ms) { s.base = Math.min(34, Math.max(4, ms)); }
  function down(ctx) {
    for (const k of steps) {
      if (dropped.includes(k)) continue;
      if (k === 'refl' && !ctx.valveNear) continue; // the mirror only renders near a valve: dropping it here gains nothing
      if ((k === 'refl' || k === 'bloom') && dropped.includes('post')) continue; // already off with the post chain
      dropped.push(k); drops[k] = (drops[k] || 0) + 1; if (drops[k] >= 2) locked.add(k);
      if (k === s.upStep && s.t - s.lastUp < 15) s.wait = Math.min(120, s.wait * 2);
      return true;
    }
    return false;
  }
  function up() {
    for (let i = dropped.length - 1; i >= 0; i--) {
      const k = dropped[i]; if (locked.has(k)) continue;
      dropped.splice(i, 1); s.upStep = k; s.lastUp = s.t; return true;
    }
    return false;
  }
  return {
    G, s, steps,
    get dropped() { return [...dropped]; }, get locked() { return [...locked]; }, threshold,
    grace(sec = GRACE) { s.cool = Math.max(s.cool, sec); s.slow = 0; s.good = 0; },
    frame(dtms, ctx = {}) {
      if (ctx.visible === false) { s.wasActive = false; return; }
      s.t += dtms / 1000;
      // display interval: warm-up window after boot, then refreshed from idle (non-drawing) frames
      if (!s.base) {
        if (s.t > WARM_SKIP && dtms < 250) s.warm.push(dtms);
        if (s.t > WARM_SKIP + WARM_LEN && s.warm.length >= 10) setBase(median(s.warm));
      }
      if (ctx.idle && dtms < 250) { s.idle.push(dtms); if (s.idle.length > 90) s.idle.shift(); if (s.idle.length >= 45) setBase(median(s.idle)); }
      if (!mode || !ctx.active) { s.wasActive = false; s.slow = 0; s.good = 0; return; }
      if (!s.wasActive) { s.wasActive = true; s.ft = interval(); s.cool = Math.max(s.cool, GRACE); }
      const thr = threshold(), d = Math.min(dtms, 3 * thr), k = 1 - Math.exp(-d / 500);
      s.ft += (d - s.ft) * k;
      if (s.cool > 0) { s.cool -= dtms / 1000; return; }
      if (s.ft > thr) { s.slow += d / 1000; s.good = 0; } else { s.slow = 0; s.good = s.ft < 1.1 * interval() ? s.good + d / 1000 : 0; }
      if (s.slow > 2) {
        if (down(ctx)) { derive(); apply(G); persist(); }
        s.slow = 0; s.cool = 2;
      } else if (s.good > s.wait) {
        if (up()) { derive(); apply(G); persist(); }
        s.good = 0; s.cool = 2;
      }
    },
  };
}

// sessionStorage-backed store for the governor: a phone that settled low starts there on the next load in this tab.
export function sessionStore(key = 'tiny-surgeon-gov') {
  return {
    load() { try { const r = sessionStorage.getItem(key); return r ? JSON.parse(r) : null; } catch (e) { return null; } },
    save(v) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* no storage */ } },
  };
}

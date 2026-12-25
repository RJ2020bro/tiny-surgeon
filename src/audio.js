// Small synthesized soundscape: muffled flow, heartbeat thumps, a few UI sounds.
let ctx = null, muted = false, musicOn = true, master, flowGain, flowFilter, lastBeat = -1, lastBreath = 0;

function env(node, t, a, peak, d) { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(freq, type, peak, a, d, glide) {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + a + d);
  env(g, t, a, peak, d); o.connect(g).connect(master); o.start(t); o.stop(t + a + d + 0.05);
}
function thump(peak) {
  if (!ctx) return;
  tone(58, 'sine', peak, 0.008, 0.22, 34);
  setTimeout(() => tone(52, 'sine', peak * 0.55, 0.008, 0.18, 32), 150);
}

// Music: a small step sequencer, not a pad. Tempo locks to each stage's heartbeat, so the beat you hear
// is the pulse that pushes the swarm. Instruments: Karplus-Strong plucked string (a real physical-model
// string, rendered once into buffers), a round sub bass, and soft filtered-noise ticks. Everything goes
// through one low-pass, as if heard through tissue.
const A4 = 440, hz = (m) => A4 * Math.pow(2, (m - 69) / 12);
// each stage: tempo source (beat seconds), scale (semitones), root midi, 2-bar riff (16th steps; -1 rest, n = scale step), bass roots per 2 bars
const SONGS = [
  { beat: 0.86, root: 50, scale: [0, 3, 5, 7, 10], riff: [0,-1,-1,2, -1,-1,4,-1, 3,-1,-1,-1, 2,-1,1,-1,  0,-1,-1,2, -1,-1,4,-1, 5,-1,4,-1, 3,-1,-1,-1], bass: [0, -4, -2, -5], tick: 0 },  // title
  { beat: 1.0, root: 50, scale: [0, 2, 3, 7, 8], riff: [0,-1,2,-1, 3,-1,-1,2, -1,-1,0,-1, 4,-1,3,-1,  0,-1,2,-1, 3,-1,-1,5, -1,4,-1,3, 2,-1,-1,-1], bass: [0, 0, -4, -2], tick: 1 },
  { beat: 1.1, root: 45, scale: [0, 3, 5, 7, 10], riff: [0,-1,-1,-1, 2,-1,-1,-1, 3,-1,-1,4, -1,-1,-1,-1, 0,-1,-1,-1, 2,-1,-1,-1, 5,-1,4,-1, 3,-1,-1,-1], bass: [0, -2, -4, -5], tick: 0 },
  { beat: 1.05, root: 53, scale: [0, 1, 5, 7, 8], riff: [0,-1,0,-1, 3,-1,-1,-1, 2,-1,1,-1, 0,-1,-1,-1, 0,-1,0,-1, 3,-1,-1,4, -1,3,-1,2, 1,-1,-1,-1], bass: [0, 1, -4, 0], tick: 1 },
  { beat: 0.95, root: 48, scale: [0, 3, 5, 6, 7, 10], riff: [0,-1,3,-1, 0,-1,4,-1, 0,-1,5,4, -1,3,-1,-1, 0,-1,3,-1, 0,-1,4,-1, 6,-1,5,-1, 4,3,-1,-1], bass: [0, 0, 3, -2], tick: 2 },
  { beat: 0.9, root: 46, scale: [0, 2, 3, 7, 8, 10], riff: [0,-1,-1,3, -1,-1,4,-1, -1,5,-1,4, 3,-1,-1,-1, 0,-1,-1,3, -1,-1,6,-1, 5,-1,4,-1, 3,-1,1,-1], bass: [0, -4, -5, -2], tick: 2 },
];
const pluckCache = new Map();
function pluckBuf(midi) {
  if (pluckCache.has(midi)) return pluckCache.get(midi);
  const sr = ctx.sampleRate, f = hz(midi), N = Math.max(2, Math.round(sr / f)), len = Math.floor(sr * 1.6);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0), ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let p = 0, prev = 0; const damp = 0.996 - Math.min(0.01, f / 60000);
  for (let i = 0; i < len; i++) { const nx = (p + 1) % N, v = damp * 0.5 * (ring[p] + ring[nx]); d[i] = ring[p] * 0.6 + prev * 0.4; prev = ring[p]; ring[p] = v; p = nx; }
  pluckCache.set(midi, buf); return buf;
}
let mus = null, song = 0, step = 0, nextT = 0, bar = 0, playingNow = false;
function ensureMusic() {
  if (mus || !ctx) return;
  const out = ctx.createGain(); out.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.5;
  const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); fb.gain.value = 0.28; wet.gain.value = 0.22;
  lp.connect(out); lp.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(out); out.connect(master);
  const nl = ctx.sampleRate * 0.06, nb = ctx.createBuffer(1, nl, ctx.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nl; i++) nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nl, 4);
  mus = { out, lp, dl, noise: nb };
}
function playPluck(midi, t, g) {
  const s = ctx.createBufferSource(), v = ctx.createGain(); s.buffer = pluckBuf(midi); v.gain.value = g; s.connect(v).connect(mus.lp); s.start(t); s.stop(t + 1.6);
}
function playBass(midi, t, dur) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), v = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = hz(midi); o2.frequency.value = hz(midi - 12);
  f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(140, t + dur);
  v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.16, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f); o2.connect(f); f.connect(v).connect(mus.lp); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}
function playTick(t, g, hi) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain();
  s.buffer = mus.noise; f.type = 'bandpass'; f.frequency.value = hi ? 7000 : 3200; f.Q.value = 1.2; v.gain.value = g;
  s.connect(f).connect(v).connect(mus.lp); s.start(t);
}
function schedule() {
  const S = SONGS[song], st = S.beat / 4; mus.dl.delayTime.value = S.beat * 0.75;
  while (nextT < ctx.currentTime + 0.25) {
    const i = step % 32, t = nextT;
    if (i === 0) bar = (bar + 1) % 4;
    const root = S.root + S.bass[bar], n = S.riff[i];
    if (n >= 0) { const deg = S.scale[n % S.scale.length] + 12 * Math.floor(n / S.scale.length); playPluck(root + 12 + deg + (bar === 3 && i > 24 ? 12 : 0), t, i % 4 === 0 ? 0.5 : 0.34); }
    if (i % 8 === 2) playBass(root - 12, t, st * 5);
    if (playingNow && S.tick && i % 2 === 0) playTick(t, i % 4 === 2 ? 0.05 : 0.025, S.tick === 2 && i % 4 === 2);
    step++; nextT += st;
  }
}

// Recorded music: Bach's Goldberg Variations played by Kimiko Ishizaka (The Open Goldberg Variations, CC0; see CREDITS.md).
// Loaded only when a stage starts, so boot stays light. Two <audio> elements cross-fade through Web Audio gains
// (iOS ignores element.volume). The sequencer above is only a fallback if a file fails to load.
const TRACKS = ['goldberg-aria', 'goldberg-var01', 'goldberg-var05', 'goldberg-var14', 'goldberg-var26', 'goldberg-var29'];
const decks = []; let deckOn = 0, curTrack = -1, useSeq = false;
function deck(i) {
  if (decks[i]) return decks[i];
  const el = new window.Audio(); el.loop = true; el.preload = 'none'; el.setAttribute('playsinline', '');
  const g = ctx.createGain(); g.gain.value = 0;
  try { ctx.createMediaElementSource(el).connect(g); } catch (e) { /* already wired */ }
  g.connect(master);
  el.addEventListener('error', () => { if (decks[deckOn] && decks[deckOn].el === el) { useSeq = true; } });
  return (decks[i] = { el, g });
}
function playTrack(k) {
  if (k === curTrack) return; curTrack = k;
  const t = ctx.currentTime, old = decks[deckOn];
  if (old) { old.g.gain.setTargetAtTime(0, t, 0.5); const el = old.el; setTimeout(() => { if (decks[deckOn].el !== el) el.pause(); }, 2500); }
  deckOn = 1 - deckOn; const d = deck(deckOn);
  d.el.src = 'music/' + TRACKS[k] + '.mp3'; d.el.currentTime = 0;
  const pr = d.el.play(); if (pr && pr.catch) pr.catch(() => {});
  d.g.gain.cancelScheduledValues(t); d.g.gain.setValueAtTime(0, t); d.g.gain.setTargetAtTime(musicOn ? (k ? 0.55 : 0.45) : 0, t + 0.1, 0.6);
  useSeq = false;
}

export const Audio = {
  music(stage) {
    if (!ctx) return; ensureMusic();
    song = stage < 0 ? 0 : 1 + (stage % 5); step = 0; bar = -1; nextT = ctx.currentTime + 0.4; playingNow = stage >= 0;
    playTrack(stage < 0 ? 0 : 1 + (stage % 5));
    mus.out.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
  },
  setMusic(on) {
    musicOn = on; if (!ctx) return; const t = ctx.currentTime;
    const d = decks[deckOn]; if (d) { d.g.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.3); if (on && d.el.paused) d.el.play().catch(() => {}); }
    if (mus) mus.out.gain.setTargetAtTime(on && useSeq ? 0.4 : 0, t, 0.3);
  },
  pauseMusic(p) { const d = decks[deckOn]; if (d) { if (p) d.el.pause(); else if (musicOn) d.el.play().catch(() => {}); } },
  setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.7; },
  start() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
    // brown noise for the flow
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    flowFilter = ctx.createBiquadFilter(); flowFilter.type = 'lowpass'; flowFilter.frequency.value = 300; flowFilter.Q.value = 0.7;
    flowGain = ctx.createGain(); flowGain.gain.value = 0;
    src.connect(flowFilter).connect(flowGain).connect(master); src.start();
    Audio.music(-1);
  },
  update(state, L) {
    if (!ctx || !L) return;
    const t = ctx.currentTime;
    if (mus && musicOn && useSeq) { mus.out.gain.setTargetAtTime(0.4, t, 0.5); schedule(); }
    if (mus) mus.lp.frequency.setTargetAtTime(state.mode === 'play' ? 1500 + state.pulse * 900 : 2200, t, 0.1);
    const active = state.mode === 'play';
    const p = state.pulse * (state.restored ? 1.6 : 1);
    flowGain.gain.setTargetAtTime(active ? 0.1 + p * 0.22 : 0.06, t, 0.08);
    flowFilter.frequency.setTargetAtTime(180 + p * 420, t, 0.08);
    if (active && L.pulse === 'heart') {
      const beat = Math.floor(state.t / L.beat);
      const ph = (state.t / L.beat) % 1;
      if (beat !== lastBeat && ph > 0.06) { lastBeat = beat; thump(0.5); }
    }
  },
  snap(f) { tone(900 + f * 500, 'triangle', 0.18, 0.003, 0.09, 260); tone(140, 'sine', 0.25 * f, 0.004, 0.16, 60); },
  bump() { tone(110, 'sine', 0.22, 0.004, 0.12, 70); },
  catch() { tone(660, 'sine', 0.12, 0.005, 0.12, 990); },
  miss() { tone(220, 'sawtooth', 0.05, 0.01, 0.35, 140); },
  win() { [392, 494, 587, 784].forEach((f, i) => setTimeout(() => tone(f, 'sine', 0.12, 0.02, 1.2), i * 90)); },
  cardOpen() { tone(523, 'sine', 0.06, 0.01, 0.4); },
};

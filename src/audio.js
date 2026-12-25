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

// Music: a slow four-chord pad per stage (minor keys, i-VI-III-VII), quiet under the flow sound.
const ROOTS = [146.83, 110.0, 174.61, 130.81]; // D, A, F, C
const PROG = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
let pad = null, padStage = -2, padChord = -1, padT = 0;
function ensurePad() {
  if (pad || !ctx) return;
  const out = ctx.createGain(); out.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 820; lp.Q.value = 0.4;
  lp.connect(out).connect(master);
  const osc = [];
  for (let i = 0; i < 6; i++) { const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.detune.value = (i % 2 ? 7 : -5); const g = ctx.createGain(); g.gain.value = i < 3 ? 0.33 : 0.14; o.connect(g).connect(lp); o.start(); osc.push(o); }
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 260; lfo.connect(lg).connect(lp.frequency); lfo.start();
  pad = { out, osc };
}
function setChord(i) {
  const root = ROOTS[Math.max(0, padStage) % 4] * (padStage < 0 ? 0.75 : 1), ch = PROG[i % 4], t = ctx.currentTime;
  pad.osc.forEach((o, k) => o.frequency.setTargetAtTime(root * Math.pow(2, ch[k % 3] / 12) * (k < 3 ? 1 : 2), t, 0.9));
}

export const Audio = {
  music(stage) {
    if (!ctx) return; ensurePad();
    padStage = stage; padChord = 0; padT = ctx.currentTime; setChord(0);
    pad.out.gain.setTargetAtTime(!musicOn ? 0 : stage < 0 ? 0.035 : 0.05, ctx.currentTime, 1.2);
  },
  setMusic(on) { musicOn = on; if (pad) pad.out.gain.setTargetAtTime(on ? 0.04 : 0, ctx.currentTime, 0.3); },
  setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.7; },
  start() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    setTimeout(() => { if (padStage === -2) Audio.music(-1); }, 50);
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
    // brown noise for the flow
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    flowFilter = ctx.createBiquadFilter(); flowFilter.type = 'lowpass'; flowFilter.frequency.value = 300; flowFilter.Q.value = 0.7;
    flowGain = ctx.createGain(); flowGain.gain.value = 0;
    src.connect(flowFilter).connect(flowGain).connect(master); src.start();
  },
  update(state, L) {
    if (!ctx || !L) return;
    const t = ctx.currentTime;
    if (pad && t - padT > 7) { padT = t; padChord++; setChord(padChord); }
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

// Small synthesized soundscape: muffled flow, heartbeat thumps, a few UI sounds.
let ctx = null, muted = false, master, flowGain, flowFilter, lastBeat = -1, lastBreath = 0;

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

export const Audio = {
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
  },
  update(state, L) {
    if (!ctx || !L) return;
    const t = ctx.currentTime;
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

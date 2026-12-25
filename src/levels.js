// Four operations, each based on something soft or magnetic microrobots have been built and tested for.
// Sizes and speeds are scaled for play; the shape of the physics (wall-slow flow, heartbeat surges,
// peristaltic squeezes) is real.
const wind = (n, len, amp, seed) => {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = (i / n) * len;
    pts.push([Math.sin(i * 0.9 + seed) * amp + Math.sin(i * 0.37 + seed * 2) * amp * 0.6, Math.cos(i * 0.7 + seed * 1.3) * amp * 0.7, z]);
  }
  return pts;
};

// look: wall/lesion colours are linear RGB multipliers on the cell texture; the rest are hex colours.
export const LEVELS = [
  {
    id: 'biopsy', op: 'biopsy', name: 'Biopsy', place: 'Colon · three polyps to sample', action: 'GRAB',
    points: wind(10, 52, 1.8, 0.4), R: 1.25, umax: 3.2, thrust: 2.6, pulse: 'peri', fog: 0.06,
    folds: { period: 3.4, depth: 0.15 },
    look: { wall: [0.85, 0.44, 0.37], lesion: [0.5, 0.08, 0.13], done: [1.0, 0.72, 0.62], fog: 0x260c08, bg: 0x0e0504, sky: 0xd07a66, ground: 0x2e0c08, fill: 0xffa488, rbc: false, skin: 'mucosa', tex: 1, bumpy: 0.5 },
    plaques: [
      { s: 12, a: 0.7, h: 0.3, w: 0.42, p: 8, t: 'polyp' },
      { s: 24, a: 3.7, h: 0.32, w: 0.42, p: 8, t: 'polyp' },
      { s: 37, a: 2.0, h: 0.3, w: 0.42, p: 8, t: 'polyp' },
    ],
    wbc: [], par: 34,
    hints: [
      { s: 1.6, text: 'Drag anywhere to steer.', dur: 3.5 },
      { s: 6, text: 'Squeeze waves roll toward you. Hug the wall to ride them out.', dur: 4.5 },
      { s: 9.5, text: 'Touch the polyp in the ring and hold Grab to take a sample.', dur: 5 },
    ],
  },
  {
    id: 'deliver', op: 'deliver', name: 'Drug drop', place: 'Liver artery · four tumors', action: 'RELEASE', ammo: 8,
    points: wind(11, 56, 1.4, 2.1), R: 1.05, umax: 2.6, thrust: 2.8, pulse: 'heart', beat: 1.0, fog: 0.075,
    look: { wall: [0.42, 0.085, 0.06], lesion: [0.55, 0.36, 0.5], done: [0.25, 0.95, 0.78], fog: 0x1a0302, bg: 0x0b0101, sky: 0x8a2418, ground: 0x2a0504, fill: 0xff7a5c, rbc: true },
    plaques: [
      { s: 13, a: 0.4, h: 0.38, w: 1.0, p: 2, t: 'tumor' },
      { s: 24, a: 2.6, h: 0.42, w: 1.1, p: 2, t: 'tumor' },
      { s: 35, a: 4.6, h: 0.4, w: 1.0, p: 2, t: 'tumor' },
      { s: 46, a: 1.4, h: 0.44, w: 1.1, p: 2, t: 'tumor' },
    ],
    wbc: [{ s: 19, a: 4.0 }, { s: 40, a: 0.2 }], par: 38,
    hints: [
      { s: 1.6, text: 'Each heartbeat sends a surge of blood at you.', dur: 4 },
      { s: 7, text: 'Tap Release to fire a drug capsule at the tumor ahead.', dur: 4.5 },
      { s: 10.5, text: 'The surge blows capsules back. Fire from near the wall, between beats.', dur: 5 },
    ],
  },
  {
    id: 'canal', op: 'scrub', name: 'Root canal', place: 'Lower molar · infected root', action: 'SPIN',
    points: wind(9, 40, 2.2, 4.2), R: 0.6, umax: 0.35, thrust: 2.0, pulse: 'none', base: 1, fog: 0.07,
    sten: { s0: 30, len: 20, r: 0.36, ramp: 10 },
    look: { wall: [0.74, 0.62, 0.46], lesion: [0.42, 0.5, 0.12], done: [0.74, 0.62, 0.46], fog: 0x15110a, bg: 0x070503, sky: 0xf0dcc0, ground: 0x30261a, fill: 0xffe6c4, rbc: false, skin: 'dentin', tex: 1, bumpy: 0.5 },
    plaques: [],
    biofilm: [
      { s: 5, a: 0.0, w: 2.2, span: 1.3 }, { s: 9, a: 3.0, w: 2.6, span: 1.6 }, { s: 14, a: 1.6, w: 2.2, span: 1.2 },
      { s: 18, a: 4.6, w: 3.0, span: 1.8 }, { s: 23, a: 0.8, w: 2.4, span: 1.4 }, { s: 27, a: 3.6, w: 2.6, span: 1.5 },
      { s: 32, a: 5.6, w: 2.4, span: 1.6 },
    ],
    wbc: [], par: 42,
    hints: [
      { s: 1.4, text: 'Green slime is bacterial biofilm. Steer against it to scrub it off.', dur: 5 },
      { s: 7, text: 'Hold Spin to scrub faster. You slow down while spinning.', dur: 4.5 },
      { s: 26, text: 'The canal narrows toward the root tip.', dur: 3.5 },
    ],
  },
  {
    id: 'clot', op: 'clot', name: 'The clot', place: 'Brain artery · stroke', action: 'DRILL',
    points: wind(8, 40, 1.0, 5.6), R: 0.78, umax: 1.4, thrust: 2.8, pulse: 'heart', beat: 1.0, fog: 0.09,
    look: { wall: [0.42, 0.085, 0.06], lesion: [0.8, 0.55, 0.22], done: [0.8, 0.55, 0.22], fog: 0x1a0302, bg: 0x0b0101, sky: 0x8a2418, ground: 0x2a0504, fill: 0xff7a5c, rbc: true },
    plaques: [{ s: 10, a: 1.0, h: 0.3, w: 1.4 }, { s: 19, a: 4.0, h: 0.32, w: 1.4 }],
    clot: { s: 34 }, fold: true, par: 52,
    hints: [
      { s: 1.6, text: 'A clot is cutting off blood to the brain. Get there fast.', dur: 4.5 },
    ],
    wbc: [{ s: 14, a: 3.0 }, { s: 24, a: 0.4 }],
  },
];

// Five stages. Each is one job for the swarm: get the payload through a vessel full of obstacles and deliver it.
// Coordinates: s runs along the vessel; (x, y) is the cross-section, x to the screen's right, y up. Vessel radius ~1.
//
// Obstacles
//   plaque  {s, a, h, w}        fatty bump on the wall at angle a (steer around it)
//   wbc     {s, x, y, r}        white blood cell drifting in the lumen (steer around it)
//   valve   {s, a, o, gap}      vein valve: a membrane with one slit (angle a, offset o). Only Stream fits through
//   sten    {s, len, r}         narrowing to radius r. Only Stream fits
//   debris  {s, x, y, r}        floating fibrin in the middle. Scaffold rings around it, or Stream slips past at the edge
//   collapse{s, len}            the wall caves in as you arrive. Hold Scaffold through it to brace it open
//   pickup  {s, x, y}           a stray robot that joins the swarm
// goal: {s, x, y, r, kind}      the delivery ring at the end (kind 'ring'), or a final collapse to brace ('brace')
const wind = (n, len, amp, seed) => {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = (i / n) * len;
    pts.push([Math.sin(i * 0.9 + seed) * amp + Math.sin(i * 0.37 + seed * 2) * amp * 0.6, Math.cos(i * 0.7 + seed * 1.3) * amp * 0.5, z]);
  }
  return pts;
};
const P = Math.PI;

export const STAGES = [
  {
    id: 'carotid', name: 'First dive', place: 'Carotid artery', job: 'Drop anti-inflammatory drug on the plaque',
    points: wind(14, 112, 2.2, 0.4), R: 1.0, speed: 2.7, pulse: 'heart', beat: 1.0, fog: 0.075, teach: 'steer',
    obstacles: [
      { t: 'pickup', s: 12, x: -0.35, y: 0.25 },
      { t: 'plaque', s: 18, a: 0, h: 0.5, w: 1.4 },
      { t: 'plaque', s: 26, a: P, h: 0.5, w: 1.4 },
      { t: 'pickup', s: 31, x: 0.45, y: -0.3 },
      { t: 'wbc', s: 36, x: 0.25, y: 0.2, r: 0.24 },
      { t: 'plaque', s: 44, a: P / 2, h: 0.55, w: 1.5 },
      { t: 'wbc', s: 52, x: -0.3, y: -0.25, r: 0.24 },
      { t: 'plaque', s: 60, a: 0.8, h: 0.45, w: 1.4 }, { t: 'plaque', s: 60, a: 0.8 + P, h: 0.4, w: 1.4 },
      { t: 'pickup', s: 66, x: 0, y: 0.45 },
      { t: 'wbc', s: 74, x: 0.3, y: -0.1, r: 0.26 }, { t: 'wbc', s: 77, x: -0.35, y: 0.25, r: 0.22 },
      { t: 'plaque', s: 85, a: -P / 2, h: 0.55, w: 1.5 },
      { t: 'wbc', s: 92, x: 0.1, y: 0.35, r: 0.24 },
    ],
    goal: { s: 104, x: 0.42, y: 0.15, r: 0.42, kind: 'ring', label: 'Inflamed plaque', tint: 0xd8a040 },
  },
  {
    id: 'vein', name: 'Valves', place: 'Leg vein', job: 'Carry clot-dissolving drug through the valves',
    points: wind(14, 112, 1.8, 2.1), R: 1.05, speed: 2.6, pulse: 'breath', fog: 0.08, teach: 'stream',
    obstacles: [
      { t: 'pickup', s: 10, x: 0.3, y: 0.3 },
      { t: 'wbc', s: 16, x: -0.3, y: 0.1, r: 0.24 },
      { t: 'valve', s: 26, a: 0, o: 0, gap: 0.21, teach: 'stream' },
      { t: 'pickup', s: 33, x: -0.4, y: -0.2 },
      { t: 'plaque', s: 39, a: 2.2, h: 0.45, w: 1.4 },
      { t: 'valve', s: 48, a: P / 2, o: 0.0, gap: 0.21 },
      { t: 'wbc', s: 56, x: 0.3, y: -0.3, r: 0.24 },
      { t: 'pickup', s: 61, x: 0.4, y: 0.25 },
      { t: 'valve', s: 69, a: 0.6, o: 0.25, gap: 0.21 },
      { t: 'wbc', s: 77, x: -0.25, y: 0.3, r: 0.25 },
      { t: 'valve', s: 86, a: -0.4, o: -0.2, gap: 0.21 },
      { t: 'wbc', s: 93, x: 0.3, y: 0.0, r: 0.24 },
    ],
    goal: { s: 104, x: -0.38, y: -0.2, r: 0.44, kind: 'ring', label: 'Deep vein clot', tint: 0x7a1410 },
  },
  {
    id: 'collapse', name: 'Scaffold', place: 'Femoral artery', job: 'Brace a collapsing artery wall',
    points: wind(14, 112, 2.0, 4.2), R: 1.0, speed: 2.6, pulse: 'heart', beat: 1.05, fog: 0.08, teach: 'scaffold',
    obstacles: [
      { t: 'pickup', s: 10, x: -0.3, y: 0.3 },
      { t: 'collapse', s: 22, len: 6, teach: 'scaffold' },
      { t: 'pickup', s: 32, x: 0.4, y: 0.2 },
      { t: 'debris', s: 38, x: 0, y: 0, r: 0.32 },
      { t: 'plaque', s: 46, a: 0.4, h: 0.45, w: 1.4 },
      { t: 'collapse', s: 54, len: 6 },
      { t: 'wbc', s: 64, x: 0.3, y: 0.3, r: 0.24 },
      { t: 'debris', s: 71, x: 0.05, y: -0.08, r: 0.32 },
      { t: 'pickup', s: 76, x: -0.4, y: -0.3 },
      { t: 'collapse', s: 82, len: 6 },
    ],
    goal: { s: 98, len: 7, kind: 'brace', label: 'Weak wall: brace it' },
  },
  {
    id: 'liver', name: 'Tumor run', place: 'Liver artery', job: 'Deliver chemotherapy to the tumor',
    points: wind(15, 120, 1.6, 5.1), R: 0.95, speed: 2.8, pulse: 'heart', beat: 0.95, fog: 0.08,
    obstacles: [
      { t: 'pickup', s: 10, x: 0.3, y: -0.3 },
      { t: 'plaque', s: 17, a: 2.5, h: 0.5, w: 1.4 },
      { t: 'sten', s: 26, len: 5, r: 0.3, teach: 'stream' },
      { t: 'pickup', s: 36, x: -0.35, y: 0.3 },
      { t: 'debris', s: 43, x: 0, y: 0.05, r: 0.3 },
      { t: 'wbc', s: 51, x: 0.3, y: -0.2, r: 0.24 },
      { t: 'collapse', s: 59, len: 6 },
      { t: 'wbc', s: 69, x: -0.3, y: 0.2, r: 0.24 }, { t: 'plaque', s: 70, a: 0, h: 0.45, w: 1.4 },
      { t: 'pickup', s: 75, x: 0.0, y: -0.45 },
      { t: 'sten', s: 82, len: 6, r: 0.3 },
      { t: 'debris', s: 95, x: 0.05, y: 0, r: 0.3 },
      { t: 'wbc', s: 102, x: 0.2, y: 0.3, r: 0.22 },
    ],
    goal: { s: 112, x: 0.0, y: 0.42, r: 0.42, kind: 'ring', label: 'Tumor', tint: 0x8a5a86 },
  },
  {
    id: 'brain', name: 'The clot', place: 'Brain artery', job: 'Dissolve the clot behind a stroke',
    points: wind(15, 124, 1.3, 6.3), R: 0.9, speed: 3.0, pulse: 'heart', beat: 0.9, fog: 0.09,
    obstacles: [
      { t: 'pickup', s: 9, x: -0.3, y: -0.25 },
      { t: 'wbc', s: 15, x: 0.25, y: 0.15, r: 0.24 },
      { t: 'plaque', s: 21, a: P * 0.75, h: 0.5, w: 1.4 },
      { t: 'sten', s: 29, len: 5, r: 0.28 },
      { t: 'pickup', s: 38, x: 0.35, y: 0.25 },
      { t: 'collapse', s: 45, len: 6 },
      { t: 'debris', s: 55, x: 0, y: 0, r: 0.3 },
      { t: 'wbc', s: 62, x: -0.3, y: 0.25, r: 0.22 }, { t: 'wbc', s: 65, x: 0.3, y: -0.25, r: 0.22 },
      { t: 'pickup', s: 70, x: 0, y: 0.4 },
      { t: 'sten', s: 77, len: 5, r: 0.28 },
      { t: 'plaque', s: 86, a: 0.3, h: 0.45, w: 1.3 }, { t: 'plaque', s: 86, a: 0.3 + P, h: 0.4, w: 1.3 },
      { t: 'collapse', s: 94, len: 6 },
      { t: 'debris', s: 104, x: 0.05, y: 0.05, r: 0.28 },
    ],
    goal: { s: 116, x: 0, y: 0, r: 0.5, kind: 'ring', label: 'The clot', tint: 0x5a0a08, clot: true },
  },
];

// Deep dive: endless legs built from a seed. Each leg is a little faster and busier; robots carry over.
export function makeLeg(k, seed) {
  let h = (seed * 2654435761 + k * 40503) >>> 0;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (h >>> 8) / 16777216; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const R = Math.max(0.86, 1.0 - k * 0.02), gapS = Math.max(5.2, 8.5 - k * 0.45);
  const obstacles = []; let s = 11, lastPick = 0;
  const kinds = k === 0 ? ['plaque', 'wbc', 'valve', 'plaque', 'wbc'] : ['plaque', 'wbc', 'valve', 'sten', 'debris', 'collapse', 'wbc', 'plaque', 'valve'];
  while (s < 108) {
    if (s - lastPick > 24 + k * 10) { obstacles.push({ t: 'pickup', s, x: (rnd() - 0.5) * 0.8, y: (rnd() - 0.5) * 0.8 }); lastPick = s; s += 4; continue; }
    const t = pick(kinds), a = rnd() * P * 2;
    if (t === 'plaque') obstacles.push({ t, s, a, h: 0.42 + rnd() * 0.12, w: 1.4 });
    else if (t === 'wbc') { const r = 0.2 + rnd() * 0.12; obstacles.push({ t, s, x: Math.cos(a) * (R - r - 0.2) * rnd(), y: Math.sin(a) * (R - r - 0.2) * rnd(), r }); }
    else if (t === 'valve') obstacles.push({ t, s, a, o: (rnd() - 0.5) * 0.5, gap: 0.21 });
    else if (t === 'sten') { obstacles.push({ t, s, len: 4, r: 0.3 }); s += 5; }
    else if (t === 'debris') obstacles.push({ t, s, x: (rnd() - 0.5) * 0.1, y: (rnd() - 0.5) * 0.1, r: 0.28 + rnd() * 0.05 });
    else if (t === 'collapse') { obstacles.push({ t, s, len: 5 }); s += 5; }
    s += gapS * (0.85 + rnd() * 0.3) * (k >= 2 && rnd() < Math.min(0.45, k * 0.06) ? 0.55 : 1);
  }
  return {
    id: 'deep', name: 'Deep dive', place: `Leg ${k + 1}`, job: k ? `Leg ${k + 1}: faster` : 'Endless. How far can the swarm go?',
    points: wind(15, 122, 1.2 + rnd() * 1.0, rnd() * 7), R, speed: Math.min(4.2, 2.7 + k * 0.16), pulse: 'heart', beat: Math.max(0.7, 1.0 - k * 0.04), fog: 0.08,
    obstacles, goal: { s: 116, x: 0, y: 0, r: 1, kind: 'leg' },
  };
}

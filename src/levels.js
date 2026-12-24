// Four short stages, about a minute each. Flow speeds and sizes are scaled for play;
// the shape of the physics (wall-slow flow, heartbeat pulses, faster jets in narrowings) is real.
const wind = (n, len, amp, seed) => {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = (i / n) * len;
    pts.push([Math.sin(i * 0.9 + seed) * amp + Math.sin(i * 0.37 + seed * 2) * amp * 0.6, Math.cos(i * 0.7 + seed * 1.3) * amp * 0.7, z]);
  }
  return pts;
};

export const LEVELS = [
  {
    id: 'vein', name: 'Leg vein', place: 'Popliteal vein, behind the knee',
    points: wind(10, 56, 1.6, 0.4), R: 1.0, umax: 3.6, thrust: 3.0, pulse: 'breath', fog: 0.085,
    valves: [20, 38], plaques: [], par: 34,
    hints: [
      { s: 1.6, text: 'Drag anywhere to steer. Blood pushes you back.', dur: 4.5 },
      { s: 7, text: 'Flow is slowest near the wall. Hug it.', dur: 4.5 },
      { s: 15, text: 'Vein valves open when the flow surges. Slip through the slit at its edge.', dur: 5 },
    ],
    fact: 'Blood in a vessel moves fastest in the middle and almost stops at the wall. Real microrobots use this: a 2021 swarm rolled upstream by staying against the vessel wall (Ahmed et al., Nature Machine Intelligence).',
  },
  {
    id: 'artery', name: 'Heartbeat', place: 'Common carotid artery',
    points: wind(11, 60, 1.4, 2.1), R: 1.1, umax: 2.6, thrust: 3.0, pulse: 'heart', beat: 1.0, fog: 0.075,
    valves: [],
    // plaque pairs leave only a thin gap, so you must cross mid-vessel between beats
    plaques: [
      { s: 11, a: 0.3, h: 0.55, w: 1.5, p: 1.5 }, { s: 11, a: 3.44, h: 0.45, w: 1.5, p: 1.5 },
      { s: 20, a: 1.9, h: 0.6, w: 1.7, p: 1.5 }, { s: 20, a: 5.0, h: 0.5, w: 1.7, p: 1.5 },
      { s: 29, a: 4.0, h: 0.58, w: 1.6, p: 1.5 }, { s: 29, a: 0.9, h: 0.5, w: 1.6, p: 1.5 },
      { s: 38, a: 2.6, h: 0.6, w: 1.8, p: 1.5 }, { s: 38, a: 5.7, h: 0.52, w: 1.8, p: 1.5 },
      { s: 47, a: 0.0, h: 0.58, w: 1.6, p: 1.5 }, { s: 47, a: 3.1, h: 0.55, w: 1.6, p: 1.5 },
    ],
    par: 36,
    hints: [
      { s: 1.6, text: 'Arteries pulse. Each heartbeat sends a surge down the vessel.', dur: 4.5 },
      { s: 8, text: 'Yellow plaque forces you off the wall. Cross it between beats.', dur: 5 },
    ],
    fact: 'Artery flow is pulsatile: a fast surge each heartbeat, then a slow stretch. The yellow bumps are atherosclerotic plaque, fatty deposits that narrow arteries and can start the clots behind strokes.',
  },
  {
    id: 'narrow', name: 'The narrowing', place: 'Internal carotid stenosis',
    points: wind(10, 54, 1.2, 4.2), R: 0.95, umax: 2.6, thrust: 3.0, pulse: 'heart', beat: 1.05, base: 0.3, fog: 0.08,
    valves: [], plaques: [{ s: 14, a: 2.2, h: 0.35, w: 1.5 }],
    sten: { s0: 24, len: 9, r: 0.4, ramp: 3 }, fold: true, par: 40,
    hints: [
      { s: 1.6, text: 'Hold Fold to compress the robot. Let go and it snaps forward.', dur: 5 },
      { s: 17, text: 'Ahead the artery narrows. Blood speeds up to squeeze through.', dur: 4.5 },
      { s: 23.5, text: 'Snap between heartbeats to climb the jet.', dur: 4 },
    ],
    fact: 'When an artery narrows, the same blood has to pass through a smaller hole, so it speeds up. Halve the width and the flow runs about four times faster. Your robot is a Kresling origami tube: folding it stores energy like a spring.',
  },
  {
    id: 'clot', name: 'The clot', place: 'Middle cerebral artery',
    points: wind(8, 40, 1.0, 5.6), R: 0.78, umax: 1.4, thrust: 2.8, pulse: 'heart', beat: 1.0, fog: 0.09,
    valves: [], plaques: [{ s: 10, a: 1.0, h: 0.3, w: 1.4 }, { s: 19, a: 4.0, h: 0.32, w: 1.4 }],
    clot: { s: 34 }, fold: true, par: 52,
    hints: [
      { s: 1.6, text: 'A clot is blocking blood to part of the brain. Reach it fast.', dur: 4.5 },
    ],
    fact: 'This is an ischemic stroke: a clot cuts off blood to brain tissue. Doctors remove clots with catheters and clot-dissolving drugs. Researchers are testing magnetic microrobots that spin against a clot to break it up.',
  },
];

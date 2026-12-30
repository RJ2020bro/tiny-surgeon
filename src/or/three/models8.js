// Operating room 3D models, batch 8: the scan rooms (CT, ultrasound, MRI). Each scan is a picture of real 3D anatomy,
// so the organs here are solid shapes read through the same tissue shader as the x-ray room: bright tissue glows by
// how much of it the beam crosses (screen blend), fluid, air and dark lesions take light away (multiply). Hearts beat,
// lungs breathe, the bowel loop drifts. The procedure's live art (needles, dose maps, heat, targets) stays on the
// screen above, drawn as before.
import * as THREE from 'three';
import { attM, thicken, boneTube, blob, SPH, CYL } from './models7.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const TAU = Math.PI * 2, CX = 180, CY = 330;
const lumpy = (seed, amp = 0.08) => { const g = SPH.clone(), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + amp * (Math.sin(v.x * 4 + seed) * Math.cos(v.y * 3 + seed * 2) + 0.5 * Math.sin(v.z * 6 + v.x * 2 + seed)); p.setXYZ(i, v.x * n, v.y * n, v.z * n); } g.computeVertexNormals(); return g; };
const slab = (pts, mat, h) => { // a sculpted outline (design points) given real thickness with rounded edges
  const v = []; for (const [x, y] of pts) { const q = new THREE.Vector2(x, -y); if (!v.length || q.distanceTo(v[v.length - 1]) > 1.5) v.push(q); } if (v.length > 2 && v[0].distanceTo(v[v.length - 1]) < 1.5) v.pop(); const sh = new THREE.Shape(); sh.moveTo(v[0].x, v[0].y); sh.splineThru([...v.slice(1), v[0]]);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: true, bevelThickness: h, bevelSize: h * 0.6, bevelSegments: 8, curveSegments: 8 }); geo.translate(0, 0, -0.5);
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 4; m.frustumCulled = false; return m;
};
let CLIP = '', GAIN = 1; // set by each builder: its scan window, and how bright its tissue reads
const grey = (a, rim = 0.6, pow = 1.5, tint = [0.86, 0.86, 0.88]) => (K) => attM(K, a * GAIN, rim, pow, 'screen', tint, CLIP);
const dark = (a, rim = 0, pow = 1) => (K) => attM(K, a * 2.2, rim, pow, 'mult', [1, 1, 1], CLIP);
const order = (m, o) => { m.renderOrder = o; return m; };
const done = (g, extra = []) => { thicken(g, [SPH, CYL, ...extra]); return g; };

function rhythm(K) {
  const g = new THREE.Group(), wall = grey(0.55, 1.1, 2)(K), pool = grey(0.9, 0.3, 1, [0.95, 0.93, 0.9])(K);
  const heart = blob(lumpy(3, 0.07), wall, 180, 340, -30, 125, 145, 80); g.add(heart);
  const atrium = blob(lumpy(7, 0.05), pool, 180, 330, -10, 70, 80, 50); g.add(atrium); // contrast-filled left atrium
  const ringM = grey(1.4, 1.2, 1.5, [1, 0.97, 0.92])(K), ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 10, 80), ringM); ring.renderOrder = 5; g.add(ring);
  g.add(blob(SPH, grey(1.1, 1.4, 2.5)(K), 180, 548, -40, 34, 26, 30), blob(SPH, pool, 238, 520, -40, 22, 22, 22)); // vertebral body and descending aorta
  done(g);
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s, b = Math.max(0, Math.sin((R.t / 0.9) * TAU)) * 0.03;
      heart.scale.set(125 * (1 - b), 145 * (1 - b), 80); atrium.scale.set(70 * (1 + b), 80 * (1 + b), 50);
      ring.position.copy(L(s.cx, s.cy, 0)); ring.scale.set(s.rx, s.ry, 40);
    },
  };
}

function dbs(K) {
  const g = new THREE.Group(), skull = grey(0.9, 1.8, 4, [0.95, 0.95, 0.95])(K), brain = grey(0.35, 0.2, 1, [0.62, 0.62, 0.64])(K), csf = dark(0.9)(K);
  for (const cy of [240, 440]) {
    g.add(blob(SPH, skull, 180, cy, 0, 132, 90, 40), blob(lumpy(cy, 0.04), brain, 180, cy, 0, 112, 74, 30));
    for (const sd of [-1, 1]) g.add(order(blob(SPH, csf, 180 + sd * 16, cy - 8, 6, 10, 30, 10, sd * 0.3), 6)); // ventricles
  }
  done(g);
  return { root: g, keep: true, solid: true, update() {} };
}

function lung(K) {
  const g = new THREE.Group(), body = grey(0.45, 0.6, 2, [0.4, 0.4, 0.42])(K), air = dark(2.2, 0.2, 1.5)(K), bone = grey(1.6, 1.6, 2.5, [0.95, 0.95, 0.95])(K), heartM = grey(0.6, 0.4, 1.5, [0.55, 0.55, 0.57])(K);
  g.add(blob(SPH, body, CX, CY, -10, 154, 152, 90));
  const lungs = [-1, 1].map((sd) => order(blob(lumpy(sd + 4, 0.05), air, CX + sd * 64, CY + 6, 0, 62, 120, 60), 6)); lungs.forEach((m) => g.add(m));
  g.add(order(blob(lumpy(9, 0.06), heartM, CX - 8, CY + 30, 10, 36, 42, 30), 7));
  g.add(order(blob(SPH, bone, CX, CY + 128, -40, 24, 18, 20), 7)); // vertebral body
  const ribs = []; const nod = order(blob(lumpy(2, 0.12), grey(1.2, 0.5, 1.5, [0.85, 0.85, 0.87])(K), 0, 0, 0, 13, 13, 13), 7); g.add(nod);
  done(g);
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s;
      if (ribs.length !== s.ribs.length * 2) { for (const m of ribs) g.remove(m); ribs.length = 0; for (const r of s.ribs) for (const sd of [-1, 1]) { const m = order(blob(SPH, bone, CX + sd * 138, r.y, 0, 12, 8, 10), 7); thicken(m, [SPH]); g.add(m); ribs.push(m); } }
      let i = 0; for (const r of s.ribs) for (const sd of [-1, 1]) ribs[i++].position.copy(L(CX + sd * 138, r.y, 0));
      const br = R.def.nodY ? R.def.nodY(R) - s.nod.y : 0; lungs.forEach((m) => { m.scale.y = 120 + br * 0.4; });
      nod.position.copy(L(s.nod.x, R.def.nodY ? R.def.nodY(R) : s.nod.y, 4));
    },
  };
}

function varicose(K) {
  const g = new THREE.Group(), lumen = dark(2.6)(K), wallM = grey(0.7, 1.6, 2.5, [0.85, 0.85, 0.86])(K);
  let built = null;
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s; if (built === s.pts) return; built = s.pts; g.clear();
      const pts = s.pts.filter((_, i) => i % 3 === 0 || i === s.pts.length - 1).map(([x, y]) => [x, y, 0]);
      g.add(boneTube(pts, () => 11, wallM, 80, 14), order(boneTube(pts, () => 8.5, lumen, 80, 14), 6)); done(g);
    },
  };
}

function seeds(K) {
  const g = new THREE.Group(); let built = null;
  const gland = grey(0.55, 0.5, 1.5, [0.55, 0.55, 0.57])(K), wallM = grey(0.9, 1.2, 2, [0.8, 0.8, 0.8])(K);
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s; if (built === s.pr) return; built = s.pr; g.clear();
      g.add(slab(s.pr, gland, 26));
      g.add(boneTube([[60, s.rec.y, 0], [CX, s.rec.y + 7, 0], [300, s.rec.y, 0]], () => 5, wallM, 30, 10)); // rectal wall under the gland
      done(g);
    },
  };
}

function liver(K) {
  const g = new THREE.Group(); let built = null;
  const liv = grey(0.5, 0.25, 1.2, [0.5, 0.5, 0.52])(K), fluid = dark(2.4)(K), tumM = grey(1.0, 0.4, 1.5, [0.78, 0.78, 0.8])(K);
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s; if (built === s.tum) return; built = s.tum; g.clear();
      g.add(blob(lumpy(5, 0.04), liv, CX, CY + 40, -20, 172, 152, 70));
      g.add(order(boneTube([[...s.duct[0], 0], [(s.duct[0][0] + s.duct[1][0]) / 2 + 6, (s.duct[0][1] + s.duct[1][1]) / 2, 0], [...s.duct[1], 0]], () => 6.5, fluid, 30, 10), 6));
      g.add(order(blob(SPH, fluid, s.ves.x, s.ves.y, 0, s.ves.r, s.ves.r, s.ves.r), 6));
      g.add(order(slab(s.tum, tumM, 18), 7));
      done(g);
    },
  };
}

function lymph(K) {
  const g = new THREE.Group(); let built = null;
  const fat = grey(0.42, 0.1, 1, [0.4, 0.4, 0.42])(K), nodeM = dark(1.5, 0.3, 1.5)(K), hil = grey(0.8, 0.3, 1.2, [0.5, 0.5, 0.52])(K), blood = dark(3)(K);
  let art = null;
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s;
      if (built !== s.nd) { built = s.nd; g.clear();
        const box = new THREE.Mesh(new THREE.BoxGeometry(320, 380, 60, 1, 1, 1), fat); box.position.copy(L(180, 340, -30)); box.renderOrder = 4; g.add(box);
        g.add(order(blob(lumpy(1, 0.05), nodeM, s.nd.x, s.nd.y, 0, s.nd.rx, s.nd.ry, 24), 6), order(blob(SPH, hil, s.nd.x + 4, s.nd.y - 2, 0, s.nd.rx * 0.4, s.nd.ry * 0.4, 10), 7));
        art = order(new THREE.Mesh(CYL, blood), 6); art.rotation.x = Math.PI / 2; g.add(art); done(g, [CYL]);
      }
      const pul = 1 + 0.15 * Math.max(0, Math.sin(R.t * 7)); art.position.copy(L(s.art.x, s.art.y, 0)); art.scale.set(s.art.r * pul, 80, s.art.r * pul);
    },
  };
}

function brainLaser(K) {
  const g = new THREE.Group(); let built = null;
  const scalp = grey(0.7, 1.2, 3, [0.62, 0.62, 0.62])(K), brain = grey(0.5, 0.2, 1, [0.66, 0.66, 0.68])(K), tumM = dark(0.9, 0.5, 1.5)(K);
  return {
    root: g, keep: true, solid: true,
    update(R) {
      const s = R.s; if (built === s.tum) return; built = s.tum; g.clear();
      g.add(blob(SPH, scalp, 180, 330, -20, 150, 175, 90), blob(lumpy(3, 0.03), brain, 180, 330, -10, 120, 140, 70));
      g.add(order(slab(s.tum, tumM, 16), 6)); done(g);
    },
  };
}

function fibroid(K) {
  const g = new THREE.Group(), pel = grey(0.6, 0.5, 1.6, [0.5, 0.5, 0.52])(K), fib = dark(1.3, 0.3, 1.2)(K), gut = grey(1.0, 0.8, 2, [0.62, 0.62, 0.62])(K);
  g.add(blob(lumpy(4, 0.03), pel, CX, CY + 20, -20, 152, 132, 70), order(blob(lumpy(8, 0.05), fib, CX, CY, 0, 104, 84, 50), 6));
  const loop = order(blob(lumpy(6, 0.1), gut, 0, 0, 10, 46, 26, 24), 7); g.add(loop); done(g);
  return {
    root: g, keep: true, solid: true,
    update(R) { const b = R.def.bowel(R); loop.position.copy(L(b.x, b.y, 10)); loop.rotation.z = Math.sin(R.t * 0.7) * 0.2; },
  };
}

const win = (fn, clip, gain) => (K) => { CLIP = clip; GAIN = gain; const m = fn(K); CLIP = ''; GAIN = 1; return m; };
export const B8 = { 'rhythm-ablation': win(rhythm, '', 0.4), dbs: win(dbs, '', 0.6), 'lung-biopsy': win(lung, '', 0.6), varicose: win(varicose, 'fan', 0.6), seeds: win(seeds, 'fan', 0.6),
  'liver-heat': win(liver, 'fan', 0.55), 'lymph-node': win(lymph, 'fan', 0.6), 'brain-laser': win(brainLaser, 'mri', 0.32), fibroid: win(fibroid, 'mri', 0.4) };

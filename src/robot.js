import * as THREE from 'three';

// Kresling origami tube: hexagonal rings, each twisted against the last, joined by triangles.
// Folding shortens and twists it (the bistable snap is what the Fold button uses).
// Shell finishes, unlocked with stars. Colour, metal and thin-film sheen only, so none of them needs a new shader.
export const FINISHES = [
  { id: 'silk', name: 'Silk', need: 0, color: 0xe9e3d8, metal: 0.08, rough: 0.34, irid: 0.8, coil: 0xd9cfbf },
  { id: 'copper', name: 'Copper', need: 2, color: 0xc4845a, metal: 0.8, rough: 0.3, irid: 0.7, coil: 0xb87333 },
  { id: 'pearl', name: 'Pearl', need: 4, color: 0xd8d2c8, metal: 0.15, rough: 0.25, irid: 1.0, coil: 0xc9c2b4 },
  { id: 'carbon', name: 'Carbon', need: 8, color: 0x24262a, metal: 0.55, rough: 0.38, irid: 0.25, coil: 0x5ad1ff },
  { id: 'gold', name: 'Gold', need: 12, color: 0xc89a3c, metal: 1.0, rough: 0.22, irid: 0.2, coil: 0xf2d27a },
  { id: 'prism', name: 'Prism', need: 15, color: 0x9aa4b4, metal: 0.9, rough: 0.12, irid: 1.0, coil: 0xff6ad5 },
];
export function makeKresling(envMap, opts = {}) {
  const n = 6, stories = 4, R = 0.094;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const triCount = stories * n * 2;
  const pos = new Float32Array(triCount * 9);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // alternate panel tint: valley panels read darker, like real creases
  const col = new Float32Array(triCount * 9);
  for (let t = 0; t < triCount; t++) { const c = t % 2 ? 0.62 : 1; for (let k = 0; k < 9; k++) col[t * 9 + k] = c; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const shell = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
    color: 0x6a5a50, vertexColors: true, metalness: 0.8, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15,
    envMap, envMapIntensity: 1.3, iridescence: 0.7, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 420], side: THREE.DoubleSide, flatShading: true,
  }));
  shell.castShadow = false;
  body.add(shell);
  const ghostMat = opts.ghost ? new THREE.MeshBasicMaterial({ color: 0x9fe8ff, wireframe: true, transparent: true, opacity: 0.32, depthWrite: false }) : null;
  if (ghostMat) shell.material = ghostMat;

  // silk-fibroin core seen through the open ends
  const core = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.28, 20, 1, false),
    new THREE.MeshPhysicalMaterial({ color: 0xf2e6d0, roughness: 0.45, sheen: 1, sheenColor: new THREE.Color(0xffffff), emissive: 0x2a1a10 }));
  core.rotation.x = Math.PI / 2;
  body.add(core);

  // front: lens + aspiration ring
  const lens = new THREE.Mesh(new THREE.CircleGeometry(R * 0.42, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.6, 3.1) }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.72, R * 0.12, 10, 32),
    new THREE.MeshPhysicalMaterial({ color: 0x5a5856, metalness: 1, roughness: 0.22, envMap }));
  group.add(lens, ring);
  const rear = new THREE.Mesh(new THREE.CircleGeometry(R * 0.5, 20), new THREE.MeshStandardMaterial({ color: 0x3a3634, metalness: 0.9, roughness: 0.4, envMap }));
  rear.rotation.y = Math.PI;
  group.add(rear);
  const coil = new THREE.Mesh(new THREE.TorusGeometry(R * 0.66, R * 0.09, 8, 28), new THREE.MeshPhysicalMaterial({ color: 0xb87333, metalness: 1, roughness: 0.28, envMap, side: THREE.DoubleSide }));
  coil.rotation.y = Math.PI;
  group.add(coil);

  const ringPts = (i, h, tw, rr) => {
    const z = i * h - (stories * h) / 2;
    const a0 = i * tw;
    const out = [];
    for (let k = 0; k < n; k++) { const a = a0 + (k / n) * Math.PI * 2; out.push([Math.cos(a) * rr, Math.sin(a) * rr, z]); }
    return out;
  };
  function setFold(f, spin, snap) {
    const h = 0.085 - 0.048 * f;
    const tw = 0.52 + 0.42 * f;
    const rr = R * (1 + 0.04 * f);
    let o = 0;
    const put = (p) => { pos[o++] = p[0]; pos[o++] = p[1]; pos[o++] = p[2]; };
    for (let i = 0; i < stories; i++) {
      const A = ringPts(i, h, tw, rr), Bp = ringPts(i + 1, h, tw, rr);
      for (let k = 0; k < n; k++) {
        const a = A[k], b = A[(k + 1) % n], c = Bp[k], d = Bp[(k + 1) % n];
        put(a); put(b); put(c);
        put(b); put(d); put(c);
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const half = (stories * h) / 2;
    core.scale.y = (stories * h) / 0.28;
    lens.position.z = half + 0.004; ring.position.z = half + 0.002; rear.position.z = -half - 0.002; coil.position.z = -half - 0.004;
    body.rotation.z = spin;
    rear.rotation.z = spin;
    lens.material.color.setRGB(4.0 + snap * 0.2, 3.6 + snap * 0.18, 3.1 + snap * 0.15);
  }
  function setFinish(id) {
    const f = FINISHES.find((x) => x.id === id) || FINISHES[0], m = shell.material;
    if (ghostMat) return;
    m.color.setHex(f.color); m.metalness = f.metal; m.roughness = f.rough; m.iridescence = f.irid; coil.material.color.setHex(f.coil);
  }
  if (ghostMat) { for (const o of [core, lens, ring, rear, coil]) o.visible = false; }
  setFold(0, 0, 0);
  return { group, setFold, setFinish };
}

// Static Kresling shell for instanced swarms: one geometry shared by every robot, drawn in a single call.
export function kreslingShellGeometry(R = 0.094, f = 0.15) {
  const n = 6, stories = 4, h = 0.085 - 0.048 * f, tw = 0.52 + 0.42 * f;
  const ring = (i) => { const z = i * h - (stories * h) / 2, out = []; for (let k = 0; k < n; k++) { const a = i * tw + (k / n) * Math.PI * 2; out.push([Math.cos(a) * R, Math.sin(a) * R, z]); } return out; };
  const pos = [], col = [], uv = [];
  for (let i = 0; i < stories; i++) {
    const A = ring(i), B = ring(i + 1);
    for (let k = 0; k < n; k++) {
      const a = A[k], b = A[(k + 1) % n], c = B[k], d = B[(k + 1) % n];
      pos.push(...a, ...b, ...c, ...b, ...d, ...c);
      uv.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1); // each panel pair maps onto one metal tile (see makeMetalMaps)
      for (let q = 0; q < 3; q++) col.push(1, 1, 1); for (let q = 0; q < 3; q++) col.push(0.62, 0.62, 0.62);
    }
  }
  // end caps: a bright lens at the front, a dark plate at the back
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return { shell: g, half: (stories * h) / 2 };
}

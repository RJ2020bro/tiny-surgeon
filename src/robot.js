import * as THREE from 'three';

// Kresling origami tube: hexagonal rings, each twisted against the last, joined by triangles.
// Folding shortens and twists it (the bistable snap is what the Fold button uses).
export function makeKresling(envMap) {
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
  setFold(0, 0, 0);
  return { group, setFold };
}

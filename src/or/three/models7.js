// Operating room 3D models, batch 7: the x-ray room. Fluoroscopy is a shadow picture of a real body, so the bones here
// are built as solid 3D anatomy (vertebrae with pedicles and spinous processes, ribs that loop from the spine round to
// the front, clavicles, skull, pelvis, femur) and drawn with an attenuation shader: each pixel darkens by how much bone
// the ray crosses, thick cortex at the edges, thin marrow in the middle, exactly the way a radiograph reads. The body
// breathes and the C-arm drifts a few degrees, so the parallax between front and back ribs shows the depth. The
// procedure's own live art (dye, wires, devices) stays on the film above it and plays as before.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const L = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const TAU = Math.PI * 2;

// a = overall density, rim = how much the cortex shows at the silhouette. mode 'mult' darkens the film by the
// attenuation (radiographs, dark fluid on scans); 'screen' brightens it by the same amount (bright tissue on CT, MRI
// and ultrasound), tinted
export function attM(K, a, rim = 1, cortexPow = 2.2, mode = 'mult', tint = [1, 1, 1], clip = '') {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide });
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
  if (mode === 'mult') { m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor; } else { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; } // bright tissue adds light (the film can be HDR, so no screen blend)
  const out = mode === 'mult' ? 'vec3(exp(-t))' : `(1.0 - exp(-t)) * vec3(${tint.map((v) => v.toFixed(3)).join(', ')})`;
  // scan windows: the ultrasound fan and the MRI field, in design coordinates; ultrasound also gets its speckle
  const clipGL = clip === 'fan' ? `{ float e = (vDP.y - 110.0) * 0.3268; if (vDP.y < 110.0 || vDP.x < 150.0 - e || vDP.x > 210.0 + e || vDP.y > 520.0 + 30.0 * (1.0 - pow((vDP.x - 180.0) / 164.0, 2.0))) discard;
      vec2 c = floor(vDP * vec2(0.9, 2.2)); float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); t *= 0.45 + 1.1 * h; }`
    : clip === 'mri' ? 'if (vDP.x < 18.0 || vDP.x > 342.0 || vDP.y < 140.0 || vDP.y > 520.0) discard;' : '';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float thick; varying vec3 vAN; varying vec3 vAV; varying float vTh; varying vec2 vDP2;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvAN = normalize(normalMatrix * objectNormal); vAV = -mvPosition.xyz; vTh = thick; { vec4 wq = modelMatrix * vec4(transformed, 1.0); vDP2 = vec2(wq.x + 180.0, 320.0 - wq.y); }`);
    if (!sh.vertexShader.includes('vec3 objectNormal')) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 objectNormal = vec3(normal);\n#include <begin_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAN; varying vec3 vAV; varying float vTh; varying vec2 vDP2;')
      .replace('#include <dithering_fragment>', `{ if (dot(vAN, vAN) < 1e-10) discard; float ndv = clamp(abs(dot(normalize(vAN), normalize(vAV))), 0.0, 1.0); // a degenerate normal would put NaN into the bloom
          float t = vTh * ${a.toFixed(3)} * (0.45 * ndv + ${rim.toFixed(3)} * pow(1.0 - ndv, ${cortexPow.toFixed(2)}));
          ${clipGL.replace(/vDP/g, 'vDP2')}
          gl_FragColor = vec4(${out}, 1.0); }
        #include <dithering_fragment>`);
  };
  K.M(m); // the lift and mask patch sets its own cache key, so ours goes on after it: every density compiles its own program
  m.customProgramCacheKey = () => `ormodel|att${a}|${rim}|${cortexPow}|${mode}|${tint}|${clip}`;
  return m;
}
// every mesh needs the per-vertex thickness the shader reads; solid shapes get 1
export function thicken(root, shared = []) { root.traverse((o) => { if (o.isMesh && !o.geometry.attributes.thick) { if (shared.includes(o.geometry)) o.geometry = o.geometry.clone(); o.geometry.setAttribute('thick', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count).fill(1), 1)); } }); }

// a tube whose radius follows r(u) along a 3D path given in design coordinates
export function boneTube(pts, r, mat, seg = 40, rad = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => L(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, seg, 1, rad, false), p = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const u = i / seg; curve.getPointAt(u, c); const k = r(u); for (let j = 0; j <= rad; j++) { const n = i * (rad + 1) + j; v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k).add(c); p.setXYZ(n, v.x, v.y, v.z); } }
  const th = new Float32Array(p.count); for (let i = 0; i <= seg; i++) for (let j = 0; j <= rad; j++) th[i * (rad + 1) + j] = Math.min(1.6, Math.max(0, r(i / seg)) / 6.5);
  geo.setAttribute('thick', new THREE.BufferAttribute(th, 1));
  geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.renderOrder = 4; m.frustumCulled = false; return m;
}
export const blob = (geo, mat, x, y, z, sx, sy, sz, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.copy(L(x, y, z)); m.scale.set(sx, sy, sz); m.rotation.z = rz; m.renderOrder = 4; m.frustumCulled = false; return m; };
export const SPH = new THREE.SphereGeometry(1, 40, 24), CYL = new THREE.CylinderGeometry(1, 1, 1, 24, 1);

function vertebra(K, mats, x, y, w) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(w, w * 0.72, w * 0.9, 3, w * 0.18), mats.bone); body.position.copy(L(x, y + w * 0.36, -w * 0.4)); body.renderOrder = 4; g.add(body);
  for (const sd of [-1, 1]) { // pedicles read as the two "eyes" of each level; transverse processes reach sideways
    const ped = blob(CYL, mats.cortex, x + sd * w * 0.34, y + w * 0.3, -w * 0.6, w * 0.12, w * 0.6, w * 0.16); ped.rotation.x = Math.PI / 2; g.add(ped);
    const tp = boneTube([[x + sd * w * 0.3, y + w * 0.32, -w * 0.9], [x + sd * w * 0.62, y + w * 0.3, -w * 1.0], [x + sd * w * 0.9, y + w * 0.26, -w * 1.1]], (u) => w * (0.11 - u * 0.04), mats.bone, 6, 8); g.add(tp);
  }
  const sp = blob(SPH, mats.cortex, x, y + w * 0.62, -w * 1.3, w * 0.1, w * 0.2, w * 0.4); g.add(sp); // spinous process, end on
  return g;
}
function spine(K, mats, x, y0, y1, w) { const g = new THREE.Group(); for (let y = y0; y < y1; y += w * 0.9) g.add(vertebra(K, mats, x, y, w)); return g; }

function chest(K, mats) {
  const g = new THREE.Group();
  g.add(blob(SPH, mats.soft, 160, 370, 0, 112, 96, 70, -0.3)); // heart shadow
  g.add(blob(SPH, mats.softer, 110, 560, -10, 150, 70, 90)); g.add(blob(SPH, mats.softer, 260, 575, -10, 120, 60, 80)); // liver and stomach under the diaphragm
  g.add(spine(K, mats, 180, 60, 600, 30));
  for (let k = 0; k < 8; k++) {
    const y = 120 + k * 52;
    for (const sd of [-1, 1]) {
      const X = (d) => 180 + sd * d;
      // posterior arc from the spine, round the side, then the anterior arc slanting down toward the sternum
      g.add(boneTube([[X(16), y, -70], [X(80), y - 24, -78], [X(140), y - 12, -52], [X(172), y + 22, -8], [X(162), y + 58, 34], [X(118), y + 88, 62], [X(70), y + 104, 70]], (u) => (u < 0.55 ? 6 : Math.max(0.4, 6 - (u - 0.55) * 14)), mats.rib, 48, 10));
    }
  }
  for (const sd of [-1, 1]) g.add(boneTube([[180 + sd * 18, 100, 40], [180 + sd * 70, 86, 34], [180 + sd * 120, 92, 10], [180 + sd * 156, 78, -16]], () => 7, mats.bone, 24, 10)); // clavicles
  g.add(blob(new THREE.CapsuleGeometry(1, 2.4, 6, 16), mats.softBone, 180, 230, 70, 14, 40, 8)); // sternum, end on and faint
  return g;
}

function abdomen(K, mats) {
  const g = new THREE.Group();
  g.add(spine(K, mats, 180, 40, 520, 34));
  for (const sd of [-1, 1]) {
    g.add(blob(SPH, mats.soft, 180 + sd * 92, 230, -40, 34, 58, 26, sd * 0.25)); // kidneys
    g.add(boneTube([[180 + sd * 30, 520, -30], [180 + sd * 110, 500, -40], [180 + sd * 150, 580, -20], [180 + sd * 120, 660, 10]], (u) => 16 - u * 4, mats.bone, 30, 12)); // iliac wing rims
    for (let k = 0; k < 3; k++) g.add(boneTube([[180 + sd * 18, 60 + k * 40, -60], [180 + sd * 100, 50 + k * 40, -66], [180 + sd * 160, 90 + k * 46, -20], [180 + sd * 172, 130 + k * 46, 20]], (u) => 5.5 - u * 2, mats.rib, 30, 8));
    g.add(boneTube([[180 + sd * 40, 300, -40], [180 + sd * 70, 420, -30], [180 + sd * 100, 560, -20]], () => 9, mats.softer, 12, 10)); // psoas edges
  }
  return g;
}

function head(K, mats) {
  const g = new THREE.Group();
  g.add(blob(SPH, mats.skull, 180, 330, 0, 168, 210, 150)); // calvarium: cortex shows as a thick bright-dark rim
  g.add(blob(SPH, mats.softer, 180, 320, 0, 148, 188, 132)); // brain
  g.add(boneTube([[30, 480, 0], [110, 440, -40], [180, 420, -60], [250, 440, -40], [330, 480, 0]], () => 10, mats.bone, 30, 10)); // skull base / petrous ridges
  for (const sd of [-1, 1]) { const o = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 12, 32), mats.cortex); o.position.copy(L(180 + sd * 60, 500, 120)); o.scale.set(40, 28, 30); o.renderOrder = 4; g.add(o); } // orbits
  g.add(blob(SPH, mats.bone, 180, 560, 60, 28, 40, 30)); // nasal bones / maxilla edge
  return g;
}

function leg(K, mats) {
  const g = new THREE.Group();
  g.add(blob(CYL, mats.softer, 150, 320, -20, 150, 760, 120)); // thigh soft tissue
  g.add(boneTube([[128, -40, 0], [134, 200, 4], [142, 440, 0], [152, 690, -4]], () => 17, mats.longBone, 40, 16)); // femur shaft
  return g;
}

function pelvis(K, mats) {
  const g = new THREE.Group();
  g.add(spine(K, mats, 180, -10, 200, 34));
  g.add(blob(SPH, mats.bone, 180, 270, -50, 62, 80, 22)); // sacrum
  for (const sd of [-1, 1]) {
    const X = (d) => 180 + sd * d;
    g.add(boneTube([[X(50), 230, -40], [X(110), 250, -50], [X(150), 330, -30], [X(150), 400, -10], [X(120), 470, 10]], (u) => 15 - u * 4, mats.bone, 30, 12)); // iliac crest to acetabulum
    g.add(boneTube([[X(120), 470, 10], [X(60), 520, 40], [X(30), 560, 50], [X(20), 590, 50]], () => 9, mats.bone, 20, 10)); // pubic ramus
    g.add(boneTube([[X(80), 600, 20], [X(110), 590, 10], [X(130), 560, 0]], () => 8, mats.bone, 12, 10)); // ischial ramus
    g.add(blob(SPH, mats.longBone, X(110), 560, 0, 34, 34, 34)); // femoral head
    g.add(boneTube([[X(118), 570, 0], [X(130), 620, 0], [X(140), 700, 0]], () => 20, mats.longBone, 12, 14)); // neck and shaft
  }
  return g;
}

// the fracture case draws its own broken femur, so it gets the thigh without one
const thigh = (K, mats) => { const g = new THREE.Group(); g.add(blob(CYL, mats.softer, 150, 320, -20, 150, 760, 120)); return g; };
const SCENES = { chest, abdomen, head, leg, pelvis, thigh };

export function xrayBody(K, scene) {
  const mats = {
    bone: attM(K, 0.42, 1.0), cortex: attM(K, 0.5, 1.4), rib: attM(K, 0.34, 1.1), longBone: attM(K, 0.5, 1.7, 3), skull: attM(K, 0.25, 1.6, 4),
    soft: attM(K, 0.22, 0, 1), softer: attM(K, 0.1, 0, 1), softBone: attM(K, 0.16, 0.6),
  };
  const top = new THREE.Group(), body = SCENES[scene](K, mats); top.add(body);
  thicken(body, [SPH, CYL]);
  const pivot = L(180, 330, 0), rot = new THREE.Euler(), mR = new THREE.Matrix4(), mT = new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, 0);
  body.matrixAutoUpdate = false;
  return {
    root: top, keep: true, noScene: true,
    update(R) {
      const t = R.t, br = scene === 'chest' || scene === 'abdomen' ? Math.sin((t / 4.2) * TAU) : 0;
      // breathing lifts the ribs a little; the C-arm drifts a few degrees about the middle of the film, so near and far bone slide apart
      rot.set(Math.sin(t * 0.13) * 0.035, Math.sin(t * 0.17 + 1) * 0.05, 0);
      body.matrix.makeTranslation(pivot.x, pivot.y + br * 3, 0).multiply(mR.makeRotationFromEuler(rot)).multiply(mT);
    },
  };
}

const xr = (scene) => (K) => xrayBody(K, scene);
export const B7 = {
  'coronary-stent': xr('chest'), pacemaker: xr('chest'), angioplasty: xr('leg'), 'aortic-graft': xr('abdomen'), 'stroke-clot': xr('head'),
  coils: xr('head'), gallstones: xr('abdomen'), 'kidney-stones': xr('abdomen'), 'ureter-stent': xr('pelvis'), fracture: xr('thigh'), fallopian: xr('pelvis'),
};

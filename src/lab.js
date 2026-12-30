// Research mode: one Kresling unit from the swarm research on a test bench. The player fills its liquid core, holds
// or frees its ends, and presses it between two plates. The numbers come from the research's computer simulation
// (ends held, the core makes the unit about 17x stiffer; free ends, barely stiffer). Nothing here is a lab result:
// no physical robot has been built or tested yet, and the screen says so.
import * as THREE from 'three';
import { kreslingShellGeometry } from './robot.js';

// simulation result, reduced to what the game shows: relative stiffness against an empty unit
export const stiffness = (fill, held) => (held ? 1 + 16 * fill : 1 + 0.2 * fill);
// the artery wall's push in the challenge: a unit must not shorten past this share of its height
export const WALL_LIMIT = 0.15;
// shortening under the wall's push, for a unit of the given stiffness (empty unit: 55%)
export const strainFor = (k) => Math.min(0.6, 0.55 / k);

export function createLab({ envTex, lite }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0c0e);
  scene.fog = new THREE.Fog(0x0b0c0e, 7, 14);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);

  const std = (o) => (lite ? new THREE.MeshPhongMaterial({ color: o.color, shininess: 60, specular: 0x888888, transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat })
    : new THREE.MeshPhysicalMaterial({ envMap: envTex, envMapIntensity: 0.9, ...o }));

  // bench: a dark steel table with a faint grid, two polished compression plates on a rail
  const bench = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.08, 64), std({ color: 0x1a1c20, metalness: 0.6, roughness: 0.45 }));
  bench.position.y = -0.62; bench.receiveShadow = true; scene.add(bench);
  const grid = new THREE.GridHelper(4, 20, 0x2c3036, 0x22252a); grid.position.y = -0.578; scene.add(grid);
  const steel = std({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 });
  const plateGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 48);
  const top = new THREE.Mesh(plateGeo, steel), bot = new THREE.Mesh(plateGeo, steel);
  bot.position.y = -0.55; top.castShadow = bot.castShadow = true; scene.add(top, bot);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 16), steel); rod.position.set(0, 0.3, 0); top.add(rod);
  // clamps: small amber jaws that close on the unit's ends when "ends held" is on
  const jawMat = std({ color: 0xf2a900, metalness: 0.2, roughness: 0.4 });
  const jaws = [];
  for (let k = 0; k < 4; k++) { const j = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.16), jawMat); j.castShadow = true; scene.add(j); jaws.push(j); }

  // the unit: the swarm's own Kresling shell, scaled up, white silk; inside it a translucent soybean-oil core
  const SH = kreslingShellGeometry(0.07, 0.15);
  const shell = new THREE.Mesh(SH.shell, std({ color: 0xe9e3d8, vertexColors: true, metalness: 0.05, roughness: 0.35, transparent: true, opacity: 0.82, side: THREE.DoubleSide, flat: true, flatShading: true, clearcoat: 0.6 }));
  shell.rotation.x = -Math.PI / 2; shell.castShadow = true;
  const unit = new THREE.Group(); unit.add(shell); scene.add(unit);
  const H0 = SH.half * 2, S0 = 0.9 / H0; // shell spans 0.9 units at rest
  unit.scale.setScalar(S0);
  const coreMat = std({ color: 0xf0b13c, metalness: 0, roughness: 0.15, transmission: lite ? 0 : 0.5, transparent: true, opacity: 0.75, emissive: 0x3a2200 });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 32), coreMat);
  scene.add(core);

  // light: a soft key from the upper left with shadows, a cool rim, and a warm bounce from the core
  const hemi = new THREE.HemisphereLight(0xf4efe8, 0x15100c, 0.55); scene.add(hemi);
  const key = new THREE.SpotLight(0xfff2e2, 55, 0, 0.5, 0.6, 2); key.position.set(-1.6, 2.6, 1.8); key.castShadow = !lite;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9cc4ff, 0.9); rim.position.set(2, 1, -2); scene.add(rim);
  const warm = new THREE.PointLight(0xffb050, 0, 1.6, 2); scene.add(warm);

  const st = { fill: 1, held: true, press: 0, strain: 0, t: 0, orbit: 0 };
  function frame(dt, pressing) {
    st.t += dt;
    const k = stiffness(st.fill, st.held), target = pressing ? strainFor(k) : 0;
    st.press += ((pressing ? 1 : 0) - st.press) * Math.min(1, dt * 5);
    st.strain += (target - st.strain) * Math.min(1, dt * (pressing ? 4 : 6));
    const h = 0.9 * (1 - st.strain);
    // Kresling: shortening twists the tube; a held unit is clamped, so it barrels out a little instead
    unit.scale.set(S0 * (1 + st.strain * (st.held ? 0.18 : 0.08)), S0 * (1 + st.strain * (st.held ? 0.18 : 0.08)), S0);
    shell.scale.z = 1 - st.strain; shell.rotation.z = st.strain * (st.held ? 0.25 : 1.1);
    unit.position.y = -0.52 + h / 2;
    top.position.y = -0.52 + h + 0.03;
    core.visible = st.fill > 0.01; core.scale.set(1 + st.strain * 0.8, h * st.fill * 0.95, 1 + st.strain * 0.8); core.position.y = -0.52 + (h * st.fill * 0.95) / 2 + 0.02;
    coreMat.emissive.setRGB(0.07 * st.press * st.fill, 0.04 * st.press * st.fill, 0);
    warm.intensity = 0.5 * st.press * st.fill; warm.position.set(0, unit.position.y, 0.3);
    const jy = [-0.5, -0.5, -0.52 + h - 0.02, -0.52 + h - 0.02], jx = [-0.27, 0.27, -0.27, 0.27];
    jaws.forEach((j, i) => { const open = st.held ? 0 : 0.22; j.position.set(jx[i] + Math.sign(jx[i]) * open, jy[i], 0); });
    st.orbit += dt * 0.12;
    const a = 0.5 + Math.sin(st.orbit) * 0.35;
    camera.position.set(Math.sin(a) * dist, 0.9, Math.cos(a) * dist); camera.lookAt(0, -0.08, 0);
    return { k, strain: st.strain, holds: st.strain <= WALL_LIMIT + 1e-6 };
  }
  // the control panel covers the lower part of the screen: shift the view so the bench sits in the open space above it
  let shift = 0;
  function resize(w, h, panelH = 0, topH = 0) {
    camera.aspect = w / h; camera.fov = w < h ? 30 : 26;
    shift = (panelH - topH) / 2; camera.setViewOffset(w, h, 0, shift, w, h); camera.updateProjectionMatrix();
    const room = Math.max(120, h - panelH - topH); dist = (w < h ? 6.2 : 3.8) * Math.max(1, (h * 0.32) / room);
  }
  let dist = 4.6;
  return { scene, camera, frame, resize, st };
}

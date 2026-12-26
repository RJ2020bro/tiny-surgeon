// Surgical instruments as real meshes: brushed-steel PBR shafts and jaws, a curved needle, a laser fibre with a
// glowing tip, a scalpel, plastic catheters. Each procedure still decides where its tool is (the 2D helpers record
// a request: tip position, angle in the tissue plane, jaw opening); this file turns requests into posed meshes
// whose shafts rise off the tissue toward the viewer, so they cast real shadows onto it.
import * as THREE from 'three';
import { makeMetalMaps, METAL_ROUGH_BASE } from '../../textures.js';

const POOL = 3; // most procedures show one tool, a few two
const _c = new THREE.Color(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _m = new THREE.Matrix4();

export function createTools({ env, tex = 128, cap = (m) => m }) {
  const maps = makeMetalMaps(tex);
  for (const t of [maps.normal, maps.orm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 6); }
  const steel = new THREE.MeshStandardMaterial({ color: 0xa3aab4, metalness: 1, roughness: 0.3 / METAL_ROUGH_BASE, roughnessMap: maps.orm, normalMap: maps.normal, normalScale: new THREE.Vector2(0.35, 0.35), envMap: env, envMapIntensity: env ? 0.75 : 0 });
  if (!env) Object.assign(steel, { metalness: 0.55, roughness: 0.32 / METAL_ROUGH_BASE });
  const dark = steel.clone(); dark.color.set(0x4a4f58); dark.roughness = 0.45 / METAL_ROUGH_BASE;
  const gold = steel.clone(); gold.color.set(0xd8b26a);
  const plastic = new THREE.MeshPhysicalMaterial({ color: 0x3c9be0, roughness: 0.35, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.15, envMap: env, envMapIntensity: env ? 0.6 : 0 });
  const tipOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3.2, 1.2) }); // HDR: blooms
  const tipOff = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.5, 0.2) });

  const cyl = (r, len, y0, seg = 16) => { const g = new THREE.CylinderGeometry(r, r, len, seg, 1); g.translate(0, y0 + len / 2, 0); return g; };
  const shaftGeo = cyl(4.4, 320, 20);
  const collarGeo = cyl(5.6, 7, 20);
  const probeGeo = cyl(4.4, 340, 0); // a probe or catheter is all shaft: its rounded end is the tip
  const jawGeo = (len, w) => { const g = new THREE.BoxGeometry(w, len, w * 0.9); g.translate(0, -len / 2 + 2, 0); return g; };
  const jawG = jawGeo(22, 2.6), jawC = jawGeo(24, 2.2);
  const needleGeo = new THREE.TorusGeometry(12, 1.05, 8, 28, Math.PI * 0.9);
  const fiberGeo = cyl(1.5, 300, 2, 10), sleeveGeo = cyl(2.7, 300, 10, 14), tipGeo = new THREE.SphereGeometry(2.1, 12, 8);
  const bladeShape = new THREE.Shape(); bladeShape.moveTo(0, 0); bladeShape.quadraticCurveTo(7, 10, 4, 24); bladeShape.lineTo(-2, 24); bladeShape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.7, bevelEnabled: false }); bladeGeo.translate(0, 0, -0.35); bladeGeo.scale(1, -1, 1); bladeGeo.rotateZ(Math.PI); // tip at origin, body along +y
  const handleGeo = new THREE.BoxGeometry(6, 92, 3.2); handleGeo.translate(0, 24 + 46, 0);
  const clipGeo = new THREE.TorusGeometry(3.4, 0.8, 6, 12, Math.PI); clipGeo.rotateZ(Math.PI / 2);

  const root = new THREE.Group();
  const mk = (build) => { const list = []; for (let i = 0; i < POOL; i++) { const g = new THREE.Group(); build(g); g.visible = false; g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } }); root.add(g); list.push(g); } return list; };
  const pivot = (g, geo, mat) => { const p = new THREE.Group(); p.position.y = 20; const m = new THREE.Mesh(geo, mat); p.add(m); g.add(p); return p; };
  const kinds = {
    grasper: mk((g) => { g.add(new THREE.Mesh(shaftGeo, steel), new THREE.Mesh(collarGeo, dark)); g.userData.j = [pivot(g, jawG, steel), pivot(g, jawG, steel)]; }),
    clip: mk((g) => { g.add(new THREE.Mesh(shaftGeo, steel), new THREE.Mesh(collarGeo, gold)); g.userData.j = [pivot(g, jawC, steel), pivot(g, jawC, steel)]; const c = new THREE.Mesh(clipGeo, gold); c.position.y = 4; g.userData.clip = c; g.add(c); }),
    // the group's local +x is design -x (see pose), so the 2D needle's arc at (-12, 0) sits at +12 here, mirrored
    needle: mk((g) => { const n = new THREE.Mesh(needleGeo, steel); n.scale.x = -1; n.rotation.z = Math.PI * 0.05; n.position.x = 12; g.userData.n = n; g.add(n);
      const holder = new THREE.Group(); holder.add(new THREE.Mesh(shaftGeo, steel), new THREE.Mesh(collarGeo, gold)); holder.position.set(20, 6, 0); g.userData.h = holder; g.add(holder); }),
    laser: mk((g) => { g.add(new THREE.Mesh(fiberGeo, steel), new THREE.Mesh(sleeveGeo, dark)); const t = new THREE.Mesh(tipGeo, tipOff); t.castShadow = false; g.userData.tip = t; g.add(t); }),
    scalpel: mk((g) => { g.add(new THREE.Mesh(bladeGeo, steel), new THREE.Mesh(handleGeo, dark)); }),
    probe: mk((g) => { const m = new THREE.Mesh(probeGeo, steel); g.userData.m = m; g.add(m); const cap = new THREE.Mesh(new THREE.SphereGeometry(4.4, 12, 8), steel); cap.position.y = 0; g.userData.cap = cap; g.add(cap); }),
  };
  const RISE = { grasper: 0.62, clip: 0.62, needle: 0.15, laser: 0.7, scalpel: 0.42, probe: 0.55 };

  // pose: tip at (x, y) in design space (world: x-180, 320-y), lifted by z; the 2D helpers draw their shaft along
  // local +y after rotate(a), so the in-plane direction is rotate((0,1), a); the shaft rises out of the plane
  function pose(g, r, z, rise, lift) {
    const dx = -Math.sin(r.a), dy = Math.cos(r.a); // design space (y down)
    _Y.set(dx * Math.cos(rise), -dy * Math.cos(rise), Math.sin(rise)).normalize();
    _X.set(-dy, -dx, 0).normalize(); // in the tissue plane, across the shaft: jaws open in this direction
    _Z.crossVectors(_X, _Y).normalize();
    _m.makeBasis(_X, _Y, _Z); g.quaternion.setFromRotationMatrix(_m);
    lift(r.x, r.y, z, g.position);
  }
  return {
    root,
    materials: [steel, dark, gold, plastic, tipOn, tipOff],
    update(reqs, zAt, lift, riseFor = 0) {
      const used = {};
      for (const k in kinds) for (const g of kinds[k]) g.visible = false;
      for (const r of reqs) {
        const list = kinds[r.k]; if (!list) continue;
        const i = used[r.k] = (used[r.k] || 0); if (i >= POOL) continue; used[r.k]++;
        const g = list[i]; g.visible = true;
        pose(g, r, zAt(r.x, r.y) + (r.k === 'needle' ? 3 : 2), riseFor || RISE[r.k], lift);
        if (r.k === 'grasper' || r.k === 'clip') {
          const o = r.k === 'grasper' ? 0.12 + (r.open ?? 0.5) * 0.55 : 0.05 + (r.open ?? 1) * 0.42;
          g.userData.j[0].rotation.z = o; g.userData.j[1].rotation.z = -o;
          if (g.userData.clip) g.userData.clip.visible = (r.open ?? 1) > 0.25;
        } else if (r.k === 'laser') g.userData.tip.material = r.on ? tipOn : tipOff;
        else if (r.k === 'probe') {
          const key = r.color || '#c8ccd4';
          if (g.userData.ck !== key) { // parse a colour only when it changes
            g.userData.ck = key; try { _c.setStyle(key); } catch (e) { _c.set(0xc8ccd4); }
            g.userData.steelish = Math.max(_c.r, _c.g, _c.b) - Math.min(_c.r, _c.g, _c.b) < 0.12; // grey means steel, a colour a plastic catheter
            if (!g.userData.steelish) { if (!g.userData.pm) g.userData.pm = cap(plastic.clone()); g.userData.pm.color.copy(_c); }
          }
          const steelish = g.userData.steelish, m = steel;
          g.userData.m.material = g.userData.cap.material = steelish ? m : g.userData.pm;
          const s = (r.w || 5) / 6.6; g.userData.m.scale.set(s, 1, s); g.userData.cap.scale.setScalar(s);
        }
      }
    },
  };
}

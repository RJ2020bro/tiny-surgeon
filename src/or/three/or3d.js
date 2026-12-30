// The Operating room in 3D. Each procedure's gameplay and art stay in design space (360x640, src/or/); this file
// stages them as a lit 3D scene drawn by the game's own renderer and post chain (HDR bloom, colour grade, the
// quality governor):
//  - the tissue is a subdivided surface raised by the art itself (bright and opaque parts stand up, dark parts sink)
//    and shaped per view (an endoscope looks down a lumen, a microscope at a dome, open surgery at a body under a
//    lamp), shaded with wet PBR (clearcoat, micro-normals, specular) and real shadows;
//  - instruments are meshes (tools3d.js) that cast those shadows;
//  - glows and sparks are HDR emitters that bloom;
//  - imaging views are a glossy 3D display with the image lit from within and a glass coat that reflects the room.
// Vertices are displaced along the ray to a fixed reference camera, so every design point stays where the 2D layout
// put it on screen: input maps exactly through a plane homography (the render camera only drifts a few units).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { W, H } from '../kit.js';
import * as D from '../draw.js';
import { createTools } from './tools3d.js';
import { createModels } from './models3d.js';
import { makeTissueMaps } from '../../textures.js';

const IMAGING = new Set(['xray', 'ct', 'ultra', 'mri']);
// per view: camera tilt (deg), surface shape and light. bowl < 0 pushes the field centre away (a lumen), dome > 0
// brings it closer (an eye, an organ); relief scales how far the art stands up.
const VIEWS = {
  scope: { tilt: 0, bowl: -520, dome: 0, relief: 30, micro: 0.45, rough: 0.34, coat: 1, light: 'scope', bg: 0x020101 },
  micro: { tilt: 17, bowl: 0, dome: 70, relief: 22, micro: 0.25, rough: 0.42, coat: 0.6, light: 'coax', bg: 0x070906 },
  open: { tilt: 22, bowl: 0, dome: 26, relief: 22, micro: 0.3, rough: 0.5, coat: 0.35, light: 'lamp', bg: 0x0d2a2c },
  xray: { tilt: 9, bowl: 0, dome: 0, relief: 5, micro: 0, rough: 0.6, coat: 1, light: 'display', bg: 0x050505, emis: 0.95 },
  ct: { tilt: 9, bowl: 0, dome: 0, relief: 5, micro: 0, rough: 0.6, coat: 1, light: 'display', bg: 0x050505, emis: 1.0 },
  ultra: { tilt: 9, bowl: 0, dome: 0, relief: 6, micro: 0, rough: 0.6, coat: 1, light: 'display', bg: 0x030303, emis: 1.15 },
  mri: { tilt: 9, bowl: 0, dome: 0, relief: 6, micro: 0, rough: 0.6, coat: 1, light: 'display', bg: 0x030303, emis: 1.1 },
};

// ---------- homography (design point -> screen pixel), for exact input and the overlay's CSS transform ----------
function solve8(A, b) { // Gaussian elimination, 8x8
  const n = 8, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export function homography(src, dst) { // 4 point pairs -> [h11..h33] row-major, h33 = 1
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [X, Y] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
  }
  return [...solve8(A, b), 1];
}
export const applyH = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
export function invertH(h) {
  const [a, b, c, d, e, f, g, i, k] = h, A = e * k - f * i, B = c * i - b * k, Cc = b * f - c * e, Dd = f * g - d * k, E = a * k - c * g, F = c * d - a * f, G = d * i - e * g, Hh = b * g - a * i, K = a * e - b * d;
  return [A / K, B / K, Cc / K, Dd / K, E / K, F / K, G / K, Hh / K, 1];
}

export function createOR3D({ renderer, TIER, envOK, render }) {
  const hi = TIER.name === 'high';
  const TEXW = hi ? 720 : 512, S = TEXW / W, TEXH = Math.round(H * S);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 20000), ref = new THREE.PerspectiveCamera(30, 1, 10, 20000);

  // environment for steel and glass: a studio room, prefiltered once (only where float targets exist)
  let env = null;
  if (envOK) { const pm = new THREE.PMREMGenerator(renderer); env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }

  // ---------- canvases: static background per view, the procedure's live layer, and the DOM overlay ----------
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const bgC = mkCanvas(TEXW, TEXH), prC = mkCanvas(TEXW, TEXH);
  const bgG = bgC.getContext('2d'), prG = prC.getContext('2d');
  // small copies of the live layer for height: shading reads a half-size one, vertex displacement a tiny one (no
  // per-frame mipmaps of the full layer needed)
    const hmC = mkCanvas(W / 2, H / 2), hsC = mkCanvas(64, 114), hmG = hmC.getContext('2d'), hsG = hsC.getContext('2d');
  const tex = (c, mips, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.premultiplyAlpha = true; return t; };
  const bgT = tex(bgC, true), prT = tex(prC, false), hmT = tex(hmC, false, false), hsT = tex(hsC, false, false);
  const tm = makeTissueMaps('mucosa', hi ? 512 : 256);
  tm.normal.wrapS = tm.normal.wrapT = THREE.RepeatWrapping;

  // ---------- the tissue surface ----------
  const SEGX = hi ? 120 : 72, SEGY = Math.round(SEGX * H / W);
  const geo = new THREE.PlaneGeometry(W, H, SEGX, SEGY);
  const U = {
    uProc: { value: prT }, uBg: { value: bgT }, uHm: { value: hmT }, uHs: { value: hsT }, uMicro: { value: tm.normal }, uRef: { value: new THREE.Vector3() },
    uRelief: { value: 10 }, uBowl: { value: 0 }, uDome: { value: 0 }, uField: { value: new THREE.Vector3(180, 326, 168) },
    uMicroK: { value: 0.3 }, uDisplay: { value: 0 }, uEmis: { value: 1 }, uCap: { value: 1e4 }, uTexel: { value: 1.5 / (W / 2) }, uRound: { value: 0 }, uLift: { value: 1 },
  };
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap: env, envMapIntensity: env ? 0.55 : 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const common = `uniform sampler2D uProc, uBg, uHm, uHs; uniform vec3 uRef, uField; uniform float uRelief, uBowl, uDome;
      float lum3(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      vec2 dpos(vec2 uv) { return vec2(uv.x * ${W.toFixed(1)}, (1.0 - uv.y) * ${H.toFixed(1)}); }
      float shapeH(vec2 uv) { vec2 d = (dpos(uv) - uField.xy) / uField.z; float r2 = min(dot(d, d), 1.0); return uBowl * (1.0 - r2) + uDome * (1.0 - r2) * (1.0 - r2); }
      // the live layer stands up where it is opaque, more where it is bright (rgb is premultiplied); the background
      // only by its brightness
      float artH0(vec4 p, vec3 b) { return uRelief * (p.a * 0.55 + 0.6 * lum3(p.rgb) + (1.0 - p.a) * 0.35 * lum3(b)); }
      float artHs(vec2 uv) { return artH0(texture2D(uHs, uv), textureLod(uBg, uv, 5.0).rgb); }
      float artHm(vec2 uv) { return artH0(texture2D(uHm, uv), textureLod(uBg, uv, 2.0).rgb); }`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${common}\nvarying vec2 vTUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTUv = uv;
        float hh = artHs(uv) + shapeH(uv);
        transformed += normalize(uRef - transformed) * hh;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${common}\nuniform sampler2D uMicro; uniform float uMicroK, uDisplay, uEmis, uCap, uTexel, uRound; varying vec2 vTUv;`)
      .replace('#include <map_fragment>', `vec4 pc = texture2D(uProc, vTUv); vec3 alb = texture2D(uBg, vTUv).rgb * (1.0 - pc.a) + pc.rgb;
        diffuseColor.rgb *= mix(alb, alb * 0.04, uDisplay);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        {
          float e = uTexel, ey = uTexel * ${(W / H).toFixed(4)};
          float hl = artHm(vTUv - vec2(e, 0.0)) + shapeH(vTUv - vec2(e, 0.0)), hr = artHm(vTUv + vec2(e, 0.0)) + shapeH(vTUv + vec2(e, 0.0));
          float hd = artHm(vTUv - vec2(0.0, ey)) + shapeH(vTUv - vec2(0.0, ey)), hu = artHm(vTUv + vec2(0.0, ey)) + shapeH(vTUv + vec2(0.0, ey));
          vec3 nW = normalize(vec3((hl - hr) / (2.0 * e * ${W.toFixed(1)}), (hd - hu) / (2.0 * ey * ${H.toFixed(1)}), 1.0));
          vec2 mn = texture2D(uMicro, vTUv * vec2(3.0, 5.3)).xy * 2.0 - 1.0;
          nW = normalize(nW + vec3(mn * uMicroK, 0.0));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.55));\n#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += alb * uEmis * uDisplay;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        { float l = lum3(gl_FragColor.rgb); if (l > uCap) gl_FragColor.rgb *= uCap / l; }
        // scope and microscope: nothing outside the optical field (the bezel mesh frames it)
        { vec2 d = (dpos(vTUv) - uField.xy) / uField.z; gl_FragColor.rgb *= mix(1.0, 1.0 - smoothstep(0.975, 1.0, length(d)), uRound); }`);
  };
  const tissue = new THREE.Mesh(geo, mat); tissue.receiveShadow = true; tissue.frustumCulled = false;
  scene.add(tissue);

  // ---------- lights: one shadowed key whose pose depends on the view, plus soft fill ----------
  const hemi = new THREE.HemisphereLight(0xfff4ea, 0x2a1410, 0.5); scene.add(hemi);
  const key = new THREE.SpotLight(0xfff3e4, 3, 0, 0.6, 0.55, 0); key.castShadow = true;
  key.shadow.mapSize.set(hi ? 1024 : 512, hi ? 1024 : 512); key.shadow.bias = -0.0004; key.shadow.normalBias = 1.5; key.shadow.radius = 3;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xbcd8ff, 0.35); rim.position.set(-400, 900, 300); scene.add(rim);

  // ---------- optics bezel: the dark metal rim of the endoscope / microscope field ----------
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.85, roughness: 0.32, envMap: env, envMapIntensity: env ? 0.8 : 0 });
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 18, 120), bezelMat); bezel.castShadow = false; bezel.receiveShadow = true;
  scene.add(bezel);
  // ---------- imaging hardware: the display's graphite frame with a status LED, and an ultrasound transducer ----------
  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x1b1d22, metalness: 0.3, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2, envMap: env, envMapIntensity: env ? 0.7 : 0 });
  const frame = (() => {
    const m = 15, r = 18, o = new THREE.Shape(), x0 = -W / 2 - m, y0 = -H / 2 - m, x1 = W / 2 + m, y1 = H / 2 + m;
    o.moveTo(x0 + r, y0); o.lineTo(x1 - r, y0); o.quadraticCurveTo(x1, y0, x1, y0 + r); o.lineTo(x1, y1 - r); o.quadraticCurveTo(x1, y1, x1 - r, y1); o.lineTo(x0 + r, y1); o.quadraticCurveTo(x0, y1, x0, y1 - r); o.lineTo(x0, y0 + r); o.quadraticCurveTo(x0, y0, x0 + r, y0);
    const hole = new THREE.Path(); hole.moveTo(-W / 2, -H / 2); hole.lineTo(-W / 2, H / 2); hole.lineTo(W / 2, H / 2); hole.lineTo(W / 2, -H / 2); hole.closePath(); o.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(o, { depth: 14, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 3, curveSegments: 8 });
    const f = new THREE.Mesh(g, frameMat); f.position.z = -4; f.receiveShadow = true;
    const led = new THREE.Mesh(new THREE.CircleGeometry(2.2, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 1.1) })); led.position.set(W / 2 + 2, -H / 2 - 8, 14); f.add(led);
    return f;
  })();
  scene.add(frame);
  const probe = (() => {
    const plast = new THREE.MeshPhysicalMaterial({ color: 0x5b616c, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25, envMap: env, envMapIntensity: env ? 0.5 : 0 });
    const lens = new THREE.MeshPhysicalMaterial({ color: 0x15181d, roughness: 0.3, clearcoat: 1, envMap: env, envMapIntensity: env ? 0.6 : 0 });
    const g = new THREE.Group();
    const head = new THREE.Mesh(new THREE.CylinderGeometry(31, 31, 22, 40, 1, false, -0.6, 1.2), lens); head.rotation.x = Math.PI / 2; head.position.set(0, 18, 0); head.scale.set(1, 1, 0.9); // the curved face
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(20, 44, 6, 20), plast); body.scale.set(1.35, 1, 0.6); body.position.y = 64;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 60, 20), plast); neck.position.y = 124;
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 150, 0), new THREE.Vector3(0, 230, 10), new THREE.Vector3(40, 320, 40), new THREE.Vector3(120, 380, 60)]), 40, 4.5, 10), lens);
    g.add(head, body, neck, cable); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  })();
  scene.add(probe);

  // every lit OR material keeps its outgoing light under the bloom threshold while bloom is on (only emitters glow)
  const capped = (m) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); sh.uniforms.uCap = U.uCap; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCap;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n{ float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)); if (l > uCap) gl_FragColor.rgb *= uCap / l; }'); }; m.customProgramCacheKey = () => 'orcap'; return m; };
  capped(bezelMat); capped(frameMat); probe.traverse((o) => { if (o.isMesh) capped(o.material); });

  // ---------- instruments and emitters ----------
  const tools = createTools({ env, tex: hi ? 128 : 64, cap: capped });
  for (const m of tools.materials) if (!m.isMeshBasicMaterial) capped(m);
  scene.add(tools.root);
  const MAXE = 160;
  const glowTex = (() => { const c = mkCanvas(64, 64), x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const emat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: true });
  const emit = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), emat, MAXE);
  emit.instanceMatrix.setUsage(THREE.DynamicDrawUsage); emit.count = 0; emit.frustumCulled = false; emit.renderOrder = 3;
  emit.setColorAt(0, new THREE.Color()); emit.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(emit);

  // ---------- sculpted models (models3d.js): heights run along the ray to the reference camera like the tissue's, and
  // they keep to the optical field or the display like it ----------
  const modelPatch = (m) => {
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      if (prev) prev(sh, r);
      Object.assign(sh.uniforms, { uLift: U.uLift, uRef: U.uRef, uField: U.uField, uRound: U.uRound, uCap: U.uCap, uRect: U.uDisplay });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uRef; uniform float uLift; varying vec2 vDP;')
        .replace('#include <project_vertex>', `vec4 liftW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          liftW = instanceMatrix * liftW;
          #endif
          liftW = modelMatrix * liftW; vDP = vec2(liftW.x + ${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)} - liftW.y);
          { vec3 p0 = vec3(liftW.xy, 0.0); liftW.xyz = mix(liftW.xyz, p0 + normalize(uRef - p0) * liftW.z, uLift); }
          vec4 mvPosition = viewMatrix * liftW; gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = liftW;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uField; uniform float uRound, uCap, uRect; varying vec2 vDP;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          { float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)); if (l > uCap) gl_FragColor.rgb *= uCap / l; }
          { vec2 d = (vDP - uField.xy) / uField.z; float k = mix(1.0, 1.0 - smoothstep(0.975, 1.0, length(d)), uRound);
            if (uRect > 0.5 && (vDP.x < 0.0 || vDP.x > ${W.toFixed(1)} || vDP.y < 0.0 || vDP.y > ${H.toFixed(1)})) k = 0.0;
            if (k < 0.002) discard; gl_FragColor.rgb *= k; }`);
    };
    m.customProgramCacheKey = () => 'ormodel';
    return m;
  };
  const models = createModels({ env, hi, patch: modelPatch });
  let curModel = null;
  const mLight = new THREE.DirectionalLight(0xfff1e2, 0); mLight.position.set(-300, 500, 700); scene.add(mLight, mLight.target);

  // ---------- state ----------
  let view = null, bgKey = '', V = VIEWS.scope, bloomOn = true;
  const par = { x: 0, y: 0 };
  let Href = null, Hinv = null, Hcss = null, vw = 0, vh = 0;

  function fit(cam, tilt, aspect, m = 0) {
    cam.aspect = aspect; cam.updateProjectionMatrix();
    const t = (tilt * Math.PI) / 180, dir = new THREE.Vector3(0, -Math.sin(t), Math.cos(t));
    const corners = [[-W / 2 - m, H / 2 + m], [W / 2 + m, H / 2 + m], [W / 2 + m, -H / 2 - m], [-W / 2 - m, -H / 2 - m]].map(([x, y]) => new THREE.Vector3(x, y, 0));
    let lo = 200, hiD = 20000, ty = 0;
    const bounds = (d) => { cam.position.copy(dir).multiplyScalar(d).add(new THREE.Vector3(0, ty, 0)); cam.lookAt(0, ty, 0); cam.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const c of corners) { const p = c.clone().project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return [x0, x1, y0, y1]; };
    for (let it = 0; it < 3; it++) {
      lo = 200; hiD = 20000;
      for (let k = 0; k < 40; k++) { const m = (lo + hiD) / 2, b = bounds(m); if (b[0] < -1 || b[1] > 1 || b[2] < -1 || b[3] > 1) lo = m; else hiD = m; }
      const b = bounds(hiD); ty += ((b[2] + b[3]) / 2) * -0.5 * (H / 2); // centre the projected rect vertically
    }
    bounds(hiD);
  }
  const toScreen = (cam, x, y) => { const p = new THREE.Vector3(x - W / 2, H / 2 - y, 0).project(cam); return [(p.x * 0.5 + 0.5) * vw, (-p.y * 0.5 + 0.5) * vh]; };
  const quad = (cam) => [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => toScreen(cam, x, y));
  function layout() {
    vw = innerWidth; vh = innerHeight;
    fit(ref, V.tilt, vw / vh, IMAGING.has(view) ? 16 : 0); camera.copy(ref);
    Href = homography([[0, 0], [W, 0], [W, H], [0, H]], quad(ref)); Hinv = invertH(Href);
    U.uRef.value.copy(ref.position);
  }

  function setView(v, sceneKey) {
    view = v; V = VIEWS[v] || VIEWS.scope;
    scene.background = new THREE.Color(V.bg);
    const disp = IMAGING.has(v);
    U.uRelief.value = V.relief; U.uBowl.value = V.bowl; U.uDome.value = V.dome; U.uMicroK.value = V.micro;
    U.uDisplay.value = disp ? 1 : 0; U.uEmis.value = V.emis || 1;
    const F = D.FIELD_GEOM; U.uField.value.set(F.x, F.y, v === 'open' ? 260 : F.r);
    const round = v === 'scope' || v === 'micro'; U.uRound.value = round ? 1 : 0;
    bezel.visible = round; bezel.position.set(F.x - W / 2, H / 2 - F.y, 6); bezel.scale.setScalar(F.r + 7);
    frame.visible = disp;
    // the transducer sits on the apex of the ultrasound fan, tipped toward the viewer
    probe.visible = v === 'ultra'; probe.position.set(0, H / 2 - 124, 6); probe.rotation.set(0.55, 0, 0);
    mat.roughness = V.rough; mat.clearcoat = V.coat; mat.clearcoatRoughness = disp ? 0.12 : 0.14; mat.envMapIntensity = env ? (disp ? 0.9 : 0.45) : 0;
    // light rigs
    const ks = curModel && curModel.keyScale ? curModel.keyScale : 1;
    if (V.light === 'scope') { key.intensity = 2.6e6; key.decay = 2; key.angle = 0.75; key.penumbra = 0.8; hemi.intensity = 0.12; rim.intensity = 0.05; }
    else if (V.light === 'coax') { key.intensity = 3.2e6; key.decay = 2; key.angle = 0.55; key.penumbra = 0.7; hemi.intensity = 0.35; rim.intensity = 0.2; }
    else if (V.light === 'lamp') { key.intensity = 5.5e6; key.decay = 2; key.angle = 0.5; key.penumbra = 0.65; hemi.intensity = 0.4; rim.intensity = 0.3; }
    else { key.intensity = 0; key.decay = 2; key.angle = 0.9; key.penumbra = 1; hemi.intensity = 0.2; rim.intensity = 0.15; } // a display: lit from within, the glass only reflects the room
    D.R3.tools3d = !disp;
    U.uLift.value = curModel && !curModel.keep ? (curModel.free ? 0 : curModel.lift ?? 1) : 1;
    if (curModel && !curModel.keep) { U.uRelief.value = 2; U.uBowl.value = 0; U.uDome.value = 0; key.intensity *= ks; }
    tissue.visible = !(curModel && curModel.hide);
    const ml = curModel && curModel.light; mLight.intensity = ml ? ml.i : 0; if (ml) { mLight.position.set(ml.dir[0] * 1000, ml.dir[1] * 1000, ml.dir[2] * 1000); hemi.intensity = ml.fill; }
    layout();
    const k = v + '|' + (curModel && curModel.noScene ? '' : sceneKey || '');
    if (k !== bgKey) { bgKey = k; paintBg(); }
  }
  function paintBg() {
    const fake = { t: 0, shake: 0, parts: [], def: { scene: bgKey.split('|')[1] || undefined } };
    bgG.setTransform(1, 0, 0, 1, 0, 0); bgG.clearRect(0, 0, TEXW, TEXH);
    bgG.setTransform(S, 0, 0, S, 0, 0);
    D.R3.on = true; D.R3.S = S;
    D.begin(bgG, fake, view); D.end(bgG, fake, view);
    D.R3.on = false;
    bgT.needsUpdate = true;
  }

  // light pose follows the tool a little (the scope light is on the lens; the lamp stays overhead)
  function placeLights(fx, fy) {
    const c = ref.position;
    if (V.light === 'scope' || V.light === 'coax') { key.position.set(c.x - 320, c.y + 260, c.z * 0.85); /* raking from the upper left so relief reads as depth */ key.target.position.set((fx - W / 2) * 0.2, (H / 2 - fy) * 0.2, 0); }
    else if (V.light === 'lamp') { key.position.set(-520, 640, 1250); key.target.position.set(0, 0, 0); }
    else { key.position.set(200, 300, 1600); key.target.position.set(0, 0, 0); }
    key.shadow.camera.near = 300; key.shadow.camera.far = c.length() * 2.5;
  }

  const _c = new THREE.Color(), _o = new THREE.Object3D();
  const colCache = new Map();
  const parseCol = (s, a = 1) => { const hit = colCache.get(s); if (hit) return _c.copy(hit).multiplyScalar(a); const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(s); if (m) _c.setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace); else { try { _c.setStyle(s); } catch (e) { _c.set(0xffffff); } } if (colCache.size < 256) colCache.set(s, _c.clone()); return _c.multiplyScalar(a); };
  function emitters(R) {
    let n = 0; const hot = bloomOn ? 2.4 : 1;
    const put = (x, y, r, col, a) => { if (n >= MAXE) return; lift(x, y, 14 + zAtM(x, y), _o.position); _o.scale.setScalar(r * 2); _o.quaternion.copy(camera.quaternion); _o.updateMatrix(); emit.setMatrixAt(n, _o.matrix); emit.setColorAt(n, parseCol(col, a * hot)); n++; };
    for (const gl of D.R3.glows) if (!curModel || curModel.keep || (gl.r <= 20 && !curModel.noGlow)) put(gl.x, gl.y, gl.r, gl.c, 0.85); // a model's own materials carry its sheen
    for (const q of R.parts) put(q.x, q.y, 7, q.color, Math.min(1, q.life * 2) * 1.2);
    emit.count = n; emit.instanceMatrix.needsUpdate = true; if (emit.instanceColor) emit.instanceColor.needsUpdate = true;
  }
  // a point h above the design point (x, y), moved along the ray to the reference camera like the tissue's vertices,
  // so tools and glows land on the same pixel as the art, the overlay and the finger
  const _p0 = new THREE.Vector3(), _rd = new THREE.Vector3();
  function lift(x, y, h, out) { _p0.set(x - W / 2, H / 2 - y, 0); _rd.copy(ref.position).sub(_p0).normalize(); return out.copy(_p0).addScaledVector(_rd, h); }
  // approximate surface height at a design point (shape only; the art relief is a few units on top)
  function zAt(x, y) {
    const F = U.uField.value, dx = (x - F.x) / F.z, dy = (y - F.y) / F.z, r2 = Math.min(1, dx * dx + dy * dy);
    return U.uBowl.value * (1 - r2) + U.uDome.value * (1 - r2) * (1 - r2) + U.uRelief.value * 0.7;
  }

  const zAtM = (x, y) => (curModel && curModel.zAt ? curModel.zAt(x, y) : zAt(x, y));
  let ovC = null, ovG = null, ovS = 1;
  return {
    scene, camera, S,
    attachOverlay(canvas) { ovC = canvas; ovG = canvas.getContext('2d'); },
    enter(def) { setView(def.view, def.scene); },
    resize() { if (view) layout(); },
    // finger (client px) -> design point, through the fixed reference camera
    toDesign(cx, cy) { return Hinv ? applyH(Hinv, cx, cy) : [cx, cy]; },
    toScreen(x, y) { return Href ? applyH(Href, x, y) : [x, y]; },
    setBloom(b) { bloomOn = b; U.uCap.value = b ? 1.1 : 1e4; },
    frame(R, dt) {
      const def = R.def;
      const wantM = models.get(def.id);
      if (wantM !== curModel) { if (curModel) scene.remove(curModel.anchor); curModel = wantM; if (wantM) scene.add(wantM.anchor); view = null; }
      if (view !== def.view || bgKey !== def.view + '|' + (curModel && curModel.noScene ? '' : def.scene || '')) setView(def.view, def.scene);
      if (vw !== innerWidth || vh !== innerHeight) layout();
      // overlay canvas: design-sized, crisp at the device ratio, mapped onto the tilted plane by CSS
      const dpr = Math.min(2, devicePixelRatio || 1), want = Math.min(3, dpr * Math.max(1, vw / W));
      if (ovC && (Math.abs(ovS - want) > 0.01 || ovC.style.width !== W + 'px')) { ovS = want; ovC.width = Math.round(W * ovS); ovC.height = Math.round(H * ovS); Object.assign(ovC.style, { width: W + 'px', height: H + 'px', transformOrigin: '0 0', inset: 'auto', left: '0px', top: '0px' }); }
      // the live layer
      prG.setTransform(1, 0, 0, 1, 0, 0); prG.clearRect(0, 0, TEXW, TEXH); prG.setTransform(S, 0, 0, S, 0, 0);
      if (ovG) { ovG.setTransform(1, 0, 0, 1, 0, 0); ovG.clearRect(0, 0, ovC.width, ovC.height); }
      const R3 = D.R3; R3.on = true; R3.S = S; R3.ov = ovG; R3.ovS = ovS; R3.tools.length = 0; R3.glows.length = 0;
      R3.solid = !!(curModel && curModel.solid); // the model draws the procedure's static anatomy itself
      prG.save(); D.clipField(prG, def.view);
      def.draw(R, prG, D);
      prG.restore();
      R3.on = false; R3.solid = false;
      if (curModel) { if (!curModel.keep) { prG.setTransform(1, 0, 0, 1, 0, 0); prG.clearRect(0, 0, TEXW, TEXH); } curModel.update(R, dt); }
      if (ovG) { ovG.setTransform(ovS, 0, 0, ovS, 0, 0); if (curModel && curModel.guides) { ovG.save(); curModel.guides(R, ovG, D); ovG.restore(); } D.readouts(ovG, R, def.view); if (R.I && R.I.down && R.offset) D.lead(ovG, R.I); }
      hmG.clearRect(0, 0, hmC.width, hmC.height); hmG.drawImage(prC, 0, 0, hmC.width, hmC.height); hmT.needsUpdate = true;
      hsG.clearRect(0, 0, hsC.width, hsC.height); hsG.drawImage(hmC, 0, 0, hsC.width, hsC.height); hsT.needsUpdate = true;
      prT.needsUpdate = true;
      // camera: a little parallax toward the tool and the procedure's shake
      const tx = R.I ? R.I.x : W / 2, ty = R.I ? R.I.y : H / 2;
      par.x += ((tx - W / 2) * 0.03 - par.x) * Math.min(1, dt * 3); par.y += ((H / 2 - ty) * 0.03 - par.y) * Math.min(1, dt * 3);
      camera.position.copy(ref.position); camera.quaternion.copy(ref.quaternion);
      camera.position.x += par.x + (R.shake > 0 ? Math.sin(R.t * 61) * 5 * R.shake : 0); camera.position.y += par.y + (R.shake > 0 ? Math.cos(R.t * 47) * 5 * R.shake : 0);
      camera.updateMatrixWorld();
      placeLights(tx, ty);
      tools.update(R3.tools, zAtM, lift, V.light === 'scope' ? 1.25 : 0);
      emitters(R);
      if (ovC) { const q = quad(camera); Hcss = homography([[0, 0], [W, 0], [W, H], [0, H]], q); const h = Hcss; ovC.style.transform = `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,${h[8]})`; }
      renderer.shadowMap.enabled = true; render(scene, camera, dt); renderer.shadowMap.enabled = false; // the story scene keeps no shadow maps
    },
    dispose() { for (const t of [bgT, prT, hmT, hsT, glowTex, tm.normal, tm.color]) t.dispose(); if (env) env.dispose(); },
  };
}

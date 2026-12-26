// Graphics quality: tiers picked from the device, the post chain (emissive bloom, colour grade), the wet-valve
// reflection, and a governor that sheds effects when frames get slow. Gameplay never reads anything in here.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// high: desktops. medium: phones and tablets. low: weak devices and the Battery setting, the same cost as the
// game's old phone path (Phong, one forward pass, no post-processing).
export const TIERS = {
  high:   { name: 'high',   dpr: 2,   cells: 360, platelets: 160, nodules: 12, motes: 300, radial: 56, beam: true,  lite: false, phys: true,  post: true,  bloomScale: 1,   msaa: 4, refl: 0.4,  tex: 512 },
  medium: { name: 'medium', dpr: 1.5, cells: 110, platelets: 60,  nodules: 7,  motes: 0,   radial: 40, beam: false, lite: false, phys: false, post: true,  bloomScale: 0.5, msaa: 2, refl: 0.25, tex: 512 },
  low:    { name: 'low',    dpr: 1,   cells: 110, platelets: 0,   nodules: 0,  motes: 0,   radial: 40, beam: false, lite: true,  phys: false, post: false, bloomScale: 0,   msaa: 0, refl: 0,    tex: 256 },
};

// Device signals only: touch + screen size, pixel ratio, CPU cores and memory (Chrome/Android report memory; Safari does not).
export function detectTier(isTouch) {
  const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 0, dpr = devicePixelRatio || 1;
  const small = Math.min(screen.width || innerWidth, screen.height || innerHeight) < 820;
  if ((mem && mem <= 2) || (cores && cores <= 2)) return 'low';
  if (isTouch || small) {
    if ((mem && mem <= 3) || (cores && cores <= 4 && dpr < 2)) return 'low';
    return 'medium';
  }
  if (cores && cores < 4) return 'medium';
  return 'high';
}

// ?quality=low|medium|high wins, then the old ?gfx= values and the Graphics setting (Auto / Sharp / Battery).
// Only Auto lets the governor move things.
export function pickTier(qs, pref, isTouch) {
  const q = (qs.get('quality') || '').toLowerCase();
  if (TIERS[q]) return { tier: TIERS[q], auto: false };
  const g = qs.get('gfx') || pref || 'auto';
  if (g === 'high') return { tier: TIERS.high, auto: false };
  if (g === 'battery') return { tier: { ...TIERS.low, name: 'battery', cells: 50, radial: 32 }, auto: false };
  if (g === 'phone') return { tier: TIERS.medium, auto: false };
  return { tier: TIERS[detectTier(isTouch)], auto: true };
}

// Colour grade, in display-linear light after ACES (the same curve and exposure as the low tier's direct render):
// split tone (cool shadows, warm highlights), lift/gamma/gain, saturation, contrast, vignette, and a dither scaled
// to one 8-bit sRGB step so the dark red fog never bands. OutputPass after it only encodes sRGB.
const GradeShader = {
  name: 'TinySurgeonGrade',
  uniforms: {
    tDiffuse: { value: null },
    uLift: { value: new THREE.Vector3(0.0012, 0.001, 0.002) },
    uGamma: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uGain: { value: new THREE.Vector3(1.02, 1.0, 0.98) },
    uShadow: { value: new THREE.Vector3(0.97, 1.0, 1.05) },
    uHigh: { value: new THREE.Vector3(1.04, 1.0, 0.95) },
    uSat: { value: 0.97 }, uContrast: { value: 1.08 }, uVig: { value: 0.3 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uLift, uGamma, uGain, uShadow, uHigh; uniform float uSat, uContrast, uVig; varying vec2 vUv;
    #include <tonemapping_pars_fragment>
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    void main() {
      vec3 c = ACESFilmicToneMapping(texture2D(tDiffuse, vUv).rgb);
      float l = dot(c, LUMA);
      c *= mix(uShadow, uHigh, smoothstep(0.02, 0.5, l));
      c = clamp(uGain * (c + uLift * (1.0 - c)), 0.0, 1.0);
      c = pow(c, 1.0 / uGamma);
      l = dot(c, LUMA);
      c = max(mix(vec3(l), c, uSat), 0.0);
      c = 0.18 * pow(c / 0.18, vec3(uContrast));
      vec2 d = vUv - 0.5;
      c *= 1.0 - uVig * smoothstep(0.12, 0.55, dot(d, d) * 2.0);
      c = clamp(c, 0.0, 1.0);
      float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c += h * 0.0086 * pow(max(c, vec3(1e-4)), vec3(0.545));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createPost(renderer, scene, camera, tier) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // the scene renders into an HDR (half-float) target; MSAA only on that one, the grade target needs none
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: tier.msaa });
  const composer = new EffectComposer(renderer, rt);
  composer.renderTarget2.samples = 0;
  const k = tier.bloomScale;
  // UnrealBloomPass already works from half resolution down; medium halves that again
  const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(2, size.x * k), Math.max(2, size.y * k)), 0.5, 0.42, 1.25); // strength, radius, threshold (HDR luminance)
  const baseSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => baseSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
  const grade = new ShaderPass(GradeShader);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer, bloom, grade,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); }, // setSize frees and reallocates each target
    render(dt) { if (composer.readBuffer !== rt) composer.swapBuffers(); composer.render(dt); },
  };
}

// A wet valve leaflet is the one flat surface inside a vessel: as the swarm closes in, its lights and the vessel
// behind it show faintly in the membrane. One low-resolution mirror, moved to whichever valve is next.
const SheenShader = {
  name: 'ValveSheen',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uK: { value: 0 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP;
    void main(){ vUv = textureMatrix * vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 color; uniform float uK; varying vec4 vUv; varying vec2 vP;
    void main(){
      vec4 uv = vUv;
      uv.xy += vec2(sin(vP.y * 23.0 + vP.x * 7.0), sin(vP.x * 19.0 - vP.y * 5.0)) * 0.006 * uv.w;
      vec3 r = texture2DProj(tDiffuse, uv).rgb;
      float edge = smoothstep(1.0, 0.55, length(vP));
      gl_FragColor = vec4(r * color * uK * (0.35 + 0.65 * edge), 1.0);
    }`,
};
export function createValveMirror(renderer, tier, hideInside) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const mirror = new Reflector(new THREE.PlaneGeometry(1, 1), {
    textureWidth: Math.max(64, Math.round(size.x * tier.refl)), textureHeight: Math.max(64, Math.round(size.y * tier.refl)),
    clipBias: 0.003, multisample: 0, color: 0xffd0c4, shader: SheenShader,
  });
  Object.assign(mirror.material, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  mirror.frustumCulled = false; mirror.visible = false; mirror.renderOrder = 2;
  const own = mirror.geometry;
  // the mirror's own render skips small, busy things that would not read in a blurry reflection
  const draw = mirror.onBeforeRender;
  mirror.onBeforeRender = function (...a) { const undo = hideInside(); draw.apply(this, a); undo(); };
  return {
    mirror,
    setSize(pr) { const s = renderer.getDrawingBufferSize(new THREE.Vector2()); mirror.getRenderTarget().setSize(Math.max(64, Math.round(s.x * tier.refl)), Math.max(64, Math.round(s.y * tier.refl))); void pr; },
    dispose() { own.dispose(); mirror.dispose(); },
  };
}

// Frame-time governor. Smoothed frame time over ~20 ms for ~2 s sheds one step: the reflection, then bloom, then
// resolution, then the post chain, then more resolution. A display held at a steady 30 fps (iPhone Low Power Mode)
// may shed effects but never resolution. Steps come back one at a time after a long run of fast frames, and
// each step back that gets undone doubles the wait before the next try.
export function makeGovernor(tier, apply) {
  const G = { refl: tier.refl > 0, bloom: tier.post, post: tier.post, res: 1 };
  const s = { ft: 16.7, jit: 0, slow: 0, good: 0, cool: 2, wait: 10, t: 0, lastUp: -1e9 };
  function down(locked) {
    if (G.refl) G.refl = false;
    else if (G.bloom) G.bloom = false;
    else if (G.res > 0.86 && !locked) G.res = 0.85;
    else if (G.post) G.post = false;
    else if (G.res > 0.73 && !locked) G.res = 0.72;
    else return false;
    return true;
  }
  function up() {
    if (G.res < 0.8) G.res = 0.85;
    else if (!G.post && tier.post) G.post = true;
    else if (G.res < 1) G.res = 1;
    else if (!G.bloom && tier.post) G.bloom = true;
    else if (!G.refl && tier.refl > 0) G.refl = true;
    else return false;
    return true;
  }
  return {
    G, s,
    frame(dtms, active) {
      s.t += dtms / 1000;
      if (!active) { s.slow = 0; s.good = 0; return; }
      const k = 1 - Math.exp(-dtms / 500);
      s.jit += (Math.abs(dtms - s.ft) - s.jit) * k; s.ft += (dtms - s.ft) * k;
      if (s.cool > 0) { s.cool -= dtms / 1000; return; }
      const locked30 = Math.abs(s.ft - 33.3) < 2.5 && s.jit < 3;
      if (s.ft > 20) { s.slow += dtms / 1000; s.good = 0; } else { s.slow = 0; s.good = s.ft < 17.8 && s.jit < 4 ? s.good + dtms / 1000 : 0; }
      if (s.slow > 2) {
        if (down(locked30)) { if (s.t - s.lastUp < 15) s.wait = Math.min(160, s.wait * 2); apply(G); }
        s.slow = 0; s.cool = 1.5;
      } else if (s.good > s.wait) {
        if (up()) { s.lastUp = s.t; apply(G); }
        s.good = 0; s.cool = 1.5;
      }
    },
  };
}

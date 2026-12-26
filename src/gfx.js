// Graphics: the post chain (emissive bloom, colour grade), the wet-valve reflection and the float-target probe.
// Gameplay never reads anything in here.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// Tiers, tier picking and the governor live in quality.js (pure, unit-tested); this file is the rendering side.

// The post chain, PMREM and the valve mirror all render into half-float targets. Probed on a throwaway context
// before the game's own renderer exists, so the canvas can be created without MSAA when the post chain will draw
// (its multisampled buffer would never be seen), and with MSAA on the plain path.
export function floatTargetsSupported() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    return !!(gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')));
  } catch (e) { return false; }
}

// Bloom picks out HDR luminance above this. Emitters (robot lenses, target and pickup rings, sparks) sit above it;
// lit surfaces are capped below it (glintCap in main.js), so only things that give off light glow.
export const BLOOM_THRESHOLD = 1.4;

// Colour grade, in display-linear light after ACES (the same curve and exposure as the low tier's direct render):
// split tone (cool shadows, warm highlights), lift/gamma/gain, saturation, contrast, vignette. It is the last pass
// and draws straight to the screen: it encodes sRGB itself (no separate OutputPass, which saves a full-resolution
// half-float write and read per frame) and dithers by one 8-bit step so the dark red fog never bands.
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
      c = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;
      float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor = vec4(c + h / 255.0, 1.0);
    }`,
};

export function createPost(renderer, scene, camera, tier) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // The scene renders into one HDR (half-float) target, MSAA only where the tier asks for it (high). Bloom works in
  // place on it and the grade reads it and draws to the screen, so the composer's second target is never used:
  // it is kept at 1x1.
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: tier.msaa });
  const composer = new EffectComposer(renderer, rt);
  const spare = composer.renderTarget2; spare.samples = 0; spare.setSize(1, 1);
  const k = tier.bloomScale;
  // UnrealBloomPass already works from half resolution down; medium halves that again
  const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(2, size.x * k), Math.max(2, size.y * k)), 0.5, 0.42, BLOOM_THRESHOLD); // strength, radius, threshold (HDR luminance)
  const baseSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => baseSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
  const grade = new ShaderPass(GradeShader);
  grade.material.toneMapped = false; // ACES is applied inside the grade
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(grade);
  return {
    composer, bloom, grade, rt,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); spare.setSize(1, 1); }, // frees and reallocates the targets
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
      r *= min(1.0, 0.8 / max(luminance(r), 1e-4)); // a faint sheen: never enough to lift the leaflet into the bloom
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

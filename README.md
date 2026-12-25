# Tiny Surgeon

Steer a magnetic origami microrobot upstream through the bloodstream and clear the clot behind a stroke. Four short stages, about five minutes in all. Built for phones first (one thumb to steer, one button to fold).

**Play:** https://rj2020bro.github.io/tiny-surgeon/

## Stages

1. **Leg vein.** Blood is fastest mid-vessel and nearly still at the wall, so you hug the wall. Vein valves open only on the flow surge; slip through the edge of the slit.
2. **Heartbeat.** Pulsatile artery flow. Paired plaques push you off the wall, so you cross them between beats.
3. **The narrowing.** A stenosis speeds the jet up by the square of the narrowing. Fold the Kresling body to store energy and snap forward between beats.
4. **The clot.** Press into the clot, snap to break it, and catch every piece that breaks off before it drifts downstream.

## Features

- Title screen is an angiogram of the route from the knee to the brain. Tap any unlocked stage on it, or run all four. Stars and best times are saved in the browser only.
- Cues: an arrow points to the open lane when the flow pushes you back, and the Fold button pulses when it's time to snap.
- No quizzes: each stage ends on your time, stars, par and snap count, then straight into the next one.
- Cross-section radar: your position, the wall shape ahead, valve slits, white blood cells and clot pieces, shaded by flow speed.
- White blood cells roll along the wall in stages 2 to 4 and knock you back.
- Settings: sound, camera shake, graphics (Auto, High, Balanced, Battery).

## What is modeled

- Poiseuille flow, `u = Umax (1 − r²/R²)`, with continuity in narrowings (`Umax ∝ (R0/R)²`).
- Cardiac waveform (systolic peak, dicrotic notch) and breathing-phased venous flow with bicuspid valves.
- The robot is a Kresling origami tube that shortens and twists when folded. The fold-and-snap move is a game version of its bistable spring behavior.
- Wall-hugging upstream travel follows real microrobot work: Ahmed et al., *Nature Machine Intelligence* 3, 116–124 (2021).

Sizes and speeds are scaled for play. Red blood cells are drawn far larger than life.

## Graphics

three.js with physically based materials, a robot-mounted spotlight with soft shadows, wrap-lit subsurface scattering on tissue, clearcoat for wet surfaces, a procedural endothelium normal map (cells stretched along the flow), exponential blood fog with lit plasma motes and a light shaft, restrained bloom and ACES tone mapping. Phones use a lighter path (Phong twins of every material, no post-processing or shadow passes, a CSS vignette instead), all shaders compile during loading so nothing hitches mid-run, physics runs at a fixed 60 Hz separate from drawing, and the HUD updates at 20 Hz. Resolution scales down and back up on its own to hold 60 fps. Force a tier with `?gfx=full|phone|low`.

## Build

```
npm install
npm run build      # bundles src/ into game.js
npm run playtest   # bot plays all four stages (needs a local server on :8123 and Playwright)
```

GitHub Pages serves `index.html` + `game.js` straight from the `main` branch root.

## License

MIT. See LICENSE and THIRD_PARTY_NOTICES.md.

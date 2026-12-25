# Tiny Surgeon

Pilot a magnetic origami microrobot through four operations inside the body. Each stage is a different surgery that real microrobots have been built and tested for. About five minutes in all. Built for phones first: one thumb to steer, one action button.

**Play:** https://rj2020bro.github.io/tiny-surgeon/

## Stages

1. **Biopsy (colon).** Peristaltic squeeze waves roll toward you. Touch each polyp and hold Grab to take a sample. Based on untethered microgripper biopsies (Gultepe et al., Gastroenterology, 2013).
2. **Drug drop (liver artery).** Fire drug capsules at four tumors. The heartbeat surge and the fast core of the flow blow capsules back, so fire from near the wall between beats. Based on MRI-steered drug-carrying microrobots in liver arteries (Science Robotics, 2024).
3. **Root canal (molar).** Scrub green bacterial biofilm off the canal walls before you reach the root tip. Hold Spin to scrub faster. Based on catalytic antimicrobial robots (Hwang et al., Science Robotics, 2019).
4. **The clot (brain artery).** Fold and snap to drill into a stroke clot, and catch every piece that breaks off.

## Features

- Race your best: every stage replays your fastest run as a wireframe ghost robot, with a live ahead/behind readout.
- Daily challenge: one stage a day with a twist (strong current, low light, heavy robot, rush, big heart), the same for everyone on that date.
- Robot finishes (Copper, Pearl, Carbon, Gold, Prism) unlock with stars.
- Game feel: callouts, hit-stop and a flash on every sample, hit and catch; a perfect snap gives a speed bonus; a quiet four-chord pad per stage.
- First run shows a thumb hint until you steer.

- Title screen is an angiogram-style X-ray with the four sites marked. Tap any unlocked stage on it, or run all four. Stars and best times are saved in the browser only.
- Cues: an arrow points to the open lane when the flow pushes you back, and the action button pulses when the moment is right (in reach of a polyp, lined up on a tumor between beats, or ready to snap).
- No quizzes: each stage ends on your time, stars, par and snap count, then straight into the next one. Missed polyps and tumors, escaped clot pieces and leftover biofilm cost stars.
- Cross-section radar: your position, the wall shape ahead, valve slits, white blood cells and clot pieces, shaded by flow speed.
- White blood cells roll along the wall in stages 2 to 4 and knock you back.
- Settings: sound, camera shake, graphics (Auto, High, Balanced, Battery).

## What is modeled

- Poiseuille flow, `u = Umax (1 − r²/R²)`, with continuity in narrowings (`Umax ∝ (R0/R)²`).
- Cardiac waveform (systolic peak, dicrotic notch) in the arteries and travelling peristaltic contractions in the colon. Drug capsules feel the same flow profile as the robot.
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

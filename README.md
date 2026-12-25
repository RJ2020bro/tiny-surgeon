# Tiny Surgeon

Steer a swarm of origami microrobots through blood vessels. Dodge what's in the way, switch formation to get through, and deliver the payload. Five short stages, about four minutes in all. Built for phones first: drag anywhere to steer, three buttons to change formation.

**Play:** https://rj2020bro.github.io/tiny-surgeon/

## How it plays

The swarm moves forward on its own. Drag anywhere on the screen to move it across the vessel; the drag works the same way every time, because the camera never rolls. Three formations:

- **Swim**: a tight cluster. Your default.
- **Stream**: single file, to fit through valve slits and narrowings.
- **Scaffold**: the robots ring the wall and hold it open where an artery is collapsing. It also lets debris pass through the middle of the ring.

Each hit costs at most one robot, and you can pick up spare robots on the way. Your score is how many robots reach the target, out of the ones you started with plus any you picked up.

## Stages

1. **First dive** (carotid artery): plaques, white blood cells, spare robots.
2. **Valves** (leg vein): get through four valve slits in Stream.
3. **Scaffold** (femoral artery): brace collapsing walls and finish by holding one open.
4. **Tumor run** (liver artery): narrowings, debris and a collapse on the way to a tumor.
5. **The clot** (brain artery): everything at once, with a small target.

**Deep dive** (unlocks after Valves): endless legs built from a random seed, each faster and busier, with fewer spare robots. Your score is how far the swarm gets.

## Options

Difficulty (Relaxed, Normal, Hard), steering speed, formation buttons on the left or right, graphics (Auto, Sharp, Battery), sound, music, camera shake, tips, and a frame-rate readout. There's also a daily challenge with a twist and robot finishes that unlock with stars.

## Research vs. game

From the author's Kresling swarm research (computer simulation only, no physical robot built or tested yet):
- Each robot is based on a bioresorbable silk fibroin Kresling origami unit with a liquid core. In simulation the core made it about 17x stiffer with its ends held.
- The swarm has a "moving" mode and a "scaffold" mode, where units ring up to support a collapsing artery. In the game these are Swim and Scaffold.

Made up for the game: Stream, spare robots, payload rings, and every speed and size. Robots and blood cells are drawn far larger than life.

Other real microrobot work mentioned in the Science screen: Ahmed et al., *Nature Machine Intelligence* (2021); MRI-steered drug microrobots in liver arteries, *Science Robotics* (2024).

## Look and sound

The look comes from the cath lab: grey X-ray film, near-black glass, one amber signal colour. Inspiration from real games, not copied: Mini Metro (one clear list, one accent colour, nothing extra on screen), Dead Space (status shown on the robots and the world instead of in big panels), and Thumper and Rez (the music is locked to the game's rhythm). Headings use Big Shoulders Display, body text Atkinson Hyperlegible (made by the Braille Institute for readability), numbers Spline Sans Mono. All fonts are bundled, so nothing loads from Google.

Music is Bach's Goldberg Variations played by pianist Kimiko Ishizaka (The Open Goldberg Variations, released CC0): the Aria on the menu and a different fast variation for each stage, precise and driving like the job. See CREDITS.md. Tracks load only when a stage starts. A small heartbeat-locked sequencer takes over if a file can't load.

## Performance

three.js r170. Phones get a light path: Phong materials, no post-processing or shadows, low-poly blood cells, all robots in one instanced draw call, render scale 1.25x, shaders compiled during loading, physics at a fixed 60 Hz separate from drawing. Resolution only steps down if the frame rate really drops (it ignores the 30 fps cap of iPhone Low Power Mode). Settings > Show frame rate shows the real number.

## Build

```
npm install
npm run build                 # bundles src/ into game.js
npm test                      # stage data checks: every obstacle fits, Deep dive legs are fair and repeatable
npm run playtest              # bot plays all five stages in Chromium (serves the repo itself; needs Playwright)
```

CI runs all three on every push to main and every pull request, and fails if the committed game.js doesn't match src/.

GitHub Pages serves `index.html` + `game.js` from the `main` branch root.

## License

MIT. See LICENSE and THIRD_PARTY_NOTICES.md.

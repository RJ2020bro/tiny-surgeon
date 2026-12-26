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

## Graphics and performance

three.js r170, no other libraries and no downloaded art: every texture is generated in the browser at load.

- **Instancing**: blood cells, platelets, white cells, debris clumps, plaque nodules and the whole robot swarm are each one instanced draw call, placed procedurally.
- **PBR materials**: the vessel wall has generated colour, normal and roughness/occlusion maps (glossy wet cells, rough creases), a thin wet clearcoat and a tissue sheen; the robots have brushed-metal panels with worn creases. Reflections come from a small in-vessel environment map.
- **Planar reflection**: valve leaflets are the one flat surface inside a vessel, so the next valve gets a soft, low-resolution mirror in which the swarm's lights show as you close in.
- **Emissive bloom**: only things that give off light glow (robot lenses, target and pickup rings, sparks), from a half- or quarter-resolution bloom.
- **Colour grade**: ACES tone mapping, then a gentle grade (cool shadows, warm highlights, slightly lower saturation, a little contrast, vignette, dither against banding).

Quality tiers, picked from the device (touch and screen size, pixel ratio, CPU cores, memory):

| Tier | Who gets it | What's on |
| --- | --- | --- |
| high | desktops | everything above, MSAA, up to 2x resolution |
| medium | phones and tablets | PBR, bloom at quarter resolution, grade, low-res valve reflection, up to 1.5x |
| low | weak devices, Settings > Graphics > Battery | the old phone path: Phong materials, one pass, no post-processing, 1x |

On Auto, a governor watches the smoothed frame time during play. If frames take over ~20 ms for ~2 s it sheds one step: valve reflection, then bloom, then resolution, then the whole post chain, then more resolution. A screen held at a steady 30 fps (iPhone Low Power Mode) can shed effects but never resolution. Steps come back one at a time after a long run of fast frames. Physics runs at a fixed 60 Hz separate from drawing, and shaders are compiled during loading. Settings > Show frame rate shows the real number.

Force a tier with `?quality=low`, `?quality=medium` or `?quality=high` (this turns the governor off).

## Build

```
npm install
npm run build                 # bundles src/ into game.js
npm test                      # stage data checks: every obstacle fits, Deep dive legs are fair and repeatable
npm run playtest              # bot plays all five stages in Chromium (serves the repo itself; needs Playwright)
node scripts/gfxcheck.cjs     # each quality tier compiles its shaders and draws a valve and an open vessel; screenshots in gfx-shots/
```

CI runs all four on every push to main and every pull request, and fails if the committed game.js doesn't match src/.

GitHub Pages serves `index.html` + `game.js` from the `main` branch root.

## License

MIT. See LICENSE and THIRD_PARTY_NOTICES.md.

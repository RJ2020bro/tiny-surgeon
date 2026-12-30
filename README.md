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

## Operating room

50 hands-on procedures, open from the start, each its own small game with its own tool and goal. On every graphics setting except Battery/low, each one is staged in 3D with the same renderer, bloom and colour grade as the robot levels: raised, wet tissue lit by a scope light, microscope or theatre lamp, steel instruments that cast real shadows, glows that bloom, and imaging shown on a glossy monitor (with a transducer on the ultrasound fan). The low tier draws them in 2D. Eleven specialties: heart and vessels, brain and nerves, eye, ear nose and throat, lungs, stomach and gut, kidney and bladder, bones and joints, skin and repair, women's health, and cancer. A few examples:

- **Coronary stent**: the artery only shows on x-ray when you puff dye; place the stent across the narrowing and inflate it to the right size.
- **Racing heart fix**: probe the heart's wiring ring hot-or-cold style to find the extra pathway, then burn just that spot.
- **Aneurysm coils**: a packing puzzle, fitting big, medium and small coils into an odd-shaped bulge.
- **Cataract surgery**: four stages: tear a round opening, crack the lens, clear the pieces, centre the new lens.
- **Airway tumour laser**: the laser is only safe with the oxygen turned down, but the patient needs it, so you balance the two.
- **Gallbladder removal**: clear the fat until you can tell which tubes really go into the gallbladder, clip only those, then peel it free.
- **Cornea transplant**: stitch order matters: always go opposite the last stitch, or the new cornea pulls crooked.

Every procedure scores 0 to 100 (stars at 40, 70 and 90), and some steps can end in a complication. Simplified, bloodless game versions of real operations: real ones need surgeons, imaging and whole teams.

**Deep dive** (unlocks after Valves): endless legs built from a random seed, each faster and busier, with fewer spare robots. Your score is how far the swarm gets.

**Research mode** (Research on the menu): one unit from the swarm on a press. Fill its liquid core, hold or free its ends, and press it to see if it could hold a collapsing artery open. The numbers come from the Kresling swarm research's computer simulation (ends held, a full core makes the unit about 17x stiffer); no physical robot has been built or tested yet.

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
- **Emissive bloom**: only things that give off light glow (robot lenses, target and pickup rings, sparks), from a half- or quarter-resolution bloom. Glossy robot facets and wet tissue would throw glints over the bloom threshold, so while bloom is on every lit surface is capped under it (`scripts/gfxcheck.cjs` checks that, with the emitters hidden, bloom changes next to nothing).
- **Colour grade**: ACES tone mapping, then a gentle grade (cool shadows, warm highlights, slightly lower saturation, a little contrast, vignette, dither against banding). The grade is the last pass and writes the screen directly, sRGB encode included.

Quality tiers, picked from the device (touch and screen size, pixel ratio, CPU cores, memory):

| Tier | Who gets it | What's on |
| --- | --- | --- |
| high | desktops, Settings > Graphics > Sharp | everything above, 4x MSAA, up to 2x resolution |
| medium | phones and tablets | PBR, bloom at quarter resolution, grade, low-res valve reflection, up to 1.25x (the old phone path's resolution), no MSAA |
| low | weak devices | the old phone path: Phong materials, one pass, no post-processing, canvas antialiasing, 1.25x |
| battery | Settings > Graphics > Battery | low with fewer cells, 1x |

With the post chain on, the canvas is created without antialiasing (its samples would never be seen) and the scene is drawn once into a half-float target that bloom works on in place; the grade reads it and draws to the screen. Without float render targets the game falls back to drawing directly.

A governor (`src/quality.js`, unit-tested in `tests/quality.test.mjs`) first learns the display's own frame interval: the median frame time in the first seconds after loading, refreshed on the title screen. A steady cap (30 fps in iPhone Low Power Mode, 90/120 Hz screens) is normal, not slow. During play, if the smoothed frame time stays over 1.25x that interval (never stricter than 60 fps) for 2 s, it drops one step: valve reflection (only when a valve is in range, since that's the only time it costs anything), then bloom, then resolution to 0.85x, then the whole post chain, then resolution to 0.72x. Single long frames don't count, and play starts with a few seconds of grace. Steps come back one at a time after a long run of frames at the display's rate, never above the starting tier, and a step that has to go twice stays off for the session. Where it settled is kept for the session, so a reload starts there. On Auto it can drop every step; on Sharp it only lowers resolution. Physics runs at a fixed 60 Hz separate from drawing, and shaders are compiled during loading. Settings > Show frame rate shows the real number.

Force a tier with `?quality=low`, `?quality=medium` or `?quality=high` (this turns the governor off).

## Build

```
npm install
npm run build                 # bundles src/ into game.js
npm test                      # stage data checks (every obstacle fits, Deep dive legs are fair and repeatable), the quality governor, and every Operating room procedure played by a person-like bot
node scripts/ops-scores.mjs   # bot / idle / random-tapping scores for each procedure
npm run playtest              # bot plays all five stages in Chromium (serves the repo itself; needs Playwright)
node scripts/opscheck.cjs     # every procedure staged in 3D and played in Chromium on a phone-sized screen (OPS_QUALITY=low for 2D, OPS_BROWSER=webkit for Safari's engine), screenshots to ops-shots/
node scripts/gfxcheck.cjs     # each quality tier compiles and draws a valve and an open vessel; the valve reflection shows; bloom only picks up emitters; screenshots in gfx-shots/
```

CI runs all four on every push to main and every pull request, and fails if the committed game.js doesn't match src/.

GitHub Pages serves `index.html` + `game.js` from the `main` branch root.

## License

MIT. See LICENSE and THIRD_PARTY_NOTICES.md.

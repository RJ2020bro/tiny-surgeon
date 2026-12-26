// Graphics check: loads the game at each quality tier (?quality=high|medium|low) in Chromium, parks the swarm in
// front of a valve and in open vessel, and fails if a shader does not compile, the page throws, or the frame is
// black. On the post tiers it also checks that the valve reflection really draws (the frame changes when the mirror
// is hidden) and that bloom only picks up emitters (with lenses, rings and sparks hidden, switching bloom off
// changes next to nothing: lit surfaces, robot glints included, stay under the threshold).
// Saves a screenshot per tier and scene to gfx-shots/ (CI keeps them as an artifact).
// Run after `npx playwright install chromium`: node scripts/gfxcheck.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'gfx-shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.css': 'text/css' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const f = path.normalize(path.join(ROOT, decodeURIComponent(req.url.split('?')[0])));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
const TIERS = [['high', { width: 1280, height: 720 }], ['medium', { width: 390, height: 664 }], ['low', { width: 390, height: 664 }]];
const SCENES = [
  { name: 'valve', stage: 1, at: (obs) => { const v = obs.find((o) => o.t === 'valve'); return v.s - 1.9; } },
  { name: 'vessel', stage: 0, at: (obs) => { const w = obs.find((o) => o.t === 'wbc'); return w.s - 2.2; } },
];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/index.html`;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const problems = [];
  for (const [tier, viewport] of TIERS) {
    const p = await b.newPage({ viewport });
    const bad = [];
    p.on('pageerror', (e) => bad.push('page error: ' + e.message));
    p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && /THREE|WebGL|shader|GL_/i.test(t) && !/GPU stall due to ReadPixels/.test(t)) bad.push(`console ${m.type()}: ${t.slice(0, 400)}`); });
    await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    if (process.env.GFX_PRINT) await p.addInitScript(() => { window.__gfxPrint = true; });
    await p.goto(`${base}?quality=${tier}`, { waitUntil: 'commit' });
    await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 60000 });
    for (const sc of SCENES) {
      const at = await p.evaluate(({ stage, atSrc }) => {
        const T = window.__ts, st = T.state; st.chain = false; T.startStage(stage);
        const at = new Function('return ' + atSrc)()(T.obs());
        st.s = at; st.inv = 1e9; T.reseed();
        for (let k = 0; k < 30; k++) { st.s = at; T.step(1 / 60); }
        st.t = 0.07; st.s = at; T.step(1 / 60); // robots blink while invulnerable: end on a visible phase
        st.mode = 'paused';
        for (const id of ['intro', 'tut', 'coach']) document.getElementById(id).classList.remove('show');
        return at;
      }, { stage: sc.stage, atSrc: sc.at.toString() });
      await p.waitForTimeout(600);
      const info = await p.evaluate(async () => {
        // each read runs right after the game's own frame (the game is paused, so the scene holds still), before the
        // canvas is composited, so the drawing buffer is intact
        const T = window.__ts, gl = T.renderer.getContext();
        const read = () => new Promise((res) => requestAnimationFrame(() => {
          const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); res({ px, w, h });
        }));
        const L = (px, i) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        // share of pixels whose luminance moved by at least `by` 8-bit levels, and the mean move
        const diff = (a, b, by) => { let n = 0, moved = 0, tot = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.abs(L(a, i) - L(b, i)); tot += d; if (d >= by) moved++; n++; } return { frac: moved / n, mean: tot / n }; };
        const A = await read(), { px, w, h } = A;
        let sum = 0, lit = 0, n = 0;
        for (let i = 0; i < px.length; i += 4 * 7) { const l = L(px, i); sum += l; if (l > 12) lit++; n++; }
        // GFX_PRINT=1: also print a small JPEG of the 3D view (handy when the artifact can't be downloaded)
        let jpg = null;
        if (window.__gfxPrint) { const c = document.createElement('canvas'); c.width = Math.round(w / 2); c.height = Math.round(h / 2); c.getContext('2d').drawImage(gl.canvas, 0, 0, c.width, c.height); jpg = c.toDataURL('image/jpeg', 0.7); }
        const gfx = T.gfx(), out = { mean: sum / n, lit: lit / n, size: [w, h], gfx, jpg };
        const mirror = T.mirror();
        if (mirror && mirror.visible) { mirror.visible = false; const B = await read(); mirror.visible = true; out.refl = diff(px, B.px, 3); }
        const post = T.post();
        if (post && gfx.post && gfx.bloom) {
          post.bloom.enabled = false; const E = await read(); post.bloom.enabled = true;
          out.emBloom = diff(px, E.px, 1);
          const em = T.emitters(), was = em.map((o) => o.visible); em.forEach((o) => { o.visible = false; });
          const C = await read(); post.bloom.enabled = false; const D = await read(); post.bloom.enabled = true;
          em.forEach((o, i) => { o.visible = was[i]; });
          out.surfBloom = diff(C.px, D.px, 4);
        }
        return out;
      });
      const shot = path.join(OUT, `${tier}-${sc.name}.png`);
      await p.screenshot({ path: shot });
      const { jpg, ...rest } = info;
      console.log(JSON.stringify({ tier, scene: sc.name, s: +at.toFixed(2), ...rest }));
      if (jpg) console.log(`JPEG ${tier}-${sc.name} ${jpg}`);
      if (!info.gfx || info.gfx.tier !== tier) problems.push(`${tier}/${sc.name}: tier is ${info.gfx && info.gfx.tier}`);
      if (tier !== 'low' && !(info.gfx && info.gfx.post && info.gfx.bloom)) problems.push(`${tier}/${sc.name}: post chain is off`);
      if (tier !== 'low' && sc.name === 'valve') {
        if (!info.gfx.mirror || !(info.gfx.k > 0)) problems.push(`${tier}/valve: the valve mirror is not drawing (visible ${info.gfx.mirror}, k ${info.gfx.k})`);
        else if (!info.refl || info.refl.frac < 0.02) problems.push(`${tier}/valve: hiding the mirror changes ${info.refl ? (info.refl.frac * 100).toFixed(2) : 0}% of pixels; the reflection isn't reaching the frame`);
      }
      if (info.emBloom && !(info.emBloom.frac > 0)) problems.push(`${tier}/${sc.name}: bloom changes nothing even with the emitters showing`);
      if (info.surfBloom && info.surfBloom.frac > 0.005) problems.push(`${tier}/${sc.name}: bloom picks up lit surfaces, not just emitters (${(info.surfBloom.frac * 100).toFixed(2)}% of pixels change when it is switched off with every emitter hidden)`);
      if (info.mean < 3 || info.lit < 0.05) problems.push(`${tier}/${sc.name}: frame is nearly black (mean ${info.mean.toFixed(1)}, lit ${(info.lit * 100).toFixed(1)}%)`);
    }
    for (const m of bad) problems.push(`${tier}: ${m}`);
    await p.close();
  }
  await b.close();
  srv.close();
  if (problems.length) { console.error('GFX CHECK FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
  console.log('gfx check OK: every tier compiled and drew both scenes');
})().catch((e) => { console.error(e); process.exit(1); });

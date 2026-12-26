// Operating room check in a real browser: opens every procedure in the overlay on a phone-sized screen, lets its bot
// play it through the real drawing code, and fails on any page error or a procedure that ends with no stars.
// Saves a mid-procedure screenshot of each to ops-shots/ (CI keeps them) and prints draw time per frame.
// Run after `npx playwright install chromium`: node scripts/opscheck.cjs
const pw = require('playwright');
const BROWSER = process.env.OPS_BROWSER || 'chromium'; // webkit: the engine iPhones use
const ONLY = (process.env.OPS_ONLY || '').split(',').filter(Boolean);
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'ops-shots');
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
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve();
  const Q = process.env.OPS_QUALITY || 'medium'; // medium and high stage procedures in 3D, low draws them in 2D
  const url = `http://127.0.0.1:${srv.address().port}/index.html?quality=${Q}`;
  const b = await pw[BROWSER].launch(BROWSER === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const errors = [], problems = [];
  p.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERR ' + e.message); });
  // shader compile/link failures and GL errors only show up on the console
  p.on('console', (m) => { if (m.type() === 'error' && /WebGL|THREE|shader|GL_/i.test(m.text())) { errors.push(m.text().slice(0, 300)); console.log('GLERR ' + m.text().slice(0, 600)); } });
  await p.goto(url, { waitUntil: 'commit' });
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 60000 });
  const n = await p.evaluate(() => window.__or.PROCS.length);
  const rows = [];
  const ids = await p.evaluate(() => window.__or.PROCS.map((d) => d.id));
  for (let i = 0; i < n; i++) {
    if (ONLY.length && !ONLY.includes(ids[i])) continue;
    // first pass: how long the bot takes, so the screenshot lands mid-procedure
    const T = await p.evaluate((i) => { const S = window.__or.sim; S.start(i, 2); let r; do { r = S.step(1200); } while (!r.done && r.t < 140); return r.t; }, i);
    const info = await p.evaluate(([i, T]) => { const S = window.__or.sim; S.start(i, 2); let r = S.step(Math.max(1, Math.floor(T * 0.5 * 60) - 6)), ms = 0, k = 0; for (let j = 0; j < 4 && !r.done; j++) { r = S.step(1); ms += r.ms; k++; } k = Math.max(1, k); return { id: window.__or.PROCS[i].id, ms: ms / k }; }, [i, T]);
    const file = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${info.id}.jpg`);
    // 3D frames are composited by the page (WebGL plus the overlay canvas), so they are captured from the page itself
    let b64 = await p.evaluate(() => { const d = window.__or.sim.shot(0.6); return d && d.split(',')[1]; });
    if (!b64) { const png = await p.screenshot({ type: 'jpeg', quality: 60, timeout: 120000 }).catch(() => null); b64 = png ? png.toString('base64') : null; }
    if (b64) fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    if (b64 && process.env.OPS_PRINT) console.log(`SHOT ${info.id} ${b64}`);
    const res = await p.evaluate(() => window.__or.sim.finish());
    rows.push({ id: info.id, score: res.score, drawMs: +info.ms.toFixed(2) }); console.log(`${info.id} ${res.score} ${info.ms.toFixed(2)} ms`);
    if (!res || res.stars < 1) problems.push(`${info.id}: ended with ${res ? res.score : 'no result'}`);
  }
  console.table(rows);
  // the list screen too
  await p.evaluate(() => { window.__or.openList(); });
  await p.screenshot({ path: path.join(OUT, '00-list.jpg'), type: 'jpeg', quality: 70, scale: 'css', timeout: 60000 }).catch((e) => console.log('list screenshot skipped: ' + e.message.split('\n')[0]));
  const was3d = await p.evaluate(() => !!window.__or.o3d()).catch(() => '?');
  await b.close(); srv.close();
  if (errors.length) problems.push(`${errors.length} page error(s)`);
  if (problems.length) { console.error('OPS CHECK FAILED: ' + problems.join('; ')); process.exit(1); }
  console.log(`ops check OK (${BROWSER}, ${Q}, 3D ${was3d}): ${ONLY.length || n} procedures drawn and finished with no page errors`);
})().catch((e) => { console.error(e); process.exit(1); });

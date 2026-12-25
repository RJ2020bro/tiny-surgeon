// Bot playtest: a bot plays all five stages in a real browser. Run: npm run playtest (needs Playwright's Chromium).
// It serves the repo itself, and exits non-zero if the page throws or a stage never ends.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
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
  const srv = await serve();
  const url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const errors = [], problems = [];
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 390, height: 664 } });
  p.on('pageerror', e => { errors.push(e.message); console.log('PAGEERR ' + e.message); });
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await p.goto(url, { waitUntil: 'commit' });
  await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 40000 });
  for (let i = 0; i < 5; i++) {
    const r = await p.evaluate((i) => {
      const T = window.__ts, st = T.state; st.chain = false; T.startStage(i);
      const S = T.STAGES[i]; const log = []; let lastLost = 0;
      for (let k = 0; k < 60 * 200 && st.mode === 'play' && !st.done; k++) {
        const obs = T.obs(); const tail = 0.5; let best = null, bd = 1e9;
        for (const o of obs) { const a = o.s - st.s; const len = o.len || 0;
          if (a > 2.6 || a + len < -(o.t === 'valve' || o.t === 'sten' ? tail : 0.6)) continue;
          if (o.t === 'pickup' && o.done) continue; const dd = Math.max(0, a); if (dd < bd) { bd = dd; best = o; } }
        let f = 'swim', tx = 0, ty = 0;
        const g = S.goal;
        if (best) {
          const o = best;
          if (o.t === 'valve') { f = 'stream'; tx = -Math.sin(o.a) * o.o; ty = Math.cos(o.a) * o.o; }
          else if (o.t === 'sten') f = 'stream';
          else if (o.t === 'collapse') { f = o.s - st.s < 1.2 ? 'scaffold' : 'swim'; }
          else if (o.t === 'debris') { f = 'scaffold'; tx = o.x; ty = o.y; }
          else if (o.t === 'plaque') { tx = -Math.cos(o.a) * S.R * 0.35; ty = -Math.sin(o.a) * S.R * 0.35; }
          else if (o.t === 'wbc') { const l = Math.hypot(o.x, o.y) || 1; tx = -o.x / l * S.R * 0.45; ty = -o.y / l * S.R * 0.45; }
          else if (o.t === 'pickup') { tx = o.x; ty = o.y; }
        }
        if (g.kind === 'ring' && g.s - st.s < 5 && (!best || best.t === 'pickup' || best.s > g.s)) { f = g.r < 0.3 ? 'stream' : 'swim'; tx = g.x; ty = g.y; }
        if (g.kind === 'ring' && g.s - st.s < 2.2) { f = g.r < 0.42 ? 'stream' : 'swim'; tx = g.x; ty = g.y; }
        if (st.form !== f) T.setForm(f);
        st.tx = tx; st.ty = ty;
        T.step(1 / 60);
        if (st.lost > lastLost) { log.push(`lost@${st.s.toFixed(1)} near ${best ? best.t : '-'} form ${st.form}`); lastLost = st.lost; }
      }
      return { stage: S.name, delivered: st.delivered, start: st.start, picked: st.picked, lost: st.lost, braced: st.braced, time: st.time.toFixed(1), mode: st.mode, title: document.getElementById('card-title').textContent, log };
    }, i);
    console.log(JSON.stringify(r));
    if (r.mode === 'play') problems.push(`${r.stage}: still playing after 200 s`);
    await p.evaluate(() => document.getElementById('card').classList.remove('show'));
  }
  await b.close();
  srv.close();
  if (errors.length) problems.push(`${errors.length} page error(s)`);
  if (problems.length) { console.error('PLAYTEST FAILED: ' + problems.join('; ')); process.exit(1); }
  console.log('playtest OK: all five stages ended with no page errors');
})().catch((e) => { console.error(e); process.exit(1); });

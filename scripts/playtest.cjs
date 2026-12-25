// Bot playtest. Run: node scripts/playtest.cjs (needs a local server on :8123 and Playwright)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 390, height: 664 } });
  p.on('pageerror', e => console.log('PAGEERR ' + e.message));
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await p.goto('http://localhost:8123/index.html', { waitUntil: 'commit' });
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
    await p.evaluate(() => document.getElementById('card').classList.remove('show'));
  }
  await b.close();
})();

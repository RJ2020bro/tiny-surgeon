const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => console.log('PAGEERR ' + e.message));
  await p.goto(''+(process.env.URL||'http://localhost:8123')+'/index.html?gfx=low');
  await p.waitForTimeout(2500);
  for (const lv of [0,1,2,3]) {
    const r = await p.evaluate(([lv, nofold]) => {
      const T = window.__ts; T.startLevel(lv); const s = T.state; const L = T.LEVELS[lv];
      s.mode = 'play'; let t = 0; let log = [];
      // stop the rAF loop from advancing by pausing it; we step manually
      const dt = 1/60;
      let foldT = 0;
      while (t < 200 && s.mode === 'play') {
        // pick the angle with the most room (avoid plaque) and hug that wall
        let best = 0, bestR = -1;
        for (let a = 0; a < 6.28; a += 0.2) { const ahead = s.s + 1.2; const rr = 1; // probe
          const R = (function(){ let h=0; for (const q of L.plaques){ const ds=(ahead-q.s)/q.w; const c=Math.cos(a-q.a); if (c>0) h+=q.h*Math.exp(-ds*ds)*c*c*c;} return 1-h; })();
          if (R > bestR) { bestR = R; best = a; } }
        const Rl = L.valves.length ? 0.86 : 3; if (L.valves.length) best = 0; // let collision clamp it
        s.x = Math.cos(best) * Rl; s.y = Math.sin(best) * Rl * (L.valves.length ? 0 : 1);
        if (L.clot && s.phase === 'drill') { // chase nearest fragment
          // chase nearest fragment laterally at max lateral speed
          const fr = T.frags(); let tx=0, ty=0, bd=9; for (const f of fr){ const d=Math.hypot(f.x-s.x,f.y-s.y); if (d<bd){bd=d;tx=f.x;ty=f.y;} }
          const dx=tx-s.x, dy=ty-s.y, dl=Math.hypot(dx,dy), mv=Math.min(dl, 2.4*dt);
          if (dl>1e-4){ s.x += dx/dl*mv; s.y += dy/dl*mv; }
        }
        // fold timing: in narrowing, charge during systole, release at diastole
        if (L.fold && !nofold) { const ph = (s.t / L.beat) % 1; T.input.fold = (ph > 0.02 && ph < 0.4) || (s.phase==='drill' && ph < 0.6); }
        T.step(dt); t += dt;
        if (Math.floor(t*2) !== Math.floor((t-dt)*2) && log.length < 400) log.push(s.s.toFixed(1));
      }
      T.input.fold = false;
      return { lv, t: t.toFixed(1), s: s.s.toFixed(1), mode: s.mode, hp: s.hp, caught: s.caught, missed: s.missed, log: log.filter((_,i)=>i%6==0).join(' ') };
    }, [lv, process.argv[2]==='nofold']);
    console.log(JSON.stringify(r));
  }
  await b.close();
})();

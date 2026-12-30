// Operating room UI: the procedure list, the full-screen overlay a procedure runs in, pause and results.
// Everything is built here, so index.html only gets an entry button. With a 3D host (every tier but low), procedures are
// staged in 3D by three/or3d.js through the game's own renderer; otherwise (and in headless tests) they draw in 2D.
import { PROCS, SPECIALTIES } from './procedures.js';
import { createRun, update, starsFor, makeDriver } from './engine.js';
import * as D from './draw.js';
import { W, H } from './kit.js';

const CSS = `
#ops .panel { width: min(560px, 100%); max-height: 100%; display: flex; flex-direction: column; padding-bottom: 0; }
#ops .panel > :not(.olist) { flex-shrink: 0; }
#ops .chips { display: flex; gap: 6px; overflow-x: auto; padding: 4px 0 10px; margin: 0 -2px; scrollbar-width: none; }
#ops .chips::-webkit-scrollbar { display: none; }
#ops .chip { flex: 0 0 auto; font: 600 13px/1 var(--sans); padding: 9px 12px; min-height: 36px; border-radius: 18px; color: var(--txt); box-shadow: inset 0 0 0 1px var(--line); }
#ops .chip.on { background: var(--amber); color: var(--ink); box-shadow: none; }
#ops .olist { overflow: auto; flex: 1; min-height: 0; display: grid; gap: 6px; padding-bottom: 12px; }
#ops .ohead { font: 700 12px/1 var(--mono); letter-spacing: .06em; text-transform: uppercase; color: var(--amber); margin: 10px 0 2px; }
.orow { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; text-align: left; padding: 10px 12px; min-height: 56px; border-radius: 3px; background: rgba(255,255,255,.06); color: var(--txt); }
.orow b { display: block; font: 800 19px/1.05 var(--disp); letter-spacing: .03em; text-transform: uppercase; }
.orow i { display: block; font: 12px/1.3 var(--sans); font-style: normal; color: var(--dim); margin-top: 3px; }
.orow .os { text-align: right; font: 600 12px/1.3 var(--mono); color: var(--amber); white-space: nowrap; } .orow .os em { font-style: normal; color: rgba(255,255,255,.2); }
.orow .os small { display: block; color: var(--dim); font-size: 10px; letter-spacing: .08em; }
#ops .btns { position: sticky; bottom: 0; margin: 0 -22px; padding: 12px 22px 18px; background: linear-gradient(rgba(14,15,17,0), var(--glass) 30%); }
#or { position: fixed; inset: 0; display: none; background: #050505; touch-action: none; z-index: 20; }
#or.show { display: block; }
#or canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; pointer-events: none; }
#or.o3d { background: transparent; } #or.o3d canvas { will-change: transform; }
#or .oin { position: absolute; inset: 0; touch-action: none; }
#or .otop { position: absolute; left: 0; right: 0; top: 0; padding: calc(10px + var(--st)) calc(12px + var(--sr)) 10px calc(12px + var(--sl)); display: grid; grid-template-columns: 44px 1fr; gap: 10px; align-items: center; background: linear-gradient(rgba(5,5,5,.86), rgba(5,5,5,0)); pointer-events: none; }
#or .otop > * { pointer-events: auto; }
#or .opause { width: 44px; height: 44px; border-radius: 50%; background: rgba(14,15,17,.8); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.3); color: var(--txt); font: 700 15px/1 var(--mono); }
#or .oname { font: 800 18px/1 var(--disp); letter-spacing: .04em; text-transform: uppercase; }
#or .ostep { font: 11px/1.3 var(--mono); color: var(--amber); margin-top: 3px; }
#or .ometer { grid-column: 1 / 3; height: 14px; position: relative; background: rgba(255,255,255,.1); border-radius: 2px; display: none; overflow: hidden; }
#or .ometer.show { display: block; }
#or .ometer .band { position: absolute; top: 0; bottom: 0; background: rgba(122,255,216,.3); border-left: 2px solid #7affd8; border-right: 2px solid #7affd8; }
#or .ometer .fill { position: absolute; left: 0; top: 3px; bottom: 3px; background: var(--amber); }
#or .ometer span { position: absolute; right: 6px; top: 0; font: 10px/14px var(--mono); color: #fff; text-shadow: 0 1px 2px #000; }
#or .ohint { position: absolute; left: 50%; transform: translateX(-50%); width: max-content; max-width: min(92vw, 440px); bottom: calc(90px + var(--sb)); text-align: center; font: 600 15px/1.35 var(--sans); padding: 9px 13px; border-radius: 3px; background: rgba(8,8,9,.78); pointer-events: none; }
#or .ohint:empty { display: none; }
#or .oacts { position: absolute; left: 0; right: 0; bottom: 0; padding: 10px calc(12px + var(--sr)) calc(14px + var(--sb)) calc(12px + var(--sl)); display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
body.lefty #or .oacts { justify-content: flex-start; }
#or .oact { min-width: 76px; min-height: 58px; padding: 0 16px; border-radius: 29px; background: rgba(14,15,17,.86); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.35); color: var(--txt); font: 800 18px/1 var(--disp); letter-spacing: .05em; text-transform: uppercase; touch-action: none; }
#or .oact.down { background: var(--amber); color: var(--ink); }
#or .opop { position: absolute; left: 50%; top: 22%; transform: translateX(-50%); font: 900 28px/1 var(--disp); letter-spacing: .02em; text-transform: uppercase; color: #fff3d0; text-shadow: 0 2px 12px #000; opacity: 0; transition: opacity .2s; pointer-events: none; white-space: nowrap; }
#or .opop.show { opacity: 1; } #or .opop.bad { color: #ff8a7a; } #or .opop.small { font-size: 20px; }
#or .oflash { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(circle at 50% 50%, rgba(255,236,200,.22), rgba(255,236,200,0) 60%); opacity: 0; }
#or .oflash.on { animation: orflash .45s ease-out; } @keyframes orflash { 0% { opacity: 1; } 100% { opacity: 0; } }
#or .ostep { transition: color .3s; } #or .ostep.new { color: #fff; }
#or .osheet { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 16px; background: rgba(5,5,5,.55); }
#or .osheet.show { display: flex; }
.odaily { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; text-align: left; padding: 12px 14px; margin: 2px 0 10px; border-radius: 4px; background: linear-gradient(135deg, rgba(255,190,90,.22), rgba(255,190,90,.06)); box-shadow: inset 0 0 0 1.5px var(--amber); color: var(--txt); }
.odaily .k { font: 700 11px/1 var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--amber); }
.odaily b { display: block; font: 800 22px/1.05 var(--disp); letter-spacing: .03em; text-transform: uppercase; margin-top: 4px; }
.odaily i { display: block; font: 12px/1.3 var(--sans); font-style: normal; color: var(--dim); margin-top: 3px; }
.odaily .ds { text-align: right; font: 700 13px/1.35 var(--mono); color: var(--amber); white-space: nowrap; }
#or-share { display: none; } #or-res.daily #or-share { display: inline-flex; }
`;

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const starRow = (n) => Array.from({ length: 3 }, (_, i) => `<span class="star ${i < n ? 'on' : ''}"></span>`).join('');
const VIEW_BG = { xray: '#9a9891', ct: '#1f2022', open: '#1f5f63', scope: '#050505', micro: '#0e130f', ultra: '#050505', mri: '#050505' };
const SFX = { step: (A) => A.catch(), win: (A) => A.win(), miss: (A) => A.miss(), tick: (A) => A.snap(0.3), bump: (A) => A.bump() };

export function initOps({ Save, Audio, onEnter, onExit, three = null }) {
  const style = el('style'); style.textContent = CSS; document.head.appendChild(style);
  // list screen
  const list = el('section', 'ui'); list.id = 'ops';
  list.innerHTML = `<div class="panel"><div class="kicker" id="ops-k"></div><h2 class="rule">Operating room</h2>
    <p class="small" style="margin:6px 0 8px">${PROCS.length} procedures, each its own job with its own tools. Simplified, bloodless game versions.</p>
    <button class="odaily" id="ops-daily"></button>
    <div class="chips" id="ops-chips"></div><div class="olist" id="ops-list"></div>
    <div class="btns"><button class="btn" id="ops-back">Back</button></div></div>`;
  document.body.appendChild(list);
  // overlay
  const ov = el('div'); ov.id = 'or';
  ov.innerHTML = `<canvas></canvas><div class="oin"></div>
    <div class="otop"><button class="opause" aria-label="Pause">II</button><div><div class="oname"></div><div class="ostep"></div></div>
      <div class="ometer"><div class="band"></div><div class="fill"></div><span></span></div></div>
    <div class="oflash"></div><div class="opop"></div><div class="ohint"></div><div class="oacts"></div>
    <div class="osheet" id="or-pause"><div class="panel"><h2 class="rule">Paused</h2><p class="small" id="or-goal"></p>
      <div class="btns"><button class="btn" id="or-resume">Resume</button><button class="btn alt" id="or-restart">Restart</button><button class="btn alt" id="or-quit">Procedures</button></div></div></div>
    <div class="osheet" id="or-res"><div class="panel"><div class="kicker" id="or-rk"></div><h2 class="rule" id="or-rt"></h2>
      <div class="row"><div class="big" id="or-rs"></div><div class="of">of 100</div></div><span class="stars" id="or-rst"></span>
      <div class="small" id="or-rn"></div><div class="small" id="or-rb"></div>
      <div class="btns"><button class="btn" id="or-share">Share result</button><button class="btn" id="or-next">Next procedure</button><button class="btn alt" id="or-retry">Retry</button><button class="btn alt" id="or-list">Procedures</button></div></div></div>`;
  document.body.appendChild(ov);
  const cv = ov.querySelector('canvas'), g = cv.getContext('2d'), inp = ov.querySelector('.oin');
  // 3D staging is built on the first procedure, not at boot; any failure (or a lost GL context) falls back to 2D
  let o3d = null, use3d = !!three;
  function ensure3d() {
    if (!use3d || o3d) return o3d;
    try { o3d = three.create(); o3d.attachOverlay(cv); ov.classList.add('o3d'); } catch (e) { console.warn('3D operating room unavailable', e); use3d = false; o3d = null; }
    return o3d;
  }
  function drop3d() { use3d = false; o3d = null; ov.classList.remove('o3d'); cv.removeAttribute('style'); if (run) resize(); }
  const q = (s) => ov.querySelector(s);

  // ---------- surgery of the day: everyone gets the same procedure, and the first try is the one that counts ----------
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayPick = (key) => { let h = 2166136261; for (const c of 'or:' + key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h % PROCS.length; };
  const daily = () => Save.data.opsDaily || {};
  const streak = () => { const D = daily(); let n = 0; const d = new Date(); if (!D[dayKey(d)]) d.setDate(d.getDate() - 1); while (D[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); } return n; };
  let dailyRun = false;
  function renderDaily() {
    const k = dayKey(), p = PROCS[dayPick(k)], done = daily()[k], st = streak(), btn = $('ops-daily');
    btn.innerHTML = `<span><span class="k">Surgery of the day</span><b></b><i></i></span><span class="ds"></span>`;
    btn.querySelector('b').textContent = p.name;
    btn.querySelector('i').textContent = done ? 'Done for today. Retries are just for practice.' : 'Same surgery for everyone today. Your first try counts.';
    btn.querySelector('.ds').innerHTML = (done ? `${done.score}/100<br>` : 'Play<br>') + (st ? `${st} day streak` : '');
  }
  function shareText() {
    const k = dayKey(), d = daily()[k], p = PROCS[dayPick(k)];
    return `Tiny Surgeon · Surgery of the day ${k}\n${p.name}: ${d.score}/100 ${'★'.repeat(d.stars)}${'☆'.repeat(3 - d.stars)}\nStreak: ${streak()} day${streak() === 1 ? '' : 's'}`;
  }

  let spec = 'all', run = null, idx = 0, attempt = 1, raf = 0, last = 0, acc = 0, paused = false, resT = 0, popT = 0, actKey = '';
  const raw = { down: false, x: 0, y: 0, act: null, held: {} };
  let scale = 1, ox = 0, oy = 0, dpr = 1;

  // ---------- list ----------
  function renderList() {
    renderDaily();
    const tot = PROCS.reduce((a, p) => a + ((Save.ops(p.id) || {}).stars || 0), 0);
    $('ops-k').textContent = `${tot} of ${PROCS.length * 3} stars`;
    const chips = $('ops-chips'); chips.innerHTML = '';
    for (const c of [{ id: 'all', name: 'All' }, ...SPECIALTIES]) {
      const b = el('button', 'chip' + (spec === c.id ? ' on' : ''), c.name); b.addEventListener('click', () => { spec = c.id; renderList(); }); chips.appendChild(b);
    }
    const box = $('ops-list'); box.innerHTML = '';
    for (const sp of SPECIALTIES) {
      if (spec !== 'all' && spec !== sp.id) continue;
      const items = PROCS.filter((p) => p.spec === sp.id).sort((a, b) => a.diff - b.diff);
      if (!items.length) continue;
      box.appendChild(el('div', 'ohead', sp.name));
      for (const p of items) {
        const b = Save.ops(p.id), row = el('button', 'orow');
        row.innerHTML = `<span><b></b><i></i></span><span class="os">${b ? '★'.repeat(b.stars) + `<em>${'★'.repeat(3 - b.stars)}</em>` : 'Play'}<small>${'●'.repeat(p.diff)}${'○'.repeat(3 - p.diff)}</small></span>`;
        row.querySelector('b').textContent = p.name; row.querySelector('i').textContent = p.goal;
        row.addEventListener('click', () => { Audio.start(); dailyRun = false; start(PROCS.indexOf(p)); });
        box.appendChild(row);
      }
    }
  }
  function openList() { onEnter(); renderList(); list.classList.add('show'); ov.classList.remove('show'); stopLoop(); }
  $('ops-back').addEventListener('click', () => { list.classList.remove('show'); onExit(); });
  $('ops-daily').addEventListener('click', () => { Audio.start(); dailyRun = true; start(dayPick(dayKey())); });

  // ---------- run ----------
  function start(i) {
    idx = i; const def = PROCS[i]; lastStep = -1;
    run = createRun(def, { seed: attempt++ }); paused = false; resT = 0; actKey = null; // null, not '': a procedure with no buttons must still clear the last one's
    list.classList.remove('show'); ov.classList.add('show');
    for (const s of ['#or-pause', '#or-res']) q(s).classList.remove('show');
    q('.oname').textContent = def.name; $('or-goal').textContent = def.goal;
    Object.assign(raw, { down: false, act: null, held: {} }); pid = null; seen = true; upLate = false; hudCache = {};
    Audio.music(SPECIALTIES.findIndex((s) => s.id === def.spec));
    if (ensure3d()) o3d.enter(def);
    resize(); last = performance.now(); acc = 0; if (!raf) raf = requestAnimationFrame(frame);
  }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1); const w = innerWidth, h = innerHeight;
    if (o3d) { o3d.resize(); scale = 1; return; }
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    scale = Math.min(w / W, h / H); ox = (w - W * scale) / 2; oy = (h - H * scale) / 2;
  }
  addEventListener('resize', () => { if (run) resize(); });
  let drawnStill = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now; if (dt > 0.1) dt = 0.1;
    if (run && !paused && !run.done) { acc += dt; let n = 0; while (acc >= 1 / 60 && n < 6) { update(run, 1 / 60, raw); raw.act = null; seen = true; if (upLate) { upLate = false; raw.down = false; } acc -= 1 / 60; n++; } if (n === 6) acc = 0; }
    const still = paused || q('#or-res').classList.contains('show');
    if (run) { flushFx(); hud(); if (!still || !drawnStill) draw(dt); drawnStill = still; if (run.done && !paused) { resT += dt; if (resT > 0.7 && !q('#or-res').classList.contains('show')) results(); } }
  }
  function draw(dt = 1 / 60) {
    const def = run.def;
    if (o3d) { if (three.bloom) o3d.setBloom(three.bloom()); o3d.frame(run, dt); return; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = VIEW_BG[def.view] || '#050505'; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    D.begin(g, run, def.view); def.draw(run, g, D); D.end(g, run, def.view);
    if (run.I && run.I.down && run.offset) D.lead(g, run.I);
  }
  function flushFx() {
    for (const s of run.sfx) (SFX[s] || (() => {}))(Audio); run.sfx.length = 0;
    if (run.pops.length) { const p = run.pops.pop(); run.pops.length = 0; const e = q('.opop'); e.textContent = p.text; e.className = 'opop show ' + p.kind; clearTimeout(popT); popT = setTimeout(() => { e.className = 'opop'; }, 900); }
  }
  let lastStep = -1, hudCache = {};
  // Safari restyles on every DOM write, so HUD values are only written when they change
  const hudKeys = new WeakMap();
  function set(node, prop, val) {
    let c = hudKeys.get(node); if (!c) { c = {}; hudKeys.set(node, c); }
    if (c[prop] === val) return; c[prop] = val;
    if (prop === 'text') node.textContent = val; else node.style[prop] = val;
  }
  function hud() {
    if (run.step !== lastStep) { lastStep = run.step; const f = q('.oflash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); const st = q('.ostep'); st.classList.add('new'); setTimeout(() => st.classList.remove('new'), 500); }
    set(q('.ostep'), 'text', `${run.step + 1}/${run.def.steps.length} · ${run.def.steps[Math.min(run.step, run.def.steps.length - 1)]}`);
    set(q('.ohint'), 'text', run.done ? '' : run.hint);
    const m = run.meter, me = q('.ometer');
    if (hudCache.meterOn !== !!m) { hudCache.meterOn = !!m; me.classList.toggle('show', !!m); }
    if (m) { const band = me.querySelector('.band'); set(band, 'left', `${(m.lo * 100).toFixed(1)}%`); set(band, 'width', `${(Math.max(0, m.hi - m.lo) * 100).toFixed(1)}%`); set(band, 'display', m.hi > m.lo ? '' : 'none');
      set(me.querySelector('.fill'), 'width', `${(Math.min(1, Math.max(0, m.v)) * 100).toFixed(1)}%`); set(me.querySelector('span'), 'text', m.label); }
    const key = run.done ? '' : run.actions.map((a) => a.id + a.label).join('|');
    if (key !== actKey) {
      actKey = key; const box = q('.oacts'); box.innerHTML = ''; raw.held = {};
      for (const a of run.done ? [] : run.actions) {
        const b = el('button', 'oact', ''); b.textContent = a.label;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); raw.act = a.id; raw.held[a.id] = true; b.classList.add('down'); try { b.setPointerCapture(e.pointerId); } catch (_) { /* ok */ } });
        const up = () => { raw.held[a.id] = false; b.classList.remove('down'); };
        b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
        box.appendChild(b);
      }
    }
  }
  function results() {
    const r = run.result, def = run.def, prev = Save.ops(def.id);
    Save.recordOps(def.id, r.score, r.stars);
    const isDaily = dailyRun && idx === dayPick(dayKey()), dk = dayKey(), D = { ...daily() };
    if (isDaily && !D[dk]) { D[dk] = { score: r.score, stars: r.stars }; Save.setTop('opsDaily', D); }
    q('#or-res').classList.toggle('daily', isDaily);
    q('#or-rk').textContent = isDaily ? `Surgery of the day · ${streak()} day streak` : SPECIALTIES.find((s) => s.id === def.spec).name;
    q('#or-rt').textContent = r.fail ? 'Complication' : r.stars ? 'Procedure complete' : 'Not quite';
    q('#or-rs').textContent = r.score; q('#or-rst').innerHTML = starRow(r.stars); q('#or-rn').textContent = r.note;
    q('#or-rb').textContent = prev && prev.best > r.score ? `Best ${prev.best}` : prev && prev.best === r.score ? '' : 'New best';
    q('#or-next').style.display = idx < PROCS.length - 1 ? '' : 'none';
    q('#or-res').classList.add('show');
  }
  q('#or-next').addEventListener('click', () => { dailyRun = false; start(Math.min(PROCS.length - 1, idx + 1)); });
  q('#or-share').addEventListener('click', async () => {
    const text = shareText(), b = q('#or-share');
    try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch (_) { b.textContent = 'Copy failed'; }
    setTimeout(() => { b.textContent = 'Share result'; }, 1800);
  });
  q('#or-retry').addEventListener('click', () => start(idx));
  q('#or-list').addEventListener('click', () => { run = null; openList(); });
  const pause = (p) => { if (!run || run.done) return; paused = p; q('#or-pause').classList.toggle('show', p); for (const k of Object.keys(raw.held)) raw.held[k] = false; raw.down = false; pid = null; upLate = false; if (!p) last = performance.now(); };
  q('.opause').addEventListener('click', () => pause(true));
  q('#or-resume').addEventListener('click', () => pause(false));
  q('#or-restart').addEventListener('click', () => start(idx));
  q('#or-quit').addEventListener('click', () => { run = null; openList(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && ov.classList.contains('show')) pause(!paused); });

  // ---------- input: finger position in design space ----------
  const toDesign = (e) => { if (o3d) { const [x, y] = o3d.toDesign(e.clientX, e.clientY); raw.x = x; raw.y = y; return; } raw.x = (e.clientX - ox) / scale; raw.y = (e.clientY - oy) / scale; };
  let pid = null, seen = true, upLate = false; // seen: the engine has had a frame with this press; upLate: release waits one update
  inp.addEventListener('pointerdown', (e) => { if (pid !== null || paused) return; pid = e.pointerId; toDesign(e); raw.down = true; seen = false; upLate = false; try { inp.setPointerCapture(pid); } catch (_) { /* ok */ } });
  inp.addEventListener('pointermove', (e) => { if (e.pointerId === pid) toDesign(e); });
  const release = () => { pid = null; if (seen) raw.down = false; else upLate = true; };
  inp.addEventListener('pointerup', (e) => { if (e.pointerId === pid) { toDesign(e); release(); } });
  inp.addEventListener('lostpointercapture', (e) => { if (e.pointerId === pid) release(); });
  // an edge swipe or system gesture cancels the touch: treat it as a pause, not a release
  inp.addEventListener('pointercancel', (e) => { if (e.pointerId === pid) { pid = null; raw.down = false; pause(true); } });

  // test hooks: drive a procedure with its bot through the real overlay and drawing code
  const sim = {
    start(i, seed = 1) { onEnter(); start(i); run = createRun(PROCS[i], { seed }); sim.drive = makeDriver(run, { seed }); stopLoop(); return PROCS[i].time; },
    step(n = 1) {
      for (let k = 0; k < n && !run.done; k++) update(run, 1 / 60, sim.drive());
      run.sfx.length = 0; hud(); const t0 = performance.now(); draw(); const ms = performance.now() - t0;
      return { t: run.t, done: run.done, result: run.result, ms };
    },
    shot(q = 0.7) { return o3d ? null : cv.toDataURL('image/jpeg', q); },
    is3d: () => !!o3d,
    finish() { while (!run.done && run.t < run.def.time + 2) sim.step(1200); if (!run.done) run.finish(run.partial, 'Out of time'); hud(); draw(); return run.result; },
  };
  window.__or = { PROCS, start, run: () => run, raw, openList, sim, o3d: () => o3d };
  return { lost: drop3d, busy: () => !!run && ov.classList.contains('show') && !paused && !run.done, openList, renderList, count: PROCS.length, stars: () => PROCS.reduce((a, p) => a + ((Save.ops(p.id) || {}).stars || 0), 0), isOpen: () => ov.classList.contains('show') || list.classList.contains('show') };
}
export { starsFor };

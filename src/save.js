// Progress and settings kept in this browser only. Storage can be missing (private mode), so every access is guarded.
const KEY = 'tiny-surgeon-v1';
const blank = () => ({ stages: {}, bestRun: 0, quiz: {}, ghosts: {}, daily: {}, finish: 'copper', tut: false, settings: { sound: true, motion: true, gfx: 'auto', ghost: true } });
let data = blank();
try { const raw = localStorage.getItem(KEY); if (raw) data = Object.assign(blank(), JSON.parse(raw)); data.settings = Object.assign(blank().settings, data.settings); } catch (e) { /* no storage */ }
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* no storage */ } };
export const Save = {
  get data() { return data; },
  get settings() { return data.settings; },
  best: (i) => data.stages[i] || null,
  record(i, t, stars) { const b = data.stages[i]; if (!b || t < b.t) data.stages[i] = { t, stars: Math.max(stars, b ? b.stars : 0) }; else if (stars > b.stars) b.stars = stars; write(); },
  quiz(i) { data.quiz[i] = true; write(); },
  run(t) { if (!data.bestRun || t < data.bestRun) data.bestRun = t; write(); },
  set(k, v) { data.settings[k] = v; write(); },
  ghost(i, g) { if (g === undefined) return data.ghosts[i] || null; data.ghosts[i] = g; write(); },
  daily(key, t) { if (t === undefined) return data.daily[key] || null; const b = data.daily[key]; if (!b || t < b) { data.daily[key] = t; write(); return true; } return false; },
  stars() { return Object.values(data.stages).reduce((a, b) => a + (b ? b.stars : 0), 0); },
  setTop(k, v) { data[k] = v; write(); },
  reset() { const s = data.settings; data = blank(); data.settings = s; write(); },
};

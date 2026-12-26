// Progress and settings kept in this browser only. Storage can be missing (private mode), so every access is guarded.
const KEY = 'tiny-surgeon-v3';
const SETTINGS = { sound: true, music: true, motion: true, coach: true, fps: false, difficulty: 'normal', sens: 'normal', hand: 'right', gfx: 'auto' };
const blank = () => ({ stages: {}, daily: {}, ops: {}, finish: 'copper', tut: false, settings: { ...SETTINGS } });
let data = blank();
try { const raw = localStorage.getItem(KEY); if (raw) data = Object.assign(blank(), JSON.parse(raw)); data.settings = Object.assign({ ...SETTINGS }, data.settings); } catch (e) { /* no storage */ }
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* no storage */ } };
export const Save = {
  get data() { return data; },
  get settings() { return data.settings; },
  best: (i) => data.stages[i] || null,
  // best = most robots delivered
  record(i, n, stars) { const b = data.stages[i]; if (!b || n > b.n) data.stages[i] = { n, stars: Math.max(stars, b ? b.stars : 0) }; else if (stars > b.stars) b.stars = stars; write(); },
  daily(key, n) { if (n === undefined) return data.daily[key] ?? null; const b = data.daily[key]; if (b === undefined || n > b) { data.daily[key] = n; write(); return true; } return false; },
  stars() { return Object.values(data.stages).reduce((a, b) => a + (b ? b.stars : 0), 0); },
  // Operating room: best score (0..100) and stars per procedure id
  ops: (id) => (data.ops || {})[id] || null,
  recordOps(id, score, stars) { if (!data.ops) data.ops = {}; const b = data.ops[id]; if (!b || score > b.best) data.ops[id] = { best: score, stars: Math.max(stars, b ? b.stars : 0) }; else if (stars > b.stars) b.stars = stars; write(); },
  set(k, v) { data.settings[k] = v; write(); },
  setTop(k, v) { data[k] = v; write(); },
  reset() { const s = data.settings; data = blank(); data.settings = s; write(); },
};

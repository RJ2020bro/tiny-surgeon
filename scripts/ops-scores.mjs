// Dev check: run every Operating room procedure with the bot (human-like delay and noise), idle, and random mashing.
// node scripts/ops-scores.mjs [id-filter]
import { PROCS } from '../src/or/procedures.js';
import { runHeadless } from '../src/or/engine.js';
const f = process.argv[2];
const rows = [];
for (const d of PROCS) {
  if (f && !d.id.includes(f)) continue;
  const bot = [1, 2, 3, 4].map((seed) => runHeadless(d, { seed }));
  const idle = runHeadless(d, { seed: 1, policy: 'idle' });
  const mash = [1, 2, 3].map((seed) => runHeadless(d, { seed, policy: 'mash' }));
  rows.push({ id: d.id, bot: bot.map((r) => r.result.score).join(','), botT: bot.map((r) => r.t.toFixed(0)).join(','), note: bot[0].result.note.slice(0, 40), idle: idle.result.score, mash: mash.map((r) => r.result.score).join(',') });
}
console.table(rows);

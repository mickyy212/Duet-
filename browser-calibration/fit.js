// Fit per-reply-type browser (claude.ai) costs from results.csv precise-mode rows.
// Usage: node browser-calibration/fit.js   -> prints the table and writes browser-costs.json
// Paste the printed BROWSER_COSTS into meter/predict.js after a refit.
const fs = require('fs'), path = require('path');
const rows = fs.readFileSync(path.join(__dirname, 'results.csv'), 'utf8').trim().split('\n').slice(1)
  .map(l => l.split(',')).map(c => ({ piece: c[0], units: +c[3], pct: +c[14], model: c[16], notes: c.slice(17).join(',') }))
  .filter(r => /precise/.test(r.notes));

// piece -> reply type (fresh chat, Opus 5.5 Medium unless noted)
const TYPE = { M01: 'motion', P01: 'short', P03: 'short', A01: 'animation', S02: 'long', S03: 'code', S04: 'web', S05: 'read', S08: 'artifact' };
const LABEL = {
  short: 'Short answer (1-3 sentences)', followup: 'Short follow-up in the same short chat', animation: 'How/why answer with a ready-made animation',
  long: '~600-word answer', code: '~120-line code reply', web: 'Answer with 3 web searches', read: 'Read 1 repo file + summary',
  artifact: 'Small HTML artifact', motion: '15-s animation (Motion type) incl. repo lookup', driver: 'One step of a driver session (~45-75k context)', recall: 'Show my existing X, memory + past-chat search off (asks or reuses, no build)',
};
const groups = {};
for (const r of rows) {
  if (r.units !== 1 && r.piece !== 'DRV') continue;                 // lumped multi-unit rows left out
  let type = TYPE[r.piece];
  if (r.piece === 'P02') type = /new chat/.test(r.notes) ? 'short' : 'followup';
  if (r.piece === 'A01' && /same chat/.test(r.notes)) type = 'followup';
  if (r.piece === 'F01') type = 'followup';                          // 1st follow-up after a longer reply (web etc.)
  if (r.piece === 'R02') type = 'recall';                           // "show my X" real prompts, memory + past-chat search OFF (R01 had them on: left out)
  if (r.piece === 'M02') type = /Motion film built/.test(r.notes) ? 'motion' : 'artifact';   // a film ask that became an explainer page = artifact
  if (r.piece === 'DRV') { if (!/1 driver step/.test(r.notes) || /NOT clean/.test(r.notes)) continue; type = 'driver'; }
  if (!type) continue;
  const fix = r.notes.match(/unit ≈\s*([\d.]+)/);                   // corrected value when a driver step leaked in
  (groups[type] = groups[type] || []).push(fix ? +fix[1] : r.pct);
}
const out = {};
for (const [t, v] of Object.entries(groups)) {
  const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0.1;
  out[t] = { label: LABEL[t], n, pct: +mean.toFixed(2), lo: +Math.max(0, Math.min(...v) - 0.05).toFixed(2), hi: +(Math.max(...v) + 0.05).toFixed(2), sd: +sd.toFixed(2) };
}
// Time model: cost ≈ a + b·secs over single-unit reply rows (secs from a `secs=` note tag, else the type's typical time).
const SECS = { short: 15, followup: 10, animation: 25, long: 40, code: 40, web: 45, read: 40, artifact: 70, motion: 475 };
const pts = [];
for (const r of rows) {
  if (r.units !== 1 || r.piece === 'DRV') continue;
  let type = TYPE[r.piece];
  if (r.piece === 'P02') type = /new chat/.test(r.notes) ? 'short' : 'followup';
  if (r.piece === 'A01' && /same chat/.test(r.notes)) type = 'followup';
  if (r.piece === 'F01') type = 'followup';
  if (!type) continue;                                               // M02/R02 left out of the time model: their secs are rough (tried 2026-12-11: backtest MAE 0.077 → 0.119)
  const fix = r.notes.match(/unit ≈\s*([\d.]+)/), st = r.notes.match(/secs=(\d+)/);
  pts.push({ x: st ? +st[1] : SECS[type], y: fix ? +fix[1] : r.pct });
}
const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
const b = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), a = my - b * mx;
const res = pts.map(p => Math.abs(p.y - (a + b * p.x)));
out.time_model = { label: 'cost % ≈ a + b·secs', a: +a.toFixed(3), b: +b.toFixed(5), n: pts.length, mae: +(res.reduce((s, v) => s + v, 0) / res.length).toFixed(3) };
fs.writeFileSync(path.join(__dirname, 'browser-costs.json'), JSON.stringify(out, null, 2) + '\n');
console.log('const BROWSER_COSTS = ' + JSON.stringify(out, null, 2) + ';');

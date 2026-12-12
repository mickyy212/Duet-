// Grade the predictor on real logged prompts (logger.csv), then refit it on them.
//   node logger/score.js
// The logger keeps no prompt text, so each turn is predicted only from what is known BEFORE the reply:
// first turn or follow-up, chat size (ctx_k) and the fixed keyword groups (verbs).
// OLD = the predictor's numbers before this refit. NEW = numbers fitted on the logger rows; each row is graded
// by a fit made WITHOUT that row (leave-one-out), so the NEW score is not graded on its own answers.
// Readings are rounded to 0.1, so a turn counts as in range when it is within 0.05 of the range.
// Writes browser-calibration/logger-scored.csv and logger-fit.json (the NEW numbers for meter/predict.js).
const fs = require('fs'), path = require('path');
const P = require('../meter/predict.js');
const DIR = path.join(__dirname, '..', 'browser-calibration');
const L = fs.readFileSync(path.join(DIR, 'logger.csv'), 'utf8').trim().split(/\r?\n/);
const H = L[0].split(','), rows = L.slice(1).map(l => { const v = l.split(','); return Object.fromEntries(H.map((k, i) => [k, v[i] ?? ''])); });
const TOL = 0.05;
const med = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

// What kind of turn it is, from the keyword groups alone (no prompt text).
function kind(r) {
  const v = new Set(r.verbs.split(' ').filter(Boolean)), first = r.turn === '1';
  if (v.has('build') || v.has('film')) return v.has('film') ? 'motion' : 'build';
  if (v.has('artifact')) return 'artifact';
  if (v.has('web')) return 'web';
  if (v.has('code')) return 'code';
  if (v.has('repo') || v.has('resume')) return first ? 'repo_open' : 'read';
  if (v.has('recall')) return 'recall';
  return first ? 'short' : 'followup';
}
// OLD: the shipped predictor's numbers for that kind (repo_open had no type of its own: it read as 'read').
const OLDMAP = { repo_open: 'read', build: 'artifact' };
const OLD = JSON.parse(JSON.stringify(P.BROWSER_COSTS));
if (fs.existsSync(path.join(DIR, 'logger-fit.json'))) {  // OLD must be the numbers from BEFORE any logger refit
  const f = JSON.parse(fs.readFileSync(path.join(DIR, 'logger-fit.json'), 'utf8'));
  if (f.old) Object.assign(OLD, f.old);
}
function oldPred(r) {
  const c = OLD[OLDMAP[kind(r)] || kind(r)] || OLD.short;
  const spread = Math.max(0.15, c.hi - c.pct, c.pct - c.lo);
  const chat = r.turn !== '1' && +r.ctx_k > 40 ? 0.004 * (+r.ctx_k - 40) : 0;
  const p = c.pct + chat; return { p, lo: Math.max(0.05, p - spread), hi: p + spread };
}
// NEW: per-kind median of the logged costs, range = 10th–90th percentile (at least ±0.1), only when the kind
// has 3+ rows; otherwise fall back to OLD. Follow-ups may cost 0 (below the 0.1 reading step), so lo can be 0.
function fit(train) {
  const by = {};
  for (const r of train) (by[kind(r)] = by[kind(r)] || []).push(+r.cost);
  const out = {};
  for (const [k, a] of Object.entries(by)) if (a.length >= 3) {
    const m = med(a); out[k] = { n: a.length, pct: +m.toFixed(2), lo: +Math.max(0, Math.min(m - 0.1, q(a, 0.1))).toFixed(2), hi: +Math.max(m + 0.1, q(a, 0.9)).toFixed(2) };
  }
  return out;
}
function newPred(r, F) { const f = F[kind(r)]; return f ? { p: f.pct, lo: f.lo, hi: f.hi } : oldPred(r); }

// usable rows: a real cost, no 5h reset, not cut short (a cut turn's cost stops early)
const use = rows.filter(r => r.cost !== '' && r.reset === '0' && !/cut=1/.test(r.tags));
const inR = (a, x) => a >= x.lo - TOL && a <= x.hi + TOL;
const full = fit(use), out = [];
for (const r of use) {
  const o = oldPred(r), n = newPred(r, fit(use.filter(x => x !== r))), a = +r.cost;
  out.push({ id: r.id, kind: kind(r), turn: r.turn, ctx_k: r.ctx_k, actual: a,
    old_pred: +o.p.toFixed(2), old_lo: +o.lo.toFixed(2), old_hi: +o.hi.toFixed(2), old_in: inR(a, o) ? 1 : 0,
    new_pred: +n.p.toFixed(2), new_lo: +n.lo.toFixed(2), new_hi: +n.hi.toFixed(2), new_in: inR(a, n) ? 1 : 0 });
}
const cols = Object.keys(out[0]);
fs.writeFileSync(path.join(DIR, 'logger-scored.csv'), [cols.join(','), ...out.map(o => cols.map(c => o[c]).join(','))].join('\n') + '\n');
const prevOld = fs.existsSync(path.join(DIR, 'logger-fit.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'logger-fit.json'), 'utf8')).old : null;
fs.writeFileSync(path.join(DIR, 'logger-fit.json'), JSON.stringify({ rows: use.length, tol: TOL, fit: full,
  old: prevOld || { followup: OLD.followup, short: OLD.short, read: OLD.read, artifact: OLD.artifact } }, null, 1) + '\n');
const pc = k => Math.round(out.filter(o => o[k]).length / out.length * 100);
const mae = k => (out.reduce((s, o) => s + Math.abs(o.actual - o[k]), 0) / out.length).toFixed(2);
console.log(`${out.length} real turns graded (${rows.length - use.length} skipped: no cost, reset or cut short)`);
console.log(`OLD numbers: ${pc('old_in')}% in range, average miss ±${mae('old_pred')}`);
console.log(`NEW numbers (leave-one-out): ${pc('new_in')}% in range, average miss ±${mae('new_pred')}`);
console.log('fit:', JSON.stringify(full));
for (const k of [...new Set(out.map(o => o.kind))]) { const s = out.filter(o => o.kind === k);
  console.log(`  ${k.padEnd(9)} n=${s.length}  old ${s.filter(o => o.old_in).length}/${s.length}  new ${s.filter(o => o.new_in).length}/${s.length}  actual ${s.map(o => o.actual).join(' ')}`); }

// 5h → weekly rate over the longest stretch with no 5h reset (5h used ÷ weekly rise). Single weekly ticks are
// 0.1-step noise; over a long stretch the rounding error is ±0.1 weekly point on the whole rise.
{
  const R = rows.filter(r => r.w_before !== '' && r.before !== '' && r.after !== '').sort((a, b) => a.id.localeCompare(b.id));
  let best = null, s = 0;
  for (let i = 1; i <= R.length; i++) {
    const brk = i === R.length || r5(R[i]) < +R[i - 1].after - 5;  // a 5h reset drops the reading by far more than noise
    if (brk) { const a = R[s], b = R[i - 1], f = +b.after - +a.before, w = +(b.w_after || b.w_before) - +a.w_before;
      if (w >= 1 && (!best || w > best.w)) best = { f, w, from: `${a.date} ${a.time}`, to: `${b.date} ${b.time}` }; s = i; }
  }
  function r5(r) { return +r.before; }
  if (best) console.log(`5h→weekly rate: ${(best.f / best.w).toFixed(2)} 5h pts per weekly pt (${(best.f / (best.w + 0.1)).toFixed(2)}–${(best.f / (best.w - 0.1)).toFixed(2)}), from 5h +${best.f.toFixed(1)} vs weekly +${best.w.toFixed(1)}, ${best.from} → ${best.to}`);
  else console.log('5h→weekly rate: no stretch yet with weekly up 1+ point');
}

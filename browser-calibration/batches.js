// Rebuild browser-calibration/batches.json: one entry per data batch (each commit that added rows to
// results.csv, tracker.csv, logger.csv or logger-weekly.csv, plus milestone commits), with a snapshot of
// the accuracy figures after it, so the site can show what each batch changed.
//   node browser-calibration/batches.js ["label for uncommitted rows"]
// After each data commit: run this, commit batches.json on its own, then push (batches.json is not a data file, so
// that commit adds no entry). Uncommitted rows, if any, show as one extra entry with the given label.
const { execSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const FILES = { results: 'browser-calibration/results.csv', tracker: 'browser-calibration/tracker.csv',
  logger: 'browser-calibration/logger.csv', weekly: 'browser-calibration/logger-weekly.csv' };
// Tools and methods that changed what gets measured (matched on the start of the commit hash).
const MILESTONES = {
  '564841e': 'Browser calibration starts: one measured piece per chat',
  'ff95ccb': 'Precise mode: usage read to 0.1% from claude.ai, no lag',
  '852cb77': 'Predictor gets a browser mode, fitted per reply type',
  '15b6894': 'Prompt predictor: reads the prompt itself, plus a time model',
  '08e6f2f': 'Memory and past-chat search switched off for every unit',
  '56ffb02': 'Tracker mode: before/after reading on every real turn',
  '24178d0': 'This accuracy site goes live',
  'b475815': 'Logger v0.1.0: a userscript logs every prompt at zero usage',
  '8f1c57a': 'Logger v0.1.1: quick sends no longer dropped',
  'e39b4f6': 'Logger v0.1.2: context and tool steps read from the conversation data',
  '6ca1f96': 'Logger v0.1.3: weekly limit tracked as its own cost',
};
const sh = c => execSync(c, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const csv = t => { const L = (t || '').trim().split(/\r?\n/).filter(Boolean); if (L.length < 2) return [];
  const h = L[0].split(','); return L.slice(1).map(l => { const v = l.split(','); return Object.fromEntries(h.map((k, i) => [k, v[i] ?? ''])); }); };
const LCOLS = ['id', 'v', 'date', 'time', 'chat', 'turn', 'model', 'ctx_k', 'pause_min', 'cold', 'before', 'after', 'cost',
  'late_delta', 'secs', 'steps_est', 'reply_chars', 'artifact', 'attachments', 'prompt_chars', 'prompt_words', 'verbs',
  'has_url', 'question', 'other_usage', 'reset', 'tags', 'w_before', 'w_after', 'w_cost', 'est_pct', 'est_lo', 'est_hi', 'est_kind'];
const lcsv = t => (t || '').trim().split(/\r?\n/).slice(1).filter(Boolean).map(l => { const v = l.split(','); return Object.fromEntries(LCOLS.map((k, i) => [k, v[i] ?? ''])); });
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = x => x == null || !isFinite(x) ? null : +x.toFixed(3);

function units(res, trk) {
  const u = [];
  for (const r of csv(res)) { const p = +r.predicted_pct, a = +r.actual_pct;
    if (!/^[0-9.]+$/.test(r.predicted_pct) || isNaN(a) || r.cat === 'control') continue;
    const sp = Math.max(.15, .3 * p); u.push({ p, a, ok: a >= p - sp && a <= p + sp }); }
  for (const t of csv(trk)) { if (t.cost_pct === '' || t.end_pct === 'NA' || t.flag) continue;
    u.push({ p: +t.pred_pct, a: +t.cost_pct, ok: t.in_range === 'y' }); }
  return u;
}
function snap(d) {
  const u = units(d.results, d.tracker), L = lcsv(d.logger), W = csv(d.weekly);
  const clean = L.filter(r => r.cost !== '' && r.other_usage === '0' && r.reset === '0');
  const okAll = L.filter(r => r.cost !== '' && r.reset === '0');  // other_usage rows still have a real turn cost
  const first = okAll.filter(r => r.turn === '1').map(r => +r.cost), fol = okAll.filter(r => r.turn !== '1').map(r => +r.cost);
  // cost per 10k context on follow-ups, v>=0.1.2 only (older ctx_k is flat)
  const f2 = okAll.filter(r => r.turn !== '1' && !/^0\.1\.[01]$/.test(r.v) && r.ctx_k !== '');
  let slope = null; if (f2.length >= 4) { const mx = mean(f2.map(r => +r.ctx_k)), my = mean(f2.map(r => +r.cost));
    const sxx = f2.reduce((a, r) => a + (+r.ctx_k - mx) ** 2, 0); if (sxx > 0) slope = f2.reduce((a, r) => a + (+r.ctx_k - mx) * (+r.cost - my), 0) / sxx * 10; }
  const wu = W.filter(r => r.reset !== '1' && r.turns !== '0' && r.five_per_w !== '');
  const wd = wu.reduce((a, r) => a + +r.w_delta, 0);
  const last = u.slice(-10);
  return { units: u.length, in_range: u.length ? r2(u.filter(x => x.ok).length / u.length) : null,
    mae: r2(mean(u.map(x => Math.abs(x.a - x.p)))), mae10: r2(mean(last.map(x => Math.abs(x.a - x.p)))),
    tracker: csv(d.tracker).filter(t => t.cost_pct !== '').length,
    logger: L.length, chats: new Set(L.map(r => r.chat)).size, clean: clean.length,
    first_turn: r2(med(first)), followup: r2(med(fol)),  // medians: one big build turn shouldn't swing them ctx_per10k: r2(slope),
    ticks: W.length, five_per_w: wd > 0 ? r2(wu.reduce((a, r) => a + +r.five_used, 0) / wd) : null,
    rows: { results: csv(d.results).length, tracker: csv(d.tracker).length, logger: L.length, weekly: W.length } };
}
const log = sh(`git log --reverse --format=%H%x09%aI%x09%s -- ${Object.values(FILES).join(' ')} ; git log --reverse --format=%H%x09%aI%x09%s`)
  .trim().split('\n').map(l => l.split('\t'));
const seen = new Set(), commits = [];
for (const [h, t, s] of log) { if (seen.has(h)) continue;
  const ms = Object.keys(MILESTONES).find(k => h.startsWith(k));
  const touches = log.indexOf(log.find(x => x[0] === h)) < log.length; // all listed
  if (ms || sh(`git show --format= --name-only ${h}`).split('\n').some(f => Object.values(FILES).includes(f))) { seen.add(h); commits.push({ h, t, s, ms }); } }
commits.sort((a, b) => a.t.localeCompare(b.t));
const read = h => Object.fromEntries(Object.entries(FILES).map(([k, f]) => { try { return [k, sh(`git show ${h}:${f} 2>/dev/null`)]; } catch { return [k, '']; } }));
const out = []; let prev = snap({});
const push = (e, d) => { const s = snap(d), add = {}; let any = false;
  for (const k of Object.keys(s.rows)) { add[k] = s.rows[k] - prev.rows[k]; if (add[k]) any = true; }
  if (!any && !e.milestone) return;
  const kind = add.logger || add.weekly ? 'logger' : add.tracker ? 'tracker' : add.results ? 'calibration' : 'milestone';
  const last = out[out.length - 1];
  // Early calibration commits (before predictions were logged) move no accuracy figure: fold runs of them into one entry.
  if (last && !e.milestone && kind === 'calibration' && last.kind === 'calibration' && !last.milestone && s.units === last.after.units) {
    for (const k of Object.keys(add)) last.added[k] += add[k];
    last.n = (last.n || 1) + 1; last.time = e.time; last.commit = e.commit; last.after = s;
    last.label = `${last.n} measurement commits (${last.first_label.replace(/^Browser calibration: /, '')} … ${e.label.replace(/^Browser calibration: /, '')})`;
  } else out.push({ ...e, first_label: e.label, kind, added: add, after: s });
  prev = s; };
for (const c of commits) push({ commit: c.h.slice(0, 7), time: c.t, label: c.s, milestone: MILESTONES[c.ms] || null }, read(c.h));
const work = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '']));
push({ commit: null, time: new Date().toISOString(), label: process.argv[2] || 'uncommitted rows', milestone: null }, work);
fs.writeFileSync(path.join(__dirname, 'batches.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${out.length} batches written (${out.filter(b => b.milestone).length} milestones). Last:`, JSON.stringify(out[out.length - 1].after));

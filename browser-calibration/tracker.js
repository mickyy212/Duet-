// Tracker mode: log the cost of every prompt in a tracked chat (see "TRACKER MODE" in WORKFLOW.md).
// One precise 5h reading at the start of each turn; the gap to the next reading = that turn's whole cost.
// Prompt text is never stored (public repo): only the predictor's type/triggers for it.
//
//   node browser-calibration/tracker.js on <session> <pct>                start a session; opens turn 1
//   node browser-calibration/tracker.js turn <pct> --prompt "<text>" [--prev "tools=2;secs=40;ctx=70;note=web"]
//        closes the open turn at <pct> (--prev describes the turn being closed), opens the next one
//        and logs the predictor's guess for <text> as a follow-up in a long chat
//   node browser-calibration/tracker.js batch '<json list of {pct, prompt, prev}>'   several turns in one call
//   node browser-calibration/tracker.js off <pct> [--prev "..."]           closes the last turn
//   node browser-calibration/tracker.js stats                              summary per type and per context band
const fs = require('fs'), path = require('path');
const { browserFromPrompt } = require('../meter/predict');
const FILE = path.join(__dirname, 'tracker.csv');
const HEAD = 'session,turn,date,start_pct,end_pct,cost_pct,pred_type,triggers,pred_pct,pred_lo,pred_hi,in_range,tools,secs,ctx_k,flag,notes';
const SWITCH_STEP = 0.3, SWITCH_SHORT = 1.0;

const load = () => fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8').trim().split('\n').slice(1).filter(Boolean).map(l => l.split(',')) : [];
const save = rows => fs.writeFileSync(FILE, [HEAD, ...rows.map(r => r.join(','))].join('\n') + '\n');
const clean = s => String(s ?? '').replace(/[,\n]/g, ';');
const args = process.argv.slice(2);
const opt = (name, list = args) => { const i = list.indexOf('--' + name); return i >= 0 ? list[i + 1] : undefined; };
const kv = s => Object.fromEntries((s || '').split(';').filter(Boolean).map(p => p.split('=').map(x => x.trim())));

function open(rows, session, turn, pct, prompt) {
  const e = browserFromPrompt(prompt || '', { followup: turn > 1 });
  rows.push([session, turn, new Date().toISOString().slice(0, 10), pct, '', '', e.type, clean(e.triggers.join(' ')), e.pct, e.lo, e.hi, '', '', '', '', '', '']);
  return e;
}
function close(rows, pct, prev) {
  const r = rows.findLast(x => x[4] === '');
  if (!r) throw new Error('no open turn: run `on` first');
  const p = kv(prev), cost = +(pct - +r[3]).toFixed(2);
  r[4] = pct; r[5] = cost; r[11] = cost >= +r[9] && cost <= +r[10] ? 'y' : 'n';
  r[12] = clean(p.tools); r[13] = clean(p.secs); r[14] = clean(p.ctx); r[16] = clean(p.note);
  const flags = [];
  if (cost < 0) flags.push('negative: 5h reset?');
  if (cost > 3 * +r[10] && cost > 1.5) flags.push('check: other usage?');
  r[15] = flags.join(' ');
  return { r, cost };
}
function advice(cost, r) {
  const short = ['short', 'followup'].includes(r[6]);
  if (short && cost >= SWITCH_SHORT) return `SWITCH: a short reply cost ${cost}% (≥ ${SWITCH_SHORT}) → save handoff, push, tell Joey to start a new chat`;
  return '';
}

const cmd = args[0];
let rows = load();
if (cmd === 'on') {
  const [, session, pct] = args;
  if (!session || isNaN(+pct)) throw new Error('usage: on <session> <pct>');
  if (rows.some(x => x[4] === '')) console.log('note: an earlier session was left open; closing it unmeasured'), rows.forEach(x => { if (x[4] === '') { x[4] = 'NA'; x[15] = 'left open'; } });
  open(rows, clean(session), 1, +pct, 'Tracker on');
  save(rows); console.log(`tracker on: session ${session}, turn 1 opened at ${pct}%`);
} else if (cmd === 'turn' || cmd === 'batch' || cmd === 'off') {
  const list = cmd === 'batch' ? JSON.parse(args[1]) : [{ pct: +args[1], prompt: opt('prompt'), prev: opt('prev'), off: cmd === 'off' }];
  for (const t of list) {
    const { r, cost } = close(rows, +t.pct, t.prev);
    console.log(`turn ${r[1]} (${r[6]}): ${cost}% vs predicted ${r[8]} [${r[9]}–${r[10]}] ${r[11] === 'y' ? 'in range' : 'OUT'}${r[15] ? ' · ' + r[15] : ''}`);
    const a = advice(cost, r); if (a) console.log(a);
    if (!t.off) { const e = open(rows, r[0], +r[1] + 1, +t.pct, t.prompt); console.log(`turn ${+r[1] + 1} opened: predicted ${e.type} ${e.pct} [${e.lo}–${e.hi}]`); }
  }
  save(rows);
} else if (cmd === 'step') {                       // log a measured reading step (driver-step cost) for the switch rule
  const d = +args[1]; console.log(d >= SWITCH_STEP ? `SWITCH: a reading step cost ${d}% (≥ ${SWITCH_STEP}) → save handoff, push, tell Joey to start a new chat` : `reading step ${d}%: ok`);
} else if (cmd === 'stats') {
  const done = rows.filter(x => x[5] !== '' && x[4] !== 'NA' && !x[15]);
  const group = (key) => { const g = {}; for (const x of done) (g[key(x)] = g[key(x)] || []).push(+x[5]); return g; };
  const show = (title, g) => { console.log(title); for (const [k, v] of Object.entries(g)) console.log(`  ${k}: n=${v.length} mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}%`); };
  console.log(`${done.length} clean turns, ${done.filter(x => x[11] === 'y').length} in range, MAE ${(done.reduce((a, x) => a + Math.abs(+x[5] - +x[8]), 0) / (done.length || 1)).toFixed(3)}`);
  show('by predicted type:', group(x => x[6]));
  show('by context band (k tokens):', group(x => x[14] ? (Math.floor(+x[14] / 50) * 50) + '–' + (Math.floor(+x[14] / 50) * 50 + 49) : '?'));
} else {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 13).join('\n'));
}

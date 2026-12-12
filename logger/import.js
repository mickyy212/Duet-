// Merge a CSV exported by the Duet logger userscript into browser-calibration/logger.csv.
// This is the check before each push (plan, risks): every cell must be a number, a short id,
// or one of the fixed keywords. Any free text and the whole file is refused.
//
//   node logger/import.js <downloaded.csv> [--dry]
//   node logger/import.js --check            check the repo file only
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', 'browser-calibration', 'logger.csv');
const COLS = ['id', 'v', 'date', 'time', 'chat', 'turn', 'model', 'ctx_k', 'pause_min', 'cold', 'before', 'after',
  'cost', 'late_delta', 'secs', 'steps_est', 'reply_chars', 'artifact', 'attachments', 'prompt_chars',
  'prompt_words', 'verbs', 'has_url', 'question', 'other_usage', 'reset', 'tags'];
const VERBS = new Set(['build', 'film', 'artifact', 'web', 'code', 'repo', 'resume', 'explain', 'edit', 'recall']);
const num = /^-?\d+(\.\d+)?$/;
const rule = {
  id: /^\d{14}-[0-9a-z]{1,6}$/, v: /^\d+\.\d+\.\d+$/, date: /^\d{4}-\d{2}-\d{2}$/, time: /^\d{2}:\d{2}$/,
  chat: /^[0-9a-z]{1,6}$/, model: /^[\w. -]{0,30}$/,
  verbs: v => v === '' || v.split(' ').every(w => VERBS.has(w)),
  tags: v => v === '' || v.split(';').every(p => /^[\w-]+=[\w.-]+$/.test(p)),
};
const ok = (c, v) => {
  const r = rule[c];
  if (!r) return v === '' || num.test(v);
  return typeof r === 'function' ? r(v) : r.test(v);
};

function parse(file) {
  const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  if (head.join(',') !== COLS.join(',')) throw new Error(`${file}: header differs from logger v0.1 columns`);
  const bad = [];
  const out = lines.filter(Boolean).map((l, i) => {
    const cells = l.split(',');
    if (cells.length !== COLS.length) bad.push(`row ${i + 2}: ${cells.length} cells`);
    COLS.forEach((c, j) => { if (!ok(c, cells[j] ?? '')) bad.push(`row ${i + 2} ${c}: not allowed`); });
    return cells;
  });
  if (bad.length) throw new Error(`${file}: refused (no free text allowed in the public repo)\n  ` + bad.slice(0, 10).join('\n  '));
  return out;
}

const args = process.argv.slice(2);
const have = fs.existsSync(OUT) ? parse(OUT) : [];
if (args[0] === '--check') { console.log(`logger.csv ok: ${have.length} rows`); process.exit(0); }
if (!args[0]) { console.error('usage: node logger/import.js <downloaded.csv> [--dry] | --check'); process.exit(1); }
const incoming = parse(args[0]);
const ids = new Set(have.map(r => r[0]));
const fresh = incoming.filter(r => !ids.has(r[0]));
const all = [...have, ...fresh].sort((a, b) => a[0].localeCompare(b[0]));
const costs = fresh.map(r => +r[12]).filter((x, i) => fresh[i][12] !== '' && fresh[i][24] === '0');
console.log(`${fresh.length} new rows (${incoming.length - fresh.length} already there), ${all.length} total.`);
if (costs.length) console.log(`new clean rows: ${costs.length}, mean cost ${(costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(2)}%`);
if (!args.includes('--dry')) fs.writeFileSync(OUT, [COLS.join(','), ...all.map(r => r.join(','))].join('\n') + '\n');

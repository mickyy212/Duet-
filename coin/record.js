// Record one Claude Coin batch from the logger rows tagged coin=<run>.
//   node coin/record.js <run> [--dry]
// coin_pct = weekly % used by the batch / number of actions; coins_per_week = 100 / coin_pct.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), LOG = path.join(ROOT, 'browser-calibration', 'logger.csv'), OUT = path.join(__dirname, 'coin.csv');
const run = process.argv[2], dry = process.argv.includes('--dry');
if (!run || !/^r\d{8}[a-z]?$/.test(run)) { console.error('usage: node coin/record.js rYYYYMMDD[b] [--dry]'); process.exit(1); }
const csv = t => { const L = t.trim().split(/\r?\n/), h = L[0].split(','); return L.slice(1).filter(Boolean).map(l => { const v = l.split(','); return Object.fromEntries(h.map((k, i) => [k, v[i] ?? ''])); }); };
const rows = csv(fs.readFileSync(LOG, 'utf8')).filter(r => (r.tags || '').split(';').includes('coin=' + run)).sort((a, b) => a.id.localeCompare(b.id));
const bad = m => { console.error('REFUSED: ' + m); process.exit(2); };
if (rows.length < 3) bad(`${rows.length} coin rows tagged coin=${run} (need 3 or more)`);
for (const r of rows) {
  if (/\bcut=1\b/.test(r.tags)) bad(`a coin turn was cut short by another send (${r.id})`);
  if (r.reset !== '0') bad(`a 5-hour reset happened during the batch (${r.id})`);
  if (r.other_usage !== '0') bad(`other Claude usage was seen during the batch (${r.id})`);
  if (r.turn !== '1') bad(`a coin turn was not the first message of a new chat (${r.id})`);
  if (r.w_before === '' || r.w_after === '') bad(`weekly reading missing (${r.id})`);
}
const models = [...new Set(rows.map(r => r.model))];
if (models.length > 1) bad('the model changed during the batch: ' + models.join(' / '));
if (!/Opus 5\.5/.test(models[0])) bad('not Opus 5.5: ' + models[0]);
const wb = +rows[0].w_before, wa = +rows[rows.length - 1].w_after, wc = +(wa - wb).toFixed(2), n = rows.length;
if (!(wc > 0)) bad(`weekly usage did not move (${wb} → ${wa}); use more repeats`);
const c5 = rows.map(r => +r.cost).filter(x => isFinite(x)), m5 = c5.reduce((a, b) => a + b, 0) / c5.length;
const coin = +(wc / n).toFixed(3), cpw = +(100 / coin).toFixed(1), err = Math.round(0.1 / wc * 100);
const out = { date: rows[0].date, plan: 'Claude Pro', model: models[0].replace(/,/g, ' '), action: 'coin-v1', repeats: n, w_before: wb, w_after: wa, w_cost: wc, coin_pct: coin, coins_per_week: cpw };
console.log(`run ${run}: ${n} actions on ${out.model}, weekly ${wb} → ${wa} (+${wc}) → 1 coin = ${coin}% of a Claude Pro week = ${cpw} coins per week (±${err}% from the 0.1 reading step). 5-hour cost per action: mean ${m5.toFixed(2)}, ${Math.min(...c5)}–${Math.max(...c5)}.`);
if (dry) process.exit(0);
const H = 'date,plan,model,action,repeats,w_before,w_after,w_cost,coin_pct,coins_per_week';
const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim() : H;
if (have.split('\n').some(l => l.startsWith(out.date + ',') && l.includes(`,${wb},${wa},`))) { console.log('already recorded'); process.exit(0); }
fs.writeFileSync(OUT, have + '\n' + Object.values(out).join(',') + '\n');
console.log('added to coin/coin.csv');

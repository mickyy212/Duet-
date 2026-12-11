// Backtest browserFromPrompt: (1) type guessed from every unit prompt in pieces.json vs the piece's type;
// (2) cost: each measured unit row vs the prompt estimate for its piece (mean over the piece's prompts).
// Usage: node browser-calibration/backtest.js
const fs = require('fs'), path = require('path');
const { browserFromPrompt, browserEstimate } = require('../meter/predict');
const pieces = JSON.parse(fs.readFileSync(path.join(__dirname, 'pieces.json'), 'utf8'));
const list = Array.isArray(pieces) ? pieces : pieces.pieces;
const WANT = { S01: 'short', S02: 'long', S03: 'code', S04: 'web', S05: 'read', S08: 'artifact' };
const OLD = { S01: 'short', S02: 'long', S03: 'code', S04: 'web', S05: 'read', S08: 'artifact', P01: 'short', P03: 'short', A01: 'animation', F01: 'followup', M01: 'motion' };
// stand-in prompts for pieces whose prompts live outside pieces.json (paraphrased, not user text)
const EXTRA = { P01: ['In one sentence, what is the capital of Australia?'], A01: ['Why do we have seasons on Earth?'],
  F01: ['Which one was the largest? One sentence.'], M01: ['Draw a new 15 second space-battle animation based on the fleet battle in my repo'] };
const prompts = {}; let ok = 0, tot = 0; const miss = [];
for (const p of list) if (WANT[p.id]) { prompts[p.id] = p.units; for (const u of p.units) { tot++; const t = browserFromPrompt(u).type; if (t === WANT[p.id]) ok++; else miss.push(`${p.id}→${t}: ${u.slice(0, 60)}`); } }
Object.assign(prompts, EXTRA); prompts.P03 = EXTRA.P01;
console.log(`type from prompt: ${ok}/${tot} right`); miss.slice(0, 8).forEach(m => console.log('  miss', m));
const rows = fs.readFileSync(path.join(__dirname, 'results.csv'), 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  .map(c => ({ piece: c[0], units: +c[3], pct: +c[14], notes: c.slice(17).join(',') }))
  .filter(r => /precise/.test(r.notes) && r.units === 1 && prompts[r.piece] && !(r.piece === 'P02'));
let ePrompt = 0, eType = 0, inside = 0;
for (const r of rows) {
  const fix = r.notes.match(/unit ≈\s*([\d.]+)/), y = fix ? +fix[1] : r.pct;
  const ests = prompts[r.piece].map(u => browserFromPrompt(u, { followup: r.piece === 'F01' }));
  const e = ests.reduce((a, x) => a + x.pct, 0) / ests.length, lo = Math.min(...ests.map(x => x.lo)), hi = Math.max(...ests.map(x => x.hi));
  ePrompt += Math.abs(y - e); eType += Math.abs(y - browserEstimate({ type: OLD[r.piece], units: 1 }).pct); if (y >= lo && y <= hi) inside++;
}
console.log(`cost, ${rows.length} unit rows: prompt model MAE ${(ePrompt / rows.length).toFixed(3)} (in range ${inside}/${rows.length}); type table MAE ${(eType / rows.length).toFixed(3)} (type known in advance)`);

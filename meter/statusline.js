#!/usr/bin/env node
// Claude Code status line. Prints 5h / weekly usage and records every reading
// to data/limits-log.csv (Duet rule: take a reading before and after every message).
// INSTALL: save this file as C:\Users\<you>\duet-meter\statusline.js
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const LOG = path.join(ROOT, 'data', 'limits-log.csv');
const NOW = path.join(ROOT, 'state', 'limits.json');

function epoch(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 1e12 ? Math.round(v / 1000) : v;
  const t = Date.parse(v); return isNaN(t) ? null : Math.round(t / 1000);
}
function pct(o) {
  if (!o) return null;
  const v = o.used_percentage ?? o.utilization ?? o.percent ?? o.used_percent;
  return v == null ? null : Math.round(+v * 10) / 10;
}

let raw = '';
process.stdin.on('data', d => (raw += d));
process.stdin.on('end', () => {
  let input = {};
  try { input = JSON.parse(raw); } catch { }
  const rl = input.rate_limits || {};
  const fiveO = rl.five_hour || rl.fiveHour, weekO = rl.seven_day || rl.sevenDay || rl.weekly;
  const five = pct(fiveO), week = pct(weekO);
  const rec = {
    ts: Date.now(), session_id: input.session_id || '',
    five, week,
    five_resets: epoch(fiveO && fiveO.resets_at), week_resets: epoch(weekO && weekO.resets_at),
  };

  if (five != null || week != null) {
    try {
      fs.mkdirSync(path.dirname(LOG), { recursive: true });
      fs.mkdirSync(path.dirname(NOW), { recursive: true });
      let prev = null; try { prev = JSON.parse(fs.readFileSync(NOW, 'utf8')); } catch { }
      fs.writeFileSync(NOW, JSON.stringify(rec, null, 2));
      // log every reading (skipping exact repeats within 3 s): the predictor pins each 1% tick
      // between the last unchanged reading and the first changed one, so dense readings = tighter calibration
      if (!prev || prev.five !== five || prev.week !== week || rec.ts - prev.ts > 3e3) {
        if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, 'ts,session_id,five,week,five_resets,week_resets\n');
        fs.appendFileSync(LOG, [rec.ts, rec.session_id, five ?? '', week ?? '', rec.five_resets ?? '', rec.week_resets ?? ''].join(',') + '\n');
      }
    } catch { }
  } else if (raw) {
    // no rate_limits field: keep one sample of the input so the parser can be fixed
    try { fs.mkdirSync(path.join(ROOT, 'state'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'state', 'statusline-sample.json'), raw); } catch { }
  }

  const parts = [];
  if (input.model && input.model.display_name) parts.push(input.model.display_name);
  if (five != null) parts.push(`5h ${five}%`);
  if (week != null) parts.push(`wk ${week}%`);
  parts.push('dash :3457');
  process.stdout.write(parts.join(' · '));
});

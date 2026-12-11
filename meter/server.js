#!/usr/bin/env node
// Duet dashboard server: node server.js [port]  ->  http://localhost:3457
// Reads Claude Code transcripts (~/.claude/projects/**/*.jsonl) plus the
// 5h/weekly readings that statusline.js appends to data/limits-log.csv.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { buildModel, estimate, category, promptIndex, guessFromPrompt, keywordCat, browserEstimate, browserFromPrompt } = require('./predict');
const PROMPT_TAG = '[prompt] '; // label prefix for predictions made by the prompt estimator

const PORT = +process.argv[2] || +process.env.PORT || 3457;
const ROOT = __dirname;
const PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const LIMITS_LOG = path.join(ROOT, 'data', 'limits-log.csv');
const LIMITS_NOW = path.join(ROOT, 'state', 'limits.json');

// ---------- transcript parsing (cached by mtime) ----------
const cache = new Map(); // file -> {mtime, entries}

function walk(dir, out = []) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) walk(p, out);
    else if (it.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

function readEntries(file) {
  const st = fs.statSync(file);
  const c = cache.get(file);
  if (c && c.mtime === st.mtimeMs) return c.entries;
  const entries = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { entries.push(JSON.parse(line)); } catch { /* partial line */ }
  }
  cache.set(file, { mtime: st.mtimeMs, entries });
  return entries;
}

function promptText(msg) {
  const c = msg && msg.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    if (c.some(b => b.type === 'tool_result')) return null;
    const t = c.filter(b => b.type === 'text').map(b => b.text).join(' ');
    return t || null;
  }
  return null;
}

function isRealPrompt(e) {
  if (e.type !== 'user' || e.isMeta || e.isSidechain || e.isCompactSummary) return false;
  const t = promptText(e.message);
  if (t == null) return false;
  if (/^\s*<(command-|local-command|system-reminder|bash-)/.test(t)) return false;
  return true;
}

// weighted tokens ~ API price ratios: input 1, cache write 1.25, cache read 0.1, output 5
function weigh(u) {
  return (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1 + (u.output_tokens || 0) * 5;
}

function buildTurns() {
  const sessions = new Map(); // id -> {id, project, turns:[], sub:{tokens}}
  const seenMsg = new Set();
  const sideEvents = [];
  const calls = []; // every API call {ts, w}, for meter calibration
  for (const file of walk(PROJECTS)) {
    const project = path.relative(PROJECTS, file).split(path.sep)[0];
    const entries = readEntries(file);
    // dedupe streamed chunks: keep the last entry per message id
    const lastById = new Map();
    entries.forEach((e, i) => { if (e.type === 'assistant' && e.message && e.message.id) lastById.set(e.message.id, i); });

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const sid = e.sessionId;
      if (!sid) continue;
      if (!sessions.has(sid)) sessions.set(sid, { id: sid, project, turns: [], msgs: 0, cur: null, subTokens: 0 });
      const s = sessions.get(sid);

      if (e.isSidechain) {
        // subagent work: bill it to the session's current turn
        if (e.type === 'assistant' && e.message && e.message.usage && lastById.get(e.message.id) === i) {
          const key = e.message.id + ':' + file;
          if (seenMsg.has(key)) continue; seenMsg.add(key);
          // subagent files are often read before the parent: attribute by time after all files load
          sideEvents.push({ sid, ts: Date.parse(e.timestamp), w: weigh(e.message.usage) });
          calls.push({ ts: Date.parse(e.timestamp), w: weigh(e.message.usage) });
        }
        continue;
      }

      if (e.type === 'user' || e.type === 'assistant') {
        if (e.type === 'user' && isRealPrompt(e)) {
          s.msgs += 2; // Duet counts chat messages: your prompt + Claude's reply
          s.cur = {
            session: sid, project, turn: s.turns.length + 1, msgCount: s.msgs - 1,
            start: e.timestamp, end: e.timestamp,
            prompt: promptText(e.message).replace(/\s+/g, ' ').slice(0, 140),
            input: 0, cacheWrite: 0, cacheRead: 0, output: 0, wtok: 0, sub: 0,
            apiCalls: 0, ctx: 0, ctxStart: 0, tools: {}, model: null, callLog: [], subLog: [],
          };
          s.turns.push(s.cur);
          continue;
        }
        if (e.type === 'user') { if (s.cur) s.cur.end = e.timestamp; continue; }
        // assistant
        if (!s.cur || !e.message) continue;
        s.cur.end = e.timestamp;
        if (Array.isArray(e.message.content)) {
          for (const b of e.message.content) if (b.type === 'tool_use') s.cur.tools[b.name] = (s.cur.tools[b.name] || 0) + 1;
        }
        if (lastById.get(e.message.id) !== i) continue;
        const key = e.message.id + ':' + file;
        if (seenMsg.has(key)) continue; seenMsg.add(key);
        const u = e.message.usage || {};
        const t = s.cur;
        t.apiCalls++;
        t.model = e.message.model || t.model;
        t.input += u.input_tokens || 0;
        t.cacheWrite += u.cache_creation_input_tokens || 0;
        t.cacheRead += u.cache_read_input_tokens || 0;
        t.output += u.output_tokens || 0;
        const ctxNow = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
        if (t.apiCalls === 1) t.ctxStart = ctxNow;
        t.ctx = Math.max(t.ctx, ctxNow);
        // weighted tokens: rough proxy for how hard a call hits the usage meter
        t.wtok += weigh(u);
        calls.push({ ts: Date.parse(e.timestamp), w: weigh(u) });
        t.callLog.push([Date.parse(e.timestamp), weigh(u)]);
      }
    }
  }
  for (const ev of sideEvents) {
    const s = sessions.get(ev.sid); if (!s) continue;
    let t = null; for (const x of s.turns) { if (Date.parse(x.start) <= ev.ts) t = x; else break; }
    if (!t) continue;
    t.sub += ev.w; t.wtok += ev.w; t.subLog.push([ev.ts, ev.w]);
  }
  calls.sort((a, b) => a.ts - b.ts);
  return { sessions, calls };
}

// ---------- limit readings ----------
function readLimits() {
  let rows = [];
  try {
    const lines = fs.readFileSync(LIMITS_LOG, 'utf8').trim().split('\n').slice(1);
    rows = lines.map(l => { const [ts, sid, five, week, fr, wr] = l.split(','); return { ts: +ts, sid, five: five === '' ? null : +five, week: week === '' ? null : +week, fiveResets: +fr || null, weekResets: +wr || null }; })
      .filter(r => r.ts && (r.five != null || r.week != null));
  } catch { }
  let now = null;
  try { now = JSON.parse(fs.readFileSync(LIMITS_NOW, 'utf8')); } catch { }
  if (now && now.ts && !rows.some(r => r.ts === now.ts)) rows.push({ ts: now.ts, sid: now.session_id, five: now.five, week: now.week, fiveResets: now.five_resets, weekResets: now.week_resets });
  rows.sort((a, b) => a.ts - b.ts);
  return { rows, now };
}

// reading at or before time t (same 5h window assumed if resets match)
function readingAt(rows, t, dir) {
  if (dir < 0) { let r = null; for (const x of rows) { if (x.ts <= t) r = x; else break; } return r; }
  for (const x of rows) if (x.ts >= t) return x;
  return null;
}

function buildData() {
  const { sessions, calls } = buildTurns();
  const { rows: limits, now } = readLimits();
  const turns = [];
  for (const s of sessions.values()) for (const t of s.turns) turns.push(t);
  turns.sort((a, b) => new Date(a.start) - new Date(b.start));

  // attach before/after readings -> per-turn % of the 5h and weekly limits
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    const st = Date.parse(t.start), en = Date.parse(t.end);
    const next = turns[i + 1] ? Date.parse(turns[i + 1].start) : Infinity;
    const before = readingAt(limits, st, -1);
    let after = readingAt(limits, en, 1);
    if (after && after.ts > next + 1000) after = null; // reading belongs to a later turn
    t.durationS = Math.max(0, (en - st) / 1000);
    t.wtok = Math.round(t.wtok); t.sub = Math.round(t.sub);
    t.d5h = null; t.dweek = null;
    if (before && after && before.five != null && after.five != null && before.fiveResets === after.fiveResets && Date.now() - before.ts < 6 * 3600e3 + (Date.now() - st)) {
      const d = after.five - before.five; if (d >= 0) t.d5h = d;
    }
    if (before && after && before.week != null && after.week != null && before.weekResets === after.weekResets) {
      const d = after.week - before.week; if (d >= 0) t.dweek = d;
    }
    // concurrent work in other sessions muddies the reading
    t.concurrent = turns.some(o => o !== t && o.session !== t.session && Date.parse(o.start) < en && Date.parse(o.end) > st);
  }

  const sessList = [...sessions.values()].filter(s => s.turns.length).map(s => {
    const last = s.turns[s.turns.length - 1];
    // a turn that just started has no API calls yet (ctx 0): use the last turn with a real context size
    const lastWithCtx = [...s.turns].reverse().find(t => t.ctx > 0) || last;
    return {
      id: s.id, project: s.project, turns: s.turns.length, msgs: s.msgs,
      start: s.turns[0].start, end: last.end, firstPrompt: s.turns[0].prompt,
      wtok: s.turns.reduce((a, t) => a + t.wtok, 0),
      output: s.turns.reduce((a, t) => a + t.output, 0),
      d5h: s.turns.reduce((a, t) => a + (t.d5h || 0), 0),
      lastCtx: lastWithCtx.ctx, lastD5h: last.d5h,
    };
  }).sort((a, b) => new Date(b.end) - new Date(a.end));

  let model = null;
  try { model = buildModel(turns, calls, limits); } catch (err) { model = { error: String(err.stack || err) }; }
  for (const t of turns) t.cat = t.cat || category(t);
  try { if (model && !model.error) scorePredictions(model, turns); } catch (err) { model.predError = String(err); }
  try { if (model && !model.error) model.promptBacktest = promptBacktest(turns); } catch (err) { model.promptError = String(err); }
  for (const t of turns) { delete t.callLog; delete t.subLog; }
  return { generated: Date.now(), now, limits, turns, sessions: sessList, hasStatusline: !!now, model };
}

// ---------- prediction log: what Claude predicted vs what the turn then used ----------
const PRED_LOG = path.join(ROOT, 'data', 'predictions.csv');
const PRED_COLS = 'ts,session_id,cat,steps,steps_known,ctx,pct,lo,hi,secs,label';
function logPrediction(sid, e, ctx, label) {
  try {
    if (!fs.existsSync(PRED_LOG)) fs.writeFileSync(PRED_LOG, PRED_COLS + '\n');
    fs.appendFileSync(PRED_LOG, [Date.now(), sid || '', e.cat.id, e.steps, e.stepsKnown ? 1 : 0, Math.round(ctx), e.pct.toFixed(4), e.lo.toFixed(4), e.hi.toFixed(4), Math.round(e.secs), (label || '').replace(/[,\n]/g, ' ').slice(0, 80)].join(',') + '\n');
  } catch { }
}
function readPredictions() {
  try {
    return fs.readFileSync(PRED_LOG, 'utf8').trim().split('\n').slice(1).map(l => {
      const [ts, sid, cat, steps, known, ctx, pct, lo, hi, secs, ...label] = l.split(',');
      return { ts: +ts, sid, cat, steps: +steps, known: known === '1', ctx: +ctx, pct: +pct, lo: +lo, hi: +hi, secs: +secs, label: label.join(',') };
    });
  } catch { return []; }
}
// A prediction made mid-turn covers the rest of that turn: the API calls after it, until the turn ends.
function scorePredictions(model, turns) {
  const k = model.k5 && model.k5.k;
  const preds = readPredictions().map(p => {
    const t = turns.find(t => t.session === p.sid && Date.parse(t.start) <= p.ts && p.ts <= Date.parse(t.end) + 1000);
    if (!t) return { ...p, done: false };
    const after = t.callLog.filter(([ts]) => ts > p.ts), subAfter = t.subLog.filter(([ts]) => ts > p.ts);
    const w = after.reduce((a, [, x]) => a + x, 0) + subAfter.reduce((a, [, x]) => a + x, 0);
    const finished = turns.indexOf(t) < turns.length - 1 || Date.now() - Date.parse(t.end) > 120e3;
    return { ...p, done: finished, actualSteps: after.length, actualPct: k ? w * k : null, actualSecs: (Date.parse(t.end) - p.ts) / 1000, inBand: k ? (w * k >= p.lo && w * k <= p.hi) : null };
  });
  const fromPrompt = preds.filter(p => p.label.startsWith(PROMPT_TAG.trim()) && p.done && p.actualSteps > 0);
  model.promptPreds = { n: fromPrompt.length,
    pctErr: fromPrompt.length && k ? fromPrompt.map(p => Math.abs(p.actualPct - p.pct) / p.pct).sort((a, b) => a - b)[Math.floor(fromPrompt.length / 2)] : null,
    inBand: fromPrompt.length ? fromPrompt.filter(p => p.inBand).length / fromPrompt.length : null };
  // step bias corrects Claude's own step guesses only
  const done = preds.filter(p => p.done && p.known && p.actualSteps > 0 && !p.label.startsWith(PROMPT_TAG.trim()));
  const ratios = done.map(p => p.actualSteps / p.steps).sort((a, b) => a - b);
  const medRatio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
  model.predLog = preds.slice(-30);
  // once there are 5 scored predictions, scale Claude's step guesses by its own median bias
  model.stepBias = { n: done.length, ratio: medRatio, applied: done.length >= 5 && medRatio ? medRatio : 1,
    pctErr: done.filter(p => p.actualPct != null).map(p => Math.abs(p.actualPct - p.pct) / p.pct).sort((a, b) => a - b)[Math.floor(done.length / 2)] ?? null,
    inBand: done.length ? done.filter(p => p.inBand).length / done.length : null };
}

// Turns usable for learning prompt -> steps: finished ones only (not a turn still running).
const finishedTurns = turns => turns.filter(t => t.apiCalls > 0 && Date.now() - Date.parse(t.end) > 120e3);

// Score the prompt estimator on history: each turn guessed only from the turns before it.
function promptBacktest(turns) {
  const done = finishedTurns(turns), res = [];
  for (let i = Math.max(5, done.length - 100); i < done.length; i++) {
    const g = guessFromPrompt(promptIndex(done.slice(0, i)), done[i].prompt);
    if (g) res.push({ catOk: g.cat === done[i].cat, ratio: done[i].apiCalls / g.steps });
  }
  const r = res.map(x => x.ratio).sort((a, b) => a - b), qq = p => r.length ? r[Math.floor((r.length - 1) * p)] : null;
  return { n: res.length, of: Math.max(0, done.length - Math.max(5, done.length - 100)), catAcc: res.length ? res.filter(x => x.catOk).length / res.length : null, stepRatio: [qq(0.2), qq(0.5), qq(0.8)] };
}

// ---------- http ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/data') {
    try {
      const body = JSON.stringify(buildData());
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(body);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain' }); res.end(String(err.stack || err));
    }
    return;
  }
  if (url.pathname === '/api/predict') {
    // /api/predict?cat=edit&steps=6&turns=1&ctx=90000  (ctx defaults to the current chat's context)
    try {
      // browser mode: /api/predict?mode=browser&type=web&units=2&followups=0&driver=0 (claude.ai replies, no Claude Code turn)
      if (url.searchParams.get('mode') === 'browser') {
        const b = url.searchParams;
        // &prompt=... → estimate from the prompt's cost triggers (time model); else by type/units
        const e = b.get('prompt') ? browserFromPrompt(b.get('prompt'), { followup: b.get('followup') === '1' }) : browserEstimate({ type: b.get('type') || 'short', units: +(b.get('units') || 1), followups: +b.get('followups') || 0, driverSteps: +b.get('driver') || 0 });
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify(e));
        return;
      }
      const D = buildData(), p = url.searchParams;
      // fresh=1: a new chat. Its context = median first-call context of past first turns (system prompt + tools + CLAUDE.md)
      const firsts = D.turns.filter(t => t.turn === 1 && t.ctxStart > 0).map(t => t.ctxStart).sort((a, b) => a - b);
      const freshCtx = firsts.length ? firsts[Math.floor(firsts.length / 2)] : 20000;
      const ctx = p.has('ctx') ? +p.get('ctx') : p.get('fresh') === '1' ? freshCtx : (D.sessions[0] ? D.sessions[0].lastCtx : 30000);
      const sid = p.get('session') || (D.now && D.now.session_id) || (D.sessions[0] && D.sessions[0].id);
      const turnsN = +p.get('turns') || 1, label = p.get('label') || '', log = p.get('log') !== '0';
      const pack = (e, extra) => ({ cat: e.cat.id, steps: e.steps, stepsKnown: e.stepsKnown, turns: e.turns, ctx, pct: e.pct, lo: e.lo, hi: e.hi, week: e.week, secs: e.secs, slo: e.slo, shi: e.shi, calibrated: e.calibrated, kErr: e.kErr, ...extra });

      // prompt estimator: ?prompt=<the user's request>. Learns from finished turns only.
      let fromPrompt = null;
      if (p.get('prompt')) {
        const g = guessFromPrompt(promptIndex(finishedTurns(D.turns)), p.get('prompt'));
        // weak match (< 0.3 similarity): take the type from keywords and that type's typical steps
        const close = g && g.confidence >= 0.3;
        const cat = close ? g.cat : keywordCat(p.get('prompt'));
        const e = estimate(D.model, { cat, steps: close ? g.steps : 0, turns: turnsN, ctx });
        fromPrompt = pack(e, { basis: close ? 'similar past prompts' : 'keywords + typical steps for this type', confidence: g ? +g.confidence.toFixed(2) : 0, neighbours: g ? g.neighbours : [], backtest: D.model.promptBacktest });
        if (log) logPrediction(sid, e, ctx, PROMPT_TAG + (label || p.get('prompt')));
      }

      // Claude's own estimate: ?cat=&steps= (if only a prompt is given, this is the prompt estimate)
      const guess = +p.get('steps') || 0, bias = (D.model.stepBias && D.model.stepBias.applied) || 1;
      let out;
      if (p.get('cat') || guess || !fromPrompt) {
        const e = estimate(D.model, { cat: p.get('cat'), steps: guess ? guess * bias : 0, turns: turnsN, ctx });
        if (log) logPrediction(sid, { ...e, steps: guess || e.steps }, ctx, label);
        out = pack(e, { stepsGuessed: guess || null, stepBias: bias });
        if (fromPrompt) out.fromPrompt = fromPrompt;
      } else out = { ...fromPrompt, source: 'prompt' };
      out.fiveNow = D.now && D.now.five;
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(out));
    } catch (err) { res.writeHead(500, { 'content-type': 'text/plain' }); res.end(String(err.stack || err)); }
    return;
  }
  if (url.pathname === '/predict.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    fs.createReadStream(path.join(ROOT, 'predict.js')).pipe(res);
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    fs.createReadStream(path.join(ROOT, 'public', 'index.html')).pipe(res);
    return;
  }
  res.writeHead(404); res.end('not found');
});
server.listen(PORT, '127.0.0.1', () => console.log(`Duet dashboard: http://localhost:${PORT}`));

// Duet predictor v3: per-task-type cost and time model, calibrated to the meter.
//
//  cost of a turn (weighted tokens) = calls x (0.1 x avg context + new tokens per call)
//  % of 5h                         = weighted tokens x k   (k fitted from meter ticks)
//  time                            = calls x seconds per call
//
// The biggest source of error is not knowing how many API calls (steps) a task takes:
// with the step count known, the cost miss drops from ~40% to ~8%. So steps are an input
// (Claude estimates them from its plan); the task type supplies a default when they aren't.
// Error bands come from a backtest: every past turn is predicted from the turns before it.
// Works in node (require) and in the browser (window.DuetPredict).
(function (root) {
const CATS = [
  ['agent', 'Subagent task', ['Agent', 'Task']],
  ['web', 'Web research', ['WebFetch', 'WebSearch']],
  ['edit', 'Edit / write files', ['Edit', 'Write', 'NotebookEdit', 'MultiEdit']],
  ['shell', 'Run commands', ['PowerShell', 'Bash']],
  ['look', 'Read / search files', ['Read', 'Grep', 'Glob']],
  ['chat', 'Answer only', null],
];
const HISTORY = 60;      // recent turns per type used to fit it
const MIN_N = 3;         // below this, a type borrows the all-turns fit
const BACKTEST = 250;    // most recent turns scored
// Until the meter is calibrated: Duet's measured ~0.15% per short step (~20k weighted tokens)
const FALLBACK_K = 0.15 / 20000;

function category(t) {
  for (const [id, , tools] of CATS) if (!tools || tools.some(k => t.tools[k])) return id;
}

function q(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b), i = (s.length - 1) * p, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
const med = a => q(a, 0.5);

// one turn -> the quantities the model is built from (all per API call)
function features(t) {
  const calls = Math.max(1, t.apiCalls);
  return {
    calls,
    nt: Math.max(0, t.wtok - 0.1 * t.cacheRead) / calls,   // everything except re-reading context
    gpc: Math.max(0, t.ctx - t.ctxStart) / calls,           // context growth per call
    spc: t.durationS / calls,
  };
}

function fit(turns) {
  if (!turns.length) return null;
  const f = turns.map(features);
  return { n: turns.length, calls: med(f.map(x => x.calls)), nt: med(f.map(x => x.nt)), gpc: med(f.map(x => x.gpc)), spc: med(f.map(x => x.spc)) };
}

// cost and time of one turn of `calls` API calls starting at context `ctx`
function turnCost(m, ctx, calls) {
  calls = calls || m.calls;
  const growth = m.gpc * calls;
  return { w: calls * (0.1 * (ctx + growth / 2) + m.nt), secs: calls * m.spc, growth };
}

function fitAll(history) {
  const byCat = {};
  for (const t of history) (byCat[t.cat] = byCat[t.cat] || []).push(t);
  const all = fit(history.slice(-HISTORY * 2));
  const models = {};
  for (const [id] of CATS) {
    const h = (byCat[id] || []).slice(-HISTORY);
    models[id] = h.length >= MIN_N ? { ...fit(h), own: true } : all && { ...all, n: h.length, own: false };
  }
  return models;
}

// ---------- calibration: % of limit per weighted token ----------
function cumAt(calls, ts) { // total w of calls with ts <= t (calls carry running total .c)
  let lo = 0, hi = calls.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (calls[m].ts <= ts) lo = m + 1; else hi = m; }
  return lo ? calls[lo - 1].c : 0;
}

// Uses tick moments: the meter crossed a whole % somewhere between the last reading
// before a change and the first reading after it. Between two ticks, usage is exactly
// (difference in %) - only the bracketing calls are uncertain, not +-1% of rounding.
function calibrate(calls, rows, field, resetField) {
  let pts = 0, wtok = 0, err = 0, segs = 0, outside = 0;
  let first = null, last = null; // tick: {v, mid, half}
  const close = () => {
    if (first && last && last.v > first.v) { pts += last.v - first.v; wtok += last.mid - first.mid; err += first.half + last.half; segs++; }
    first = last = null;
  };
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (a[field] == null || b[field] == null || a[resetField] !== b[resetField] || b[field] < a[field]) { close(); continue; }
    const ca = cumAt(calls, a.ts), cb = cumAt(calls, b.ts), d = b[field] - a[field];
    if (d === 0) continue;
    if (cb === ca) { outside += d; close(); continue; } // meter moved with no Claude Code work: other use
    const tick = { v: b[field], mid: (ca + cb) / 2, half: (cb - ca) / 2 };
    if (d > 1) { // several % inside one bracket: usable as an end, not as a clean start
      if (!first) { first = { ...tick }; } else last = tick;
      continue;
    }
    if (!first) first = tick; else last = tick;
  }
  close();
  if (!wtok || !pts) return { k: null, pts, wtok, segs, outside };
  return { k: pts / wtok, pts, wtok, segs, outside, relErr: Math.min(1, err / wtok) };
}

// ---------- backtest ----------
function backtest(turns) {
  const res = [];
  const start = Math.max(MIN_N, turns.length - BACKTEST);
  for (let i = start; i < turns.length; i++) {
    const t = turns[i];
    const m = fitAll(turns.slice(Math.max(0, i - HISTORY * 6), i))[t.cat];
    if (!m || !(t.wtok > 0)) continue;
    const g = turnCost(m, t.ctxStart), k = turnCost(m, t.ctxStart, t.apiCalls); // guessed vs known steps
    if (!(g.w > 0 && k.w > 0)) continue;
    res.push({ cat: t.cat, w: t.wtok, s: t.durationS, gw: g.w, gs: g.secs, kw: k.w, ks: k.secs });
  }
  return res;
}

function bands(res, kind) { // kind: 'g' = steps guessed from task type, 'k' = steps known
  const pw = r => r[kind + 'w'], ps = r => r[kind + 's'];
  const rw = res.map(r => r.w / pw(r)), rsR = res.filter(r => ps(r) > 0 && r.s > 0), rs = rsR.map(r => r.s / ps(r));
  return {
    n: res.length,
    w: rw.length >= 5 ? [q(rw, 0.2), q(rw, 0.8)] : [0.5, 2],
    s: rs.length >= 5 ? [q(rs, 0.2), q(rs, 0.8)] : [0.5, 2],
    errW: res.length ? med(res.map(r => Math.abs(r.w - pw(r)) / pw(r))) : null,
    errSecs: res.length ? med(res.map(r => Math.abs(r.s - ps(r)))) : null,
  };
}

function buildModel(turns, calls, limits) {
  turns = turns.filter(t => t.apiCalls > 0);
  for (const t of turns) t.cat = category(t);
  let c = 0; const cum = calls.map(x => ({ ts: x.ts, c: (c += x.w) }));
  const models = fitAll(turns);
  const bt = backtest(turns);
  const overall = bands(bt, 'g'), known = bands(bt, 'k');
  const recent = turns.slice(-HISTORY * 4);
  const cats = CATS.map(([id, label]) => {
    const mine = bt.filter(r => r.cat === id);
    const b = mine.length >= 5 ? bands(mine, 'g') : { ...overall, n: mine.length, borrowed: true };
    return { id, label, share: recent.length ? recent.filter(t => t.cat === id).length / recent.length : 0, count: turns.filter(t => t.cat === id).length, model: models[id], band: b };
  }).filter(x => x.model).sort((a, b) => b.share - a.share);
  return { cats, overall, known, k5: calibrate(cum, limits, 'five', 'fiveResets'), kWeek: calibrate(cum, limits, 'week', 'weekResets'), version: 3 };
}

// ---------- the prediction itself ----------
// opts: {cat, steps (API calls per turn, optional), turns (default 1), ctx (tokens)}
function estimate(M, opts) {
  const cat = M.cats.find(c => c.id === opts.cat) || M.cats[0];
  const turns = Math.max(1, opts.turns || 1), stepsKnown = opts.steps > 0;
  let w = 0, secs = 0, ctx = opts.ctx || 0;
  for (let i = 0; i < turns; i++) { const r = turnCost(cat.model, ctx, stepsKnown ? opts.steps : null); w += r.w; secs += r.secs; ctx += r.growth; }
  const b = stepsKnown ? M.known : cat.band;
  const cal = M.k5 && M.k5.k, k = cal || FALLBACK_K, kErr = cal ? M.k5.relErr : 0.5;
  const kw = M.kWeek && M.kWeek.k;
  return {
    cat, turns, steps: stepsKnown ? opts.steps : cat.model.calls, stepsKnown, ctxAfter: ctx, w,
    pct: w * k, lo: w * b.w[0] * k * (1 - kErr), hi: w * b.w[1] * k * (1 + kErr),
    week: kw ? w * kw : null,
    secs, slo: secs * b.s[0], shi: secs * b.s[1],
    calibrated: !!cal, kErr, band: b,
  };
}

// ---------- prompt -> task type and steps ----------
// Nearest neighbours over past prompts (TF-IDF cosine on words). The k most similar
// finished turns vote on the task type; their API-call counts give the step estimate
// (similarity-weighted median). No match -> null, and the caller falls back to cat/steps.
const STOP = new Set('the and for you your that this with can are was but not have from what will just then them they there their its into out about also make made want need like get got one all any how why use when which please could would should now let lets yes'.split(' '));
const words = s => ((s || '').toLowerCase().replace(/<[^>]+>/g, ' ').match(/[a-z0-9][a-z0-9_.-]{2,}/g) || []).filter(w => !STOP.has(w));

function promptIndex(turns) {
  const docs = turns.filter(t => t.prompt && t.apiCalls > 0).map(t => ({ t, w: words(t.prompt) })).filter(d => d.w.length);
  const df = {};
  for (const d of docs) for (const w of new Set(d.w)) df[w] = (df[w] || 0) + 1;
  const idf = w => Math.log((docs.length + 1) / ((df[w] || 0) + 1)) + 1;
  const vec = ws => { const v = {}; for (const w of ws) v[w] = (v[w] || 0) + idf(w); let n = 0; for (const k in v) n += v[k] * v[k]; return { v, n: Math.sqrt(n) || 1 }; };
  for (const d of docs) d.vec = vec(d.w);
  return { docs, vec, size: docs.length };
}

function guessFromPrompt(index, prompt, k = 5, minSim = 0.12) {
  const ws = words(prompt);
  if (!ws.length || !index.docs.length) return null;
  const qv = index.vec(ws);
  const hits = index.docs.map(d => {
    let dot = 0; for (const w in qv.v) if (d.vec.v[w]) dot += qv.v[w] * d.vec.v[w];
    return { t: d.t, sim: dot / (qv.n * d.vec.n) };
  }).filter(h => h.sim >= minSim).sort((a, b) => b.sim - a.sim).slice(0, k);
  if (!hits.length) return null;
  const votes = {};
  for (const h of hits) votes[h.t.cat] = (votes[h.t.cat] || 0) + h.sim;
  const cat = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
  const pts = hits.map(h => [h.t.apiCalls, h.sim]).sort((a, b) => a[0] - b[0]);
  const half = pts.reduce((a, p) => a + p[1], 0) / 2;
  let acc = 0, steps = pts[pts.length - 1][0];
  for (const [s, w] of pts) { acc += w; if (acc >= half) { steps = s; break; } }
  return {
    cat, steps, confidence: hits[0].sim,
    neighbours: hits.map(h => ({ sim: +h.sim.toFixed(2), cat: h.t.cat, steps: h.t.apiCalls, secs: Math.round(h.t.durationS || 0), prompt: h.t.prompt.slice(0, 60) })),
  };
}

// Fallback when no past prompt is close: task type from keywords (first rule that matches wins).
const KEYWORDS = [
  ['agent', /\b(sub-?agents?|in parallel|fan out)\b/],
  ['web', /\b(research|web ?search|search (the )?(web|online)|look up|online|latest|news|prices?|https?:\/\/|website)\b/],
  ['edit', /\b(make|create|build|write|add|fix|implement|refactor|rename|change|update|generate|animation|page|script|app|game|component|function|feature)\b/],
  ['shell', /\b(run|install|push|commit|deploy|restart|start|test|npm|git|build|status)\b/],
  ['look', /\b(read|find|where|grep|summari[sz]e|review|explain (the|this) (code|file))\b/],
];
function keywordCat(prompt) {
  const p = (prompt || '').toLowerCase();
  for (const [id, re] of KEYWORDS) if (re.test(p)) return id;
  return 'chat';
}

// ---------- browser mode: claude.ai replies (precise-mode calibration, Opus 5.5 Medium) ----------
// % of 5h per reply, fitted by browser-calibration/fit.js from results.csv. Refit and paste after new runs.
// lo/hi = observed range ±0.05 (the 0.1% reading resolution). secs = rough reply time seen while measuring.
const BROWSER_COSTS = {"short":{"label":"Short answer (1-3 sentences)","n":11,"pct":0.5,"lo":0.35,"hi":0.65,"sd":0.06},"followup":{"label":"Follow-up in the same chat (refit on 30 logged real turns, 2026-12-12)","n":30,"pct":0.1,"lo":0,"hi":0.4,"sd":0.1},"driver":{"label":"One step of a driver session (~45-75k context)","n":22,"pct":0.21,"lo":0.05,"hi":0.35,"sd":0.05},"animation":{"label":"How/why answer with a ready-made animation","n":3,"pct":0.6,"lo":0.55,"hi":0.65,"sd":0},"code":{"label":"~120-line code reply","n":5,"pct":0.6,"lo":0.45,"hi":0.75,"sd":0.07},"long":{"label":"~600-word answer","n":3,"pct":0.57,"lo":0.45,"hi":0.75,"sd":0.12},"web":{"label":"Answer with 3 web searches","n":12,"pct":0.89,"lo":0.65,"hi":1.15,"sd":0.12},"artifact":{"label":"Small HTML artifact","n":8,"pct":1.37,"lo":1.05,"hi":1.95,"sd":0.25},"read":{"label":"Read 1 repo file + summary","n":3,"pct":0.6,"lo":0.45,"hi":0.75,"sd":0.1},"motion":{"label":"15-s animation (Motion type) incl. repo lookup","n":3,"pct":4.27,"lo":3.15,"hi":6.15,"sd":1.59},"recall":{"label":"Show my existing X, memory + past-chat search off (asks or reuses, no build)","n":3,"pct":0.87,"lo":0.65,"hi":1.25,"sd":0.29}};
const BROWSER_SECS = { recall: 70, short: 15, followup: 10, animation: 25, long: 40, code: 40, web: 45, read: 40, artifact: 70, motion: 475, driver: 10, resume: 115, repoedit: 55, openbuild: 1515 };
// browserEstimate({ type: 'web', units: 2, followups: 1, driverSteps: 3 })
// units = fresh-chat replies of that type; followups = short follow-ups in the same chat;
// driverSteps = steps of a Claude session driving the browser (0 if a person types).
function browserEstimate({ type = 'short', units = 1, followups = 0, driverSteps = 0 } = {}) {
  const c = BROWSER_COSTS[type];
  if (!c) throw new Error('unknown browser type: ' + type + ' (one of ' + Object.keys(BROWSER_COSTS).join(', ') + ')');
  const parts = [[c, units], [BROWSER_COSTS.followup, followups], [BROWSER_COSTS.driver, driverSteps]].filter(([, n]) => n > 0);
  const sum = k => +parts.reduce((a, [x, n]) => a + x[k] * n, 0).toFixed(2);
  const secs = units * BROWSER_SECS[type] + followups * BROWSER_SECS.followup + driverSteps * BROWSER_SECS.driver;
  return { mode: 'browser', type, label: c.label, units, followups, driverSteps, pct: sum('pct'), lo: sum('lo'), hi: sum('hi'), secs, n: c.n };
}

// ---------- browser mode from a prompt: cost triggers → reply seconds → % via the time model ----------
// Each trigger adds the seconds that kind of work took while measuring (fit.js time_model turns seconds into %).
const BROWSER_TIME = { a: 0.302, b: 0.01105, mae: 0.142, n: 50 };   // refit: browser-costs.json time_model
const TRIGGERS = [
  // [name, regex, seconds added, reply type it implies]
  ['recall',   /^(show( me)?|pull up|recall)\b(?!\s+(me\s+)?(how|why|what)\b)(?!.{0,40}\b(new|make|build|create|draw)\b).{0,60}\b(artifact|animation|ver|version|page|mockup|gif|art|my)\b/i, 55, 'recall'],   // show MY existing thing: found via past chats, not built (n=3, real prompts)
  ['resume',   /\b(resume|resuming|pick up where|where (did )?we (leave|left) off|carry on from|continue from)\b|\b(read|from|per|check)\b.{0,15}\bhandoff/i, 100, 'resume'],   // read the repo handoff, then summarise or continue (not measured yet)
  ['openbuild',/\b(expand|extend|build out|flesh out|add (more )?(features|levels|content|systems))\b.{0,40}\b(my|the|our)\b.{0,30}\b(game|app|site|project|mod)\b/i, 1500, 'openbuild'],   // open-ended build on a whole project: likely 20%+ (R01)
  ['repoedit', /\b(edit|update|fix|change|rename|refactor|add)\b.{0,50}\b(repo|repository|handoff|readme|\.md|\.js|branch|(my|the|our) (file|code))\b|\b(commit|push)\b(?!.{0,5}\bbutton)/i, 40, 'repoedit'],   // change files in a repo and push: T01 turn 4 = 0.7 incl. ~0.2 readings (was 150 s ≈ 2.1%)
  ['motion',   /\b(animat\w*|video|film|movie|motion|cartoon)\b/i, 460, 'motion'],   // 3 films: 540, 420, ~460 s
  ['artifact', /\b(artifact|page|calculator|widget|dashboard|app|tool|game|site|website)\b/i, 55, 'artifact'],
  ['code',     /\b(code block|lines of|write\b.{0,40}\b(javascript|python|code|script|function|class|program))/i, 25, 'code'],
  ['repo',     /\b(repo|repository|github|readme)\b|\.md\b/i, 25, 'read'],
  ['long',     /\b(essay|in detail|report|article)\b|\b([3-9]\d{2}|\d{4,})\s*words/i, 25, 'long'],
  ['howwhy',   /^(how|why)\b|\b(how does|how do|why do|why does|explain)\b/i, 10, 'animation'],
];
const WEB = /\b(web search\w*|search\w*|latest|current\w*|this year|today|news|recent|price|newest|record)\b/i;
const ABOUT = /\b(where (did )?we (leave|left) off|left off|status of|progress on|how('s| is)\b.{0,30}\bgoing|what (did|have) (we|you) (do|done|make|made)|work on (the|my|our)|(talk|tell me|ask) about)\b/i;   // asking ABOUT a film, not asking for one
const TYPE_ORDER = ['recall', 'openbuild', 'resume', 'motion', 'repoedit', 'artifact', 'web', 'code', 'read', 'long', 'animation'];
// T01 lessons (2026-12-11): ctxK = chat context in k tokens (a follow-up in a long chat costs more than in a short one);
// tracker = true adds the two usage readings each tracked turn takes (~0.2).
const LONGCHAT = { from: 40, perK: 0.001 }, TRACKER_READS = 0.2;   // 2026-12-12 logger refit: follow-ups at 100–135k still cost 0.1–0.2 (was 0.004/k from one T01 turn incl. readings)
function browserFromPrompt(prompt = '', { followup = false, ctxK = 0, tracker = false } = {}) {
  const hits = [];
  prompt = prompt.replace(/\bno (artifacts?|tools?|code|web|search\w*|files?)\b/gi, '');               // "no artifact, no tools" is not a trigger
  const brief = /\b(one|a single|1|exactly one)[ -]sentence|\bbriefly\b/i.test(prompt);
  let secs = followup ? 10 : 15;
  for (const [name, re, add] of TRIGGERS) {
    if (brief && (name === 'howwhy' || name === 'long')) continue;                       // a one-sentence answer stays short
    if (name === 'motion' && ABOUT.test(prompt) && !/\b(make|create|build|draw|render|animate)\b/i.test(prompt)) continue;
    if (re.test(prompt)) { hits.push(name); secs += add; }
  }
  if (hits.includes('recall')) { const keep = ['recall']; hits.forEach(h => h.startsWith('web') && keep.push(h)); hits.length = 0; hits.push(...keep); secs = 70; }  // no build
  if (hits.includes('repoedit') && hits.includes('repo')) secs -= 25;                 // an edit already includes reading the repo
  if (hits.includes('repoedit') && /\b(re)?(build|make|create|draw|render)\b/i.test(prompt) && hits.some(h => h === 'artifact' || h === 'motion')) { hits.splice(hits.indexOf('repoedit'), 1); secs -= 40; }   // T01: 'rebuild … artifact … upload/push' is a build, not a repo edit
  if (hits.includes('openbuild')) { secs = 15 + 1500; hits.splice(0, hits.length, 'openbuild'); }   // the build swamps everything else
  if (hits.includes('motion')) secs -= hits.includes('artifact') ? 55 : 0;            // a film already includes its page
  if (hits.includes('artifact') && hits.includes('code')) secs -= 25;                  // an artifact already includes its code
  if (WEB.test(prompt)) { const n = +(prompt.match(/(\d+)\s*(web )?searches/i) || [])[1] || 3; hits.push(`web×${n}`); secs += 10 * n; }
  const implied = hits.map(h => h.startsWith('web') ? 'web' : TRIGGERS.find(([n]) => n === h)[3]);
  const type = TYPE_ORDER.find(t => implied.includes(t)) || (followup ? 'followup' : 'short');
  // hybrid: the measured mean for the detected type (when n ≥ 3) + time-model % for any extra work beyond that type's usual time
  const c = BROWSER_COSTS[type], extra = BROWSER_TIME.b * (secs - BROWSER_SECS[type]);
  const measured = c && c.n >= 3;
  let pct = measured ? c.pct + extra : BROWSER_TIME.a + BROWSER_TIME.b * secs;
  const chat = followup && ctxK > LONGCHAT.from ? LONGCHAT.perK * (ctxK - LONGCHAT.from) : 0;   // long-chat surcharge (T01 turn 3: 0.4 at ~75k vs 0.12)
  const pct0 = pct; pct += chat + (tracker ? TRACKER_READS : 0);
  const spread = measured ? Math.max(0.15, c.hi - c.pct, c.pct - c.lo) : Math.max(0.15, 0.4 * pct);   // few runs → ±40%
  return { mode: 'browser', from: 'prompt', type, triggers: hits, secs, chat: +chat.toFixed(2), reads: tracker ? TRACKER_READS : 0, pct: +pct.toFixed(2), lo: +Math.max(type === 'followup' ? 0 : 0.05, pct - spread).toFixed(2), hi: +(pct + spread).toFixed(2) };
}

const api = { browserFromPrompt, BROWSER_TIME, buildModel, estimate, category, CATS, FALLBACK_K, promptIndex, guessFromPrompt, keywordCat, browserEstimate, BROWSER_COSTS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DuetPredict = api;
})(typeof window !== 'undefined' ? window : globalThis);

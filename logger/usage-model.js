// Duet usage model: predicts what share of the 5-hour limit a claude.ai prompt will use, before it is sent.
// Built like Duet-ETA's eta-model.js: one file for the page (browser), the logger userscript (copied in by
// logger/sync.js) and node tools.
// Method: each prompt gets a KIND from fixed keywords (the same groups the logger records; no prompt text kept).
// The estimate for a kind starts from a prior (the calibration table measured 2026-12-11) and moves toward
// the user's own logged turns of that kind as they pile up (weight n/(n+K)). The range is the 20th–80th
// percentile of those turns, blended the same way, always covering the median of your own turns, and never
// narrower than ±0.1 (readings move in 0.1 steps).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UsageModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MODEL_V = '1';
  const K = 4;  // own turns needed before they outweigh the prior
  // Priors, % of the 5-hour limit: [estimate, low, high]. From the calibration table (meter/predict.js BROWSER_COSTS).
  const PRIORS = {
    followup:  [0.12, 0.05, 0.25],  // follow-up in the same chat
    short:     [0.5, 0.35, 0.65],   // first message, short answer
    repo_open: [0.6, 0.45, 0.75],   // first message that opens a repo
    read:      [0.6, 0.45, 0.75],   // follow-up that reads the repo
    recall:    [0.87, 0.65, 1.25],  // show my existing thing
    web:       [0.89, 0.65, 1.15],  // answer with web searches
    code:      [0.6, 0.45, 0.75],   // code reply
    artifact:  [1.37, 1.05, 1.95],  // small HTML artifact / page
    build:     [1.37, 1.05, 1.95],  // build or make something
    motion:    [4.27, 3.15, 6.15],  // animated film
  };
  const KINDS = Object.keys(PRIORS);
  const NAMES = { followup: 'Reply in an ongoing chat', short: 'Question in a new chat', repo_open: 'Opening a code project', read: 'Reading a code project',
    recall: 'Bringing back earlier work', web: 'Web search', code: 'Code', artifact: 'Web page or document', build: 'Making something', motion: 'Animation or video' };
  // Same keyword groups as logger/duet-logger.user.js
  const VERBS = {
    build: /\b(build|make|create|draw|design|generate|write)\b/i, film: /\b(animation|animate|film|video|motion)\b/i,
    artifact: /\b(artifact|page|site|dashboard|deck|slides|doc)\b/i, web: /\b(search|look up|latest|news|price|find out)\b/i,
    code: /\b(code|script|function|bug|fix|debug|refactor)\b/i, repo: /\b(repo|handoff|commit|push|branch|github)\b/i,
    resume: /\b(resume|continue|where we left|pick up)\b/i, explain: /\b(explain|why|how does|what is)\b/i,
    edit: /\b(edit|change|update|rename|tweak)\b/i, recall: /\b(show|pull up|recall|find)\b.*\b(my|the)\b/i,
  };
  const verbsOf = text => Object.keys(VERBS).filter(k => VERBS[k].test(text || '')).join(' ');
  // Same kinds as logger/score.js
  function kind(verbs, first) {
    const v = new Set((verbs || '').split(' ').filter(Boolean));
    if (v.has('build') || v.has('film')) return v.has('film') ? 'motion' : 'build';
    if (v.has('artifact')) return 'artifact';
    if (v.has('web')) return 'web';
    if (v.has('code')) return 'code';
    if (v.has('repo') || v.has('resume')) return first ? 'repo_open' : 'read';
    if (v.has('recall')) return 'recall';
    return first ? 'short' : 'followup';
  }
  const rowKind = r => kind(r.verbs, String(r.turn) === '1');  // CSV rows hold strings, the userscript's own rows numbers
  // A logged turn with a real cost: no 5-hour reset, not cut short by the next send.
  const usable = r => r && r.cost !== '' && r.cost != null && !isNaN(+r.cost) && String(r.reset) === '0' && !/\bcut=1\b/.test(r.tags || '');
  const pct = (s, p) => { if (!s.length) return null; const i = (s.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return s[a] + (s[b] - s[a]) * (i - a); };
  // f: {verbs, first, ctxK} or {kind, first, ctxK}. rows: logger.csv rows. Returns {pct, lo, hi, kind, n, chat}.
  function predict(f, rows) {
    const k = f.kind || kind(f.verbs, f.first);
    const own = (rows || []).filter(r => usable(r) && rowKind(r) === k).map(r => +r.cost).sort((a, b) => a - b);
    const n = own.length, w = n / (n + K);
    const chat = !f.first && +f.ctxK > 40 ? 0.004 * (+f.ctxK - 40) : 0;  // long-chat add-on, prior only (own turns already include it)
    const P = PRIORS[k].map(x => x + chat);
    const mix = (prior, p) => n ? (1 - w) * prior + w * pct(own, p) : prior;
    let est = mix(P[0], 0.5), lo = mix(P[1], 0.2), hi = mix(P[2], 0.8);
    if (n) { const m = pct(own, 0.5); lo = Math.min(lo, m); hi = Math.max(hi, m); }  // the range always covers your own typical turn
    lo = Math.max(0, Math.min(lo, est - 0.1)); hi = Math.max(hi, est + 0.1);
    const r2 = x => +x.toFixed(2);
    return { pct: r2(est), lo: r2(lo), hi: r2(hi), kind: k, n, chat: r2(chat) };
  }
  // From the prompt text itself (the page's Try-it box). Nothing is kept.
  const fromPrompt = (text, opts, rows) => predict({ verbs: verbsOf(text), first: !(opts && opts.followup), ctxK: (opts && opts.ctxK) || 0 }, rows);
  return { MODEL_V, K, PRIORS, KINDS, NAMES, VERBS, verbsOf, kind, rowKind, usable, predict, fromPrompt };
});

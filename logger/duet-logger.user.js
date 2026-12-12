// ==UserScript==
// @name         Duet usage logger
// @namespace    duet
// @version      0.3.2
// @updateURL    https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js
// @downloadURL  https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js
// @description  Logs the cost of every claude.ai prompt (5h and weekly usage before/after, chat size, pause, steps, reply size) and every weekly tick. No Claude steps, no usage.
// @match        https://claude.ai/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_download
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// ==/UserScript==
// Phase 1 of predictive-system-plan.md. Prompt TEXT stays in this browser (GM storage) for
// nearest-prompt matching later; the CSV export holds numbers and fixed keywords only and is
// what goes to the repo (browser-calibration/logger.csv via logger/import.js).

(() => {
  'use strict';
  const V = '0.3.2';
  const START_CTX_K = 38;          // fixed start of a chat (system prompt + tools), see the plan
  const IDLE_POLL_MS = 60_000;     // idle reading, to spot usage from other devices
  const AFTER_WAITS = [3_000, 12_000];
  const COLS = ['id', 'v', 'date', 'time', 'chat', 'turn', 'model', 'ctx_k', 'pause_min', 'cold', 'before', 'after',
    'cost', 'late_delta', 'secs', 'steps_est', 'reply_chars', 'artifact', 'attachments', 'prompt_chars',
    'prompt_words', 'verbs', 'has_url', 'question', 'other_usage', 'reset', 'tags', 'w_before', 'w_after', 'w_cost',
    'est_pct', 'est_lo', 'est_hi', 'est_kind'];  // v0.2.0: the estimate shown at send
  // v0.1.3: weekly usage is its own track. It moves in steps that take many turns, so a turn's
  // w_cost is usually 0; the weekly log gets one row per weekly tick with the 5h usage and turns behind it.
  const WCOLS = ['id', 'v', 'date', 'time', 'w_from', 'w_to', 'w_delta', 'five_used', 'turns', 'chats', 'mins',
    'five_per_w', 'other_usage', 'reset'];
  const VERBS = {
    build: /\b(build|make|create|draw|design|generate|write)\b/i, film: /\b(animation|animate|film|video|motion)\b/i,
    artifact: /\b(artifact|page|site|dashboard|deck|slides|doc)\b/i, web: /\b(search|look up|latest|news|price|find out)\b/i,
    code: /\b(code|script|function|bug|fix|debug|refactor)\b/i, repo: /\b(repo|handoff|commit|push|branch|github)\b/i,
    resume: /\b(resume|continue|where we left|pick up)\b/i, explain: /\b(explain|why|how does|what is)\b/i,
    edit: /\b(edit|change|update|rename|tweak)\b/i, recall: /\b(show|pull up|recall|find)\b.*\b(my|the)\b/i,
  };

  // ---------- storage ----------
  const get = (k, d) => { try { return GM_getValue(k, d); } catch { return d; } };
  const set = (k, v) => { try { GM_setValue(k, v); } catch {} };
  const rows = () => get('rows', []);
  const texts = () => get('texts', {});
  const state = get('state', { lastSend: {}, turns: {}, idle: [] });
  const saveState = () => set('state', state);

  // ---------- usage endpoint ----------
  let org = get('org', null);
  async function getOrg() {
    if (org) return org;
    const r = await fetch('/api/organizations', { credentials: 'include' });
    const list = await r.json();
    const pick = list.find(o => (o.capabilities || []).includes('chat')) || list[0];
    org = pick && pick.uuid; set('org', org);
    return org;
  }
  async function reading() {
    try {
      const id = await getOrg();
      const r = await fetch(`/api/organizations/${id}/usage`, { credentials: 'include' });
      if (!r.ok) { if (r.status === 403 || r.status === 404) { org = null; set('org', null); } return null; }
      const u = await r.json(), f = u.five_hour || {}, w = u.seven_day || {};
      const pct = f.utilization_precise ?? f.utilization;
      if (pct == null) return null;  // field gone: stop cleanly (plan, risks)
      const wk = w.utilization_precise ?? w.utilization;
      const out = { pct: +pct, resets: f.resets_at || '', week: wk == null ? null : +wk, wresets: w.resets_at || '', t: Date.now() };
      observe(out);
      return out;
    } catch { return null; }
  }

  // ---------- weekly track (v0.1.3) ----------
  // Every reading (turn before/after, idle poll) goes through observe(). Between weekly ticks it adds
  // up the 5h usage spent (from ANY device: the 5h figure is account-wide) and the turns sent here.
  // State lives in GM storage, so several open tabs share one tally instead of counting twice.
  const jumpBy = (a, b, ms) => { const x = Date.parse(a), y = Date.parse(b); return isFinite(x) && isFinite(y) && Math.abs(y - x) > ms; };
  const wrows = () => get('wrows', []);
  let lastTick = null;
  function observe(r) {
    if (r.week == null) return;
    const wk = get('wk', null);
    if (!wk) { set('wk', { w: r.week, wresets: r.wresets, last5: r.pct, resets5: r.resets, five: 0, turns: 0, chats: [], since: r.t, other: 0 }); return; }
    // 5h spent since the last reading: a 5h reset counts the new window's usage from 0
    const fell = r.pct < wk.last5 - 0.05 || jumpBy(wk.resets5, r.resets, 30 * 60000);
    const add = fell ? r.pct : Math.max(0, r.pct - wk.last5);
    wk.five += add;
    // v0.2.2: one long span (since install or the last weekly reset) for the 5h→weekly rate. Single ticks are
    // 0.1-step noise (ratios 1–12); over a span of several weekly points the rounding error shrinks to a few %.
    const sp = get('wspan', null) || { w0: wk.w, five: 0 };
    sp.five += add; set('wspan', sp);
    wk.last5 = r.pct; wk.resets5 = r.resets;
    if (Math.abs(r.week - wk.w) >= 0.01) {
      const wreset = r.week < wk.w - 0.05 || jumpBy(wk.wresets, r.wresets, 24 * 3600000) ? 1 : 0;
      if (wreset) set('wspan', { w0: r.week, five: 0 });
      const d = new Date(r.t), delta = +(r.week - wk.w).toFixed(2);
      const row = {
        id: d.toISOString().slice(0, 19).replace(/[-:T]/g, ''), v: V, date: d.toISOString().slice(0, 10), time: d.toTimeString().slice(0, 5),
        w_from: wk.w, w_to: r.week, w_delta: wreset ? '' : delta, five_used: +wk.five.toFixed(2), turns: wk.turns,
        chats: wk.chats.length, mins: Math.round((r.t - wk.since) / 60000),
        five_per_w: !wreset && delta > 0 ? +(wk.five / delta).toFixed(2) : '', other_usage: wk.other ? 1 : 0, reset: wreset,
      };
      const all = wrows();
      if (!all.some(x => x.w_from === row.w_from && x.w_to === row.w_to)) { all.push(row); set('wrows', all); }  // two tabs, one tick
      lastTick = row;
      Object.assign(wk, { w: r.week, wresets: r.wresets, five: 0, turns: 0, chats: [], since: r.t, other: 0 });
    }
    set('wk', wk);
  }
  function weeklyTurn(chat) {  // count a sent turn toward the running weekly tally
    const wk = get('wk', null); if (!wk) return;
    wk.turns++; if (!wk.chats.includes(chat)) wk.chats.push(chat); set('wk', wk);
  }
  function weeklyOther() { const wk = get('wk', null); if (wk) { wk.other = 1; set('wk', wk); } }

  // ---------- page reading ----------
  const chatId = () => (location.pathname.match(/\/chat\/([\w-]+)/) || [])[1] || 'new';
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36).slice(0, 6); };
  // v0.1.5: the page can hold several text boxes (hidden ones too), so take the one being typed in,
  // else the visible one nearest a Send button, else the largest visible one.
  const EDIT = 'div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"], [contenteditable="true"], textarea';
  const shown = el => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  const composer = (hint) => {
    const a = (hint && hint.closest && hint.closest(EDIT)) || (document.activeElement && document.activeElement.closest && document.activeElement.closest(EDIT));
    if (a) return a;
    const all = [...document.querySelectorAll(EDIT)].filter(shown);
    const send = document.querySelector('button[aria-label*="Send" i]');
    const near = send && all.find(el => { const f = send.closest('fieldset, form'); return f && f.contains(el); });
    if (near) return near;
    return all.sort((x, y) => y.clientWidth * y.clientHeight - x.clientWidth * x.clientHeight)[0] || null;
  };
  const streaming = () => !!document.querySelector('button[aria-label*="Stop" i], [data-is-streaming="true"]');
  const chatChars = () => (document.querySelector('main') || document.body).innerText.length;
  const model = () => {
    const b = document.querySelector('[data-testid="model-selector-dropdown"], button[aria-label*="model" i]');
    return b ? b.innerText.trim().replace(/[^\w. -]/g, '').slice(0, 30) : '';
  };
  const attachments = (box = composer()) => {
    if (!box) return 0;
    const form = box.closest('fieldset, form') || box.parentElement?.parentElement?.parentElement;
    return form ? form.querySelectorAll('[data-testid*="file" i], [data-testid*="attachment" i], img[alt]').length : 0;
  };
  const replies = () => document.querySelectorAll('[data-is-streaming], .font-claude-message, [data-testid="assistant-message"]');
  // at = index of this turn's reply (replies before the send = n0); -1 = newest
  function lastReply(at = -1) { const all = replies(); return (at < 0 ? all[all.length - 1] : all[at]) || null; }
  const TOOL_LINE = /^(used|ran|read|searched|fetched|created|edited|wrote|viewed|loaded|called|navigat|clicked|took|opened|published|copied|listed)\b/i;
  const replyStats = () => replyStatsAt(-1);
  function replyStatsAt(at) {
    const el = lastReply(at); if (!el) return { chars: 0, steps: '', artifact: 0 };
    const lines = el.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    const toolLines = lines.filter(l => l.length < 120 && TOOL_LINE.test(l)).length;
    const toolEls = el.querySelectorAll('[data-testid*="tool" i]').length;
    const artifact = el.querySelector('a[href*="/artifact/"], iframe, [data-testid*="artifact" i]') ? 1 : 0;
    return { chars: el.innerText.length, steps: Math.max(toolLines, toolEls) + 1, artifact };
  }
  const features = text => ({
    prompt_chars: text.length,
    prompt_words: text.split(/\s+/).filter(Boolean).length,
    verbs: Object.keys(VERBS).filter(k => VERBS[k].test(text)).join(' '),
    has_url: /https?:\/\//.test(text) ? 1 : 0,
    question: /\?\s*$/.test(text.trim()) ? 1 : 0,
  });

  // ---------- conversation data (v0.1.2): real context size and tool steps ----------
  // The page hides tool outputs, so page text badly undercounts context (v0.1.0/0.1.1 read a flat 38k)
  // and tool rows aren't plain text lines (steps_est read 1). claude.ai's own conversation data has both.
  // v0.1.4: a turn cut short by a quick next send finds its own reply in the data: its prompt is the newest
  // human message, or the one before it once the next prompt (nextText) has landed. A reply still
  // streaming gives the steps so far (tag part=1).
  async function convPath() {
    const id = chatId(); if (id === 'new') return null;
    const o = await getOrg();
    const r = await fetch(`/api/organizations/${o}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: 'include' });
    if (!r.ok) return null;
    const j = await r.json(), msgs = j.chat_messages || [];
    let path = msgs;
    const by = new Map(msgs.map(m => [m.uuid, m]));
    if (j.current_leaf_message_uuid && by.has(j.current_leaf_message_uuid)) {
      path = []; let m = by.get(j.current_leaf_message_uuid), guard = 0;
      while (m && guard++ < 5000) { path.unshift(m); m = by.get(m.parent_message_uuid); }
    }
    return path;
  }
  const said = m => (Array.isArray(m.content) ? m.content.filter(b => b && b.type === 'text').map(b => b.text || '').join('') : (m.text || '')).trim();
  async function convStatsCut(ownText, nextText) {
    try {
      // v0.1.8: match the PAIR (this prompt, then the prompt that cut it) from the end. v0.1.7 matched the cutting
      // prompt alone, so when it hadn't landed in the data yet an OLDER identical prompt matched (a files-only send
      // has empty text, like every earlier files-only send) and the turn took a much older reply (1pi3tk turn 5).
      // Retry a few times while the cutting prompt lands; then fall back to the newest prompt equal to this one.
      const own = (ownText || '').trim(), nxt = nextText == null ? null : nextText.trim();
      let path = null, hs = [], pi = null;
      for (let tries = 0; tries < 4 && pi == null; tries++) {
        if (tries) await sleep(1500);
        path = await convPath(); if (!path || !path.length) return null;
        hs = path.map((m, i) => m.sender === 'human' ? i : -1).filter(i => i >= 0);
        if (!hs.length) return null;
        if (nxt == null) { pi = hs[hs.length - 1]; break; }
        for (let k = hs.length - 1; k > 0 && k >= hs.length - 4; k--)
          if (said(path[hs[k]]) === nxt && said(path[hs[k - 1]]) === own) { pi = hs[k - 1]; break; }
      }
      if (pi == null) for (let k = hs.length - 1; k >= 0; k--) if (said(path[hs[k]]) === own) { pi = hs[k]; break; }
      if (pi == null) return null;
      const reply = path.slice(pi + 1).find((m, k, a) => m.sender === 'assistant' && !a.slice(0, k).some(x => x.sender === 'human'));
      if (!reply) return null;
      const size = m => JSON.stringify(m.content ?? m.text ?? '').length + (m.attachments ? JSON.stringify(m.attachments).length : 0);
      const blocks = Array.isArray(reply.content) ? reply.content : [];
      const steps = blocks.filter(b => b && b.type === 'tool_use').length + 1;
      const text = blocks.filter(b => b && b.type === 'text').reduce((n, b) => n + (b.text || '').length, 0) || (reply.text || '').length;
      const priorChars = path.slice(0, pi).reduce((n, m) => n + size(m), 0);
      return { ctx: Math.round(START_CTX_K + priorChars / 4000), steps, chars: text };
    } catch { return null; }
  }
  async function convStats() {
    try {
      const id = chatId(); if (id === 'new') return null;
      const o = await getOrg();
      const r = await fetch(`/api/organizations/${o}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: 'include' });
      if (!r.ok) return null;
      const j = await r.json(), msgs = j.chat_messages || [];
      if (!msgs.length) return null;
      // follow the current branch (edits/retries make a tree)
      let path = msgs;
      const by = new Map(msgs.map(m => [m.uuid, m]));
      if (j.current_leaf_message_uuid && by.has(j.current_leaf_message_uuid)) {
        path = []; let m = by.get(j.current_leaf_message_uuid), guard = 0;
        while (m && guard++ < 5000) { path.unshift(m); m = by.get(m.parent_message_uuid); }
      }
      const size = m => JSON.stringify(m.content ?? m.text ?? '').length + (m.attachments ? JSON.stringify(m.attachments).length : 0);
      const last = path[path.length - 1];
      if (!last || last.sender !== 'assistant') return null;
      const blocks = Array.isArray(last.content) ? last.content : [];
      const steps = blocks.filter(b => b && b.type === 'tool_use').length + 1;
      const text = blocks.filter(b => b && b.type === 'text').reduce((n, b) => n + (b.text || '').length, 0) || (last.text || '').length;
      const priorChars = path.slice(0, -2).reduce((n, m) => n + size(m), 0);  // everything before this prompt
      return { ctx: Math.round(START_CTX_K + priorChars / 4000), steps, chars: text };
    } catch { return null; }
  }

  // ---------- estimate at send (v0.3.0): logger/usage-model.js, the same model as the site's predictor ----------
  // Each kind starts from its measured prior and moves toward this browser's own logged turns of that kind
  // (weight n/(n+4)); range = 20th–80th percentile, blended. Learns from every turn you log, no download needed.
  // MODEL-START (copied from logger/usage-model.js by node logger/sync.js; edit that file, not this block)
  const UsageModel = (function () {
    const module = { exports: {} };
    // Duet usage model: predicts what share of the 5-hour limit a claude.ai prompt will use, before it is sent.
    // Built like Duet-ETA's eta-model.js: one file for the page (browser), the logger userscript (copied in by
    // logger/sync.js) and node tools.
    // Method: each prompt gets a KIND from fixed keywords (the same groups the logger records; no prompt text kept).
    // The estimate for a kind starts from a prior (the calibration table measured 2026-12-11) and moves toward
    // the user's own logged turns of that kind as they pile up (weight n/(n+K)). The range is the 20th–80th
    // percentile of those turns, blended the same way, always covering the median of your own turns, and never
    // narrower than ±0.1 (readings move in 0.1 steps).
    (function (root, factory) {
      module.exports = factory();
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
    return module.exports;
  })();
  // MODEL-END
  function estimate(verbs, first, ctxK) {
    const e = UsageModel.predict({ verbs, first, ctxK }, rows());
    return { kind: e.kind, pct: e.pct, lo: e.lo, hi: e.hi, n: e.n };
  }
  const TOL = 0.05;  // readings are rounded to 0.1, as in score.js
  let curEst = null;

  // ---------- one turn ----------
  // v0.1.1: a send during a turn no longer gets dropped. It cuts the running turn short
  // (that turn takes its after-reading now and is tagged cut=1), then logs as its own turn.
  let busy = false, lastAfter = null, cut = null, wasCut = false, nextText = null, nextBeforeP = null;
  const wait = ms => new Promise(res => { const t = setTimeout(res, Math.max(0, ms)); cut = () => { clearTimeout(t); wasCut = true; res(); }; });
  // v0.1.6: sends made while a turn is still being logged queue up IN ORDER (v0.1.5 let two waiting sends run at
  // once and overwrite each other). Each send takes its before-reading at the moment it is sent, and a turn that
  // already has a later send waiting is cut at once; nextText = the FIRST send that came after it.
  let chain = Promise.resolve();
  const queued = [];
  function onSend(text) {
    const t0 = Date.now(), attach = lastAttach;
    if (!text.trim() && !attach) return;  // v0.1.4: a send with files and no text is still a turn
    const beforeP = reading();
    if (busy) { if (nextText == null) { nextText = text; nextBeforeP = beforeP; } wasCut = true; if (cut) cut(); }
    queued.push({ text, beforeP });
    chain = chain.then(() => runTurn(text, t0, attach, beforeP)).catch(e => { console.warn('[Duet] turn failed', e); busy = false; });
  }
  async function runTurn(text, t0, attach, beforeP) {
    queued.shift();
    busy = true; cut = null; wasCut = queued.length > 0; nextText = wasCut ? queued[0].text : null; nextBeforeP = wasCut ? queued[0].beforeP : null; paint(null, true);
    const n0 = replies().length;
    const chat = hash(chatId()), feats = features(text);
    const ctx = Math.round(START_CTX_K + chatChars() / 4000);
    const prev = state.lastSend[chat];
    const est = estimate(feats.verbs, chatId() === 'new' || !(state.turns[chat] > 0), ctx); curEst = est; paint(null, true);
    const pause = prev ? (t0 - prev) / 60000 : '';
    const before = await beforeP;
    const idleMoved = state.idle.some(x => t0 - x < 15 * 60000);  // usage moved while nothing was sent
    // wait for the reply: streaming starts, then ends and stays ended for 3 s
    let seen = false, quietSince = 0;
    const started = Date.now();
    if (!wasCut) await new Promise(res => {
      const iv = setInterval(() => {
        const s = streaming();
        if (s) { seen = true; quietSince = 0; }
        else if (seen || Date.now() - started > 20_000) { quietSince ||= Date.now(); if (Date.now() - quietSince > 3_000) { clearInterval(iv); res(); } }
        if (Date.now() - started > 30 * 60_000) { clearInterval(iv); res(); }  // 30-min cap
      }, 500);
      cut = () => { wasCut = true; clearInterval(iv); res(); };
    });
    const secs = Math.round((Date.now() - t0) / 1000);
    const reads = [];
    for (const w of AFTER_WAITS) {
      if (!wasCut) await wait(w - (reads.length ? AFTER_WAITS[reads.length - 1] : 0));
      reads.push(wasCut && nextBeforeP ? (await nextBeforeP) : await reading());  // v0.1.7: cut turn ends at the next send's before-reading, so costs don't overlap
      if (wasCut) break;  // cut short: one reading now, before the next prompt's cost lands
    }
    const after = reads[reads.length - 1], early = reads[0];
    const rs = wasCut ? replyStatsAt(n0) : replyStats();
    // v0.1.4: a cut turn reads its own reply by position (h0) after a short pause, instead of falling back to the page
    const cs = wasCut ? (await sleep(1500), await convStatsCut(text, nextText)) : await convStats();
    const src = cs ? 'api' : 'dom';
    if (chatId() !== 'new') { /* a new chat gets its id once sent */ }
    const chatNow = hash(chatId());
    state.turns[chatNow] = (state.turns[chatNow] || 0) + 1;
    state.lastSend[chatNow] = t0; saveState();
    weeklyTurn(chatNow);
    // v0.1.2: resets_at shifts a little between calls, so v0.1.0/0.1.1 flagged every turn as a reset.
    // A real reset = usage fell, or the reset time jumped by more than 30 minutes.
    const jump = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return isFinite(x) && isFinite(y) && Math.abs(y - x) > 30 * 60000; };
    const reset = before && after && (after.pct < before.pct - 0.05 || jump(before.resets, after.resets)) ? 1 : 0;
    const d = new Date(t0);
    const row = {
      id: `${d.toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${chatNow}`, v: V,
      date: d.toISOString().slice(0, 10), time: d.toTimeString().slice(0, 5),
      chat: chatNow, turn: state.turns[chatNow], model: model(), ctx_k: cs ? cs.ctx : ctx,
      pause_min: pause === '' ? '' : pause.toFixed(1), cold: pause === '' || pause > 5 ? 1 : 0,
      before: before ? before.pct : '', after: after ? after.pct : '',
      cost: before && after && !reset ? +(after.pct - before.pct).toFixed(2) : '',
      late_delta: early && after ? +(after.pct - early.pct).toFixed(2) : '',
      secs, steps_est: cs ? cs.steps : rs.steps, reply_chars: cs ? cs.chars : rs.chars, artifact: rs.artifact, attachments: attach,
      ...feats, other_usage: idleMoved ? 1 : 0, reset,
      tags: [get('tags', ''), wasCut ? 'cut=1' : '', wasCut && cs ? 'part=1' : '', !text.trim() ? 'files_only=1' : '', `src=${src}`].filter(Boolean).join(';'),
      w_before: before && before.week != null ? before.week : '', w_after: after && after.week != null ? after.week : '',
      w_cost: before && after && before.week != null && after.week != null && after.week >= before.week - 0.05
        ? +(after.week - before.week).toFixed(2) : '',
      est_pct: est.pct, est_lo: est.lo, est_hi: est.hi, est_kind: est.kind,
    };
    const all = rows(); all.push(row); set('rows', all);
    const tx = texts(); tx[row.id] = text; set('texts', tx);
    lastAfter = after; cut = null; busy = false; curEst = null; paint(row);
  }
  const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

  // ---------- send detection (capture phase, before the box is cleared) ----------
  let lastAttach = 0;
  const grab = (hint) => { const b = composer(hint); lastAttach = attachments(b); return b ? (b.value ?? b.innerText ?? '') : ''; };
  // v0.1.5: one line per send in the console ([Duet] …) so a missed send can be diagnosed without code
  const sent = (how, text) => { console.info(`[Duet ${V}] send via ${how}: ${text.trim().length} chars, ${lastAttach} file(s)${!text.trim() && !lastAttach ? ' (empty, skipped)' : ''}`); onSend(text); };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    if (!e.target.closest || !e.target.closest(EDIT)) return;
    sent('enter', grab(e.target));
  }, true);
  document.addEventListener('click', e => {
    const btn = e.target.closest('button[aria-label*="Send" i]');
    if (btn && !btn.disabled) sent('button', grab());
  }, true);
  console.info(`[Duet ${V}] loaded`);

  // ---------- idle reading: usage that moves while nothing is sent = other devices ----------
  setInterval(async () => {
    if (busy || document.hidden) return;
    const r = await reading(); if (!r) return;
    if (lastAfter && r.pct - lastAfter.pct >= 0.1) {
      state.idle.push(Date.now()); state.idle = state.idle.slice(-20); saveState();
      weeklyOther();
    }
    lastAfter = r;
  }, IDLE_POLL_MS);

  // ---------- panel ----------
  const csvCell = v => String(v ?? '').replace(/[,\n\r"]/g, ' ');
  const toCsv = (list, cols = COLS) => [cols.join(','), ...list.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n') + '\n';
  function download(name, body, type) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    try { GM_download({ url, name }); } catch { const a = Object.assign(document.createElement('a'), { href: url, download: name }); a.click(); }
  }
  let panel;
  let lastRow = null;
  const fmtP = x => `${(+x).toFixed(1)}%`;
  // v0.2.2: a turn's weekly cost = its 5h cost ÷ (5h points per 1 weekly point). The rate comes from the long span
  // in this browser once weekly has moved 1+ point (5h used ÷ weekly rise); before that, Duet's measured 6.1
  // (2026-12-12: 5h +30.1 vs weekly +4.9 over 1h40m, 6.0–6.3 with the 0.1 rounding).
  const W_RATE_DEFAULT = 6.1;
  function wRate() {
    const sp = get('wspan', null), wk = get('wk', null);
    if (sp && wk && wk.w - sp.w0 >= 1 && sp.five > 0) return { r: sp.five / (wk.w - sp.w0), own: true, lo: sp.five / (wk.w - sp.w0 + 0.1), hi: sp.five / (wk.w - sp.w0 - 0.1) };
    return { r: W_RATE_DEFAULT, own: false };
  }
  const fmtW = x => x >= 0.095 ? x.toFixed(1) : x >= 0.0095 ? x.toFixed(2) : x > 0 ? '<0.01' : '0';
  // v0.3.1: import reminder. Imports are the only step that uses Claude usage, so the box asks for one only
  // when it is worth it: 25+ turns since the last CSV export, or 5+ turns and a day since. 'later' snoozes 6 h.
  const IMPORT_TURNS = 25, IMPORT_MIN = 5, IMPORT_DAY_MS = 24 * 3600_000, SNOOZE_MS = 6 * 3600_000;
  function importInfo() {
    const n = rows().length;
    let ex = get('exported', null);
    if (!ex || ex.n > n) { ex = { n, at: Date.now(), snooze: 0 }; set('exported', ex); }  // first run, or after clear
    const fresh = n - ex.n, age = Date.now() - ex.at;
    const due = (fresh >= IMPORT_TURNS || (fresh >= IMPORT_MIN && age >= IMPORT_DAY_MS)) && Date.now() > (ex.snooze || 0);
    return { fresh, due };
  }
  function paint(last, logging) {
    if (last) lastRow = last; else last = lastRow;
    if (!panel) {
      panel = document.createElement('div');
      // v0.2.0: same look as the ETA box (colours, font, size)
      panel.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;font:10px/1.3 system-ui;background:#101820;color:#e9eff8;border:1px solid #1a2433;border-radius:6px;padding:3px 6px;opacity:.9;max-width:260px';
      document.body.appendChild(panel);
    }
    const n = rows().length, wk = get('wk', null);
    const w = wk ? ` <span style="opacity:.6">· W ${wk.w}%</span>` : '';
    let line = '';
    if ((logging || busy) && curEst) {
      line = `<div>est <b>${fmtP(curEst.pct)}</b> <span style="opacity:.6">(${fmtP(curEst.lo)}–${fmtP(curEst.hi)}, ${(UsageModel.NAMES[curEst.kind] || curEst.kind).toLowerCase()}${curEst.n ? ', learned from ' + curEst.n + ' of yours' : ''})</span> · <span style="color:#5ef0ff">logging…</span></div>`;
    } else if (last) {
      const has = last.cost !== '' && last.est_pct !== '' && last.est_pct != null;
      const inr = has && +last.cost >= +last.est_lo - TOL && +last.cost <= +last.est_hi + TOL;
      const tag = !has ? '' : /cut=1/.test(last.tags) ? '<span style="opacity:.6">cut</span>' : inr ? '<span style="color:#5dffb0">in range</span>' : '<span style="color:#ff6b5e">out of range</span>';
      const a = last.cost === '' ? (last.reset ? 'reset' : '?') : fmtP(last.cost);
      const wc = last.cost !== '' && +last.cost >= 0 ? ` <span style="opacity:.6" title="${(() => { const w = wRate(); return w.own ? `rate ${w.r.toFixed(2)} (${w.lo.toFixed(2)}–${w.hi.toFixed(2)}) 5h pts per weekly pt, measured here` : 'rate 6.1 5h pts per weekly pt (Duet default until weekly rises 1 pt here)'; })()}">· ≈W +${fmtW(+last.cost / wRate().r)}%</span>` : '';
      line = `<div>last: <b>${a}</b>${last.est_pct !== '' && last.est_pct != null ? ` vs est ${fmtP(last.est_pct)}` : ''} ${tag}${wc}</div>`;
    }
    const im = importInfo();
    const rem = im.due ? `<div style="color:#ffb547;margin-top:2px">Import due: ${im.fresh} new turns. Click <b>CSV</b> + <b>weekly CSV</b>, then in a fresh chat say "import my Duet export". <button data-a="later">later</button></div>` : '';
    panel.innerHTML = `<b>Usage</b> <span style="opacity:.5">v${V}</span> <span style="opacity:.6">· ${n} rows · ${im.fresh} since export</span>${w}${line}${rem}
      <div style="margin-top:2px;display:flex;gap:3px;flex-wrap:nowrap">
      <button data-a="csv">CSV</button><button data-a="wcsv">weekly CSV</button><button data-a="text">texts (local)</button><button data-a="tags">tags</button><button data-a="clear">clear</button></div>`;
    panel.querySelectorAll('button').forEach(b => { b.style.cssText = 'font:9px system-ui;padding:0 4px;border-radius:4px;border:0;cursor:pointer'; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || !panel || !panel.contains(b)) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (b.dataset.a === 'csv') { download(`duet-logger-${stamp}.csv`, toCsv(rows()), 'text/csv'); set('exported', { n: rows().length, at: Date.now(), snooze: 0 }); }
    if (b.dataset.a === 'later') { const ex = get('exported', {}); ex.snooze = Date.now() + SNOOZE_MS; set('exported', ex); }
    if (b.dataset.a === 'wcsv') download(`duet-weekly-${stamp}.csv`, toCsv(wrows(), WCOLS), 'text/csv');
    if (b.dataset.a === 'text') download(`duet-texts-PRIVATE-${stamp}.json`, JSON.stringify(texts(), null, 1), 'application/json');
    if (b.dataset.a === 'tags') {
      const t = prompt('Tags for the next rows, key=value;… (e.g. memory=off;pastchats=off;effort=medium)', get('tags', ''));
      if (t != null) set('tags', t.split(';').filter(p => /^[\w-]+=[\w.-]+$/.test(p.trim())).join(';'));
    }
    if (b.dataset.a === 'clear' && confirm('Delete all logged rows and texts from this browser? Export first.')) { set('rows', []); set('texts', {}); set('wrows', []); }
    paint();
  }, true);
  paint();
})();

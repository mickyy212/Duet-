// ==UserScript==
// @name         Duet usage logger
// @namespace    duet
// @version      0.1.2
// @updateURL    https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js
// @downloadURL  https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js
// @description  Logs the cost of every claude.ai prompt (5h usage before/after, chat size, pause, steps, reply size). No Claude steps, no usage.
// @match        https://claude.ai/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_download
// @grant        GM_setClipboard
// ==/UserScript==
// Phase 1 of predictive-system-plan.md. Prompt TEXT stays in this browser (GM storage) for
// nearest-prompt matching later; the CSV export holds numbers and fixed keywords only and is
// what goes to the repo (browser-calibration/logger.csv via logger/import.js).

(() => {
  'use strict';
  const V = '0.1.2';
  const START_CTX_K = 38;          // fixed start of a chat (system prompt + tools), see the plan
  const IDLE_POLL_MS = 60_000;     // idle reading, to spot usage from other devices
  const AFTER_WAITS = [3_000, 12_000];
  const COLS = ['id', 'v', 'date', 'time', 'chat', 'turn', 'model', 'ctx_k', 'pause_min', 'cold', 'before', 'after',
    'cost', 'late_delta', 'secs', 'steps_est', 'reply_chars', 'artifact', 'attachments', 'prompt_chars',
    'prompt_words', 'verbs', 'has_url', 'question', 'other_usage', 'reset', 'tags'];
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
      const u = await r.json(), f = u.five_hour || {};
      const pct = f.utilization_precise ?? f.utilization;
      if (pct == null) return null;  // field gone: stop cleanly (plan, risks)
      return { pct: +pct, resets: f.resets_at || '', t: Date.now() };
    } catch { return null; }
  }

  // ---------- page reading ----------
  const chatId = () => (location.pathname.match(/\/chat\/([\w-]+)/) || [])[1] || 'new';
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36).slice(0, 6); };
  const composer = () => document.querySelector('div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"], textarea');
  const streaming = () => !!document.querySelector('button[aria-label*="Stop" i], [data-is-streaming="true"]');
  const chatChars = () => (document.querySelector('main') || document.body).innerText.length;
  const model = () => {
    const b = document.querySelector('[data-testid="model-selector-dropdown"], button[aria-label*="model" i]');
    return b ? b.innerText.trim().replace(/[^\w. -]/g, '').slice(0, 30) : '';
  };
  const attachments = () => {
    const box = composer(); if (!box) return 0;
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

  // ---------- one turn ----------
  // v0.1.1: a send during a turn no longer gets dropped. It cuts the running turn short
  // (that turn takes its after-reading now and is tagged cut=1), then logs as its own turn.
  let busy = false, lastAfter = null, cut = null, wasCut = false;
  const wait = ms => new Promise(res => { const t = setTimeout(res, Math.max(0, ms)); cut = () => { clearTimeout(t); wasCut = true; res(); }; });
  async function onSend(text) {
    if (!text.trim()) return;
    const t0 = Date.now(), attach = lastAttach;
    if (busy) { wasCut = true; if (cut) cut(); while (busy) await sleep(50); }
    busy = true; wasCut = false; cut = null; paint(null, true);
    const n0 = replies().length;
    const chat = hash(chatId()), feats = features(text);
    const ctx = Math.round(START_CTX_K + chatChars() / 4000);
    const prev = state.lastSend[chat];
    const pause = prev ? (t0 - prev) / 60000 : '';
    const before = await reading();
    const idleMoved = state.idle.some(x => t0 - x < 15 * 60000);  // usage moved while nothing was sent
    // wait for the reply: streaming starts, then ends and stays ended for 3 s
    let seen = false, quietSince = 0;
    const started = Date.now();
    await new Promise(res => {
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
      reads.push(await reading());
      if (wasCut) break;  // cut short: one reading now, before the next prompt's cost lands
    }
    const after = reads[reads.length - 1], early = reads[0];
    const rs = wasCut ? replyStatsAt(n0) : replyStats();
    const cs = wasCut ? null : await convStats();  // a cut turn's reply may still be streaming
    const src = cs ? 'api' : 'dom';
    if (chatId() !== 'new') { /* a new chat gets its id once sent */ }
    const chatNow = hash(chatId());
    state.turns[chatNow] = (state.turns[chatNow] || 0) + 1;
    state.lastSend[chatNow] = t0; saveState();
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
      tags: [get('tags', ''), wasCut ? 'cut=1' : '', `src=${src}`].filter(Boolean).join(';'),
    };
    const all = rows(); all.push(row); set('rows', all);
    const tx = texts(); tx[row.id] = text; set('texts', tx);
    lastAfter = after; cut = null; busy = false; paint(row);
  }
  const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

  // ---------- send detection (capture phase, before the box is cleared) ----------
  let lastAttach = 0;
  const grab = () => { const b = composer(); lastAttach = attachments(); return b ? (b.value ?? b.innerText) : ''; };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const b = composer(); if (!b || !b.contains(e.target)) return;
    onSend(grab());
  }, true);
  document.addEventListener('click', e => {
    const btn = e.target.closest('button[aria-label*="Send" i]');
    if (btn && !btn.disabled) onSend(grab());
  }, true);

  // ---------- idle reading: usage that moves while nothing is sent = other devices ----------
  setInterval(async () => {
    if (busy || document.hidden) return;
    const r = await reading(); if (!r) return;
    if (lastAfter && r.pct - lastAfter.pct >= 0.1) {
      state.idle.push(Date.now()); state.idle = state.idle.slice(-20); saveState();
    }
    lastAfter = r;
  }, IDLE_POLL_MS);

  // ---------- panel ----------
  const csvCell = v => String(v ?? '').replace(/[,\n\r"]/g, ' ');
  const toCsv = list => [COLS.join(','), ...list.map(r => COLS.map(c => csvCell(r[c])).join(','))].join('\n') + '\n';
  function download(name, body, type) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    try { GM_download({ url, name }); } catch { const a = Object.assign(document.createElement('a'), { href: url, download: name }); a.click(); }
  }
  let panel;
  let lastRow = null;
  function paint(last, logging) {
    if (last) lastRow = last; else last = lastRow;
    if (!panel) {
      panel = document.createElement('div');
      panel.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;font:12px/1.4 system-ui;background:#1d1d1b;color:#eee;border-radius:8px;padding:6px 9px;opacity:.85;max-width:260px';
      document.body.appendChild(panel);
    }
    const n = rows().length;
    const a = last ? (last.cost === '' ? (last.reset ? 'reset' : '?') : `A ${last.cost}%`) : '';
    const st = logging || busy ? ' <span style="color:#f5c26b">● logging…</span>' : '';
    panel.innerHTML = `<b>Duet</b> <span style="opacity:.5">v${V}</span> ${a} <span style="opacity:.6">· ${n} rows</span>${st}
      <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">
      <button data-a="csv">CSV</button><button data-a="text">texts (local)</button><button data-a="tags">tags</button><button data-a="clear">clear</button></div>`;
    panel.querySelectorAll('button').forEach(b => { b.style.cssText = 'font:11px system-ui;padding:1px 6px;border-radius:4px;border:0;cursor:pointer'; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || !panel || !panel.contains(b)) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (b.dataset.a === 'csv') download(`duet-logger-${stamp}.csv`, toCsv(rows()), 'text/csv');
    if (b.dataset.a === 'text') download(`duet-texts-PRIVATE-${stamp}.json`, JSON.stringify(texts(), null, 1), 'application/json');
    if (b.dataset.a === 'tags') {
      const t = prompt('Tags for the next rows, key=value;… (e.g. memory=off;pastchats=off;effort=medium)', get('tags', ''));
      if (t != null) set('tags', t.split(';').filter(p => /^[\w-]+=[\w.-]+$/.test(p.trim())).join(';'));
    }
    if (b.dataset.a === 'clear' && confirm('Delete all logged rows and texts from this browser? Export first.')) { set('rows', []); set('texts', {}); }
    paint();
  }, true);
  paint();
})();

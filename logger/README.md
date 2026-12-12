# Duet logger (Phase 1)

A Tampermonkey userscript that logs the cost of every prompt sent on claude.ai, with no Claude steps and so no usage. Part of [predictive-system-plan.md](../predictive-system-plan.md).

## Install

Easiest: tell Claude `From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install` ([INSTALL.md](INSTALL.md)). By hand:

1. Install Tampermonkey in Chrome, then turn on **Allow User Scripts** (Tampermonkey icon → Manage extension; Chrome 138+).
2. Open `logger/duet-logger.user.js` on GitHub, click **Raw**: Tampermonkey offers to install it.
3. Open claude.ai. A small **Usage** box sits bottom right: the version, last turn's cost (A) and the row count.
4. Check the box shows the newest version. From v0.1.2 Tampermonkey updates it by itself (`@updateURL`); for an older copy, reinstall from Raw once. GitHub's Raw page can lag ~5 min after a push.

## What it logs per prompt

Usage before (at send) and after (3 s and 12 s after the reply ends; `late_delta` = any change between the two), chat size before the prompt (`ctx_k` = 38k + the conversation's characters ÷ 4, tool outputs included, from claude.ai's conversation data), minutes since the last prompt in that chat (`cold` = 1 after 5 min), reply seconds, tool steps (`steps_est` = tool calls in the reply + 1, same source), reply length, artifact made, attachments, model, and prompt features (length, words, fixed keyword groups, URL, question). `other_usage` = 1 if usage moved while nothing was being sent in the last 15 minutes. `reset` = 1 if the 5h window reset during the turn (usage fell, or the reset time jumped by over 30 min). Tag `src=api` = ctx/steps/reply size from the conversation data; `src=dom` = page fallback (rougher). From v0.1.3: `w_before` / `w_after` / `w_cost` = the weekly limit's reading at the same moments. `w_cost` is usually 0, because the weekly figure moves in steps that take many turns, so never add it into the 5h `cost`.

## Box and estimate (v0.2.0)

The **Usage** box looks like the ETA box. While a turn logs it shows `est 0.2% (0.0%–0.6%, followup)`; after it, `last: 0.1% vs est 0.2%` in green (**in range**) or red (**out of range**, ±0.05 tolerance as in score.js; cut turns say `cut`). From v0.3.0 the estimate comes from `logger/usage-model.js`, the same model as the site's predictor: score.js's kinds, a measured prior per kind, pulled toward this browser's own logged turns of that kind (weight n/(n+4); range = 20th–80th percentile, blended, at least ±0.1). The box says `from N of yours` once it has learned from your turns. Edit `usage-model.js`, then run `node logger/sync.js` to copy it into the userscript, and bump `@version` and `V`. (v0.2.x used `browser-calibration/logger-fit.json`, re-read from the repo hourly.) Each row keeps it: `est_pct`, `est_lo`, `est_hi`, `est_kind`. From v0.2.1 the box also shows the turn's weekly cost, `≈W +0.02%` = cost ÷ the 5h-per-weekly-point rate (from one long span in this browser (5h used ÷ weekly rise, once weekly has risen 1 point; hover shows it and its range), else Duet's measured 6.1).

## Import reminder (v0.3.1)

Imports are the only step that uses Claude usage, so the box asks for one only when it's worth it: an amber **Import due** line appears after 25 turns since the last **CSV** export, or after 5+ turns once a day has passed. Clicking **CSV** resets the count; **later** hides it for 6 hours. The header shows `N since export`.

## Weekly track (v0.1.3)

Weekly usage is logged separately from the 5h cost. Every reading (before and after each turn, plus the idle poll each minute) adds the 5h usage spent since the last reading to a running tally, counting a new 5h window from 0 after a reset. When the weekly figure changes, one row goes into the weekly log, and the tally starts again:

`w_from`, `w_to`, `w_delta` (the tick), `five_used` (5h points spent since the last tick, from any device), `turns` and `chats` (sent from this browser in that time), `mins`, `five_per_w` (5h points per 1 weekly point, the conversion rate to fit), `other_usage` (usage moved while nothing was being sent here), `reset` (the weekly window reset: no ratio).

The tally lives in Tampermonkey storage, so several open claude.ai tabs share one count and don't log the same tick twice. The panel shows the weekly % and the 5h spent since the last tick. Export it with **weekly CSV**; `import.js` recognises it by its header and merges it into `browser-calibration/logger-weekly.csv`. The first tick after install only starts the tally, so its `five_used` covers part of a step: skip the first row per browser when fitting.

## Privacy

- Prompt text is kept only in this browser's Tampermonkey storage (for nearest-prompt matching later). The **texts (local)** button exports it as a PRIVATE json: never commit that file.
- The **CSV** export has numbers, a 6-character chat hash and fixed keywords only.
- `node logger/import.js <file.csv>` merges an export into `browser-calibration/logger.csv` and refuses the whole file if any cell is free text. Run it before every push.

## Buttons

- **CSV**: download the rows for the repo.
- **weekly CSV**: download the weekly ticks for the repo.
- **texts (local)**: download prompt texts (private).
- **tags**: `key=value;…` added to the next rows, e.g. `memory=off;pastchats=off;effort=medium`.
- **clear**: delete rows, weekly ticks and texts from this browser (export first).

## Phase 1 gate

Run it beside tracker mode for one session: logger and tracker should agree within 0.1 pts on 10 turns. Tracker readings land inside the logger's gaps, so compare the logger's `cost` with the tracker's A minus its reading step.

## Known limits (v0.1.3)

- v0.1.0/0.1.1 rows: every turn was flagged `reset=1` (the reset time shifts slightly between calls), so `cost` was empty; `import.js` repairs these (tag `fix=reset`). Their `ctx_k` (flat 38) and `steps_est` (always 1) are not usable.
- The conversation-data address is claude.ai's internal one; if it changes, rows fall back to `src=dom`.

- Page selectors (send button, stop button, reply container, model name) are guesses at claude.ai's current markup; if `steps_est`, `model` or `secs` look wrong in the first rows, they need a fix.
- Only prompts sent from this browser are logged. Use on other devices shows up as `other_usage`, not as rows.
- A prompt sent while the previous turn is still being logged cuts that turn short: it takes its after-reading at once and gets the tag `cut=1` (its `late_delta` is empty). v0.1.0 dropped such prompts.

# Duet logger (Phase 1)

A Tampermonkey userscript that logs the cost of every prompt sent on claude.ai, with no Claude steps and so no usage. Part of [predictive-system-plan.md](../predictive-system-plan.md).

## Install

1. Install Tampermonkey in Chrome.
2. Open `logger/duet-logger.user.js` on GitHub, click **Raw**: Tampermonkey offers to install it.
3. Open claude.ai. A small **Duet** box sits bottom right: the version, last turn's cost (A) and the row count.
4. Check the box shows the newest version. From v0.1.2 Tampermonkey updates it by itself (`@updateURL`); for an older copy, reinstall from Raw once. GitHub's Raw page can lag ~5 min after a push.

## What it logs per prompt

Usage before (at send) and after (3 s and 12 s after the reply ends; `late_delta` = any change between the two), chat size before the prompt (`ctx_k` = 38k + the conversation's characters ÷ 4, tool outputs included, from claude.ai's conversation data), minutes since the last prompt in that chat (`cold` = 1 after 5 min), reply seconds, tool steps (`steps_est` = tool calls in the reply + 1, same source), reply length, artifact made, attachments, model, and prompt features (length, words, fixed keyword groups, URL, question). `other_usage` = 1 if usage moved while nothing was being sent in the last 15 minutes. `reset` = 1 if the 5h window reset during the turn (usage fell, or the reset time jumped by over 30 min). Tag `src=api` = ctx/steps/reply size from the conversation data; `src=dom` = page fallback (rougher).

## Privacy

- Prompt text is kept only in this browser's Tampermonkey storage (for nearest-prompt matching later). The **texts (local)** button exports it as a PRIVATE json: never commit that file.
- The **CSV** export has numbers, a 6-character chat hash and fixed keywords only.
- `node logger/import.js <file.csv>` merges an export into `browser-calibration/logger.csv` and refuses the whole file if any cell is free text. Run it before every push.

## Buttons

- **CSV**: download the rows for the repo.
- **texts (local)**: download prompt texts (private).
- **tags**: `key=value;…` added to the next rows, e.g. `memory=off;pastchats=off;effort=medium`.
- **clear**: delete rows and texts from this browser (export first).

## Phase 1 gate

Run it beside tracker mode for one session: logger and tracker should agree within 0.1 pts on 10 turns. Tracker readings land inside the logger's gaps, so compare the logger's `cost` with the tracker's A minus its reading step.

## Known limits (v0.1.2)

- v0.1.0/0.1.1 rows: every turn was flagged `reset=1` (the reset time shifts slightly between calls), so `cost` was empty; `import.js` repairs these (tag `fix=reset`). Their `ctx_k` (flat 38) and `steps_est` (always 1) are not usable.
- The conversation-data address is claude.ai's internal one; if it changes, rows fall back to `src=dom`.

- Page selectors (send button, stop button, reply container, model name) are guesses at claude.ai's current markup; if `steps_est`, `model` or `secs` look wrong in the first rows, they need a fix.
- Only prompts sent from this browser are logged. Use on other devices shows up as `other_usage`, not as rows.
- A prompt sent while the previous turn is still being logged cuts that turn short: it takes its after-reading at once and gets the tag `cut=1` (its `late_delta` is empty). v0.1.0 dropped such prompts.

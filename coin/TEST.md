# Recall Duet Coin Test

**Trigger:** `From Repo: https://github.com/mickyy212/Duet- Recall Duet Coin Test`

Instructions for a Claude session. You guide one Claude Coin measurement and record it. Read only this file (and the files it names). Keep replies short: every reply in this chat uses the same weekly limit being measured.

## What is measured
A **Claude Coin** = one fixed standard action on **Claude Pro, Opus 5.5**. Its value = the share of the **weekly** limit it uses. `coin_pct` = weekly % per coin; `coins_per_week` = 100 / coin_pct. Repeated over weeks, it shows whether a Pro week still buys the same amount of work.

Weekly usage reads in 0.1% steps and one action is only a small part of a week, so a measurement is a **batch of identical actions**, divided by their number. Budget: about **10% of one 5-hour window** per batch (the standing limit for planned tests), which is roughly 1.5–2% of a week, so one batch is good to about ±5–7%. Batches on later days tighten the average.

## The standard action (coin-v1) — never change it; a new action is a new version (coin-v2) with its own row label
- A **new chat** on claude.ai, model **Opus 5.5** (same effort setting every time; the logger records it), no project, no files, no web search, nothing else running.
- Paste exactly this prompt and send:

```
Coin test v1. Use no tools and make no artifacts. Write the whole numbers from 1 to 400 in English words, one per line, with nothing else before or after.
```

## Steps (give the user these, one short block, then WAIT until they come back; send nothing while they run it)
1. **Nothing else uses Claude** during the batch: close other Claude tabs, apps and phones, and don't use this chat until the end.
2. Usage box → **tags** → enter `coin=<run>` where `<run>` is today as `rYYYYMMDD` (add `b` for a second batch the same day: `r20261213b`).
3. **Probe:** do the standard action once. When it finishes, note the box's `last:` cost (5-hour %), call it `c`. Repeats `N = round(10 / c)`, at least 3, at most 15 (the probe counts as #1).
4. Do the standard action `N − 1` more times, each in a **new chat**, one after another (wait for each reply to finish).
5. Wait one minute. Usage box → **tags** → clear the field (empty). Click **CSV** and **weekly CSV**.
6. Rename every coin chat to `delete`.
7. Come back to this chat and attach both CSVs.

## When the CSVs arrive
1. Each file into its own temp folder; `node logger/import.js <file>` for each (stop if it refuses).
2. `node coin/record.js <run>` and quote its output. It refuses if a coin row was cut short, crossed a 5-hour reset, saw other usage, wasn't a new chat, or the model changed. Then say what went wrong in one line and that the batch must be redone.
3. `node logger/score.js` then `node browser-calibration/batches.js` (fetch full history first: `git fetch --depth=1000 origin claude/project-thread-w7kn1k`).
4. Commit and push to `claude/project-thread-w7kn1k` and `main` (permission granted by the owner), with a changelog line in `handoff.md`. The site's Claude Coin tab shows the new value on its own.

## Driven mode (Claude in Chrome does the batch; used for r20261212c)
If the user asks Claude to drive: precise readings from `claude.ai/api/organizations/<uuid>/usage` (`five_hour.utilization_precise`; weekly from the Usage box `W x%`). Each Chrome batch = reading → `claude.ai/new` → click (720,358) → type the prompt → Enter → 35 s of waits → `find` "Claude finished the response" → 4 s → reading; 2 actions per batch. The driver's own steps land between batches, so: coin weekly = (weekly rise over the whole span) × (sum of action 5h costs ÷ 5h rise over the whole span), divided by the number of actions. Write the row to coin.csv by hand (record.js needs logger rows). Rename the coin chats `delete` from the sidebar (⋯ → R) after the last reading, never this chat.

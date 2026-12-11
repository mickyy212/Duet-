# Duet meter — automated usage measurement for Claude Code

This automates the Duet log for **Claude Code** sessions. The status line takes a 5-hour and weekly reading on every message, and a local dashboard predicts cost and time before a task.
Built 2026-12-10. Code: `server.js`, `predict.js`, `statusline.js`, `hook.js`, `public/index.html`.

> Note for web (claude.ai) sessions: this code runs on the user's PC. You can't call the dashboard from a web chat, but you can use the **method and the numbers below** to make the same predictions by hand.

## Prediction method v3 (supersedes the per-step defaults in prediction-method.md)

```
cost of a turn (weighted tokens) = steps x (0.1 x average context + new tokens per step)
% of 5-hour limit                = weighted tokens x k
time                             = steps x seconds per step
```

- **Steps** = API calls Claude makes in the turn (one per reply/tool round; parallel tool calls in one reply count once).
- **Weighted tokens** = input + 1.25 x cache-write + 0.1 x cache-read + 5 x output (API price ratios).
- **Context** = tokens in the chat so far. Every step re-reads it, which is why long chats cost more per step (the Duet chat-length finding, made exact).
- The model is fitted per **task type**, and a turn's type comes from the tools it uses: Run commands, Edit/write files, Answer only, Web research, Subagent, Read/search.

### Key findings (2026-12-10, 33 turns, browsers closed for calibration)

| Finding | Value |
|---|---|
| Calibration k | **1% of 5h ≈ 104k weighted tokens** (±4%, 6 meter ticks) |
| Typical cost miss when the step count is known | **±11%** |
| Typical cost miss when steps are guessed from task type | ±35% |
| Typical time miss when the step count is known | **±6 s** |
| Seconds per step | ~5.5 s (commands), ~6.3 s (edits), ~13.5 s (web) |
| New tokens per step | ~1.7k (commands), ~4.5k (edits), ~4.7k (web) |

**The biggest error comes from not knowing how many steps a task will take.** So before a task, estimate the steps from the plan, then apply the formula. Example: 8 edit steps at 108k context ≈ 8 x (0.1 x 118k + 4.5k) ≈ 130k weighted tokens ≈ **1.2% of 5h, ~55 s**.

Quick rule of thumb: **one step ≈ 0.1% of 5h per 100k context, plus ~0.03%.**

### Calibration rules
- k is measured between the moments the meter **ticks** (moves 1%), not between rounded readings, so rounding error doesn't build up.
- Stretches where the meter moved with no Claude Code activity are counted as outside use and skipped.
- Using claude.ai at the same time as Claude Code inflates k. Calibrate with other sessions closed (Duet "dirty reading" rule).

### Prediction from the prompt itself (added 2026-12-10)
`/api/predict?prompt=<the request>` guesses the task type and step count from the prompt text, so no hand-picked `cat`/`steps` is needed.
- Method: find the 5 most similar past prompts (TF-IDF cosine over words, similarity ≥ 0.12). They vote on the task type, and their API-call counts give the steps (similarity-weighted median). Cost and time then come from the v3 formula above.
- It learns only from finished turns (ended over 2 min ago). The prompts come from the local transcripts, so nothing new is stored and no prompt text goes into the repo.
- Given `prompt` together with `cat`/`steps`, the response carries both estimates (`fromPrompt` holds the prompt one). Both are logged; the prompt one is labeled `[prompt]` and is scored separately (`model.promptPreds`), so it doesn't change Claude's step-bias correction.
- **Dashboard prompt box** ("Predict before you ask"): paste a prompt and get usage % and ETA with ranges. Nothing runs and nothing is logged. By default it assumes a fresh chat where the prompt is the only message (`fresh=1`: context = median first-call context of past sessions, ~38k). A checkbox switches to the current chat's context.
- When the closest past prompt is under 0.3 similarity, the task type comes from keyword rules and the steps are that type's typical count. The response's `basis` field says which was used.
- `model.promptBacktest` guesses each past turn only from the turns before it. First result (37 turns): 21 had a match, task type was right 29% of the time, and actual steps were 0.67–2.2× the guess (middle 60%). Too little history to trust yet. Recheck after about 100 turns.

## Install (on the PC)
1. Put this folder at `C:\Users\<you>\duet-meter`.
2. In `~/.claude/settings.json`, set `"statusLine": {"type":"command","command":"node \"C:/Users/<you>/duet-meter/statusline.js\""}`.
3. Run `node server.js`, then open http://127.0.0.1:3457.
4. To get a prediction: `GET /api/predict?cat=edit&steps=8&label=what+the+task+is` (the cat values are shell, edit, chat, web, agent, look).
   Every prediction is logged to `data/predictions.csv` and scored against what the rest of that turn actually used. After 5 scored predictions, the dashboard measures how far off Claude's step guesses run and corrects for it automatically.

Raw usage data (`data/`, `state/`) is not uploaded, because it contains prompt text and session ids.

## Browser mode (claude.ai replies, 2026-12-11)
`GET /api/predict?mode=browser&type=<short|followup|animation|long|code|web|read|artifact|driver>&units=N&followups=N&driver=N`
returns `{pct, lo, hi, secs}` from per-reply costs measured in precise mode (Opus 5.5 Medium, fresh chats). In code: `browserEstimate({type, units, followups, driverSteps})` in predict.js.
Current table (% of 5h per reply, mean [range], n): short 0.5 11 · follow-up 0.12 5 · animation 0.6 3 · ~600 words 0.57 3 · code 0.6 5 · read file 0.6 3 · web ×3 0.91 7 · artifact 1.29 7 · driver step 0.21 10 (refit after V01, 2026-12-11; ranges in browser-calibration/browser-costs.json).
Refit after new runs: `node browser-calibration/fit.js`, then paste its BROWSER_COSTS into predict.js.

### Browser mode from a prompt (2026-12-11)
`browserFromPrompt(prompt)` / `/api/predict?mode=browser&prompt=...` (add `&followup=1` for a reply in the same chat). It looks for cost triggers in the prompt (animation/video, artifact/page/app, code block, repo/README, essay/≥300 words, how/why, web words like latest/current/search) and picks the reply type in this order: recall > open build > resume from handoff > motion > repo edit > artifact > web > code > read > long > how/why > short. The estimate is the measured mean for that type (when n ≥ 3), plus extra seconds × b for work beyond the type's usual time. Types with fewer than 3 runs (resume, repo edit, open build: not measured yet) use the time model `a + b·secs` (fit.js `time_model`: 0.302 + 0.01105·secs, MAE 0.142, n 50). "Animation" only counts as a film when the prompt asks for one, not when it asks ABOUT one ("where did we leave off on animation work"). with a ±40% range. Backtest (`browser-calibration/backtest.js`, in-sample): type 87/87, cost MAE 0.077, 45/46 inside the range (2026-12-11, after M02 #3).

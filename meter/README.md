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

## Install (on the PC)
1. Put this folder at `C:\Users\<you>\duet-meter`.
2. In `~/.claude/settings.json`, set `"statusLine": {"type":"command","command":"node \"C:/Users/<you>/duet-meter/statusline.js\""}`.
3. Run `node server.js`, then open http://127.0.0.1:3457.
4. To get a prediction: `GET /api/predict?cat=edit&steps=8&label=what+the+task+is` (the cat values are shell, edit, chat, web, agent, look).
   Every prediction is logged to `data/predictions.csv` and scored against what the rest of that turn actually used. After 5 scored predictions, the dashboard measures how far off Claude's step guesses run and corrects for it automatically.

Raw usage data (`data/`, `state/`) is not uploaded, because it contains prompt text and session ids.

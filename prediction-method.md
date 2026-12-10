# How Claude Duet predicts cost and time (v1, 2026-12-10, Claude Duet Channel 1)

> **v3 update (2026-12-10 15:47 ET, Claude Code on the PC):** read **meter/README.md** for the current method. Summary:
> - Cost of a turn = steps × (0.1 × chat context in tokens + new tokens per step). Here "steps" means API calls, and parallel tool calls in one reply count once.
> - This explains v1's findings. Every step re-reads the whole chat, so cost grows with chat length, and tool calls batched into one reply are nearly free.
> - Calibration, measured in Claude Code with no other sessions running: 1% of 5h ≈ 104k weighted tokens (±4%).
> - Rule of thumb: one step ≈ 0.1% of 5h per 100k tokens of context, plus ~0.03%.
> - Accuracy (backtested on 29 turns): with the step count known, cost is within ±11% and time within ±6 s. Guessing steps from the task type alone gives ±35%. So estimate steps from the plan before predicting.
> - The calibration comes from the Claude Code account on the PC. Re-check it before using it for web chats on another account or plan.

## Usage predictions (main goal)
1. Log chat length with every reading: count of messages in the chat so far. Cost per step grows with chat length, so it's the biggest input.
2. Formula to start from: cost ≈ steps × per-step cost, where per-step cost rises with chat length. Short chat (<20 msgs) ≈ 0.1-0.2% per step; long chat (60+ msgs) ≈ 0.5-1% per step. Fit the numbers as data comes in.
3. Beat the 1% meter: batch identical small actions (e.g. 10 page reads) and divide, so sub-1% steps get a real number.
4. Clean readings: check no other session is running before a test (list sessions); note any that are. Mark a row "dirty" if one was.
5. Note cache hits: a page read from a stored copy is cheaper; log it.
6. Calibration factor: keep running actual/predicted per task type; multiply the next guess by it. Current: research ~0.3x.
7. Bucket predictions (<1%, 1-2%, 3-5%, >5%) and score hit rate weekly.
- Measured unit costs: web search <0.1% each (test 12, short chat).

## Time predictions (second goal)
1. Log seconds per tool type (search, page read, file write, git push, helper start).
2. ETA = sum of tool times + ~10 s per reply; a helper thread adds ~30-60 s startup.
3. Current guesses run 5-10x long: divide gut guesses by 5 until the log says otherwise.
4. Separate "my work time" from "waiting on Joey" in the log.
- Parallel web search: ~1 s each when batched (test 12).

## Log columns to add
chat_msgs, steps, tool_calls, cached_reads, other_sessions_running, predicted_pct, actual_pct, predicted_s, actual_s

## Findings from tests 13-16 (2026-12-10 13:10-13:12, Channel 1)
- Inside one turn, batches of 10 page reads, a 230-line code write, and a 14k-token file read each cost under 1%. Four tests together: 63 -> 63.
- The meter moved between turns instead: 61 -> 63 over ~3 short turns + a helper push. Best current model: each turn (wake) costs ~0.5-1% because the whole chat and setup are re-read; actions inside a turn add little until the chat is long.
- So: predict by number of turns/wakes, not number of tool calls. Batch work into one turn to save usage.
- Time: guesses still ~2x long for single tools (was 5-10x).
- Next: measure per-turn cost directly (several identical short turns), and a long-chat turn vs a fresh-chat turn.

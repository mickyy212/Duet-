# How Claude Duet predicts cost and time (v1, 2026-12-10, Claude Duet Channel 1)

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

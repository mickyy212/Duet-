# Browser calibration workflow (claude.ai chats), v3

Goal: learn what a browser chat costs (% of the 5-hour limit) and how long it takes, so the
Duet predictor can cover browser chats as well as Claude Code. Each piece repeats the same small
unit several times so the total beats the meter's whole-% steps.

<!-- STATUS -->
- NEXT PIECE: **S01** (clean runs 0/2)
- Pieces done: B00, B01, B02, B03, B04, B05, B06, B07, B08
- Latest finding: B08: 0.86% after subtracting 0.14% Claude Code overhead (≈0.29%/unit), raw 1%, 1.85 min
<!-- /STATUS -->

---

## FOR JOEY — the only thing to remember
Open a **new** browser chat and give it the next piece's file from your Downloads folder, named `<piece> <name>.md` (e.g. `B03 Code generation (~120 lines JS).md`). After `done`, Claude Code names just that file.

Then, for every piece:
1. Wait for the browser chat's setup reply, then say `start <piece>` in Claude Code.
2. In the browser, reply `next` **once per unit** (5 times for most pieces). Each reply does ONE unit and says how many are left.
3. **Only when a browser reply ends with `UNITS DONE`**, say `done <piece> <model>` in Claude Code. Saying `done` after unit 1 records a wrong result (this is what happened to the first B01 and B02 runs, which were deleted).
- **Repeats:** run each piece **2–3 times** (each run in a new browser chat, `start`/`done` again). The meter moves in 1% steps, so one run is mostly rounding. Stop at 2 if both runs agree (B03: 0.89% twice); do a 3rd if they differ. The model name is written `opus-5.5`.
- **First, B00 (no browser needed):** in a fresh Claude Code session in the Duet- repo, say `start B00`, then `done B00`, three times. This checks that the measuring overhead is subtracted correctly.
- Keep other Claude use off during a piece, apart from the one measuring Claude Code session.
- Use a **fresh Claude Code session** for measuring, and start a new one after ~30 messages. Small context keeps each `start`/`done` turn cheap and steady.

## How overhead is kept out of the result
| Overhead | How it's isolated |
|---|---|
| Browser chat reading the instructions | Done in the setup reply, *before* `start`, so it isn't measured. It reads only `NEXT.md` (~20 lines), not this file, so little extra context is carried into the unit turns. |
| Claude Code taking the readings | Each `start`/`done` turn is one script call. Its exact logged tokens × k5 are subtracted (`cc_own_pct`). B00 checks that the subtraction leaves ~0. |
| Recording and pushing | Happens *after* the done reading, so it isn't measured. |
| Other Claude use | Turns from other Claude Code sessions inside the window are detected automatically → `other_usage=y`, and the piece is redone. A 5h reset inside the window → `other_usage=reset`. Browser chats elsewhere can't be detected: say `done <id> --other`. |
| Meter granularity | Readings are whole %. Each piece has 3–10 units, so the ±1 is small relative to the total. |

## FOR CLAUDE CODE — measuring rules
Map Joey's words to one command, run it, and reply with its output only (one or two lines). No prediction call, no extra reads.
- `start <id>` → `node browser-calibration/run.js start <id>`
- `mid` → `node browser-calibration/run.js mid`
- `done <id> [model]` → `node browser-calibration/run.js done <id> [model]` (add `--other` if Joey says something else was used)

The script reads the meter from `/api/data`, refuses a start within 15 min of a 5h reset, subtracts Claude Code's own usage, appends `results.csv`, rewrites the STATUS block and `NEXT.md`, and pushes `WORKFLOW.md`, `NEXT.md` and `results.csv` to main and claude/project-thread-w7kn1k (Joey pre-approved these). The run state is kept in `%USERPROFILE%\duet-meter\state\browser-run.json`. `--dry` shows the row without writing anything.

### results.csv columns
`piece,date,cat,units,before_5h,mid_5h,after_5h,before_week,after_week,start_time,end_time,minutes,cc_own_pct,predicted_pct,actual_pct,other_usage,model,notes`
- `actual_pct` = after − before − cc_own_pct. Times are ET. `minutes` includes Joey's typing time between units.

## PIECES (unit text lives in `pieces.json`)
Prediction per unit turn in a fresh chat: 0.5–1% of 5h (Channel 1: cost tracks turns, not tool calls).

| Piece | cat | Units | What | Predicted |
|---|---|---|---|---|
| B00 | control | 0 ×3 runs | Claude Code start/done only; should come out ≈ 0 | 0% |
| B01 | chat | 5 | One-sentence answers | 2.5–5% |
| B02 | chat | 5 | ~600-word answers | 2.5–5% |
| B03 | edit | 5 | ~120-line JS in a code block | 2.5–5% |
| B04 | web | 4 | 3 web searches + ≤100-word summary | 2–4% |
| B05 | look | 5 | Read a repo file, ≤50-word summary | 2.5–5% |
| B06 | chat | 5 | Repeat of B01 (repeatability) | 2.5–5% |
| B07 | chat | 10 | Chat length: B01 ×2 with a mid reading after unit 5 | 5–10% ⚠ warn first |
| B08 | edit | 3 | Small HTML artifact | 1.5–3% |

## PRECISE MODE (v4, 2026-12-11): a Claude session drives the piece itself, no Claude Code needed
Found 2026-12-11: claude.ai's usage data has a **precise 5h figure to 0.1%** (`five_hour.utilization_precise`, e.g. 46.4 when the meter shows 47). It is final as soon as a reply finishes (no lag in a 60 s check). This replaces the whole-% meter for browser pieces, so pieces no longer need to be sized to 3 meter steps.

**Where to read it** (in Chrome, signed in to the measured account; a page load costs no usage):
1. `https://claude.ai/api/organizations` → copy the `uuid` of the org (don't commit it; the repo is public).
2. `https://claude.ai/api/organizations/<uuid>/usage` → `five_hour.utilization_precise`.

**Batch method (how the driver keeps its own cost out):** the driver's usage lands only when it takes a step (between tool calls), never during one. So put each unit inside ONE Claude in Chrome `browser_batch`: load the usage page and read it (`find` "five_hour utilization_precise") → open `claude.ai/new` → click the box at about (720, 358) → type the unit → Enter → wait about 20 s (screenshot to check the reply is done) → read the usage page again. Several units can go in one batch. Notes:
- JavaScript on claude.ai is blocked for Claude in Chrome in auto mode, so read by loading the usage page in the same tab (one batch can only use one tab).
- **Driver-step row:** start every batch with a reading. Last reading of the previous batch → first reading of this one = what the driver's step in between cost. Log it as piece `DRV` (notes: rough session length). This measures how a session's per-step cost grows. If the driver is on the 2nd account this reads 0.
- For units in the same chat (not `claude.ai/new`), the reply box sits at the bottom: take a `find` "Reply box" in a separate step first, or click near the bottom-centre of the chat.
- Results go to results.csv with `cc_own_pct` = 0, `before_5h`/`after_5h` = precise readings, `actual_pct` = after − before. Units 1 per row is fine.

**Results so far:** P01 (fresh chat, one-sentence question, Opus 5.5 Medium): 0.4, 0.4, 0.5 (mean 0.43%). Driver step in a long (~150k) session: 0.3%. P02 (5 questions in one chat): 0.5, 0.1, 0.1, 0.1 (4th unit made an animation, 0.2, moved to A01) — follow-ups ≈0.1%. Driver steps at ~45–70k: ~0.2% each. P03 (P01 repeat): 0.5, 0.5, 0.5 → fresh first turn mean 0.47% over 6.
- If a reply opens an artifact pane, the reply box moves left (≈(500,677) at 1536 wide): screenshot or `find` before clicking.

- **Batch rules (2026-12-11 13:41, after a timeout lost S02's per-unit readings):** (1) a Claude in Chrome batch times out at ~2.5 min, so keep each under ~2 min: ≤2 long units (code, ~600 words, artifact, web) or 3 short ones per batch; (2) before each after-reading, `find` "send button / stop button" to check the reply is done; if it's still streaming, wait 10 s once more before reading; (3) one 0.3-scale screenshot per unit at most, only to confirm what happened (e.g. animation), to slow context growth; (4) always `navigate` to the usage page before a batch's first reading — a `find` on the page left open from the last batch reads stale data and hides the driver step; (5) artifact units take ~60–80 s: one per batch, 7×10 s waits + done-check.

- **Long units (> ~2 min, e.g. animations; 2026-12-11 14:45):** one batch can't hold the whole reply, and every extra batch is a driver step that lands mid-unit. Fix: batch A = navigate+read usage → send the unit → waits (~1.5 min) → done-check. If not done, ONE Bash `sleep` (up to ~9 min, in the sandbox; it costs no usage while it runs) instead of more Chrome batches. Then batch B = done-check → read usage. If still not done, another sleep. Right after, measure the driver step at the same context: batch C = read usage → (1 no-op step) → batch D = read usage; that gap = one clean driver step d. Unit = (B − A_start) − k·d, where k = driver steps taken between A and B (usually 2: the sleep call and batch B). Log the raw value, k and d in notes (`unit ≈ x`).

- **Log features (2026-12-11 15:05):** add `secs=<reply seconds>; tools=<tool calls>` to each unit's notes (seconds = send → done-check passed; tools = steps shown in "Used X, Y and N more"). fit.js reads `secs=` for its time model (cost ≈ a + b·secs). Score the prompt estimator with `node browser-calibration/backtest.js`.

**Next pieces (suggested):**
- A01 (animation test, own piece): 3 fresh chats with a how/why question likely to make a ready-made animation (seasons, tides, rainbows); confirm by screenshot. Any P/S unit whose reply makes an animation is logged as A01, not under its own piece.
- P02: 5 one-sentence questions in ONE chat, reading after each, to compare with P01's fresh-chat 0.43% and see the per-turn growth.
- P03: P01 again ×3 for repeatability.
- Then the S-piece unit types (long answer, code, web, file read, artifact) at 3 units each, reading per unit.

## TRACKER MODE (2026-12-11): log every prompt of a real chat
Joey says **"Tracker On"** in a Claude session that has Claude in Chrome; "Tracker Off" ends it. Read-only: nothing is sent to other chats, the chat just measures its own turns.
- **Each turn, first action:** one Chrome batch = `navigate` to the usage page + `find` "five_hour utilization_precise". Nothing else goes in that batch. The gap since the last reading = the previous turn's whole cost (its steps + this one reading step; the reading's own step lands in the next gap, so each gap carries about one reading step).
- **HARD RULE: while Tracker is on, EVERY turn: (1) FIRST action, before anything else that uses usage = 'before' reading; (2) address the prompt; (3) LAST action = 'after' reading; (4) end the reply with a small box `P <predicted %> · A <actual %>` (A = after − before for this turn). No exceptions, also for one-line replies.**
- **Predict:** `tracker.js turn <pct> --prompt "<Joey's message>"` closes the previous turn and logs browserFromPrompt's guess for the new one (as a follow-up in a long chat). The prompt text is only used for the guess, never stored.
- **Describe the closed turn** with `--prev "tools=N;secs=S;ctx=K;note=..."` (ctx = rough chat context in k tokens, the main thing being measured).
- **Keep the overhead down:** the log call is a step too, so fold it into a Bash call the turn makes anyway, or keep the readings in mind and log up to 5 turns at once with `tracker.js batch '[{"pct":..,"prompt":"..","prev":".."}, ...]'`. Push at least every ~10 turns, at a switch and at Tracker Off.
- **Start:** `tracker.js on <session id, e.g. T01> <pct>`. **End:** `tracker.js off <pct> --prev "..."`.
- **Switch rule:** a short/follow-up turn ≥1%, or a reading step ≥0.3% (measure one now and then: two readings with one no-op step between, then `tracker.js step <d>`) → save handoff (say TRACKER ON in RESUME HERE), push, tell Joey to start a new chat.
- **Flags:** a negative gap (5h reset) or a gap > 3× the predicted top and > 1.5% (other usage at the same time) is flagged and left out of `stats`. Best when nothing else uses Claude meanwhile.
- **Use:** `tracker.js stats` gives counts, in-range rate, MAE, means by predicted type and by context band; fit cost vs ctx_k from tracker.csv after a few sessions.

## Test chats
- TEST CHAT RENAME RULE (Joey, 2026-12-12 00:01): any new claude.ai chat opened as part of a test or measurement is renamed to `delete` once the test is done and its after-reading is taken (never before, so the rename can't land inside a measured gap). Joey removes those chats later as spam. Real chats Joey uses are never renamed. Rename from the chat's title menu (or the chat list's ⋯ → Rename) in the same browser batch as the last step, after the final usage reading.

## Worker notes
(One line each: anything that would improve the measurement.)
- 2026-12-11: the precise figure has 0.1% resolution, so each unit reading is ±0.05%. Repeat a unit 3+ times and average.

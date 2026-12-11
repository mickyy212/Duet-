# Browser calibration workflow (claude.ai chats), v3

Goal: learn what a browser chat costs (% of the 5-hour limit) and how long it takes, so the
Duet predictor can cover browser chats as well as Claude Code. Each piece repeats the same small
unit several times so the total beats the meter's whole-% steps.

<!-- STATUS -->
- NEXT PIECE: **B07** ⚠ predicted over 5%: warn Joey first
- Pieces done: B00, B01, B02, B03, B04, B05, B06
- Latest finding: B06: -0.14% after subtracting 0.14% Claude Code overhead (≈-0.03%/unit), raw 0%, 0.72 min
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

## Worker notes
(One line each: anything that would improve the measurement.)

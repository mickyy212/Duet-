# Browser calibration workflow (claude.ai chats)

Goal: learn what a browser chat costs (% of the 5-hour limit) and how long it takes, so the
Duet predictor can cover browser chats as well as Claude Code. Browser chats log no token
counts, so we measure with the meter only (whole-% steps). Each piece repeats the same small
unit of work several times so the total is big enough to measure.

## STATUS (the worker updates this after every piece)
- NEXT PIECE: **B01**
- Pieces done: none
- Latest finding: none yet

---

## FOR JOEY — how to run one piece
1. Make sure nothing else is using Claude (no Claude Code turns, no other chats). The limit is shared.
2. Open Settings → Usage and note the **pre** reading: `5h% week% time`, e.g. `82 43 16:40`.
3. Open a **new** chat and paste this:
   > Read browser-calibration/WORKFLOW.md in the Duet- repo (branch main) and run the next piece. Pre reading: `<5h% week% time>`
4. The worker tells you the piece and asks for the **before** reading. Refresh Usage and reply with it.
5. For each unit turn, reply `next`. Don't type anything else.
6. When the worker says "UNITS DONE", wait ~1 minute (the meter lags), refresh Usage, and reply with the **after** reading.
7. The worker records the results, updates this file, pushes, and tells you to start a new chat. Start the next piece there.

---

## FOR THE WORKER CHAT — rules (follow exactly)
1. **One piece per chat.** Do the piece named in STATUS → NEXT PIECE and nothing else. Never start a second piece in the same chat.
2. **Setup turn (your first reply):** read this file and `browser-calibration/results.csv`. Reply in ≤3 lines: which piece, how many unit turns, the predicted range, and "Send the **before** reading (5h% week% time)." Do no other work.
3. **Unit turns:** when Joey sends `next`, do exactly ONE unit as the piece specifies (unit 1, then 2, ...). Keep to the spec: no extra commentary, no extra tool calls, and no artifacts unless the piece says so. Begin each reply with `Unit k/N`. After the last unit, end that reply with **UNITS DONE — wait 1 min, then send the after reading.**
4. **Don't read the meter yourself.** Joey gives every reading. If a piece has a `mid` reading, ask for it at the point the piece says.
5. **Record (after Joey's after reading):**
   - Append one row to `browser-calibration/results.csv` (columns explained below).
   - Edit this file: STATUS → set NEXT PIECE to the next piece in the table with no result, add the piece to "Pieces done", and replace "Latest finding" with one line (e.g. `B01: 3% over 5 turns ≈ 0.6%/turn; setup turn 1%`).
   - If you notice anything that would make the workflow measure better, add one line under "Worker notes" at the bottom. Keep the rules section as it is unless Joey asks.
6. **Push:** commit both files with message `Browser calibration: <piece> results`, to **main** and **claude/project-thread-w7kn1k** (keep them identical). Joey has pre-approved these pushes. Commit nothing else: no prompt text from Joey and no personal details.
7. Then reply: "Recorded <piece>. Open a new chat for <next piece>." Stop.
8. If Joey says other Claude usage happened during the piece, still record it, with `other_usage=y`, and leave NEXT PIECE on the same piece so it gets redone.

### results.csv columns
`piece,date,cat,units,pre_5h,before_5h,mid_5h,after_5h,before_week,after_week,start_time,end_time,minutes,predicted_pct,actual_pct,other_usage,model,notes`
- `actual_pct` = after_5h − before_5h (cost of the unit turns only). The setup turn's cost = before_5h − pre_5h.
- `start_time` is the time from the before reading; `end_time` is the time from the after reading. `minutes` = end − start.
- `mid_5h` is blank unless the piece asks for it. `model` = the model shown in the chat (e.g. Opus 5.5).
- Readings are whole %, so every value is ±1. That's why each piece has several units.

---

## PIECES (do them in order)
Prediction per unit turn in a fresh chat is 0.5–1% of 5h (Channel 1 tests: cost tracks turns, not tool calls).

| Piece | cat | Units | Unit spec (one unit = one reply) | Predicted total |
|---|---|---|---|---|
| B01 | chat | 5 | **Short answer.** Answer question k from List A in exactly one sentence. No tools. | 2.5–5% |
| B02 | chat | 5 | **Long output.** Write ~600 words on topic k from List B. Plain text, no tools. | 2.5–5% |
| B03 | edit | 5 | **Code generation.** Write program k from List C as a single code block of ~120 lines. No artifact, no tools. | 2.5–5% |
| B04 | web | 4 | **Web search.** Run exactly 3 web searches for topic k from List D, then summarize in ≤100 words. | 2–4% |
| B05 | look | 5 | **Repo read.** Open file k from List E in this repo and summarize it in ≤50 words. | 2.5–5% |
| B06 | chat | 5 | **Repeat of B01** (same questions) to check the results repeat. | 2.5–5% |
| B07 | chat | 10 | **Chat length.** Short answers, List A questions 1–5 then 1–5 again. After unit 5, ask for the **mid** reading before continuing. Compares turns 1–5 with turns 6–10 in a longer chat. | 5–10% ⚠ over 5%: warn Joey first |
| B08 | edit | 3 | **Artifact.** Build artifact k from List F (small HTML page). | 1.5–3% |

### List A — short questions
1. Why is the sky blue?
2. What does a CPU cache do?
3. What is the difference between weather and climate?
4. Why does ice float on water?
5. What is compound interest?

### List B — long-output topics (~600 words each)
1. The history of the printing press.
2. How vaccines train the immune system.
3. How a bill becomes law in the United States.
4. The water cycle and why it matters for farming.
5. How public-key cryptography works, for a beginner.

### List C — programs (~120 lines, JavaScript)
1. A to-do list manager for the command line (add, list, done, delete; saves to a JSON file).
2. A tic-tac-toe game against a simple computer player, in the terminal.
3. A CSV parser that handles quoted fields, plus a function that prints column stats.
4. A tiny text-adventure engine with 4 rooms and an inventory.
5. A unit converter (length, weight, temperature) with input validation.

### List D — web search topics (3 searches each)
1. Current Mars missions and their status.
2. Latest stable versions of Node.js, Python and Rust.
3. How heat pumps compare to gas furnaces on running cost.
4. The world's tallest buildings currently under construction.

### List E — repo files to read
1. README.md
2. prediction-method.md
3. task-catalog.md
4. meter/README.md
5. handoff.md

### List F — artifacts
1. A tip calculator page (bill, tip %, split between people).
2. A countdown timer page with start/pause/reset.
3. A color-palette generator page (5 random colors, click to copy hex).

---

## Worker notes
(Workers add one line each here: things that would improve the measurement.)

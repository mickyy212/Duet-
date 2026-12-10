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

## HOW IT WORKS (v2: Claude Code measures)
The browser chat only does the work. Claude Code on Joey's PC takes the meter readings: every
Claude Code turn refreshes the 5h/weekly % on the local dashboard. Claude Code also records the
results, updates this file and pushes. Joey never reads Settings → Usage.

## FOR JOEY — the only thing to remember
Open a **new** browser chat and paste:
> Read browser-calibration/WORKFLOW.md in the Duet- repo (branch main) and run the next piece.

Then do what each reply tells you. The browser chat and Claude Code both say what comes next.
(Keep other Claude use off during a piece, apart from the Claude Code session in the Duet- repo.)

The full loop, for reference:
1. Browser setup reply → tells you: "In Claude Code say `start <piece>`, then come back and reply `next`."
2. Claude Code `start` → takes the before reading → tells you: "Go back to the browser and reply `next`."
3. Browser units → reply `next` each time. On the last unit the chat says: "UNITS DONE: in Claude Code say `done`."
4. Claude Code `done` → takes the after reading, records the result, updates STATUS and pushes → tells you: "Recorded <piece>. Open a new browser chat for <next piece>" (with the starter line).

---

## FOR THE BROWSER WORKER CHAT — rules (follow exactly)
1. **One piece per chat.** Do the piece named in STATUS → NEXT PIECE and nothing else.
2. **Setup turn (your first reply):** read this file only. Do no other work. Reply with exactly these lines:
   - `Piece <id>: <unit spec name>, <N> unit turns.`
   - `1. In Claude Code (Duet- repo), say: start <id>`
   - `2. Come back here and reply: next`
3. **Unit turns:** when Joey sends `next`, do exactly ONE unit as the piece specifies (unit 1, then 2, ...). Keep to the spec: no extra commentary, no extra tool calls, and no artifacts unless the piece says so. Begin each reply with `Unit k/N`.
   - If the piece has a mid reading, end unit 5 with: `In Claude Code say: mid. Then come back and reply: next`
   - After the last unit, end with: `UNITS DONE: in Claude Code, say: done <id>`
4. Don't read the meter, edit the repo or push. Claude Code does all of that.

## FOR CLAUDE CODE — measuring rules
- **`start`:** read `GET http://127.0.0.1:3457/api/data` → `now` (check `now.ts` is from this turn). Save `{piece, before_5h, before_week, ts}` to `%USERPROFILE%\duet-meter\state\browser-run.json`. Check it's not within ~15 min of `five_resets`; if it is, tell Joey to wait until after the reset. Reply in 1 line: `Before: <5h>% / <week>%. Go back to the browser and reply: next`
- **`mid`:** same reading, saved as `mid_5h`. Reply: `Mid: <5h>%. Go back to the browser and reply: next`
- **`done`:** take the reading. `cc_own_pct` = Claude Code's own weighted tokens between the readings × k5 (from `/api/data` → turns and model.k5). `actual_pct` = after − before − cc_own_pct. Append the row, update STATUS (NEXT PIECE, Pieces done, Latest finding), commit `Browser calibration: <piece> results`, and push to main and claude/project-thread-w7kn1k. Joey pre-approved pushes that touch only `browser-calibration/WORKFLOW.md` and `results.csv`. Then reply with the result in one line, followed by: `Next: open a new browser chat and paste: Read browser-calibration/WORKFLOW.md in the Duet- repo (branch main) and run the next piece.`
- If another Claude Code session or browser chat was active during the piece, set `other_usage=y` and leave NEXT PIECE unchanged so the piece is redone.

### results.csv columns
`piece,date,cat,units,before_5h,mid_5h,after_5h,before_week,after_week,start_time,end_time,minutes,cc_own_pct,predicted_pct,actual_pct,other_usage,model,notes`
- Readings are whole %, so each one is ±1. That's why each piece has several units. The setup turn is included in `actual_pct`.
- `minutes` = end − start, which includes Joey's typing time between units.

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
| B07 | chat | 10 | **Chat length.** Short answers, List A questions 1–5 then 1–5 again. After unit 5, Joey says `mid` in Claude Code before continuing. Compares turns 1–5 with turns 6–10 in a longer chat. | 5–10% ⚠ over 5%: warn Joey first |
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

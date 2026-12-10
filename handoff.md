# Duet usage meter — handoff
Worker: Claude Duet Channel 1 (tracking channel, Goofy account). Updated 2026-12-10 13:13 ET.

## STANDING RULES
- NEW CHANNEL RULE (Joey, 2026-12-10 13:08): tell Joey when starting a new channel/chat would save usage. Trigger: the chat passes ~60 messages, or a short reply alone costs 1% or more of the 5-hour limit. Exception: if a worker wants to keep a long chat on purpose to measure how chat length affects cost, it must tell Joey ahead of time and say why.
- Take a usage reading before and after every message and log it.
- Warn Joey before anything predicted to cost over 5% of the 5-hour limit.
- Log actual time vs the estimate for each action.

## RESUME HERE
- Goal: measure Claude usage per action, catalog it, and predict cost before doing a task.
- Rules (user): log a usage reading before/after every message; warn before anything predicted over 5% of the 5-hour limit; track actual time vs estimate.
- Meter: whole % of 5-hour and weekly limit only (1% steps). Cost per step grows with chat length.
- BROWSER CALIBRATION (16:45): browser chats (claude.ai) are measured with `browser-calibration/WORKFLOW.md`. Each new browser chat runs one piece (several identical unit turns) and only does the work. Claude Code takes the meter readings (`start`/`done`, read from `/api/data`, minus its own cost), records `results.csv`, updates STATUS and pushes. Both sides tell Joey the next step. NEXT for Claude Code: once B01–B05 are in, fit browser cost per turn for each category and add a `browser` mode to the predictor.
- CLAUDE CODE STATE (16:30): the dashboard has a **prompt box** under "Predict before you ask". Paste a prompt and it predicts usage % and ETA for that prompt alone in a fresh chat (~38k starting context), without running or logging it. API: `/api/predict?prompt=...` (`fresh=1` for a new chat). It uses the most similar past prompts, or keywords plus typical steps when nothing is close; see meter/README.md. The prompt-based backtest is weak so far (task type right 29% of 21 turns, steps 0.67–2.2× the guess), so it needs more turns. Meter at 16:30: 5h 79% (resets 16:20 → already reset by now), weekly 43% (first weekly tick seen; weekly calibration needs the next tick at 44%). NEXT: (1) every predict call adds `&prompt=` so both estimates get scored; compare them after ~10 turns; (2) the items from 16:00 below still stand.
- CLAUDE CODE STATE (16:00): calibration is now 1% of 5h ≈ 115k weighted tokens (±3%, 10 meter ticks). Only 1 logged prediction has been scored so far (cost was 0.6× of predicted, time 4× long). Fixed: a prediction made right at the start of a turn read context as 0. NEXT: (1) after 5 scored predictions, check the step-bias correction; (2) after ~20 meter ticks, fit separate meter weights for cache reads and output instead of assuming 0.1 and 5; (3) look into why time runs long (probably waiting on the user's approvals; split this out as "waiting on the user" like v1's time rule 4); (4) the weekly meter hasn't ticked yet, so there's no weekly calibration.
- NEW (15:47): prediction method v3 and an automated meter for Claude Code are in meter/. Read meter/README.md first. Formula: steps × (0.1 × context + new tokens/step), with 1% of 5h ≈ 104k weighted tokens. Accuracy: ±11% cost and ±6 s time when the step count is estimated from the plan.
- Prediction method v1 in prediction-method.md; next tests log chat_msgs, steps, tool_calls, cached_reads, other_sessions_running.
- Done: 10-task light test (5% of 5h, ~2 min total). Key finding: cost tracks turns/wakes (~0.5-1% each), not tool calls. Next: measure per-turn cost with several identical short turns, and long-chat vs fresh-chat turn. Channel 1 chat is long now; continue in a new channel.

## OPEN QUESTIONS
- Q1 (answered): Copy the log to a branch called main too? Joey 12:53: yes. main now exists with the same log.

## CHANGELOG
- [Claude Code PC] 2026-12-10 16:55 — browser workflow v2: Claude Code now reads the meter and records and pushes the results, and the browser chat only does the work. Both sides tell Joey the next step. Files touched: browser-calibration/WORKFLOW.md, browser-calibration/results.csv, handoff.md.
- [Claude Code PC] 2026-12-10 16:45 — added the browser calibration workflow: one piece per new chat (B01–B08: short and long chat, code, web, repo read, repeat, chat length, artifact). Joey gives the meter readings, and the chat records them, updates STATUS and pushes. Files touched: browser-calibration/WORKFLOW.md, browser-calibration/results.csv, handoff.md.
- [Claude Code PC] 2026-12-10 16:30 — added prediction from the prompt text (nearest past prompts, keyword fallback) and a dashboard prompt box that predicts usage and ETA for a fresh chat without running anything. CLAUDE.md now says to add &prompt= to predict calls. Added test-outputs/bouncing-ball.html (5 s pixel animation test). Files touched: meter/predict.js, meter/server.js, meter/public/index.html, meter/README.md, CLAUDE.md, handoff.md, test-outputs/bouncing-ball.html.
- [Claude Code PC] 2026-12-10 16:00 — added CLAUDE.md (startup and rules for Claude Code sessions in this repo), recorded the Claude Code state and next steps, and fixed the context-0 prediction bug in meter/server.js. Files touched: CLAUDE.md, handoff.md, meter/server.js.
- [Claude Code PC] 2026-12-10 15:47 — added meter/ (status-line logger, dashboard, predictor v3, README with the method and accuracy) and v3 pointers in prediction-method.md and README.md. Raw usage data is not uploaded because it holds prompt text. Files touched: meter/*, prediction-method.md, README.md, handoff.md.
- [Channel 1] 2026-12-10 13:13 — tests 13-16 logged (page reads, code gen, big file read, meter lag): all under 1% inside one turn; cost tracks turns. Files touched: usage-log.csv, test-runs.csv, prediction-method.md, test-outputs/codegen-test.js, handoff.md.
- [Channel 1] 2026-12-10 13:09 — added STANDING RULES section: new channel rule (Joey 13:08) plus the 3 existing usage rules. Files touched: handoff.md.
- [Channel 1] 2026-12-10 13:08 — test 12 logged (10 parallel web searches: predicted 1% / 20 s, actual <1% / 8 s); unit costs added to prediction-method.md. Files touched: usage-log.csv, test-runs.csv, prediction-method.md, handoff.md.
- [Channel 1] 2026-12-10 13:06 — added prediction-method.md (v1); old default branch brought level with main (Joey: go with recommended). Files touched: prediction-method.md, usage-log.csv, handoff.md.
- [Channel 1] 2026-12-10 12:57 — test 11 (research) logged: predicted 3% and 2 min, actual under 1% and 24 s. Files touched: usage-log.csv, test-runs.csv, task-catalog.md, test-outputs/hosting-research-test.md, handoff.md.
- [Channel 1] 2026-12-10 12:55 — merged claude/loving-albattani-f7iyv2; replaced usage-log.csv with the tracking channel's log (adds 12:52-12:53 readings); worker line set to Claude Duet Channel 1; Q1 answered; branch main created. Files touched: usage-log.csv, handoff.md.
- [Duet] 2026-12-10 12:45 — worker name corrected to Claude Duet (Joey). Session-start row added to usage-log.csv; reading pending. Files touched: handoff.md, usage-log.csv.
- [Goofy] 2026-12-10 12:43 — handoff.md added. Files touched: handoff.md.
- [Goofy] 2026-12-10 12:42 — first push: usage-log.csv, test-runs.csv, task-catalog.md, test-outputs/, README.md.

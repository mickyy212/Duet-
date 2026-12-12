# Duet — instructions for Claude Code sessions

The goal of this repo: measure Claude usage per action, and **predict cost (% of the 5-hour limit) and time before a task, within a small margin of error**, focusing on the actions used most often.

## Logger installer
If the request is `Recall Duet Script Logger Install` (any Claude session, anyone's), follow `logger/INSTALL.md` only: skip the start-of-session steps and rules below, and never copy this repo's data.

## Claude Coin test
If the request is `Recall Duet Coin Test`, follow `coin/TEST.md` only: skip the start-of-session steps below. Pushes for it are pre-approved.

## At the start of a session
1. Read `handoff.md` (STANDING RULES + RESUME HERE), then `meter/README.md` (method v3).
2. Make sure the dashboard is running: `GET http://127.0.0.1:3457/api/data`. If it isn't, start it detached so it outlives the session:
   `Start-Process node -ArgumentList "$env:USERPROFILE\duet-meter\server.js" -WindowStyle Hidden`
   The live copy runs from `%USERPROFILE%\duet-meter` (it has the `data/` logs). `meter/` in this repo is the published copy of the code.
3. git/gh may be missing from the shell PATH. If so, prepend `C:\Program Files\Git\cmd;C:\Program Files\GitHub CLI`.

## Rules
- **Predict before any non-trivial task.** Estimate the steps (API calls) from your plan, then call
  `GET http://127.0.0.1:3457/api/predict?cat=<shell|edit|chat|web|agent|look>&steps=<n>&label=<short task>`
  and quote the % and time with their ranges. Each call is logged and later scored against what the turn really used.
  Also add `&prompt=<the user's request, URL-encoded>`. The response then includes `fromPrompt`, a second estimate guessed from similar past prompts. It's logged separately so the two can be compared.
- Warn the user and wait before anything whose upper range is over 10% of the 5-hour limit (raised from 5% by Joey, 2026-12-11 14:45).
- New-chat rule: suggest a fresh session once the chat passes ~60 messages, or when a short reply costs 1%+ (context over ~150k tokens makes every step expensive).
- **The repo is public.** Never commit `data/`, `state/`, prompt text, usernames or emails. Show the user the staged diff and get a yes before every push, unless the user has said "permission granted" for pushing (then push without asking again, also in later sessions).
- Push to both `claude/project-thread-w7kn1k` (the default branch) and `main`, keeping them identical. Add a changelog line to `handoff.md` in the existing style.
- **Browser calibration:** if the user says `start <piece>`, `mid` or `done <piece> [model]`, run `node browser-calibration/run.js <same words>` and reply with its output only: no prediction call, no other reads (see "FOR CLAUDE CODE" in `browser-calibration/WORKFLOW.md`). Pushes from `done` are pre-approved.
- When the predictor code in `%USERPROFILE%\duet-meter` changes, copy it into `meter/` (without `data/` or `state/`).
- **Tracker mode (HARD RULE)** while Tracker is on, EVERY turn: (1) FIRST action, before anything else that uses usage = 'before' reading; (2) address the prompt; (3) LAST action = 'after' reading; (4) end the reply with a small box `P <predicted %> · A <actual %>` (A = after − before for this turn). No exceptions, also for one-line replies. See "TRACKER MODE" in `browser-calibration/WORKFLOW.md`.
- **Test chats:** rename any new claude.ai chat opened for a test to `delete`, only after the test is done and its after-reading is taken, so Joey can remove it later. Never rename Joey's real chats.

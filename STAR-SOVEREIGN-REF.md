# Star Sovereign ref — ETA mode and Tracker mode

**Read ONLY this file.** If you are a Star Sovereign worker chat (Claude: Goofy, Claude: Alex) and
Joey says `add ref duet` or turns on ETA mode or Tracker mode, this file is the whole brief. Do not
read `handoff.md`, `CLAUDE.md`, `meter/`, `browser-calibration/` or any CSV in this repo, and do not
start the dashboard. Those are Duet Channel 1's job. Only read the rest of the repo if Joey expressly
says to recall the Duet repo.

Both modes below are **OFF BY DEFAULT**. Nothing is logged or pushed unless Joey turns one on.

---

## ETA mode

Joey turns it on with something like "ETA mode on" (naming the repo if it matters). While it is on:

**Before each non-trivial build task**
- Give an Opus rating 1–5 (how much model effort the task needs).
- Give a wall-clock ETA in minutes.
- If the ETA is over ~4 minutes, ask before starting and wait.

**During the chat**
- Per-action measuring is ON (Joey, 2026-12-11 16:26).
- Report estimate vs actual in chat as you go: one line after each task, e.g.
  `ETA vs actual: estimated ~3 min, actual ~2 min — slightly under.`
- Nothing is pushed mid-chat.

**At chat close** (Joey says to close the chat, or switches chats)
1. One minimal check-through of what the chat produced.
2. Append one row per task to `eta-estimates.csv` (columns below).
3. Add one changelog line to the top of the `## CHANGELOG` section in `handoff.md`, in the existing
   style: `- [<worker>] <date> <time> — <what changed>. Files touched: <files>.`
4. One silent push. No diff shown, no confirmation asked — see Push rules.
5. Close the reply with a **two-sentence summary of how accurate that chat's ETAs were**.

`eta-estimates.csv` columns:
`date,worker,task,opus_rating,est_min,actual_min,delta_min,note`
`delta_min` = actual − est, signed (`-1`, `+10`). Quote any field containing a comma.

---

## Tracker mode

Joey turns it on with "Tracker On", off with "Tracker Off". It is read-only usage tracking, and it
needs a way to read claude.ai's usage page (Claude in Chrome). If this chat has no such browser tool,
say so in one line and do not improvise a substitute.

While it is on, EVERY turn, no exceptions, including one-line replies:
1. FIRST action, before anything else that uses usage: the `before` reading
   (`five_hour.utilization_precise`, in its own browser batch with nothing else in it).
2. Address Joey's prompt.
3. LAST action: the `after` reading.
4. End the reply with a small box: `P <predicted %> · A <actual %>` where A = after − before.

"Tracker Off" = one last reading to close the final turn, then push. Writing tracker rows into
`browser-calibration/tracker.csv` is Channel 1's pipeline — only touch it if Joey says to.

---

## Push rules

Once ETA mode or Tracker mode is on, these apply **in any chat**, whatever that chat is actually about
— a Star Sovereign build chat included. The mode travels with you; it is not tied to the repo in focus.

- **Duet tracker/ETA data: pushing to this repo is pre-approved.** Auto-push it at close, without
  asking and without showing a diff. That means `eta-estimates.csv`, tracker rows, the `handoff.md`
  changelog line, and this file.
- **Star Sovereign work still needs Joey's express permission every time** — its code, assets, docs,
  repos, anything. Being in ETA or Tracker mode grants nothing there. Ask, then wait.
- **Every other repo needs express permission each time** too.
- Push to both `claude/project-thread-w7kn1k` (default) and `main`, kept identical.
- The repo is public: never commit prompt text, usernames, emails, `data/` or `state/`.

## What this file is not

It is not the measuring method, the predictor, or the cost table. If Joey asks for a usage cost
prediction (% of the 5-hour limit), say that lives in the Duet repo proper and ask whether to recall it.

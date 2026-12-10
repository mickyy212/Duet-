# Duet usage meter — handoff
Worker: Claude Duet (on the Goofy account). Updated 2026-12-10 12:45 ET.

## RESUME HERE
- Goal: measure Claude usage per action, catalog it, and predict cost before doing a task.
- Rules (user): log a usage reading before/after every message; warn before anything predicted over 5% of the 5-hour limit; track actual time vs estimate.
- Meter: whole % of 5-hour and weekly limit only (1% steps). Cost per step grows with chat length.
- Done: 10-task light test (5% of 5h, ~2 min total). Next: measure real full-size tasks as they happen.

## OPEN QUESTIONS
- Q1: Copy the log to a branch called main too? (currently on the helper branch, which is the default)

## CHANGELOG
- [Duet] 2026-12-10 12:45 — worker name corrected to Claude Duet (Joey). Session-start row added to usage-log.csv; reading pending. Files touched: handoff.md, usage-log.csv.
- [Goofy] 2026-12-10 12:43 — handoff.md added. Files touched: handoff.md.
- [Goofy] 2026-12-10 12:42 — first push: usage-log.csv, test-runs.csv, task-catalog.md, test-outputs/, README.md.

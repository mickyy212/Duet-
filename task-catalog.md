# Usage task catalog (Claude Duet, Goofy account)
Built 2026-12-10 from StarSoverign2 git log (102 commits, Nov 18 - Dec 10) and 20 most recent chat titles.
Cost = % of 5-hour limit. "-" = not measured yet.

| # | Recurring task | How often seen | Measured cost |
|---|---|---|---|
| 1 | Handoff / sync updates between Goofy and Alex | ~20 commits in 2 days, 3 chats | ~1% (test) |
| 2 | Pushing site files to GitHub | ~55 uploads + 2 chats | <1% zip only (test) |
| 3 | Art previews, redraws, GIFs, review rounds | ~8 commits, 3 chats | <1% tiny GIF (test) |
| 4 | Game fixes and features in the main game file | several commits | ~1% bug scan (test) |
| 5 | DLC / minigame builds and mockups | 2+ chats | <1% one-screen mockup (test) |
| 6 | Balance measuring and playthrough ratings (EFN) | standing rule | ~1% shallow sim (test) |
| 7 | Story and writing tools, soundtrack | 2 chats | ~1% one paragraph (test) |
| 8 | Tool setup (MCP, Chrome, Netlify, tokens) | 6 chats | <1% status check (test) |
| 9 | Research (AI tools, Reddit) | 3 chats | <1%, 3 searches + 4 reads, 24 s (test 11) |
| 10 | Project Nova planning | 2 chats | <1% outline (test) |

## Measured so far
- Short confirm reply: under 1%
- Design reply with log + memory edit: ~2%
- Onboarding setup (several small steps): ~4%
- History survey (git log + chat list): ~1%
- Full 10-test run (12-10 12:36-12:38): 5% of 5h, 1% of week, ~2 minutes. Guessed 15-25% and 20-30 min.

## Lessons for predicting
- Each step costs more as the chat gets longer, because every step re-reads the conversation. Later tests cost about 1% each; early ones under 1%.
- The meter moves in 1% steps, so single tiny actions read as 0. Group them.
- The tests were small versions; real tasks (full art redraws, long balance runs) will cost more. Measure them when they happen.
- Claude's time guesses ran about 10x too long for these.
- Searches and page reads are cheap in a short chat; chat length drives cost more than tool count. Time guesses still ~5x long.

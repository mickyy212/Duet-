# Duet usage log
**Install the Duet usage logger for yourself:** tell any Claude session `From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install` (see [logger/INSTALL.md](logger/INSTALL.md)). It sets up the logger and your own blank usage repo.

**ETA tracker (sister repo):** [mickyy212/Duet-ETA](https://github.com/mickyy212/Duet-ETA): how long each reply takes, ETA vs real time; live page https://mickyy212.github.io/Duet-ETA/.

Usage measurements logged by Claude Duet (Goofy account) for Joey's Claude usage.
- usage-log.csv: reading before/after each message (% of 5-hour and weekly limit)
- test-runs.csv: the 12-10 test of 10 common game-dev tasks, guessed vs actual cost and time
- task-catalog.md: recurring tasks and their measured cost, plus lessons for predicting
- test-outputs/: experiment-only test pieces, not part of any game
- meter/: automated meter for Claude Code (status-line readings, dashboard, predictor). meter/README.md has prediction method v3 and its measured accuracy
- STAR-SOVEREIGN-REF.md: the only file a Star Sovereign worker chat reads — ETA mode and Tracker mode in brief. Those chats touch nothing else here unless asked.
- index.html: the public GitHub Pages site (written for people who have never seen the project): what the tool does, live accuracy of the learning estimate on every measured prompt (each graded unseen), a prompt estimator and kinds table (logger/usage-model.js), findings worked out from logger.csv on load, and install steps. Test data (results.csv, tracker.csv, batches.json) stays in the repo but is not shown.
- predictive-system-plan.md: the plan for a truly predictive system for everyday prompts (passive logger → cost model → work estimate → live badge), with targets and decisions. Live doc: https://claude.ai/artifact/CiX6g3yjbYbh5UAgMspteS (owner only).
- coin/coin.csv: Claude Coin measurements (one row each: date, plan, model, action, repeats, w_before, w_after, w_cost, coin_pct = weekly % per coin, coins_per_week). Read by the site's Claude Coin tab; empty until the first test.

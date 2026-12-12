# Duet: plan for predicting everyday prompts

Dec 11, 2026 · Claude web session (Duet Channel 1)

## Summary

The goal: before Joey sends any everyday prompt, show what it will cost and be right within a small margin. The target is **8 in 10 everyday prompts within ±0.15 points or ±25% of the actual cost, whichever is larger**, with a stated range that holds 8 in 10 times.

Today's predictor lands in range 73% of the time on measured units, but only 40% on the latest block and 2 of 5 real-chat turns. It guesses a reply *type* from keywords. Real cost depends mostly on three things the prompt alone does not show: how many steps the reply takes, how big the chat already is, and whether the cache is still warm.

The one change that matters most is **measuring every real prompt automatically, at no usage cost**, with a small browser script instead of Claude taking readings. That turns \~50 hand-measured units into hundreds of real ones a week. It also removes the reading steps that blur every tracked turn today. Everything else in this plan depends on that data.

## Why predictions miss today

The predictor scores well on lab units and badly on real chats, because the lab held constant what real use varies.

| Cause | Evidence | Effect |
| --- | --- | --- |
| Type guessed from keywords | "upload … push" read a rebuild as a repo edit; "animation" read questions about a film as a film | Wrong type = wrong by 2–5× |
| Chat size ignored | A follow-up cost 0.4% at \~75k context vs 0.12% measured in short chats | Long-chat turns read 3× low |
| Steps not predicted | Films took 3.2–6.1%: the spread is the number of build and check steps | Widest misses are the biggest jobs |
| Cache state ignored | Research (inevolin) found a turn after the cache expires costs \~10× | Unexplained jumps after a pause |
| Measuring costs usage | Each tracked turn pays two readings, \~0.2% | Every tracked A is inflated |
| Too few samples of costly types | Films n=3, repo edit n=1, open build n=0 | Ranges are guesses |
| Other usage overlaps | A 5-hour reset and other devices land in the gap | Some rows are unusable |

The first three explain most of the error. The last four are measurement problems, and the logger in section 4 fixes them.

## What really drives cost

A reply's cost is the sum of its steps, and each step re-reads the whole chat. So cost is roughly steps × chat size, plus what is written:

```latex
\text{cost} \approx \sum_{i=1}^{S} \big( r \cdot c_i \cdot w_i + n \cdot \text{new}_i \big) + o \cdot \text{out}
```

- **S, steps:** tool calls and model turns in the reply. A plain answer is 1; a web answer about 3–4; a film 10–20. This is the number to predict from the prompt.
- **cᵢ, chat size at step i:** known before sending, and grows with each tool result inside the reply.
- **wᵢ, cache weight:** cached tokens are cheap (about 0.05–0.1 of full price). After a pause of more than about 5 minutes the cache is cold and the first step pays full price.
- **newᵢ and out:** fresh input (files, pages, screenshots) and written output, output weighing most per token.
- **r, n, o:** three prices fitted from data, in % of the 5-hour limit per 1k tokens.

Only S and out depend on the prompt. Chat size and cache state are known at send time, so they should be measured, not guessed. Meter v3 in the repo already uses this shape for Claude Code; the browser side needs the same.

## Measurement with no overhead

A small userscript (Tampermonkey) or Chrome extension on claude.ai logs every prompt Joey sends, with no Claude steps and so no usage. It reads the same usage endpoint the tracker reads today, but from the page itself.

What it records per turn:

| Field | How it is read | Why |
| --- | --- | --- |
| Usage before and after (0.1%) | Usage endpoint at send, and again when the reply finishes and 10 s later | The cost, with no reading steps inside it |
| Chat size estimate | Characters on the page ÷ 4, plus a fixed start of \~38k | The c term |
| Minutes since the last message | Timestamps | Cold or warm cache |
| Steps in the reply | "Used a tool" rows and tool cards in the reply | The S term, to learn from |
| Reply length, artifact made, film made | Reply text and cards | The out term and the type |
| Model, effort, memory and past-chat settings | Page settings | Context for each row |
| Prompt features | Length, verbs, named things, attachment count | What the predictor learns from |
| Other usage flag | Usage moved while nothing was being sent | Drops rows polluted by other devices |

The prompt text stays in the browser's local storage only, for matching similar prompts later. What goes to the public repo is the features and numbers, never the text. Rows are exported as CSV and pushed in one batch, or written to an artifact database Claude can read.

Two checks before trusting it: run it beside tracker mode for one session and compare the two, and confirm the usage figure is final within 10 s of the reply ending (the 12-11 test found no lag).

## The predictor

Split the guess in two: what the prompt asks for (how much work), and what the chat makes that work cost (known at send time). Then give a range, not just a number.

1. **Work estimate from the prompt.** Predict steps S and output length from the prompt, as a spread rather than one value.
   1. Nearest past prompts: compare the new prompt with Joey's own logged prompts (kept locally) and take the steps and output of the 10 closest. Joey repeats himself ("recall repo", "update handoff", "push"), so this beats keywords once there are a few hundred rows.
   2. Keyword rules stay as the fallback for new kinds of prompt, with the build-verb and asking-about fixes already in the code.
   3. Hard cases flagged by name: open builds and films get a wide range and the 10% warning, until 10+ are measured.
2. **Cost from the chat state.** Put the steps through the cost formula with the measured chat size and cache state. Fit the three prices weekly from the logger rows.
3. **A range that means something.** Combine both spreads and report the 10th and 90th percentile. Check weekly that 80% of actual costs fall inside; widen or narrow until they do.
4. **Learn from each miss.** After each reply, store why it differed: more steps than predicted, a cold cache, a bigger chat than estimated, or a wrong type. The weekly refit uses these tags, and the site lists the most common cause.

The predictor shows its answer in a small badge by the send box (P 0.6% \[0.4–0.9\]), and the actual cost beside it once the reply ends.

## Proving it works

Only predictions logged *before* the prompt is sent count. Tuning on the same rows you score is how today's 87/87 backtest looks perfect while real chats miss.

| Measure | Target | Today |
| --- | --- | --- |
| Everyday prompts within ±0.15 pts or ±25% | 80% | not yet measured on real prompts |
| Actual inside the stated 80% range | 75–85% (too high means the range is too wide) | 73% lab, 2 of 5 real |
| Average miss, everyday prompts | ≤ 0.15 pts | 0.49 all units, 0.89 last 10 |
| Average miss, builds and films | ≤ 30% of actual | about 40% |

The GitHub site adds two views: a calibration chart (predicted range vs how often it held) and these four numbers per week, so the trend is visible. A model change ships only if it beats the current one on the last two weeks of real prompts it has not seen.

## Roadmap

Four phases, each opened only when the last gate is met:

| Phase | When | What | Gate to the next phase |
| --- | --- | --- | --- |
| 1 Passive logger | Week 1 | Userscript logs usage before and after every prompt, chat size, pause, steps, reply length and settings. No Claude steps, no usage. Runs beside tracker mode for one session to check it. | Logger and tracker agree within 0.1 pts on 10 turns |
| 2 Cost model | Weeks 2 to 3 | Collect about 200 real turns. Fit the three prices and the cold-cache factor. Score cost with the steps known. Site gains weekly accuracy and calibration views. | With steps known, 80% of turns within 0.15 pts or 25% |
| 3 Work estimate | Weeks 3 to 5 | Predict steps and output from the nearest past prompts, keywords as fallback. Report a 10th to 90th percentile range. Tag the cause of every miss. | 2 weeks of unseen prompts, 75 to 85% inside the stated range |
| 4 Live badge | Week 6 on | A badge by the send box shows P before sending, A after. A weekly scheduled task refits and ships only a better model. Planned runs keep films and builds at 10+ samples each. | — |

The logger is the only piece needed to start, and it costs no usage once running. Analysis turns cost about 1–3% a week; planned test runs of films and builds stay inside the weekly budget Joey sets below.

## Risks and decisions

| Risk | Fallback |
| --- | --- |
| The usage endpoint changes or goes away (it is not a published API) | Keep tracker mode as the backup reader; the logger stops cleanly when the field is missing |
| Prompt text leaks into the public repo | Text never leaves the browser; a check before each push refuses rows with free text |
| Other devices use the same limit at the same time | The other-usage flag drops those rows; best results when one device is active |
| Claude's own product changes (new models, new tools, cache rules) shift costs | Weekly refit on recent rows only, and the model and date logged per row |
| Too few expensive jobs to learn from | Planned runs of films and builds, approved in advance, a few per week |

Decisions for Joey:

- [x] Userscript (quick, Tampermonkey) or a proper Chrome extension (cleaner, more work)? **Userscript** (Joey, 2026-12-12)
- [x] Keep prompt text locally for nearest-prompt matching, or features only? **Keep locally** (never in the repo)
- [x] Weekly usage budget for planned test runs (suggest 10% of one 5-hour window)? **10% of one 5h window**
- [x] Logger rows pushed to the repo, or kept in an artifact database? **Pushed to the repo** (browser-calibration/logger.csv, checked by logger/import.js)

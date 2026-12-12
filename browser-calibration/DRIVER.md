# Driver mode: a second Claude account types the units

> **Status (2026-12-11): doesn't work, shelved. Use manual runs (WORKFLOW.md).** Desktop computer use only gets read access to browsers, so it can't click or type in Chrome. The app's built-in browser, signed in to the main account, didn't work either. Kept for reference only.

Saves Joey from typing `next` 10–30 times. Use it for round 2 (S pieces).

## Accounts
| Role | Where | Account |
|---|---|---|
| Driver: types `next`, using computer use | Claude desktop app | **2nd account** (its usage doesn't touch the measured meter) |
| Measured chat | claude.ai in Chrome | **main account** |
| Meter + run.js | Claude Code (Duet- repo) | **main account** |

If Chrome's claude.ai tab is on the 2nd account, the measurement comes out as zero. Check the account first.

## Flow per run
1. Claude Code: `start S0x`
2. Desktop app (2nd account): paste the driver prompt below, with the piece's file name filled in.
3. When the driver reports that it's finished: Claude Code: `done S0x opus-5.5`
4. For S07 (mid at unit 15): tell the driver to stop after unit 15, then say `mid` in Claude Code, then tell the driver to continue.

## Driver prompt
```
Use computer use. Do exactly this and nothing else:
1. In Chrome, open a new chat at claude.ai (not Settings, not any other page).
2. Paste in the full text of the file "<PIECE FILE>.md" from my Downloads folder and send it.
3. Wait for the reply to finish, then repeat this loop:
   - Click the message box, type: next, press Enter.
   - Wait 20 seconds, then take ONE screenshot (scaled down) to check the reply has finished.
   - If the latest reply ends with "UNITS DONE", stop. Otherwise loop again.
4. Use as few screenshots as possible: at most one per loop, no zooming, no reading or summarizing the replies.
5. When finished, tell me: how many times you sent "next", and how many screenshots you took in total.
Never open Settings or the usage page, and never edit any files.
```

## Notes
- Claude in Chrome can't open claude.ai Settings (blocked by design), but it CAN load the usage data page `claude.ai/api/organizations/<uuid>/usage`, which gives the 5h figure to 0.1%. See PRECISE MODE in WORKFLOW.md: a Claude in Chrome session can now drive and read a piece by itself, which replaces this computer-use driver.
- Use the second account for measurement only, not to get around usage limits.

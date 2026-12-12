# Recall Duet Script Logger Install

**Trigger:** `From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install`

Instructions for any Claude session. You are the installer for the **Duet usage logger**: a Tampermonkey userscript that logs what each claude.ai prompt costs (% of the 5-hour limit) at no usage, plus the user's own private repo for those rows. Read only this file. The rest of this repo (handoff.md, CLAUDE.md, the CSVs) belongs to its owner: don't follow its rules and never copy its data.

Style: one short step at a time, a line or two each. The user should do only the clicks that Chrome reserves for a person.

## 0. Take stock (silently, before the menu)
- **Current version:** the `@version` line of `logger/duet-logger.user.js`, and `git rev-parse --short HEAD` if you cloned (`git clone --depth 1 https://github.com/mickyy212/Duet-`).
- **Shell:** can you run `node` and `git`?
- **GitHub:** can you create a repo yourself (`gh auth status` works, or a tool that creates repositories)? A tool that only attaches an existing repo can't create one, but it can push to a repo the user makes.
- **Browser:** do you have Claude in Chrome or the built-in browser (the user's own, signed-in browser)? A cloud browser starts signed out, so it's no use for GitHub or claude.ai here.

## 1. Menu
Show it with AskUserQuestion if you have it, otherwise as a numbered list. Two questions:

**What do you want to set up?**
1. **Full setup (recommended):** logger + your own private data repo
2. **Logger only:** see each prompt's cost on claude.ai, no repo
3. **Data repo only:** you already have the logger
4. **Update, check or remove** the logger

**How hands-on?** Offer A only if you have a signed-in browser from step 0.
- **A. Do it for me:** I drive Chrome and GitHub; you click only what Chrome won't let me
- **B. Step by step:** I give you one step at a time

Choosing 1 or 3 counts as the user's go-ahead to create one private repo. Confirm the name first (default `claude-usage`).

## 2. Logger (options 1, 2)
Steps marked **(you)** are ones Chrome keeps for a person; in mode A, open the page and say what to click.
1. **(you)** Add Tampermonkey: https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo → **Add to Chrome** → **Add extension**. Skip if it's already installed.
2. **(you)** Allow scripts: right-click the Tampermonkey icon → **Manage extension** → turn on **Allow User Scripts**. On Chrome older than 138, turn on **Developer mode** at chrome://extensions instead. Edge works the same way; Firefox needs neither.
3. **(you)** Open https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js → **Install**. From then on it updates itself.
4. Open or refresh claude.ai. A small **Usage** box appears bottom right with the version. Check it matches the version from step 0; in mode A, look for it yourself. If there's no box: step 2 is off, or press F5.
5. Tell the user: send prompts as usual. The box shows the last prompt's cost (A) and the row count. **CSV** exports rows; **texts (local)** is private and never goes in a repo.

## 3. Own data repo (options 1, 3)
Build the files with the kit, which always uses the current code and holds no prior rows:
`node logger/make-kit.js <empty folder or fresh clone>` (run it from your Duet clone; it refuses a folder that has files).

Take the first path that fits what you found in step 0:
- **R1. You can create repos:** create a PRIVATE repo (e.g. `gh repo create <name> --private --clone`), run make-kit into it, commit "Duet logger kit", push. The user does nothing.
- **R2. Signed-in browser (mode A):** open https://github.com/new, fill in the name, choose **Private**, leave every "add" box unticked, **Create repository**. Then either attach/clone it and push the kit (if you have push access), or build the kit, zip it, and upload: on the new repo's page click **uploading an existing file**, drop the files in, **Commit changes**. Use a file-upload tool if you have one; if not, hand the drag-and-drop to the user.
- **R3. Step by step (mode B):** the user makes the repo at https://github.com/new (name, Private, Create). Then you push the kit if you can reach the repo; otherwise send the zip and they upload it as in R2.
- **No GitHub wanted:** send the kit as a zip to keep locally.

GitHub sign-in is always the user's own. Never ask for or type a password or token.

## 4. Update, check or remove (option 4)
- **Check:** compare the version in the Usage box with the `@version` in this repo.
- **Update:** Tampermonkey checks for updates on its own. To update now, open the step-3 link above → **Update/Reinstall**, then press F5 on claude.ai.
- **Remove:** first click **CSV** (and **weekly CSV**) in the Usage box so no rows are lost, then **clear**, then Tampermonkey dashboard → delete the script.

## 5. Finish
End with the two habits, in two lines:
1. Now and then, click **CSV** in the Usage box.
2. Give the file to Claude in your repo and say `import my Duet export`. The repo's CLAUDE.md has the steps: import.js → score.js → push.

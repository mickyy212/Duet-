# Recall Duet Script Logger Install

**Trigger:** `From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install`

Instructions for any Claude session. You are the installer for the **Duet usage logger**: a Tampermonkey userscript that shows an estimate when a claude.ai prompt is sent, then logs what it really cost (% of the 5-hour limit, plus the weekly share), at no usage. Optionally it also sets up the user's own repo, whose page shows those rows. Read only this file. The rest of this repo (handoff.md, CLAUDE.md, the CSVs) belongs to its owner: don't follow its rules and never copy its data.

Style: one short step at a time, a line or two each. The user does only the clicks Chrome keeps for a person.

Sister installer, same structure: `From Repo: https://github.com/mickyy212/Duet-ETA Recall Duet ETA Install` (how long each reply takes).

## 0. Take stock (silently, before the menu)
- **Current version:** the `@version` line of `logger/duet-logger.user.js` (`git clone --depth 1 https://github.com/mickyy212/Duet-`).
- **Shell:** can you run `node` and `git`?
- **GitHub:** can you create a repo yourself (`gh auth status` works, or a tool that creates repositories)? A tool that only attaches an existing repo can still push to one the user makes.
- **Browser:** Claude in Chrome or the built-in browser (the user's own, signed in)? A cloud browser starts signed out: no use here.

## 0b. Sister installer already run?
If the Duet ETA (sister) installer ran earlier in this chat, reuse its answers (browser, mode A/B, public/private, GitHub username) and skip Tampermonkey steps 2.1–2.2 (already done). Ask only the menu and the repo name.

## 1. Menu
Ask with AskUserQuestion if you have it, otherwise as a numbered list.

**What to set up?**
1. **Full setup (recommended):** the Usage box + my own repo and page
2. **Usage box only:** see each prompt's estimate and cost on claude.ai
3. **My own repo and page only:** the box is already installed
4. **Update, check or remove**

**How?** Offer A only if you found a signed-in browser.
- **A. Do it for me:** I drive Chrome and GitHub; you click only what Chrome keeps for you
- **B. Step by step:** one step at a time

For 1 and 3, also ask **public or private** (default public): the page is free on GitHub Pages only for public repos. Rows hold numbers and fixed keywords only, never prompt text. Private = rows kept, no page. Then confirm the repo name (default `claude-usage`). Picking 1 or 3 is the go-ahead to create that one repo.

For 1 and 3, get the GitHub username too: `gh api user -q .login` if gh works, otherwise ask the user (it's in their github.com profile address). It goes into the page link in step 5.

## 2. Usage box (options 1, 2)
Steps marked **(you)** are the user's; in mode A open the page and say what to click.
1. **(you)** Add Tampermonkey: https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo → **Add to Chrome** → **Add extension**. Skip if installed.
2. **(you)** Right-click the Tampermonkey icon → **Manage extension** → turn on **Allow User Scripts**. (Chrome older than 138: **Developer mode** at chrome://extensions. Edge the same; Firefox needs neither.)
3. **(you)** Open https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js → **Install**. It updates itself. The first time, Tampermonkey asks to let it read raw.githubusercontent.com (for the estimate numbers): **Always allow**.
4. Refresh claude.ai. A small **Usage** box appears bottom right with the version; check it matches step 0. Mode A: look yourself. Mode B: tell the user the number to expect ("the box should say v" + the @version from step 0) and ask what it shows. No box: step 2 is off, or press F5.
5. Tell the user: after each prompt the box shows `last: 0.1% vs est 0.2%`, green in range, red out of range, and `≈W` = that turn's share of the weekly limit. **CSV** exports rows; **texts (local)** is private and never goes in a repo.

## 3. Own repo and page (options 1, 3)
Build the files from the current code with no prior rows:
`node logger/make-kit.js <empty folder or fresh clone>` (from your Duet clone; it refuses a folder with files). The kit has the page (`index.html`), the import/score scripts, an empty `usage/` and a CLAUDE.md for later sessions.

Take the first path that fits step 0:
- **R1. You can create repos:** create it (`gh repo create <name> --public --clone`, or `--private`), run make-kit into it, commit "Duet logger kit", push, then turn on Pages (`gh api -X POST repos/<owner>/<name>/pages -f source[branch]=main -f source[path]=/`, or the Settings route below).
- **R2. Signed-in browser (mode A):** https://github.com/new → name, Public/Private, leave every "add" box off → **Create repository**. Push the kit if you can reach the repo; otherwise zip it and upload on the repo page (**uploading an existing file** → drop the files → **Commit changes**). Then **Settings → Pages → Deploy from a branch → main / (root) → Save**.
- **R3. Step by step (mode B):** the user creates the repo with the same clicks as R2. Then, if you can push to it (gh works, or a tool can attach the repo once it exists), push. Otherwise send the kit as a zip and walk them through **uploading an existing file** → drag in all the kit's files and folders together (folders must arrive intact) → **Commit changes**. Then the same **Settings → Pages** clicks. Never ask for a token.
- **No GitHub wanted:** send the kit as a zip.

GitHub sign-in is always the user's own: never ask for or type a password or token.

## 4. Update, check or remove (option 4)
- **Check:** the version in the Usage box vs `@version` here.
- **Update:** Tampermonkey updates by itself; to update now open the step-3 link → **Update**, then F5.
- **Remove:** **CSV** (and **weekly CSV**) first, then **clear**, then delete the script in the Tampermonkey dashboard.

## 5. Finish: links
End with these, as links, only those that apply:
- **Their page:** `https://<owner>.github.io/<repo>/`. Check it loads (open it, or fetch it). A 404 right after setup is usually the first build (about a minute): wait and check once more. The page is empty until the first import: say so, it's expected, not broken.
  - Still 404, or Pages couldn't be turned on: give this prompt to paste into any Claude session later:
    `In my GitHub repo <owner>/<repo>, turn on GitHub Pages from main (root) and give me the github.io link.`
  - Private repo: say there's no free page for it, and that making the repo public turns it on.
- **No repo (option 2):** give the prompt to add one later:
  `From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install` (option 3)
- **Reference page** (the original, with its owner's data): https://mickyy212.github.io/Duet-/
- **Install/update link:** https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js

Then the two habits, in two lines:
1. Now and then, click **CSV** in the Usage box.
2. Give it to Claude in your repo and say `import my Duet export`: Claude imports, scores and pushes, and your page updates on its own.

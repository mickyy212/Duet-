// Build a blank "own usage repo" kit from the current Duet code: no prior rows, nothing of Joey's data.
//   node logger/make-kit.js <empty-or-new-folder>
// The folder gets: logger/import.js + score.js (data path set to usage/), logger/README.md, meter/predict.js,
// an empty usage/ folder, index.html (the GitHub Pages page, from logger/kit-page.html), README.md,
// CLAUDE.md (rules for any Claude session in that repo), .gitignore, KIT.txt.
// See logger/INSTALL.md ("Recall Duet Script Logger Install").
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const out = process.argv[2];
if (!out) { console.error('usage: node logger/make-kit.js <folder>'); process.exit(1); }
const OUT = path.resolve(out), ROOT = path.join(__dirname, '..');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).filter(f => f !== '.git').length) {
  console.error(`refused: ${OUT} already has files (the kit only goes into an empty folder or repo)`); process.exit(1);
}
const put = (rel, body) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); };
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const toUsage = s => s.split('browser-calibration').join('usage');

const ver = (read('logger/duet-logger.user.js').match(/@version\s+(\S+)/) || [])[1] || '?';
let commit = '?'; try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch {}
const RAW = 'https://raw.githubusercontent.com/mickyy212/Duet-/main/logger/duet-logger.user.js';

put('logger/import.js', toUsage(read('logger/import.js')));
put('logger/score.js', toUsage(read('logger/score.js')));
put('logger/README.md', toUsage(read('logger/README.md')).split('](INSTALL.md)').join('](https://github.com/mickyy212/Duet-/blob/main/logger/INSTALL.md)'));
put('meter/predict.js', read('meter/predict.js'));
put('usage/.gitkeep', '');
put('index.html', read('logger/kit-page.html'));
put('.gitignore', '# prompt texts from the logger are PRIVATE: never commit them\nduet-texts-PRIVATE-*.json\n*.PRIVATE.json\nnode_modules/\n');
put('KIT.txt', `Built from github.com/mickyy212/Duet- at ${commit}, logger v${ver}, ${new Date().toISOString().slice(0, 10)}.\n`);
put('README.md', `# My Claude usage log

Cost of each prompt I send on claude.ai (% of the 5-hour limit), logged by the Duet logger.
Kit from [mickyy212/Duet-](https://github.com/mickyy212/Duet-) (see KIT.txt). Starts empty: every row here is mine.

**My page:** \`https://<owner>.github.io/<repo>/\` (GitHub Pages from \`main\`, root). It reads \`usage/logger.csv\` live: estimate vs real cost per turn, cost by kind, the 5h→weekly rate.

## Logger
Tampermonkey userscript, installed from ${RAW}
It updates itself. A small **Usage** box on claude.ai (bottom right) shows the version, the last prompt's cost and the row count.

## Add my data
The page stays empty until the first import.
1. In the Usage box on claude.ai, click **CSV** (and **weekly CSV** now and then).
2. Give the file to Claude and say: \`import my Duet export\`.
   Claude runs \`node logger/import.js <file>\`, then \`node logger/score.js\`, and pushes.

Files: \`usage/logger.csv\` (one row per prompt), \`usage/logger-weekly.csv\` (weekly-limit ticks),
\`usage/logger-scored.csv\` + \`usage/logger-fit.json\` (how well the cost predictor does on my prompts).
`);
put('CLAUDE.md', `# Instructions for Claude sessions in this repo

This is the user's own Claude usage log (Duet logger kit). Only the user's rows are here.

## "import my Duet export" (or the user attaches a duet-logger-*.csv / duet-weekly-*.csv)
1. Copy the file into a temp folder, then: \`node logger/import.js <file>\` (it refuses any file with free text: then stop and say so).
2. If \`usage/logger.csv\` has rows: \`node logger/score.js\`.
3. Commit \`usage/\` with a short message and push. Ask before the first push in a session unless the user said "permission granted".
4. Reply in a few lines: rows added, total rows, and score.js's in-range %.

## "my page link" / "where's my page"
The page is \`https://<owner>.github.io/<repo>/\` (owner and repo from \`git remote get-url origin\`). Check it loads. If it 404s: GitHub Pages is off (turn it on: Settings → Pages → Deploy from a branch → \`main\` / root; free only for public repos), or it's still building (first build takes about a minute). An empty page before the first import is expected. Give the link in your reply.

## Rules
- Never commit a \`duet-texts-PRIVATE-*.json\` file or any prompt text.
- Public or private is the user's choice: the page needs public (free Pages); rows hold numbers and fixed keywords only.
- Logger problems or a newer version: say \`From Repo: https://github.com/mickyy212/Duet- Recall Duet Script Logger Install\` (option 4).
`);
console.log(`kit written to ${OUT} (logger v${ver}, Duet ${commit}), no data rows.`);

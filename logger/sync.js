// Copy logger/usage-model.js into logger/duet-logger.user.js between the MODEL-START / MODEL-END markers
// (same approach as Duet-ETA's tools/sync.js).
//   node logger/sync.js          write it
//   node logger/sync.js --check  exit 1 if the userscript's copy is out of date
const fs = require('fs'), path = require('path');
const US = path.join(__dirname, 'duet-logger.user.js');
const model = fs.readFileSync(path.join(__dirname, 'usage-model.js'), 'utf8')
  .replace("if (typeof module === 'object' && module.exports) module.exports = factory();\n  else root.UsageModel = factory();", 'module.exports = factory();');
const body = '  const UsageModel = (function () {\n    const module = { exports: {} };\n' +
  model.trim().split('\n').map(l => '    ' + l).join('\n') + '\n    return module.exports;\n  })();\n';
const s = fs.readFileSync(US, 'utf8');
const a = s.indexOf('\n', s.indexOf('// MODEL-START')) + 1, b = s.lastIndexOf('  // MODEL-END');
if (a <= 0 || b < a) { console.error('markers not found'); process.exit(1); }
const out = s.slice(0, a) + body + s.slice(b);
if (process.argv.includes('--check')) { if (out !== s) { console.error('userscript model is out of date: run node logger/sync.js'); process.exit(1); } console.log('model in sync'); }
else { fs.writeFileSync(US, out); console.log('model copied into duet-logger.user.js'); }

// duet-meter hook stub: no-op so UserPromptSubmit/Stop hooks succeed.
// The dashboard reads transcripts directly and doesn't need this.
process.stdin.resume();
process.stdin.on('data', () => {});
process.stdin.on('end', () => process.exit(0));
setTimeout(() => process.exit(0), 2000);

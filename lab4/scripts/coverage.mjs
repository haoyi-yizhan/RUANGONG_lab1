import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const directory = mkdtempSync(join(tmpdir(), 'lab4-v8-'));
const run = spawnSync(process.execPath, ['--test', 'test/unit.test.mjs'], {
  encoding: 'utf8', windowsHide: true, env: { ...process.env, NODE_V8_COVERAGE: directory },
});
if (run.status !== 0) throw new Error(run.stdout + run.stderr);
let target;
for (const filename of readdirSync(directory)) {
  const report = JSON.parse(readFileSync(join(directory, filename), 'utf8'));
  for (const script of report.result) {
    if (!script.url.endsWith('/src/trading.mjs')) continue;
    const fn = script.functions.find((row) => row.functionName === 'refundQuote');
    if (fn) target = fn;
  }
}
if (!target) throw new Error('V8 did not report actual refundQuote');
const source = readFileSync('../lab3/src/trading.mjs', 'utf8');
const whole = target.ranges[0];
const lines = source.slice(whole.startOffset, whole.endOffset).split('\n');
let offset = whole.startOffset; let covered = 0; let executable = 0;
const uncovered = [];
for (const [index, line] of lines.entries()) {
  const start = offset; offset += line.length + 1;
  if (!line.trim()) continue;
  executable++;
  const ranges = target.ranges.filter((range) => range.startOffset <= start + line.search(/\S/u)
    && range.endOffset > start + line.search(/\S/u));
  const innermost = ranges.sort((a, b) => (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset))[0];
  if (innermost?.count > 0) covered++; else uncovered.push(index + 1);
}
const output = { engine: 'V8 via NODE_V8_COVERAGE', target: 'tradingMethods.refundQuote',
  cases: 24, coveredNonblankLines: covered, totalNonblankLines: executable,
  linePercent: 100 * covered / executable, uncoveredRelativeLines: uncovered,
  rawFunctionRanges: target, scope: 'One real function only; whole trading.mjs file is not 100% covered.' };
writeFileSync(resolve('evidence/final/refund-coverage.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify(output, null, 2));
if (output.linePercent < 80) throw new Error('Coverage below 80%');

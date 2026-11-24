// Demonstrate a missing assertion in the concurrency test; mutate only a temp copy.
import { readFileSync, writeFileSync, cpSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const destination = dirname(fileURLToPath(import.meta.url));
const root = resolve(destination, '../../..');
const copy = mkdtempSync(join(tmpdir(), 'lab3-fifo-mutation-'));
for (const name of ['src', 'tests', 'package.json'])
  cpSync(join(root, name), join(copy, name), { recursive: true });
const filename = join(copy, 'src/trading.mjs');
const source = readFileSync(filename, 'utf8');
if (!source.includes('ORDER BY w.sequence LIMIT 1')) throw new Error('Unexpected source');
writeFileSync(
  filename,
  source.replace('ORDER BY w.sequence LIMIT 1', 'ORDER BY w.sequence DESC LIMIT 1'),
);
const results = [];
for (const [name, pattern] of [
  ['concurrent-fifo-mutated', '50 simultaneous HTTP'],
  ['sequential-fifo-mutated', 'refund advances waitlist in FIFO'],
]) {
  const result = spawnSync(
    process.execPath,
    [
      '--test',
      '--test-reporter=tap',
      `--test-name-pattern=${pattern}`,
      'tests/acceptance.test.mjs',
    ],
    { cwd: copy, encoding: 'utf8', timeout: 60000, windowsHide: true },
  );
  writeFileSync(join(destination, `${name}.stdout.txt`), result.stdout || '');
  writeFileSync(join(destination, `${name}.stderr.txt`), result.stderr || '');
  results.push({ name, status: result.status, error: result.error?.message });
}
writeFileSync(
  join(destination, 'fifo-mutation-summary.json'),
  JSON.stringify(
    {
      isolated: copy,
      change: 'Only in temp copy: FIFO promotion ORDER BY changed to DESC',
      results,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify(results, null, 2));

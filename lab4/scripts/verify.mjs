import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactOutput } from './redact-output.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync('evidence/final', { recursive: true });
const python = process.env.LAB4_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const commands = [
  [
    'legacy-tests',
    process.execPath,
    '--test',
    '../lab3/tests/acceptance.test.mjs',
    '../lab3/tests/payment-clock.test.mjs',
  ],
  ['unit', process.execPath, '--test', '--experimental-test-coverage', 'test/unit.test.mjs'],
  ['coverage', process.execPath, 'scripts/coverage.mjs'],
  ['integration', process.execPath, '--test', 'test/integration.test.mjs'],
  ['regression', process.execPath, '--test', 'test/regression.test.mjs'],
  ['fuzz-run', process.execPath, 'scripts/fuzz.mjs'],
  ['eslint-run', process.execPath, 'scripts/eslint-analysis.mjs'],
  ['biome-run', process.execPath, 'scripts/biome-analysis.mjs'],
  ['formal', process.execPath, 'scripts/esverify-formal.cjs', '--core-only'],
  ['formal-supplement', python, 'scripts/formal.py'],
  ['classification', python, 'scripts/classify.py'],
  ['mutations', process.execPath, 'scripts/mutations.mjs'],
  ['syntax', process.execPath, '../lab3/scripts/check.mjs'],
  [
    'format',
    process.execPath,
    '../lab3/node_modules/prettier/bin/prettier.cjs',
    '--check',
    '../lab3/src/events.mjs',
    '../lab3/src/queries.mjs',
    '../lab3/eslint.config.mjs',
    '../lab3/public/app.js',
    '../lab3/scripts/count-lines.mjs',
  ],
];
const summary = [];
for (const [name, command, ...args] of commands) {
  const started = new Date().toISOString();
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
    timeout: 180000,
  });
  const entry = {
    name,
    command: [command === process.execPath ? 'node' : command, ...args],
    started,
    finished: new Date().toISOString(),
    exitCode: result.status,
    signal: result.signal,
    error: result.error?.message || null,
  };
  writeFileSync(resolve('evidence/final', `${name}.stdout.txt`), redactOutput(result.stdout));
  writeFileSync(resolve('evidence/final', `${name}.stderr.txt`), redactOutput(result.stderr));
  writeFileSync(
    resolve('evidence/final', `${name}.result.json`),
    JSON.stringify(entry, null, 2) + '\n',
  );
  summary.push(entry);
  console.log(`${name}: ${result.status === 0 ? 'PASS' : 'FAIL'}`);
}
writeFileSync(
  'evidence/final/summary.json',
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      generatedAt: new Date().toISOString(),
      passed: summary.every((row) => row.exitCode === 0),
      commands: summary,
    },
    null,
    2,
  ) + '\n',
);
if (summary.some((row) => row.exitCode !== 0)) process.exitCode = 1;

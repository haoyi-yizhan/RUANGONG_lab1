// AI audit harness: original application/evidence files are never rewritten.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const destination = dirname(fileURLToPath(import.meta.url));
const root = resolve(destination, '../../..');
const isolated = mkdtempSync(join(tmpdir(), 'lab3-tools-audit-'));
for (const name of [
  'src',
  'public',
  'scripts',
  'tests',
  'package.json',
  'package-lock.json',
  'eslint.config.mjs',
  '.prettierrc.json',
  '.prettierignore',
  'README.md',
  '启动系统.cmd',
]) {
  if (existsSync(join(root, name)))
    cpSync(join(root, name), join(isolated, name), { recursive: true });
}
const summary = {
  node: process.version,
  isolated,
  generatedAt: new Date().toISOString(),
  runs: [],
};
function run(name, args, cwd = isolated, extra = {}) {
  const started = Date.now();
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
    windowsHide: true,
    ...extra,
  });
  writeFileSync(join(destination, `${name}.stdout.txt`), result.stdout || '');
  writeFileSync(join(destination, `${name}.stderr.txt`), result.stderr || '');
  summary.runs.push({
    name,
    executable: process.execPath,
    args,
    cwd,
    status: result.status,
    signal: result.signal,
    error: result.error?.message,
    elapsedMs: Date.now() - started,
  });
  writeFileSync(join(destination, 'tools-summary.json'), JSON.stringify(summary, null, 2));
  console.log(`${name}: status=${result.status}, error=${result.error?.code || 'none'}`);
  return result;
}
run('acceptance', ['--test', '--test-reporter=tap', 'tests/acceptance.test.mjs']);
run('check', ['scripts/check.mjs']);
run(
  'lint',
  [
    join(root, 'node_modules/eslint/bin/eslint.js'),
    'src',
    'scripts',
    'tests',
    'public/app.js',
    'eslint.config.mjs',
    '--max-warnings',
    '0',
  ],
  root,
);
run(
  'format',
  [
    join(root, 'node_modules/prettier/bin/prettier.cjs'),
    '--check',
    'src/**/*.mjs',
    'scripts/**/*.mjs',
    'tests/**/*.mjs',
    'public/*.{js,html,css}',
    'eslint.config.mjs',
    '.prettierrc.json',
    'package.json',
  ],
  root,
);
run('count', ['scripts/count-lines.mjs']);
cpSync(join(isolated, 'evidence/code-lines.json'), join(destination, 'current-code-lines.json'));
const build = run('build', ['scripts/build.mjs']);
const buildOutput = build.stdout?.match(/Build ready: (.+)/)?.[1]?.trim();
if (buildOutput) summary.buildIncludesLauncher = existsSync(join(buildOutput, '启动系统.cmd'));
run('benchmark', ['scripts/benchmark.mjs']);
if (existsSync(join(isolated, 'evidence/benchmark.json')))
  cpSync(join(isolated, 'evidence/benchmark.json'), join(destination, 'current-benchmark.json'));
run('browser', ['scripts/browser-smoke.mjs']);
if (existsSync(join(isolated, 'evidence/browser-results.json')))
  cpSync(
    join(isolated, 'evidence/browser-results.json'),
    join(destination, 'current-browser-results.json'),
  );
const invalid = run('browser-invalid-executable', ['scripts/browser-smoke.mjs'], isolated, {
  timeout: 30000,
  env: { ...process.env, CHROME_PATH: join(isolated, 'missing-browser.exe') },
});
summary.invalidBrowserTimedOut = invalid.error?.code === 'ETIMEDOUT';
writeFileSync(join(destination, 'tools-summary.json'), JSON.stringify(summary, null, 2));
console.log(`Isolated evidence retained at ${isolated}`);

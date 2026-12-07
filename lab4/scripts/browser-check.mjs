import { cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
const directory = mkdtempSync(join(tmpdir(), 'lab4-browser-'));
for (const name of ['src', 'public', 'scripts', 'package.json']) {
  cpSync(join('../lab3', name), join(directory, name), { recursive: true });
}
const result = spawnSync(process.execPath, ['scripts/browser-smoke.mjs'], {
  cwd: directory, encoding: 'utf8', timeout: 120000, windowsHide: true,
});
writeFileSync('evidence/final/browser.stdout.txt', result.stdout || '');
writeFileSync('evidence/final/browser.stderr.txt', result.stderr || '');
if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Browser test failed');
const report = JSON.parse(readFileSync(join(directory, 'evidence/browser-results.json'), 'utf8'));
writeFileSync('evidence/final/browser-results.json', JSON.stringify(report, null, 2) + '\n');
// Preserve only this run's representative screenshots, without rewriting lab3 historical evidence.
for (const name of readdirSync(join(directory, 'evidence')).filter((n) => n.endsWith('.png'))) {
  cpSync(join(directory, 'evidence', name), join('evidence/final', name));
}
console.log(JSON.stringify(report, null, 2));

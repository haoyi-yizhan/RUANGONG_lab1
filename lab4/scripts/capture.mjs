import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { redactOutput } from './redact-output.mjs';
// Explicit command array, preserved stdout/stderr and exit status, no shell interpolation.
const [phase, name, command, ...args] = process.argv.slice(2);
const out = resolve('evidence', phase);
mkdirSync(out, { recursive: true });
const started = new Date().toISOString();
const result = spawnSync(command === 'node' ? process.execPath : command, args,
  { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
writeFileSync(resolve(out, `${name}.stdout.txt`), redactOutput(result.stdout));
writeFileSync(resolve(out, `${name}.stderr.txt`), redactOutput(result.stderr || String(result.error || '')));
writeFileSync(resolve(out, `${name}.result.json`), JSON.stringify({
  command: [command, ...args], started, finished: new Date().toISOString(),
  node: process.version, platform: process.platform, exitCode: result.status,
  signal: result.signal, error: result.error?.message || null,
}, null, 2) + '\n');
console.log(`${phase}/${name}: exit ${result.status}`);
process.exitCode = result.status || (result.error ? 1 : 0);

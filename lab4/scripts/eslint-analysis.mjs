import { ESLint } from '../../lab3/node_modules/eslint/lib/api.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';

const baseline = process.argv.includes('--baseline');
const app = resolve('../lab3');
const directory = resolve('analyze/ESLint');
mkdirSync(directory, { recursive: true });
const lint = new ESLint({ cwd: app });
const reports = await lint.lintFiles(['src/**/*.mjs', 'public/app.js', 'scripts/**/*.mjs', 'tests/**/*.mjs']);
const config = await lint.calculateConfigForFile(resolve(app, 'src/queries.mjs'));
const sanity = await lint.lintText('export function probe() { return MISSING_LAB4; }\n',
  { filePath: resolve(app, 'src/queries.mjs') });
writeFileSync(resolve(directory, baseline ? 'baseline-config.json' : 'final-config.json'),
  JSON.stringify({ noUndef: config.rules['no-undef'] || null, probe: sanity[0].messages }, null, 2) + '\n');
if (!baseline && !sanity[0].messages.some((row) => row.ruleId === 'no-undef')) {
  throw new Error('Recommended no-undef rule must actually run');
}
const clean = (report) => ({ file: relative(app, report.filePath).replaceAll('\\', '/'),
  messages: report.messages, errorCount: report.errorCount, warningCount: report.warningCount });
writeFileSync(resolve(directory, baseline ? 'baseline.json' : 'final.json'),
  JSON.stringify(reports.map(clean), null, 2) + '\n');
{
  const originals = {
    'null-dereference': readFileSync(resolve(app, 'src/events.mjs'), 'utf8'),
    'duplicate-charge': readFileSync(resolve(app, 'src/trading.mjs'), 'utf8'),
    'undefined-name': readFileSync(resolve(app, 'src/queries.mjs'), 'utf8'),
  };
  const mutations = {
    'null-dereference': originals['null-dereference'].replace("const name = text(tier.name,", "const name = text(null.name,"),
    'duplicate-charge': originals['duplicate-charge'].replace('this.recordPayment(orderId, order.price_cents);',
      'this.recordPayment(orderId, order.price_cents);\n      this.recordPayment(orderId, order.price_cents);'),
    'undefined-name': originals['undefined-name'].replace('return tier.capacity - occupied;', 'return tier.capacity - occupiedSeats;'),
  };
  const injected = [];
  for (const [name, code] of Object.entries(mutations)) {
    if (code === originals[name]) throw new Error(`Mutation anchor missing: ${name}`);
    const path = name === 'null-dereference' ? 'events.mjs' : name === 'duplicate-charge' ? 'trading.mjs' : 'queries.mjs';
    const report = await lint.lintText(code, { filePath: resolve(app, 'src', path) });
    injected.push({ mutation: name, target: `src/${path}`, reports: report.map(clean) });
    writeFileSync(resolve(directory, `${baseline ? 'baseline' : 'final'}-${name}.mjs.txt`), code);
  }
  writeFileSync(resolve(directory, baseline ? 'injected.json' : 'injected-final.json'), JSON.stringify(injected, null, 2) + '\n');
  // A classified candidate, not a made-up tool warning: no-unused-vars flags this intentional probe parameter.
  const candidate = await lint.lintText('export function diagnosticProbe(context) { return 1; }\n',
    { filePath: resolve(app, 'src/diagnostic-probe.mjs') });
  writeFileSync(resolve(directory, baseline ? 'intentional-probe.json' : 'intentional-probe-final.json'), JSON.stringify(candidate.map(clean), null, 2) + '\n');
}
console.log(JSON.stringify({ tool: 'ESLint', version: ESLint.version, baseline,
  files: reports.length, errors: reports.reduce((n, r) => n + r.errorCount, 0),
  warnings: reports.reduce((n, r) => n + r.warningCount, 0) }, null, 2));
if (reports.some((report) => report.errorCount || report.warningCount)) process.exitCode = 1;

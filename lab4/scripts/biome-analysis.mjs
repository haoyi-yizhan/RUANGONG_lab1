import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { redactOutput } from './redact-output.mjs';

const lab = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = resolve(lab, '../lab3');
const output = join(lab, 'analyze/Biome');
mkdirSync(join(output, 'fixtures'), { recursive: true });
const temporary = join(lab, '.tools/biome-fixtures');
mkdirSync(temporary, { recursive: true });
const executable = join(lab, 'node_modules/@biomejs/biome/bin/biome');
const flags = ['lint', '--config-path=biome.json', '--reporter=json', '--max-diagnostics=none'];
function run(name, args, input) {
  const result = spawnSync(process.execPath, [executable, ...flags, ...args], {
    cwd: lab,
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error || ![0, 1].includes(result.status)) {
    throw new Error(redactOutput(result.stderr || result.error?.message || 'Biome failed'));
  }
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(redactOutput(result.stderr || result.stdout));
  }
  writeFileSync(join(output, `${name}.json`), redactOutput(JSON.stringify(report, null, 2)) + '\n');
  writeFileSync(join(output, `${name}.stderr.txt`), redactOutput(result.stderr));
  return { exitCode: result.status, report };
}

// Only source paths are supplied: no dependency, data, historical evidence or formal fixtures.
const scanPaths = [
  '../lab3/src',
  '../lab3/public/app.js',
  '../lab3/scripts',
  '../lab3/tests',
  '../lab3/eslint.config.mjs',
];
const hashes = [];
function hashFile(filename) {
  hashes.push({
    file: relative(app, filename).replaceAll('\\', '/'),
    sha256: createHash('sha256').update(readFileSync(filename)).digest('hex'),
  });
}
for (const directory of ['src', 'scripts', 'tests']) {
  for (const file of readdirSync(join(app, directory))) {
    if (file.endsWith('.mjs')) hashFile(join(app, directory, file));
  }
}
hashFile(join(app, 'public/app.js'));
hashFile(join(app, 'eslint.config.mjs'));
const actual = run('project', scanPaths);

const fixtures = [
  {
    id: 'undeclared-inventory',
    category: 'lint/correctness/noUndeclaredVariables',
    code: 'function remaining(capacity, occupied) {\n  return capacity - occupiedSeats;\n}\n',
    proof:
      "assert.throws(() => context.remaining(1, 0), error => error.name === 'ReferenceError');",
    check(context) {
      assert.throws(
        () => context.remaining(1, 0),
        (e) => e.name === 'ReferenceError',
      );
    },
    judgment: 'true_positive',
    cwe: 'CWE-457',
    explanation: '余票计算把已声明occupied误写成occupiedSeats，真实执行抛ReferenceError。',
  },
  {
    id: 'loose-order-state',
    category: 'lint/suspicious/noDoubleEquals',
    code: 'function isIssued(state) {\n  return state == 1;\n}\n',
    proof:
      'assert.equal(context.isIssued(true), true); // boolean must not be an issued numeric state',
    check(context) {
      assert.equal(context.isIssued(true), true);
      assert.notEqual(true, 1);
    },
    judgment: 'true_positive',
    cwe: 'CWE-697',
    explanation:
      '孤立状态判断实验中==让布尔true误判为数值状态1；实际执行确认类型混淆。不是当前项目使用数值状态的声明。',
  },
  {
    id: 'duplicate-refund-key',
    category: 'lint/suspicious/noDuplicateObjectKeys',
    code: 'function quote(paid) {\n  return { refundCents: paid, refundCents: 0 };\n}\n',
    proof: 'assert.equal(context.quote(10000).refundCents, 0); // expected full refund 10000',
    check(context) {
      assert.equal(context.quote(10000).refundCents, 0);
    },
    judgment: 'true_positive',
    cwe: 'CWE-682',
    explanation: '同一对象键重复，后一个0覆盖全退金额；真实执行退票报价变成0。',
  },
  {
    id: 'constant-program-eval',
    category: 'lint/security/noGlobalEval',
    code: 'function constantCalculation() {\n  return eval("2 + 2");\n}\n',
    proof: 'assert.equal(context.constantCalculation(), 4); // no user-controlled data flow',
    check(context) {
      assert.equal(context.constantCalculation(), 4);
    },
    judgment: 'false_positive',
    cwe: 'CWE-95',
    explanation:
      '工具正确识别eval规则；此夹具仅执行固定常量，无用户输入注入，故不能据此确认代码注入漏洞。相对安全漏洞目标属非缺陷告警。',
  },
];
const classified = { true_positive: [], false_positive: [] };
for (const fixture of fixtures) {
  writeFileSync(join(output, 'fixtures', `${fixture.id}.js.txt`), fixture.code);
  const inputFile = join(temporary, `${fixture.id}.js`);
  writeFileSync(inputFile, fixture.code);
  const result = run(fixture.id, [inputFile]);
  const diagnostic = result.report.diagnostics.find((d) => d.category === fixture.category);
  assert.ok(diagnostic, `Enabled rule did not detect ${fixture.id}`);
  const context = vm.createContext({});
  vm.runInContext(fixture.code, context, { timeout: 1000 });
  fixture.check(context);
  classified[fixture.judgment].push({
    id: fixture.id,
    CWE: fixture.cwe,
    name: fixture.category,
    File: `lab4/analyze/Biome/fixtures/${fixture.id}.js.txt`,
    Line: 2,
    At: fixture.code.split('\n')[1].trim(),
    scope: 'isolated deliberate fixture',
    toolMessage: diagnostic.description || diagnostic.message,
    evidence: `analyze/Biome/${fixture.id}.json`,
    runtimeAssertion: fixture.proof,
    runtimeReplayPassed: true,
    adjudication: fixture.explanation,
  });
}
for (const [type, rows] of Object.entries(classified)) {
  writeFileSync(join(output, `${type}.json`), JSON.stringify(rows, null, 2) + '\n');
}

// A known real business weakness outside these rules: missing nested-null validation.
const blindSpot = 'function tierName(tier) {\n  return tier.name;\n}\n';
writeFileSync(join(output, 'fixtures/null-input-blind-spot.js.txt'), blindSpot);
const blindFile = join(temporary, 'null-input-blind-spot.js');
writeFileSync(blindFile, blindSpot);
const blind = run('null-input-blind-spot', [blindFile]);
const context = vm.createContext({});
vm.runInContext(blindSpot, context);
assert.throws(
  () => context.tierName(null),
  (e) => e.name === 'TypeError',
);

const summary = {
  tool: 'Biome',
  version: '2.6.10',
  engine: 'independent parser and linter; no ESLint plugin',
  mode: 'lint only, explicit 9 correctness/suspicious/security rules, no write/no network',
  scope: scanPaths,
  sourceFiles: hashes.length,
  files: hashes,
  projectExitCode: actual.exitCode,
  projectSummary: actual.report.summary,
  selectedReports: {
    truePositive: classified.true_positive.length,
    falsePositive: classified.false_positive.length,
    falseDiscoveryShare: classified.false_positive.length / fixtures.length,
  },
  blindSpot: {
    category: 'nested-null input',
    reportedDiagnostics: blind.report.diagnostics.length,
    runtimeError: 'TypeError',
    interpretation: 'A miss under the selected rules; not a false positive.',
  },
  limits:
    'Selected fixture results, not production defect counts or general tool precision. Constant eval is a correct rule match but not evidence of user-input injection.',
};
writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(
  JSON.stringify(
    {
      tool: summary.tool,
      version: summary.version,
      sourceFiles: hashes.length,
      project: actual.report.summary,
      selectedReports: summary.selectedReports,
      blindSpot: summary.blindSpot,
    },
    null,
    2,
  ),
);
if (actual.exitCode !== 0 || actual.report.summary.errors || actual.report.summary.warnings) {
  process.exitCode = 1;
}

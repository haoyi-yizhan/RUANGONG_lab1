const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const labRoot = path.resolve(__dirname, '..');
const outputRoot = path.join(labRoot, 'analyze/esverify');
fs.mkdirSync(outputRoot, { recursive: true });
const installation = labRoot;
const esverify = require(path.join(installation, 'node_modules/esverify'));
const { valueToPlain } = require(
  path.join(installation, 'node_modules/esverify/build/main/model.js'),
);
const solver = process.env.ESVERIFY_Z3 || path.join(labRoot, '.tools/z3-4.6.0-x64-win/bin/z3.exe');
if (!fs.existsSync(solver))
  throw new Error('Run python scripts/setup-esverify.py first, or provide ESVERIFY_Z3');
const version = require('node:child_process')
  .execFileSync(solver, ['-version'], { encoding: 'utf8', windowsHide: true })
  .trim();
if (!version.startsWith('Z3 version 4.6.0')) throw new Error('Expected Z3 4.6.0');
const utilPath = path.join(installation, 'node_modules/esverify/build/main/util.js');
if (!fs.readFileSync(utilPath, 'utf8').includes('lab4: normalize solver CRLF only'))
  throw new Error('Run setup-esverify.py after npm ci');
const directory = path.join(outputRoot, 'cases');
fs.mkdirSync(directory, { recursive: true });
const smtDirectory = path.join(outputRoot, 'smt');
fs.mkdirSync(smtDirectory, { recursive: true });
let currentCase = '';
let conditionIndex = 0;
const originalPrepareSMT = esverify.VerificationCondition.prototype.prepareSMT;
esverify.VerificationCondition.prototype.prepareSMT = function () {
  const text = originalPrepareSMT.call(this);
  this.trialStem = currentCase + '-' + String(++conditionIndex).padStart(2, '0');
  fs.writeFileSync(path.join(smtDirectory, this.trialStem + '.smt2'), text);
  return text;
};
const originalSolveLocal = esverify.VerificationCondition.prototype.solveLocal;
esverify.VerificationCondition.prototype.solveLocal = async function (text) {
  const output = await originalSolveLocal.call(this, text);
  fs.writeFileSync(path.join(smtDirectory, this.trialStem + '.output.txt'), output);
  return output;
};

const cases = {
  '01-smoke-correct': `function max(a, b) {
  requires(typeof a === 'number');
  requires(typeof b === 'number');
  ensures(result => result >= a && result >= b);
  if (a >= b) { return a; }
  return b;
}`,
  '02-smoke-mutated': `function max(a, b) {
  requires(typeof a === 'number');
  requires(typeof b === 'number');
  ensures(result => result >= a && result >= b);
  if (a >= b) { return b; }
  return a;
}`,
};

// Keep the actual project function body, replacing only implicit clock and DAY binding.
const projectFile = path.resolve(labRoot, '../lab3/src/trading.mjs');
const project = fs.readFileSync(projectFile, 'utf8');
const start = project.indexOf('  refundQuote(order, startsAt) {');
const end = project.indexOf('\n  leaveWaitlist(', start);
if (start < 0 || end < 0) throw new Error('Cannot locate actual refundQuote');
const method = project.slice(start, end).trim().replace(/,$/, '');
for (const anchor of [
  'this.now()',
  'until < 3 * DAY',
  'until > 7 * DAY',
  'Math.floor((order.paid_cents * percent + 50) / 100)',
  'refundCents: order.paid_cents - fee,',
]) {
  if (!method.includes(anchor))
    throw new Error('Refund source changed; review extraction: ' + anchor);
}
let extracted = method
  .replace('refundQuote(order, startsAt)', 'function refundQuote(order, startsAt, now)')
  .replaceAll('this.now()', 'now')
  .replaceAll('3 * DAY', '259200000')
  .replaceAll('7 * DAY', '604800000');
const specifications = `
  requires(typeof order === 'object' && order !== null);
  requires(typeof order.state === 'string');
  requires(typeof order.full_refund === 'boolean');
  requires(Number.isInteger(order.paid_cents));
  requires(order.paid_cents >= 1 && order.paid_cents <= 100000000);
  requires(Number.isInteger(startsAt) && Number.isInteger(now));
  requires(startsAt >= 0 && startsAt <= 2100000000000);
  requires(now >= 0 && now <= 2100000000000);
  ensures(result => typeof result === 'object' && result !== null);
  ensures(result => result.allowed === (order.state === 'issued' &&
    (order.full_refund || startsAt - now >= 259200000)));
  ensures(result => !result.allowed || (result.feeCents >= 0 &&
    result.refundCents >= 0 && result.refundCents <= order.paid_cents &&
    result.refundCents + result.feeCents === order.paid_cents));
  ensures(result => !result.allowed || result.percent ===
    (order.full_refund ? 0 : startsAt - now > 604800000 ? 20 : 40));
  ensures(result => !result.allowed || result.feeCents <=
    (order.paid_cents * result.percent + 50) / 100);
  ensures(result => !result.allowed || result.feeCents >
    (order.paid_cents * result.percent + 50) / 100 - 1);
`;
extracted = extracted.replace('{', '{' + specifications);
cases['03-refund-extracted-template-original'] = extracted;
// Display text only: equivalent concatenation avoids unsupported template-literal syntax.
const withoutTemplate = extracted.replace(
  '`退票手续费 ${percent}%`',
  "'退票手续费 ' + percent + '%'",
);
cases['03b-refund-floor-original'] = withoutTemplate;
cases['04-refund-trunc-adapted'] = withoutTemplate.replace('Math.floor(', 'Math.trunc(');
cases['05-refund-sign-mutated'] = cases['04-refund-trunc-adapted'].replace(
  'refundCents: order.paid_cents - fee,',
  'refundCents: order.paid_cents + fee,',
);
cases['06-refund-boundary-mutated'] = cases['04-refund-trunc-adapted'].replace(
  'until < 259200000',
  'until <= 259200000',
);
cases['07-project-unmodified-module'] = project;
// Verify the numeric/state projection separately: display-only reason is outside the specification.
const core = cases['04-refund-trunc-adapted']
  .replace(/, reason: '[^']*'/g, '')
  .replace(/^\s*reason: .*\r?\n/gm, '');
cases['08-refund-core-correct'] = core;
cases['09-refund-core-sign-mutated'] = core.replace(
  'refundCents: order.paid_cents - fee,',
  'refundCents: order.paid_cents + fee,',
);
cases['10-refund-core-boundary-mutated'] = core.replace('until < 259200000', 'until <= 259200000');

function messageView(message) {
  const result = {
    status: message.status,
    type: message.type || null,
    description: message.description,
    loc: message.loc,
  };
  if (message.model) {
    try {
      result.counterexample = Object.fromEntries(
        [...message.model.variables()].map((name) => [
          name,
          esverify.valueToString(message.model.valueOf(name)),
        ]),
      );
      result.concreteInputs = Object.fromEntries(
        ['order', 'startsAt', 'now', 'a', 'b']
          .filter((name) => message.model.variables().has(name))
          .map((name) => [name, valueToPlain(message.model.valueOf(name))]),
      );
    } catch (error) {
      result.modelReadError = error.message;
    }
  }
  if (message.error) result.error = message.error.message;
  return result;
}

const original = vm.runInNewContext('({' + method + '})', {
  DAY: 86400000,
}).refundQuote;
const runtimeCore = vm.runInNewContext('(' + core + ')', {
  requires() {},
  ensures() {},
});
let randomState = 20261207;
const random = () => {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState;
};
let comparisons = 0;
for (let i = 0; i < 5000; i++) {
  const now = 1000000000000;
  const offsets = [
    259200000 - 1,
    259200000,
    259200000 + 1,
    604800000 - 1,
    604800000,
    604800000 + 1,
  ];
  const offset = i < offsets.length ? offsets[i] : random() % (30 * 86400000);
  const order = {
    state: ['issued', 'pending', 'waiting', 'refunded'][i % 4],
    full_refund: Boolean(Math.floor(i / 4) % 2),
    paid_cents: 1 + (random() % 100000000),
  };
  const expected = original.call({ now: () => now }, order, now + offset);
  const actual = runtimeCore(order, now + offset, now);
  for (const key of ['allowed', 'percent', 'feeCents', 'refundCents']) {
    if (actual[key] !== expected[key]) throw new Error('Projection mismatch: ' + key);
  }
  comparisons++;
}

for (const state of [
  'issued',
  'pending',
  'waiting',
  'closed',
  'cancelled',
  'refunded',
  'checked_in',
  'redeemed',
  'absent',
]) {
  for (const full_refund of [false, true]) {
    for (const paid_cents of [1, 2, 3, 8, 10000, 10001, 100000000]) {
      for (const offset of [
        -1, 0, 259199999, 259200000, 259200001, 604799999, 604800000, 604800001,
      ]) {
        const order = { state, full_refund, paid_cents };
        const now = 1000000000000;
        const expected = original.call({ now: () => now }, order, now + offset);
        const actual = runtimeCore(order, now + offset, now);
        for (const key of ['allowed', 'percent', 'feeCents', 'refundCents']) {
          if (actual[key] !== expected[key])
            throw new Error('Boundary projection mismatch: ' + key);
        }
        comparisons++;
      }
    }
  }
}

(async () => {
  const results = [];
  for (const [name, source] of Object.entries(cases)) {
    if (!process.argv.includes('--all') && !/^(08|09|10)/.test(name)) continue;
    const filename = path.join(directory, name + '.js');
    currentCase = name;
    conditionIndex = 0;
    fs.writeFileSync(filename, source + '\n');
    if (solver === '--generate-only') {
      const conditions = esverify.verificationConditions(source, {
        filename: name + '.js',
      });
      console.log(
        name,
        Array.isArray(conditions)
          ? conditions.length + ' verification conditions'
          : JSON.stringify(conditions),
      );
      continue;
    }
    const started = Date.now();
    const messages = await esverify.verify(source, {
      filename: name + '.js',
      z3path: solver,
      remote: false,
      timeout: 10,
      quiet: true,
      verbose: false,
      logformat: 'simple',
    });
    const entry = {
      name,
      elapsedMs: Date.now() - started,
      messages: messages.map(messageView),
    };
    if (/^(09|10)/.test(name)) {
      const fault = entry.messages.find((message) => message.type === 'incorrect');
      if (!fault?.concreteInputs) throw new Error('Missing concrete counterexample: ' + name);
      const { order, startsAt, now } = fault.concreteInputs;
      const mutated = vm.runInNewContext('(' + source + ')', {
        requires() {},
        ensures() {},
      });
      const actual = mutated(order, startsAt, now);
      const expected = original.call({ now: () => now }, order, startsAt);
      entry.runtimeReplay = {
        inputs: { order, startsAt, now },
        until: startsAt - now,
        mutated: actual,
        project: expected,
        actualMismatch:
          actual.allowed !== expected.allowed || actual.refundCents !== expected.refundCents,
      };
      if (!entry.runtimeReplay.actualMismatch) throw new Error('Counterexample did not replay');
    }
    results.push(entry);
    console.log(
      name +
        ': ' +
        JSON.stringify(
          entry.messages.reduce((counts, m) => {
            const key = m.status + (m.type ? '/' + m.type : '');
            counts[key] = (counts[key] || 0) + 1;
            return counts;
          }, {}),
        ),
    );
    fs.writeFileSync(
      path.join(outputRoot, 'result.json'),
      JSON.stringify(
        {
          node: process.version,
          esverify: '0.26.6',
          solver: 'Z3 4.6.0 (independent pinned executable)',
          remote: false,
          projectSHA256: crypto.createHash('sha256').update(project).digest('hex'),
          compatibilityPatch:
            'setup-esverify.py normalizes CRLF in esverify model parsing only; verification rules unchanged.',
          differentialComparisons: comparisons,
          transformation:
            'Extract current refundQuote; explicit now and numeric DAY; remove display reason; nonnegative Math.floor becomes Math.trunc. Bounds and transformation are part of scope.',
          results,
        },
        null,
        2,
      ) + '\n',
    );
  }
  const correct = results.find((row) => row.name === '08-refund-core-correct');
  if (
    !correct ||
    correct.messages.length !== 30 ||
    correct.messages.some((m) => m.status !== 'verified')
  ) {
    throw new Error('Correct numeric/state projection did not verify completely');
  }
  for (const name of ['09-refund-core-sign-mutated', '10-refund-core-boundary-mutated']) {
    const row = results.find((entry) => entry.name === name);
    if (!row?.runtimeReplay?.actualMismatch || !row.messages.some((m) => m.type === 'incorrect')) {
      throw new Error('Expected mutation counterexample missing: ' + name);
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

import fc from 'fast-check';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { eventInput, NOW } from '../test/helpers.mjs';

const baseline = process.argv.includes('--baseline');
const source = process.env.LAB4_SOURCE || resolve(baseline ? 'analyze/baseline' : '../lab3');
const { TicketingSystem } = await import(pathToFileURL(resolve(source, 'src/system.mjs')));
const { DomainError } = await import(pathToFileURL(resolve(source, 'src/errors.mjs')));
const s = new TicketingSystem({ clock: () => NOW });
s.bootstrap();
const organizer = s.db.prepare("SELECT id FROM users WHERE role='organizer'").get().id;
const seed = 20261206;
const output = resolve('evidence', baseline ? 'baseline' : 'final');
mkdirSync(output, { recursive: true });
const invalid = fc.oneof(fc.constant(null), fc.constant([]), fc.boolean(), fc.integer(), fc.string());
const result = fc.check(fc.property(fc.array(invalid, { minLength: 1, maxLength: 20 }), (tiers) => {
  const input = eventInput(); input.sessions[0].tiers = tiers;
  const before = s.db.prepare('SELECT COUNT(*) n FROM events').get().n;
  try {
    s.createEvent(organizer, input);
    throw new Error('Invalid tiers accepted');
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
  }
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM events').get().n, before);
}), { seed, numRuns: 1000, examples: [[[null]]] });
const report = { tool: 'fast-check', version: fc.__version, seed, requestedRuns: 1000,
  numRuns: result.numRuns, numShrinks: result.numShrinks, failed: result.failed,
  counterexample: result.counterexample, counterexamplePath: result.counterexamplePath,
  error: result.errorInstance?.stack || null,
  scope: 'Direct createEvent API; unexpected exception is the crash oracle. HTTP catches it as 500, process need not terminate.' };
// Independent generated valid prices: integer cents conservation for the real refundQuote.
const refunds = fc.check(fc.property(fc.integer({ min: 1, max: 100000000 }),
  fc.integer({ min: 3 * 86400000, max: 30 * 86400000 }), (paid, offset) => {
    const quote = s.refundQuote({ state: 'issued', paid_cents: paid, full_refund: false }, NOW + offset);
    const percent = offset > 7 * 86400000 ? 20 : 40;
    const expectedFee = Number((BigInt(paid) * BigInt(percent) + 50n) / 100n);
    assert.equal(quote.feeCents, expectedFee);
    assert.equal(quote.refundCents + quote.feeCents, paid);
}), { seed, numRuns: 2000 });
report.refundProperty = { failed: refunds.failed, numRuns: refunds.numRuns };
writeFileSync(resolve(output, 'fuzz.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
s.close();
assert.equal(result.failed, baseline, baseline ? 'Baseline crash must reproduce' : 'No unexpected exceptions allowed');
assert.equal(refunds.failed, false);

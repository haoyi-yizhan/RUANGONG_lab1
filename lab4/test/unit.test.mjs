import test from 'node:test';
import assert from 'node:assert/strict';
import { tradingMethods } from '../../lab3/src/trading.mjs';
import { DAY, NOW } from './helpers.mjs';

const quote = (state, paid, offset, full = false) => tradingMethods.refundQuote.call(
  { now: () => NOW }, { state, paid_cents: paid, full_refund: full }, NOW + offset,
);
const cases = [
  ['8 days: 20%', 'issued', 10000, 8 * DAY, false, true, 2000, 8000],
  ['7 days plus 1ms: 20%', 'issued', 10000, 7 * DAY + 1, false, true, 2000, 8000],
  ['exactly 7 days: 40%', 'issued', 10000, 7 * DAY, false, true, 4000, 6000],
  ['7 days minus 1ms: 40%', 'issued', 10000, 7 * DAY - 1, false, true, 4000, 6000],
  ['5 days: 40%', 'issued', 10000, 5 * DAY, false, true, 4000, 6000],
  ['3 days plus 1ms: 40%', 'issued', 10000, 3 * DAY + 1, false, true, 4000, 6000],
  ['exactly 3 days allowed', 'issued', 10000, 3 * DAY, false, true, 4000, 6000],
  ['3 days minus 1ms denied', 'issued', 10000, 3 * DAY - 1, false, false, 0, 0],
  ['at start denied', 'issued', 10000, 0, false, false, 0, 0],
  ['after start denied', 'issued', 10000, -DAY, false, false, 0, 0],
  ['full refund before start', 'issued', 10001, 2 * DAY, true, true, 0, 10001],
  ['full refund after start', 'issued', 10001, -DAY, true, true, 0, 10001],
  ['one cent 20% rounds down', 'issued', 1, 8 * DAY, false, true, 0, 1],
  ['three cents 20% rounds up', 'issued', 3, 8 * DAY, false, true, 1, 2],
  ['two cents 40% rounds up', 'issued', 2, 5 * DAY, false, true, 1, 1],
  ['price upper bound', 'issued', 100000000, 5 * DAY, false, true, 40000000, 60000000],
  ...['pending', 'waiting', 'closed', 'cancelled', 'refunded', 'checked_in', 'redeemed', 'absent']
    .map((state) => [`${state} denied even with full refund`, state, 10000, 8 * DAY, true, false, 0, 0]),
];
for (const [name, state, paid, offset, full, allowed, fee, refund] of cases) {
  test(`refundQuote: ${name}`, () => {
    const actual = quote(state, paid, offset, full);
    assert.equal(actual.allowed, allowed);
    assert.equal(actual.feeCents, fee);
    assert.equal(actual.refundCents, refund);
    if (allowed) assert.equal(actual.feeCents + actual.refundCents, paid);
  });
}

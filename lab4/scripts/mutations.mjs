import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { eventInput, NOW, DAY } from '../test/helpers.mjs';

const specifications = [
  ['null-dereference', 'events.mjs', "text(tier.name,", "text(null.name,"],
  ['undefined-name', 'queries.mjs', 'return tier.capacity - occupied;', 'return tier.capacity - occupiedSeats;'],
  ['duplicate-charge', 'trading.mjs', 'this.recordPayment(orderId, order.price_cents);',
    'this.recordPayment(orderId, order.price_cents);\n      this.recordPayment(orderId, order.price_cents);'],
  ['oversell-guard', 'trading.mjs', 'available > 0 || waitlist', 'available >= 0 || waitlist'],
  ['refund-sign', 'trading.mjs', 'refundCents: order.paid_cents - fee,', 'refundCents: order.paid_cents + fee,'],
  ['reverse-fifo', 'trading.mjs', 'ORDER BY w.sequence LIMIT 1', 'ORDER BY w.sequence DESC LIMIT 1'],
];
const reports = [];
for (const [name, file, before, after] of specifications) {
  const directory = mkdtempSync(join(tmpdir(), `lab4-${name}-`));
  cpSync('../lab3/src', join(directory, 'src'), { recursive: true });
  // Keep setup realistic; inject after bootstrapping so bad queries cannot invalidate fixtures.
  const { TicketingSystem: Original } = await import(pathToFileURL(join(directory, 'src/system.mjs')));
  const original = new Original({ filename: join(directory, 'test.sqlite'), clock: () => NOW });
  original.bootstrap();
  const role = (r) => original.db.prepare('SELECT id FROM users WHERE role=? LIMIT 1').get(r).id;
  const admin = role('admin'); const organizer = role('organizer');
  const buyer = role('participant');
  const created = original.createEvent(organizer, eventInput());
  original.review(admin, original.listReviews(admin).find((r) => r.eventId === created.id).id,
    { approved: true });
  const tierId = created.sessions[0].tiers[0].id;
  const second = original.register({ phone: '13900000101', password: 'Password123!', role: 'participant' }).user;
  original.verify(second.id, { name: 'Second', idNumber: '11010119900101101X' });
  const third = original.register({ phone: '13900000102', password: 'Password123!', role: 'participant' }).user;
  original.verify(third.id, { name: 'Third', idNumber: '11010119900101102X' });
  const pending = original.createOrder(buyer, { tierId });
  if (name === 'reverse-fifo') original.pay(buyer, pending.id);
  const queue = name === 'reverse-fifo' ? [second, third].map((u) =>
    original.createOrder(u.id, { tierId, waitlist: true }).id) : [];
  original.close();
  const target = join(directory, 'src', file);
  const code = readFileSync(target, 'utf8');
  assert.ok(code.includes(before), name);
  writeFileSync(target, code.replace(before, after));
  // A second directory provides fresh ESM module URLs, without overwriting the original application.
  const mutated = join(directory, 'mutated');
  cpSync(join(directory, 'src'), mutated, { recursive: true });
  const { TicketingSystem } = await import(pathToFileURL(join(mutated, 'system.mjs')));
  const s = new TicketingSystem({ filename: join(directory, 'test.sqlite'), clock: () => NOW });
  let observed;
  try {
    if (name === 'null-dereference') {
      assert.throws(() => s.validateEvent(eventInput()), TypeError);
      observed = 'TypeError on otherwise valid event';
    } else if (name === 'undefined-name') {
      assert.throws(() => s.remaining(tierId), ReferenceError);
      observed = 'ReferenceError on valid inventory query';
    } else if (name === 'duplicate-charge') {
      assert.throws(() => s.pay(buyer, pending.id), /UNIQUE/u);
      assert.equal(s.orderView(pending.id).state, 'pending');
      assert.equal(s.db.prepare('SELECT COUNT(*) n FROM payments WHERE order_id=?').get(pending.id).n, 0);
      observed = 'UNIQUE constraint error; transaction rollback prevents double debit';
    } else if (name === 'oversell-guard') {
      const extra = s.createOrder(second.id, { tierId });
      assert.equal(extra.state, 'waiting');
      // Important refinement: the state assignment independently prevents overselling.
      assert.equal(s.remaining(tierId), 0);
      observed = 'User is prepaid/queued without opting in; no oversell because state guard remains';
    } else if (name === 'refund-sign') {
      const quote = s.refundQuote({ state: 'issued', paid_cents: 10000 }, NOW + 8 * DAY);
      assert.equal(quote.refundCents, 12000);
      observed = 'Quote exceeds payment: 12000 cents for 10000 cents paid';
    } else {
      s.refund(buyer, pending.id);
      assert.equal(s.orderView(queue[0]).state, 'waiting');
      assert.equal(s.orderView(queue[1]).state, 'issued');
      observed = 'Later waiter is promoted before earlier waiter';
    }
    reports.push({ name, file: `lab3/src/${file}`, before, after, reproduced: true, observed });
  } finally { s.close(); }
}
writeFileSync('analyze/mutation-results.json', JSON.stringify(reports, null, 2) + '\n');
console.log(JSON.stringify(reports, null, 2));

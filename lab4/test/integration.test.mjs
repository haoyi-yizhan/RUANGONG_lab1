import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, NOW, DAY } from './helpers.mjs';
import { createApplication } from '../../lab3/src/server.mjs';

test('I1 M1-M7 bottom-up integration: publish, pay, FIFO promote, check in, export, audit', (t) => {
  const x = fixture(t); const s = x.system;
  const event = x.publish(); const session = event.sessions[0]; const tier = session.tiers[0];
  const a = x.buyer(); const b = x.buyer(); const c = x.buyer();
  // M1 accounts; M2 publication/review; M3 queries; M4 trading; M5 check-in;
  // M6 statistics/export; M7 persistence/audit/notifications. No business stubs.
  assert.equal(s.listEvents(a.id, { id: event.id }).length, 1);
  const first = s.createOrder(a.id, { tierId: tier.id });
  const paid = s.pay(a.id, first.id);
  assert.equal(paid.state, 'issued'); assert.equal(s.remaining(tier.id), 0);
  const second = s.createOrder(b.id, { tierId: tier.id, waitlist: true });
  const third = s.createOrder(c.id, { tierId: tier.id, waitlist: true });
  assert.equal(second.waitlistPosition, 1); assert.equal(third.waitlistPosition, 2);
  const refund = s.refund(a.id, first.id);
  assert.equal(refund.refundCents, 8001);
  assert.equal(s.orderView(second.id).state, 'issued');
  assert.equal(s.orderView(third.id).state, 'waiting');
  assert.equal(s.remaining(tier.id), 0);
  assert.ok(s.listMessages(b.id).some((row) => row.body.includes(second.id)));
  s.leaveWaitlist(c.id, third.id);
  assert.equal(s.orderView(third.id).refundCents, 10001);
  x.setNow(NOW + 10 * DAY - 2 * 3600000);
  s.openCheckin(x.role('admin'), session.id);
  const ticket = s.orderView(second.id);
  assert.equal(s.checkin(x.role('checker'), { code: ticket.code, idNumber: b.idNumber }).admitted, true);
  assert.throws(() => s.checkin(x.role('checker'), { code: ticket.code, idNumber: b.idNumber }),
    { code: 'ALREADY_CHECKED_IN' });
  const stats = s.statistics(x.role('organizer'), session.id);
  assert.equal(stats.attended, 1); assert.equal(stats.waiting, 0);
  assert.equal(stats.refunded, 2); assert.equal(stats.attendanceRate, 1);
  const csv = s.exportRoster(x.role('organizer'), event.id, session.id);
  assert.ok(csv.includes(b.phone)); assert.ok(!csv.includes(b.idNumber));
  assert.ok(!csv.includes(a.phone));
  const logs = s.listAudit(x.role('admin'));
  for (const action of ['approve_publish', 'payment_success', 'waitlist_promoted',
    'self_refund', 'checkin_success', 'export_roster']) {
    assert.ok(logs.some((row) => row.action === action), action);
  }
  x.setNow(NOW + 10 * DAY + 7200001); s.maintain();
  assert.equal(s.orderView(second.id).state, 'redeemed');
});

test('I2 real HTTP concurrent reservation, server-order FIFO and refund accounting', async (t) => {
  const x = fixture(t); const s = x.system; const event = x.publish();
  const tierId = event.sessions[0].tiers[0].id;
  const server = createApplication({ system: s });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => server.close(done)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const users = Array.from({ length: 8 }, () => x.buyer());
  const cookies = await Promise.all(users.map(async (user) => {
    const response = await fetch(`${base}/api/login`, { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        phone: user.phone, password: 'Password123!' }) });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }));
  const results = await Promise.all(cookies.map(async (cookie) => {
    const response = await fetch(`${base}/api/orders`, { method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ tierId, waitlist: true }) });
    assert.equal(response.status, 200); return (await response.json()).data;
  }));
  assert.equal(results.filter((row) => row.state === 'pending').length, 1);
  assert.equal(results.filter((row) => row.state === 'waiting').length, 7);
  assert.equal(s.remaining(tierId), 0);
  const pending = results.find((row) => row.state === 'pending');
  const queue = s.db.prepare('SELECT order_id FROM waitlist WHERE tier_id=? ORDER BY sequence').all(tierId);
  s.pay(pending.userId, pending.id);
  s.refund(pending.userId, pending.id);
  assert.equal(s.orderView(queue[0].order_id).state, 'issued');
  for (let i = 1; i < queue.length; i++) assert.equal(s.orderView(queue[i].order_id).state, 'waiting');
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM orders WHERE tier_id=? AND seat IS NOT NULL AND state=?')
    .get(tierId, 'issued').n, 1);
  assert.equal(s.db.prepare('SELECT amount_cents FROM refunds WHERE order_id=?').get(pending.id).amount_cents, 8001);
});

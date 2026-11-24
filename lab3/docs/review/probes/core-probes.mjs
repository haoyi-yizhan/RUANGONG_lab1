// AI review probes. These inspect the existing implementation; they do not fix it.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { TicketingSystem } from '../../../src/system.mjs';

const DAY = 86400000;
const results = [];

function fixture(capacity = 1) {
  let now = Date.parse('2032-01-01T00:00:00Z');
  const system = new TicketingSystem({ clock: () => now });
  system.bootstrap();
  const accounts = system.db.prepare('SELECT id,role FROM users').all();
  const admin = accounts.find((row) => row.role === 'admin').id;
  const organizer = accounts.find((row) => row.role === 'organizer').id;
  const checker = accounts.find((row) => row.role === 'checker').id;
  let serial = 100;
  function user(verified = true) {
    const n = ++serial;
    const { user: account } = system.register({
      phone: `139${String(n).padStart(8, '0')}`,
      password: 'ReviewPass123',
      role: 'participant',
    });
    const identity = `11010119900101${String(n).padStart(3, '0')}X`;
    if (verified) system.verify(account.id, { name: `Review${n}`, idNumber: identity });
    return { id: account.id, identity };
  }
  const iso = (value) => new Date(value).toISOString();
  const event = system.createEvent(organizer, {
    title: '独立核心审查',
    kind: 'lecture',
    speaker: 'Review',
    theme: 'Review',
    publishAt: iso(now - 1000),
    sessions: [
      {
        startsAt: iso(now + 10 * DAY),
        endsAt: iso(now + 10 * DAY + 7200000),
        saleAt: iso(now - 1000),
        deadline: iso(now + 9 * DAY),
        location: 'Review Hall',
        tiers: [{ name: 'Review', priceCents: 10001, capacity }],
      },
    ],
  });
  const review = system.listReviews(admin).find((row) => row.eventId === event.id);
  system.review(admin, review.id, { approved: true });
  const session = event.sessions[0];
  return {
    system,
    admin,
    checker,
    organizer,
    session,
    tier: session.tiers[0].id,
    user,
    setNow(value) {
      now = value;
    },
  };
}

function probe(name, action) {
  const context = fixture();
  try {
    const observed = action(context);
    results.push({ name, result: 'PASS', observed });
  } finally {
    context.system.close();
  }
}

probe('实名拒绝同时保持订单、支付和队列不变', ({ system, tier, user }) => {
  const buyer = user(false);
  for (const waitlist of [false, true]) {
    assert.throws(
      () => system.createOrder(buyer.id, { tierId: tier, waitlist }),
      (error) => error.code === 'IDENTITY_REQUIRED',
    );
  }
  const orders = system.db
    .prepare('SELECT COUNT(*) AS n FROM orders WHERE user_id=?')
    .get(buyer.id).n;
  assert.equal(orders, 0);
  return { rejectedRequests: 2, orders };
});

probe('一席购退与候补递补保持库存、座位、金额一致', ({ system, tier, user }) => {
  const a = user(),
    b = user();
  const first = system.createOrder(a.id, { tierId: tier });
  system.pay(a.id, first.id);
  const second = system.createOrder(b.id, { tierId: tier, waitlist: true });
  const refunded = system.refund(a.id, first.id);
  const promoted = system.listOrders(b.id).find((row) => row.id === second.id);
  assert.equal(refunded.refundCents, 8001);
  assert.equal(promoted.state, 'issued');
  assert.equal(promoted.seat, 'Review-0001');
  assert.ok(promoted.code);
  assert.equal(system.remaining(tier), 0);
  return { refundCents: refunded.refundCents, promotedState: promoted.state, remaining: 0 };
});

probe('退款写入后通知失败时整笔回滚', ({ system, tier, user }) => {
  const buyer = user();
  const order = system.createOrder(buyer.id, { tierId: tier });
  system.pay(buyer.id, order.id);
  const count = system.db.prepare('SELECT COUNT(*) AS n FROM audit').get().n;
  system.db.exec(`CREATE TRIGGER review_fail_message BEFORE INSERT ON messages
    BEGIN SELECT RAISE(ABORT,'review injected failure'); END;`);
  assert.throws(() => system.refund(buyer.id, order.id), /review injected failure/u);
  const after = system.listOrders(buyer.id).find((row) => row.id === order.id);
  const refunds = system.db
    .prepare('SELECT COUNT(*) AS n FROM refunds WHERE order_id=?')
    .get(order.id).n;
  const newAudits = system.db.prepare('SELECT COUNT(*) AS n FROM audit').get().n - count;
  assert.equal(after.state, 'issued');
  assert.equal(after.refundCents, 0);
  assert.equal(refunds, 0);
  assert.equal(newAudits, 0);
  assert.equal(system.remaining(tier), 0);
  return { state: after.state, refundCents: 0, refundRows: 0, committedRefundAudits: 0 };
});

probe('错误证件拒绝留记录，正确检票到结束保持座位占用', (x) => {
  const { system, tier, user, session, admin, checker } = x;
  const buyer = user();
  const order = system.createOrder(buyer.id, { tierId: tier });
  const paid = system.pay(buyer.id, order.id);
  x.setNow(Date.parse(session.startsAt) - 3600000);
  system.openCheckin(admin, session.id);
  assert.throws(
    () => system.checkin(checker, { code: paid.code, idNumber: 'wrong' }),
    (error) => error.code === 'IDENTITY_MISMATCH',
  );
  assert.equal(system.orderView(order.id).state, 'issued');
  assert.equal(
    system.db.prepare("SELECT COUNT(*) AS n FROM checkins WHERE result='IDENTITY_MISMATCH'").get()
      .n,
    1,
  );
  assert.equal(
    system.checkin(checker, { code: paid.code, idNumber: buyer.identity }).admitted,
    true,
  );
  assert.equal(system.remaining(tier), 0);
  x.setNow(Date.parse(session.endsAt));
  system.maintain();
  assert.equal(system.orderView(order.id).state, 'redeemed');
  assert.equal(system.remaining(tier), 0);
  return { deniedAttemptRecorded: true, finalState: 'redeemed', remaining: 0 };
});

probe('超时关闭后付款不得写入支付记录', (x) => {
  const { system, tier, user } = x;
  const buyer = user();
  const order = system.createOrder(buyer.id, { tierId: tier });
  x.setNow(Date.parse(order.paymentDeadline));
  assert.throws(
    () => system.pay(buyer.id, order.id),
    (error) => error.code === 'INVALID_STATE',
  );
  assert.equal(system.orderView(order.id).state, 'closed');
  assert.equal(
    system.db.prepare('SELECT COUNT(*) AS n FROM payments WHERE order_id=?').get(order.id).n,
    0,
  );
  assert.equal(system.remaining(tier), 1);
  return { finalState: 'closed', payments: 0, remaining: 1 };
});

const output = new URL('../verification/core-results.json', import.meta.url);
mkdirSync(new URL('../verification/', import.meta.url), { recursive: true });
writeFileSync(
  output,
  `${JSON.stringify({ node: process.version, executedAt: new Date().toISOString(), results }, null, 2)}\n`,
);
console.log(JSON.stringify({ passed: results.length, results }, null, 2));

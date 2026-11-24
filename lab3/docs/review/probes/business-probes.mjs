// AI review probes: observe defects without modifying application source or persistent data.
import assert from 'node:assert/strict';
import { TicketingSystem } from '../../../src/system.mjs';
import { createApplication } from '../../../src/server.mjs';

const DAY = 86400000;
const system = new TicketingSystem({ clock: () => Date.parse('2030-01-01T00:00:00Z') });
const results = [];
let serial = 0;
const now = system.now();
const iso = (time) => new Date(time).toISOString();

function user(role) {
  serial += 1;
  const phone = `139${String(serial).padStart(8, '0')}`;
  const registered = system.register({
    phone,
    password: 'Password123',
    role: role === 'organizer' ? role : 'participant',
  });
  system.verify(registered.user.id, {
    name: `Probe${serial}`,
    idNumber: `11010119900101${String(serial).padStart(3, '0')}X`,
  });
  if (role === 'admin')
    system.db.prepare('UPDATE users SET role=? WHERE id=?').run(role, registered.user.id);
  return { ...registered.user, phone };
}

const admin = user('admin');
const organizer = user('organizer');
function input() {
  return {
    title: 'AI review probe',
    kind: 'performance',
    speaker: 'Artist',
    theme: 'Music',
    publishAt: iso(now - 1000),
    sessions: [
      {
        startsAt: iso(now + 10 * DAY),
        endsAt: iso(now + 10 * DAY + 7200000),
        saleAt: iso(now - 1000),
        deadline: iso(now + 9 * DAY),
        location: 'Hall',
        tiers: [{ name: 'Standard', priceCents: 10000, capacity: 1 }],
      },
    ],
  };
}
function published() {
  const event = system.createEvent(organizer.id, input());
  const review = system
    .listReviews(admin.id)
    .find((row) => row.eventId === event.id && row.status === 'pending');
  system.review(admin.id, review.id, { approved: true });
  return event;
}

try {
  const event = published();
  const tierId = event.sessions[0].tiers[0].id;
  const first = user('participant');
  const queued = user('participant');
  const firstOrder = system.createOrder(first.id, { tierId });
  system.pay(first.id, firstOrder.id);
  const queuedOrder = system.createOrder(queued.id, { tierId, waitlist: true });
  const change = system.requestChange(organizer.id, event.id, {
    kind: 'reschedule',
    reason: 'Move hall',
    sessions: [
      {
        id: event.sessions[0].id,
        startsAt: iso(now + 11 * DAY),
        endsAt: iso(now + 11 * DAY + 7200000),
        location: 'New hall',
      },
    ],
  });
  system.review(admin.id, change.id, { approved: true });
  system.refund(first.id, firstOrder.id);
  const promoted = system.orderView(queuedOrder.id);
  assert.equal(promoted.state, 'issued');
  assert.equal(promoted.fullRefund, false);
  const refunded = system.refund(queued.id, queuedOrder.id);
  assert.equal(refunded.refundCents, 8000);
  results.push({
    probe: 'B1-prepaid-waitlist-reschedule',
    expectedUnderREQ010: 10000,
    actualRefundCents: refunded.refundCents,
    deductedCents: 2000,
    note: 'Waiting customer prepaid before approval and later received the changed event ticket; whether REQ010 includes this customer needs explicit decision.',
  });

  const pendingEvent = published();
  const pendingBuyer = user('participant');
  const pendingOrder = system.createOrder(pendingBuyer.id, {
    tierId: pendingEvent.sessions[0].tiers[0].id,
  });
  const pendingChange = system.requestChange(organizer.id, pendingEvent.id, {
    kind: 'reschedule',
    reason: 'Pending order boundary',
    sessions: [
      {
        id: pendingEvent.sessions[0].id,
        startsAt: iso(now + 11 * DAY),
        endsAt: iso(now + 11 * DAY + 7200000),
        location: 'New hall',
      },
    ],
  });
  system.review(admin.id, pendingChange.id, { approved: true });
  const paidAfterChange = system.pay(pendingBuyer.id, pendingOrder.id);
  assert.equal(paidAfterChange.fullRefund, false);
  const changeMessage = system
    .listMessages(pendingBuyer.id)
    .some((message) => message.body.includes('已变更'));
  assert.equal(changeMessage, false);
  results.push({
    probe: 'B1b-pending-then-pay-after-reschedule',
    fullRefund: paidAfterChange.fullRefund,
    changeNotificationReceived: changeMessage,
    note: 'Pending means unpaid at approval; REQ010 does not unambiguously give this customer the pre-change paid buyer rights. Explicitly decide whether payment must reconfirm changed terms.',
  });

  const auditCount = () =>
    system.db
      .prepare("SELECT COUNT(*) AS n FROM audit WHERE actor_id=? AND action='access_denied'")
      .get(first.id).n;
  const before = auditCount();
  assert.throws(() => system.listOrders(first.id, { userId: queued.id }), { code: 'FORBIDDEN' });
  const after = auditCount();
  assert.equal(after, before);
  results.push({
    probe: 'B2-order-filter-denial-audit',
    result: 'FORBIDDEN',
    newAccessDeniedAuditRows: after - before,
  });

  const cancelled = system.requestChange(organizer.id, event.id, {
    kind: 'cancel',
    reason: 'Cancellation request',
  });
  system.review(admin.id, cancelled.id, { approved: false, reason: 'Not accepted' });
  const eventAudit = system.listAudit(admin.id, { objectType: 'event', objectId: event.id });
  const reviewAudit = system.listAudit(admin.id, { objectType: 'review', objectId: cancelled.id });
  assert.equal(
    eventAudit.some((row) => row.action === 'review' && row.after === 'rejected'),
    false,
  );
  assert.equal(
    reviewAudit.some((row) => row.action === 'review' && row.after === 'rejected'),
    true,
  );
  results.push({
    probe: 'B3-rejected-change-event-audit',
    eventConclusionFound: false,
    reviewConclusionFound: true,
    note: 'The submit_change event record carries reviewId, but the API does not join that review conclusion into event audit results.',
  });

  const multiInput = input();
  multiInput.sessions[0].location = 'Hall A';
  multiInput.sessions.push({ ...multiInput.sessions[0], location: 'Hall B' });
  const multi = system.createEvent(organizer.id, multiInput);
  const multiReview = system
    .listReviews(admin.id)
    .find((row) => row.eventId === multi.id && row.status === 'pending');
  system.review(admin.id, multiReview.id, { approved: true });
  system.createOrder(first.id, {
    tierId: multi.sessions.find((session) => session.location === 'Hall A').tiers[0].id,
  });
  const matches = system.listEvents(queued.id, {
    id: multi.id,
    location: 'Hall A',
    available: 'true',
  });
  assert.equal(matches.length, 1);
  assert.equal(
    matches[0].sessions.find((session) => session.location === 'Hall A').tiers[0].remaining,
    0,
  );
  results.push({
    probe: 'B5-availability-location-same-session',
    actualMatches: matches.length,
    matchingLocationRemaining: 0,
    otherLocationRemaining: 1,
    note: 'The query combines location match on Hall A with stock on Hall B; availability is an extra UI filter rather than an explicit REQ005 field.',
  });

  const adminUser = system.listUsers(admin.id).find((row) => row.id === first.id);
  assert.equal(Object.hasOwn(adminUser, 'idNumber'), false);
  results.push({
    probe: 'B6-admin-user-projection',
    adminReturnedFields: Object.keys(adminUser),
    note: 'No identity number in listUsers. Treat administrative full-data interpretation as requirement clarification, not a password disclosure recommendation.',
  });

  const server = createApplication({ system });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { token } = system.login({ phone: organizer.phone, password: 'Password123' });
    const malformed = input();
    malformed.sessions[0].tiers = [null];
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `ticket_session=${token}` },
      body: JSON.stringify(malformed),
    });
    const body = await response.json();
    assert.equal(response.status, 500);
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    results.push({
      probe: 'B4-null-tier-input',
      expectedStatus: 400,
      actualStatus: response.status,
      error: body.error.code,
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  console.log(
    JSON.stringify(
      { node: process.version, baseCommit: 'fc91f1c974c5e322b45d2c811892ac8007d5fe72', results },
      null,
      2,
    ),
  );
} finally {
  system.close();
}

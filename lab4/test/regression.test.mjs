import test from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from '../../lab3/src/errors.mjs';
import { createApplication } from '../../lab3/src/server.mjs';
import { fixture, eventInput, NOW, DAY, iso } from './helpers.mjs';

for (const value of [null, [], false, 1, 'tier']) {
  test(`R1 invalid tier ${JSON.stringify(value)} returns DomainError and writes nothing`, (t) => {
    const { system, role } = fixture(t);
    const input = eventInput();
    input.sessions[0].tiers = [value];
    const count = () => system.db.prepare('SELECT COUNT(*) n FROM events').get().n;
    const before = count();
    assert.throws(() => system.createEvent(role('organizer'), input),
      (error) => error instanceof DomainError && error.status === 400);
    assert.equal(count(), before);
  });
}

test('R1 null reschedule session returns DomainError and does not create review', (t) => {
  const { system, role, publish } = fixture(t);
  const event = publish();
  const before = system.listReviews(role('admin')).length;
  assert.throws(() => system.requestChange(role('organizer'), event.id,
    { kind: 'reschedule', reason: 'test', sessions: [null] }),
  (error) => error instanceof DomainError && error.status === 400);
  assert.equal(system.listReviews(role('admin')).length, before);
});

test('R1 HTTP invalid tier returns 400 and server remains usable', async (t) => {
  const { system } = fixture(t);
  const server = createApplication({ system });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => server.close(done)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/login`, { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: '13800000003', password: 'Organizer123!' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const input = eventInput();
  input.sessions[0].tiers = [null];
  const response = await fetch(`${base}/api/events`, { method: 'POST',
    headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(input) });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'INVALID_INPUT');
  assert.equal((await fetch(`${base}/api/events`)).status, 200);
});

test('R2 rejected cross-user query records complete denial audit without changing orders', (t) => {
  const { system, role, buyer } = fixture(t);
  const a = buyer(); const b = buyer();
  const before = system.listAudit(role('admin')).length;
  assert.throws(() => system.listOrders(a.id, { userId: b.id }), { code: 'FORBIDDEN', status: 403 });
  const logs = system.listAudit(role('admin'));
  assert.equal(logs.length, before + 1);
  assert.equal(logs[0].actorId, a.id);
  assert.equal(logs[0].action, 'access_denied');
  assert.equal(logs[0].objectId, b.id);
  assert.equal(logs[0].after, 'denied');
  assert.deepEqual(system.listOrders(a.id, { userId: a.id }), []);
});

test('R3 location, date and available must match the same session', (t) => {
  const { system, buyer, publish } = fixture(t);
  const input = eventInput();
  input.sessions.push({ ...structuredClone(input.sessions[0]), location: 'Hall B',
    startsAt: iso(NOW + 11 * DAY), endsAt: iso(NOW + 11 * DAY + 7200000) });
  const event = publish(input); const user = buyer();
  system.createOrder(user.id, { tierId: event.sessions[0].tiers[0].id });
  const filters = { id: event.id, available: 'true' };
  assert.equal(system.listEvents(user.id, { ...filters, location: 'Hall A' }).length, 0);
  assert.equal(system.listEvents(user.id, { ...filters, location: 'Hall B' }).length, 1);
  assert.equal(system.listEvents(user.id, { ...filters, to: iso(NOW + 10 * DAY) }).length, 0);
  assert.equal(system.listEvents(user.id, { ...filters, from: iso(NOW + 11 * DAY) }).length, 1);
  assert.equal(system.listEvents(user.id, { id: event.id, location: 'Hall A' }).length, 1);
});

for (const kind of ['cancel', 'reschedule']) {
  for (const approved of [false, true]) {
    test(`R4 event audit includes ${kind} review ${approved ? 'approval' : 'rejection'}`, (t) => {
      const { system, role, publish } = fixture(t); const event = publish();
      const change = system.requestChange(role('organizer'), event.id, { kind, reason: 'test',
        sessions: [{ id: event.sessions[0].id, startsAt: iso(NOW + 12 * DAY),
          endsAt: iso(NOW + 12 * DAY + 7200000), location: 'New hall' }] });
      system.review(role('admin'), change.id, { approved, reason: 'test decision' });
      const logs = system.listAudit(role('admin'), { objectType: 'event', objectId: event.id });
      const decision = logs.find((row) => row.action === 'review_decision' &&
        JSON.parse(row.after).reviewId === change.id);
      assert.ok(decision);
      assert.equal(JSON.parse(decision.after).status, approved ? 'approved' : 'rejected');
      assert.equal(JSON.parse(decision.after).reason, 'test decision');
    });
  }
}

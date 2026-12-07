import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { TicketingSystem } = await import(process.env.LAB4_SOURCE
  ? pathToFileURL(resolve(process.env.LAB4_SOURCE, 'src/system.mjs')).href
  : new URL('../../lab3/src/system.mjs', import.meta.url).href);

export const DAY = 86400000;
export const NOW = Date.parse('2030-01-01T00:00:00Z');
export const iso = (value) => new Date(value).toISOString();

export function eventInput(now = NOW) {
  return {
    title: 'Lab4 concert', kind: 'performance', speaker: 'Lab4 artist', theme: 'Testing',
    publishAt: iso(now - 1000),
    sessions: [{
      startsAt: iso(now + 10 * DAY), endsAt: iso(now + 10 * DAY + 7200000),
      saleAt: iso(now - 1000), deadline: iso(now + 9 * DAY), location: 'Hall A',
      tiers: [{ name: 'Standard', priceCents: 10001, capacity: 1 }],
    }],
  };
}

export function fixture(t) {
  let now = NOW;
  const system = new TicketingSystem({ clock: () => now });
  system.bootstrap();
  t.after(() => system.close());
  const role = (value) => system.db.prepare('SELECT id FROM users WHERE role=? LIMIT 1').get(value).id;
  let serial = 100;
  const buyer = () => {
    const n = ++serial;
    const phone = `139${String(n).padStart(8, '0')}`;
    const user = system.register({ phone, password: 'Password123!', role: 'participant' }).user;
    const idNumber = `11010119900101${String(n).padStart(3, '0')}X`;
    system.verify(user.id, { name: `Lab4 user ${n}`, idNumber });
    return { ...user, phone, idNumber };
  };
  const publish = (input = eventInput()) => {
    const event = system.createEvent(role('organizer'), input);
    const review = system.listReviews(role('admin')).find((row) => row.eventId === event.id);
    system.review(role('admin'), review.id, { approved: true });
    return system.getEvent(null, event.id);
  };
  return { system, role, buyer, publish, setNow(value) { now = value; } };
}

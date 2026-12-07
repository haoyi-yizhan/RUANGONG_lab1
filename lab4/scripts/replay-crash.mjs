// Intentionally uncaught: run against the baseline snapshot to reproduce exit code 1.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { eventInput, NOW } from '../test/helpers.mjs';
const source = process.env.LAB4_SOURCE || resolve('analyze/baseline');
const { TicketingSystem } = await import(pathToFileURL(resolve(source, 'src/system.mjs')));
const s = new TicketingSystem({ clock: () => NOW });
s.bootstrap();
const organizer = s.db.prepare("SELECT id FROM users WHERE role='organizer'").get().id;
const input = eventInput(); input.sessions[0].tiers = [null];
s.createEvent(organizer, input);

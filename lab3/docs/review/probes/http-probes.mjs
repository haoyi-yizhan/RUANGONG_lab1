// AI review probes: isolated in-memory fixtures; no production data or old evidence is changed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TicketingSystem } from '../../../src/system.mjs';
import { createApplication } from '../../../src/server.mjs';

const system = new TicketingSystem();
system.bootstrap();
const organizer = system.db.prepare("SELECT id FROM users WHERE role='organizer'").get().id;
const admin = system.db.prepare("SELECT id FROM users WHERE role='admin'").get().id;
const first = system.db.prepare("SELECT id FROM users WHERE role='participant'").get().id;
const second = system.register({
  phone: '13911223344',
  password: 'Review12345!',
  role: 'participant',
}).user;
system.verify(second.id, { name: '审查候补用户', idNumber: '110101199001010018' });
const now = Date.now();
const iso = (value) => new Date(value).toISOString();
const day = 86400000;
const event = system.createEvent(organizer, {
  title: '独立审查单座演出',
  kind: 'performance',
  speaker: '只出现在主讲字段的张老师',
  theme: '审查',
  publishAt: iso(now - 60000),
  sessions: [
    {
      startsAt: iso(now + 10 * day),
      endsAt: iso(now + 10 * day + 3600000),
      saleAt: iso(now - 60000),
      deadline: iso(now + 9 * day),
      location: '审查礼堂',
      tiers: [{ name: '普通票', priceCents: 10000, capacity: 1 }],
    },
  ],
});
const review = system.db.prepare('SELECT id FROM reviews WHERE event_id=?').get(event.id);
system.review(admin, review.id, { approved: true });
const tierId = event.sessions[0].tiers[0].id;
const firstOrder = system.createOrder(first, { tierId });
system.pay(first, firstOrder.id);
const waiting = system.createOrder(second.id, { tierId, waitlist: true });
const server = createApplication({ system });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'ticket-review-ui-'));
const browserPath = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((path) => path && existsSync(path));
assert.ok(browserPath, 'Chromium browser required');
const browser = spawn(
  browserPath,
  [
    '--headless',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] },
);
let socket;
const results = {
  recordedAt: new Date().toISOString(),
  applicationData: 'in-memory only',
  checks: [],
};
try {
  const login = await fetch(`${address}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '13911223344', password: 'Review12345!' }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const denied = await fetch(`${address}/api/users`, { headers: { Cookie: cookie } });
  assert.equal(denied.status, 403);
  const crossSite = await fetch(`${address}/api/orders`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Origin: 'https://untrusted.invalid',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tierId }),
  });
  assert.equal(crossSite.status, 403);
  const privateFile = await fetch(`${address}/src/database.mjs`);
  assert.equal(privateFile.status, 404);
  results.checks.push({
    name: 'HTTP role, origin, static allowlist',
    passed: true,
    statuses: {
      participantUsers: denied.status,
      crossOriginOrder: crossSite.status,
      privateSource: privateFile.status,
    },
  });
  const bodyChecks = [];
  for (const [body, status] of [
    ['[]', 400],
    ['{bad', 400],
    [JSON.stringify({ padding: 'x'.repeat(270000) }), 413],
  ]) {
    const response = await fetch(`${address}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(response.status, status);
    const payload = await response.json();
    bodyChecks.push({
      bytes: Buffer.byteLength(body),
      status: response.status,
      code: payload.error.code,
    });
  }
  results.checks.push({
    name: 'invalid and oversized JSON rejected',
    passed: true,
    cases: bodyChecks,
  });
  const keyword = await (
    await fetch(`${address}/api/events?keyword=${encodeURIComponent('张老师')}`)
  ).json();
  const speaker = await (
    await fetch(`${address}/api/events?speaker=${encodeURIComponent('张老师')}`)
  ).json();
  assert.equal(
    keyword.data.some((item) => item.id === event.id),
    false,
  );
  assert.equal(
    speaker.data.some((item) => item.id === event.id),
    true,
  );
  results.checks.push({
    name: 'search placeholder mismatch',
    reproduced: true,
    keywordMatches: keyword.data.length,
    speakerMatches: speaker.data.length,
  });
  const endpoint = await new Promise((done, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error('Browser launch timed out')), 20000);
    browser.once('error', reject);
    browser.stderr.on('data', (chunk) => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/u);
      if (match) {
        clearTimeout(timer);
        done(match[1]);
      }
    });
  });
  const remote = new URL(endpoint);
  const targets = await (await fetch(`http://${remote.host}/json/list`)).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', (eventMessage) => {
    const message = JSON.parse(eventMessage.data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.done(message.result);
  });
  function cdp(method, params = {}) {
    const id = ++sequence;
    return new Promise((done, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timed out: ${method}`));
      }, 15000);
      pending.set(id, { done, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const value = await cdp('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (value.exceptionDetails) throw new Error(JSON.stringify(value.exceptionDetails));
    return value.result.value;
  }
  await cdp('Page.navigate', { url: address });
  for (let i = 0; i < 100; i += 1) {
    if (
      await evaluate(
        "typeof state !== 'undefined' && document.querySelector('#content')?.dataset.page === 'auth'",
      )
    )
      break;
    await new Promise((done) => setTimeout(done, 100));
  }
  await evaluate(`(async () => { state.user = await api('/api/login', { method: 'POST', body: { phone: '13911223344', password: 'Review12345!' } });
    state.paymentOrder = (await api('/api/orders')).find(item => item.id === ${JSON.stringify(waiting.id)});
    state.page = 'payment'; await render(); return state.paymentOrder.state; })()`);
  system.refund(first, firstOrder.id);
  const promoted = system.orderView(waiting.id);
  assert.equal(promoted.state, 'issued');
  const stale = await evaluate(
    "(async () => { await state.refresh(); return { pageState: state.paymentOrder.state, hasCode: Boolean(state.paymentOrder.code), text: document.querySelector('#content').textContent }; })()",
  );
  assert.equal(stale.pageState, 'waiting');
  assert.equal(stale.hasCode, false);
  results.checks.push({
    name: 'waitlist payment page never refreshes promoted result',
    reproduced: true,
    serverState: promoted.state,
    serverHasCode: Boolean(promoted.code),
    pageState: stale.pageState,
    pageHasCode: stale.hasCode,
    pageStillSaysWaiting: stale.text.includes('已预付 · 候补中'),
  });
  const race = await evaluate(`(async () => {
    const original = window.fetch;
    let release;
    const gate = new Promise(done => { release = done; });
    let held = false;
    window.fetch = async (...args) => { const result = await original(...args); if (!held && String(args[0]).startsWith('/api/events?')) { held = true; await gate; } return result; };
    state.page = 'events'; const earlier = render();
    state.page = 'orders'; await render();
    release(); await earlier; window.fetch = original;
    return { selectedPage: state.page, datasetPage: content.dataset.page, hasEventCards: Boolean(content.querySelector('.card')), hasOrdersTabs: Boolean(content.querySelector('.tabs')), text: content.textContent.slice(0, 150) };
  })()`);
  // eventsPage builds its own container before awaiting the request; its result is detached
  // after ordersPage replaces the content, so this navigation scenario does not corrupt the page.
  assert.equal(race.selectedPage, 'orders');
  assert.equal(race.hasOrdersTabs, true);
  results.checks.push({ name: 'events -> orders delayed response', passed: true, ...race });
  const nullText = await evaluate(
    "[...content.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent === 'null')",
  );
  assert.equal(nullText, true);
  results.checks.push({
    name: 'participant orders page includes literal null text',
    reproduced: true,
    hasNullTextNode: nullText,
  });
  const detailRace = await evaluate(`(async () => {
    const original = window.fetch;
    let release;
    const gate = new Promise(done => { release = done; });
    let held = false;
    window.fetch = async (...args) => { const result = await original(...args); if (!held && String(args[0]).startsWith('/api/events/')) { held = true; await gate; } return result; };
    state.detailId = ${JSON.stringify(event.id)}; state.page = 'detail'; const earlier = render();
    state.page = 'orders'; await render();
    release(); await earlier; window.fetch = original;
    return { selectedPage: state.page, datasetPage: content.dataset.page, hasDetailBanner: Boolean(content.querySelector('.banner')), hasOrdersTabs: Boolean(content.querySelector('.tabs')) };
  })()`);
  assert.equal(detailRace.selectedPage, 'orders');
  assert.equal(detailRace.hasDetailBanner, true);
  assert.equal(detailRace.hasOrdersTabs, false);
  results.checks.push({
    name: 'detail -> orders delayed response overwrites current page',
    reproduced: true,
    ...detailRace,
  });
  await writeFile(
    new URL('../verification/http-ui-results.json', import.meta.url),
    `${JSON.stringify(results, null, 2)}\n`,
  );
  console.log(JSON.stringify(results, null, 2));
} finally {
  socket?.close();
  if (browser.exitCode === null) {
    const ended = new Promise((done) => browser.once('exit', done));
    browser.kill();
    await ended;
  }
  await new Promise((done) => server.close(done));
  system.close();
  const absolute = resolve(profile);
  assert.ok(absolute.startsWith(resolve(tmpdir()) + sep) && absolute.includes('ticket-review-ui-'));
  await rm(absolute, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

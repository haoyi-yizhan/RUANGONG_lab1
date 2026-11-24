import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TicketingSystem } from '../src/system.mjs';
import { createApplication } from '../src/server.mjs';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const between = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));
const clockCode = between('let serverClock = null;', 'const content =');
const apiCode = between('async function api(', 'async function run(');
const paymentCode = between('async function paymentPage()', 'async function ordersPage()');

for (const skew of [-12 * 3600000, 12 * 3600000]) {
  test(`payment countdown follows server time with client skew ${skew / 3600000} hours`, async (t) => {
    let now = Date.now();
    const system = new TicketingSystem({ clock: () => now });
    system.bootstrap();
    const server = createApplication({ system });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    t.after(async () => {
      await new Promise((done) => server.close(done));
      system.close();
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800000004', password: 'Participant123!' }),
    });
    const user = (await login.json()).data;
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const tierId = system.listEvents(user.id)[0].sessions[0].tiers[0].id;
    let order = system.createOrder(user.id, { tierId });
    let elapsed = 0;
    const nodes = [];
    const node = (tag, attrs = {}, ...children) => {
      const value = { tag, ...attrs, children, dataset: {}, disabled: false, textContent: '' };
      nodes.push(value);
      return value;
    };
    const content = {
      replaceChildren() {},
      querySelectorAll() {
        return nodes.filter((value) => value.dataset.paymentAction);
      },
    };
    const context = vm.createContext({
      Date: class extends Date {
        static now() {
          return now + skew;
        }
      },
      performance: { now: () => elapsed },
      fetch: (path, options) =>
        fetch(`${base}${path}`, {
          ...options,
          headers: { ...options.headers, Cookie: cookie },
        }),
      state: { user, paymentOrder: order },
      content,
      el: node,
      panel: (...children) => node('panel', {}, ...children),
      button: (text, action) => node('button', { text, action }),
      loginRequired: () => true,
      setPage() {},
      render: async () => {},
      showNotice() {},
      time: (value) => value,
      money: (value) => String(value),
      orderLabel: (value) => value,
    });
    vm.runInContext(`${clockCode}\n${apiCode}\n${paymentCode}`, context);
    // The live application synchronizes on login and every API response, not on client wall time.
    await vm.runInContext("api('/api/me')", context);
    await vm.runInContext('paymentPage()', context);
    assert.equal(nodes.find((value) => value.dataset.paymentAction === 'pay').disabled, false);
    const countdown = nodes.find((value) => value.class === 'hint orange');
    assert.match(countdown.textContent, /[23]:\d{2}/u);
    elapsed = 12000;
    await context.state.refresh();
    assert.match(countdown.textContent, /2:4[78]/u);
    // A response after the server clock advances must resynchronize the same page's timeout path.
    now = Date.parse(order.paymentDeadline);
    system.maintain();
    await vm.runInContext("api('/api/me')", context);
    await context.state.refresh();
    assert.equal(context.state.paymentOrder.state, 'closed');
    assert.equal(nodes.find((value) => value.dataset.paymentAction === 'pay').disabled, true);
    assert.throws(
      () => system.pay(user.id, order.id),
      (error) => error.code === 'INVALID_STATE',
    );
    // A fresh order after the expiry is payable; the change cannot bypass server expiry rules.
    order = system.createOrder(user.id, { tierId });
    context.state.paymentOrder = order;
    nodes.length = 0;
    await vm.runInContext("api('/api/me')", context);
    await vm.runInContext('paymentPage()', context);
    assert.equal(nodes.find((value) => value.dataset.paymentAction === 'pay').disabled, false);
    const response = await fetch(`${base}/api/orders/${order.id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ success: true }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.state, 'issued');
  });
}

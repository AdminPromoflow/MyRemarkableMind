const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function harness() {
  let now = 1000000, nextTimer = 0;
  const listeners = {}, timers = new Map(), calls = [];
  const context = vm.createContext({
    Date: {now: () => now},
    S: {user: {session_timeout_minutes: 1}},
    document: {hidden: false, addEventListener: (type, fn) => {listeners[type] = fn;}},
    setTimeout: (fn, delay) => {timers.set(++nextTimer, {fn, delay}); return nextTimer;},
    clearTimeout: id => timers.delete(id),
    t: key => key,
    api: async action => {calls.push(action);},
  });
  vm.runInContext(fs.readFileSync('view/global/session.js', 'utf8') + '\nthis.activity = sessionActivity; this.settings = sessionSettings;', context);
  return {context, listeners, timers, calls, advance: ms => {now += ms;}, activity: context.activity};
}

test('polling reports increasing idle time without pretending to be activity', () => {
  const h = harness();
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '0');
  h.advance(20000);
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '20');
  h.advance(15000);
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '35');
  h.listeners.pointermove({isTrusted: false});
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '35');
});

test('real typing, clicks and scrolling keep local editors alive with throttled checks', async () => {
  const h = harness();
  h.activity.headers();
  h.advance(20000);
  h.listeners.keydown({isTrusted: true});
  assert.deepEqual(h.calls, ['notifications']);
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '0');
  await new Promise(setImmediate);
  h.advance(1000);
  h.listeners.pointerdown({isTrusted: true});
  assert.equal(h.calls.length, 1);
  h.advance(11000);
  h.listeners.wheel({isTrusted: true});
  assert.equal(h.calls.length, 2);
  h.context.document.hidden = true;
  h.advance(10000);
  h.listeners.input({isTrusted: true});
  assert.equal(h.activity.headers()['X-Session-Idle-Seconds'], '10');
});

test('expiry is checked against server time and can be extended by another tab', async () => {
  const h = harness();
  h.activity.update({timeout_minutes: 1, server_time: 500, expires_at: 520});
  assert.equal([...h.timers.values()][0].delay, 20100);
  h.activity.update({timeout_minutes: 1, server_time: 510, expires_at: 560});
  assert.equal(h.timers.size, 1);
  assert.equal([...h.timers.values()][0].delay, 50100);
  await [...h.timers.values()][0].fn();
  assert.deepEqual(h.calls, ['notifications']);
  h.activity.update({timeout_minutes: 0, server_time: 520, expires_at: null});
  assert.equal(h.timers.size, 0);
  assert.equal(h.context.S.user.session_timeout_minutes, 0);
  h.activity.update(null);
  assert.equal(h.timers.size, 0);
});

test('settings restore the saved duration and disable minutes for unlimited login', () => {
  const h = harness();
  h.context.S.user.session_timeout_minutes = 37;
  assert.match(h.context.settings(), /value="timed" selected/);
  assert.match(h.context.settings(), /value="37" required/);
  h.context.S.user.session_timeout_minutes = 0;
  assert.match(h.context.settings(), /value="always" selected/);
  assert.match(h.context.settings(), /data-session-minutes hidden/);
  assert.match(h.context.settings(), /value="30" disabled/);
  const input = {focus() {this.focused = true;}}, wrapper = {}, help = {};
  const form = {querySelector: selector => ({'[name=session_timeout_minutes]':input, '[data-session-minutes]':wrapper, '#session-help':help})[selector]};
  const target = {matches: () => true, closest: () => form, value: 'timed'};
  h.listeners.change({target});
  assert.equal(input.disabled, false);
  assert.equal(input.required, true);
  assert.equal(input.focused, true);
  assert.equal(wrapper.hidden, false);
  target.value = 'always';
  h.listeners.change({target});
  assert.equal(input.disabled, true);
  assert.equal(input.required, false);
  assert.equal(wrapper.hidden, true);
});

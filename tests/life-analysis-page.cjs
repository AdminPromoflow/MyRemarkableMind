const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Run the controller and its real listeners. Only HTTP, timers and DOM surfaces are stubbed.
function fixture({autoMount = false} = {}) {
  const requests = [], listeners = {}, windowListeners = {}, intervals = [];
  const modal = {open: false};
  const location = {href: 'https://example.test/?view=life&life_analysis=new'};
  let now = 10000, paints = 0;
  const state = {user: {id: 1}, view: 'life'};
  const document = {
    hidden: false,
    activeElement: null,
    addEventListener: (name, callback) => { listeners[name] = callback; },
    getElementById: id => id === 'modal' ? modal : null,
    querySelector: () => null
  };
  class ClockDate extends Date { static now() { return now; } }
  const context = vm.createContext({
    PageController: class {}, S: state, URL, Date: ClockDate, document, location, structuredClone,
    window: {addEventListener: (name, callback) => { windowListeners[name] = callback; }},
    setInterval: (callback, delay) => { intervals.push({callback, delay}); },
    setTimeout: () => 1, clearTimeout() {},
    t: key => key,
    esc: value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char])),
    api: (action, body, query) => new Promise((resolve, reject) => requests.push({action, body, query, resolve, reject}))
  });
  vm.runInContext(fs.readFileSync('view/life/data.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('view/life/analysis-data.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('view/life/analysis.js', 'utf8') + '\nthis.LifeAnalysisPage = LifeAnalysisPage;', context);
  const page = new context.LifeAnalysisPage();
  page.views = []; page.routeSeen = 'new'; page.config.profile_ids = [10];
  page.paint = () => { paints++; if (autoMount) page.mount(); };
  return {
    page, requests, state, document, modal, location, listeners, windowListeners, intervals,
    setNow: value => { now = value; },
    paints: () => paints,
    async settle(index, profiles, unavailable_ids = []) {
      requests[index].resolve({profiles, unavailable_ids});
      await new Promise(setImmediate);
    }
  };
}

const profile = (item_id, version = 1) => ({item_id, name: `Profile ${item_id}`, events: [{id: item_id * 10, version}]});

test('a late refresh never overwrites a locally saved event and requests a current snapshot', async () => {
  const f = fixture({autoMount: true});
  const oldRead = f.page.loadSelection(true);
  assert.equal(f.requests[0].query.ids, '10');
  f.page.accept(profile(10, 2));
  await f.settle(0, [profile(10, 1)]);
  await oldRead;
  assert.equal(f.page.profiles.get(10).events[0].version, 2);
  assert.equal(f.requests.length, 2, 'The rejected snapshot schedules a fresh read through mount');
  assert.equal(f.page.loadingProfiles, true);
  await f.settle(1, [profile(10, 2)]);
  assert.equal(f.page.profiles.get(10).events[0].version, 2);
  assert.equal(f.page.loadingProfiles, false);
});

test('changing the selection during a request loads only the latest selection', async () => {
  const f = fixture({autoMount: true});
  const oldRead = f.page.loadSelection();
  f.page.config.profile_ids = [20];
  f.page.changed();
  assert.equal(f.requests.length, 1, 'An in-flight selection is not duplicated');
  await f.settle(0, [profile(10)]);
  await oldRead;
  assert.equal(f.page.profiles.has(10), false);
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[1].query.ids, '20');
  await f.settle(1, [profile(20)]);
  assert.deepEqual([...f.page.profiles.keys()], [20]);
  assert.equal(f.page.requestedKey, '20');
});

test('clearing a selection during a request cannot restore its old private series', async () => {
  const f = fixture({autoMount: true});
  const oldRead = f.page.loadSelection();
  f.page.config.profile_ids = [];
  f.page.changed();
  await f.settle(0, [profile(10)]);
  await oldRead;
  assert.equal(f.page.profiles.size, 0);
  assert.equal(f.page.requestedKey, '');
  assert.equal(f.page.loadingProfiles, false);
  assert.equal(f.requests.length, 1, 'An empty selection needs no HTTP read');
});

test('switching accounts discards old responses without releasing the new account request', async () => {
  const f = fixture();
  const oldRead = f.page.loadSelection();
  f.state.user = {id: 2};
  f.page.reset();
  f.page.views = []; f.page.routeSeen = 'new'; f.page.config.profile_ids = [20];
  const currentRead = f.page.loadSelection();
  await f.settle(0, [profile(10)]);
  await oldRead;
  assert.equal(f.page.profiles.size, 0);
  assert.equal(f.page.loadingProfiles, true, 'Old finally must not release the new epoch request');
  await f.settle(1, [profile(20)]);
  await currentRead;
  assert.deepEqual([...f.page.profiles.keys()], [20]);
  assert.equal(f.page.loadingProfiles, false);
});

test('a response from a different signed-in user is rejected even before reset runs', async () => {
  const f = fixture();
  const read = f.page.loadSelection();
  f.state.user = {id: 2};
  await f.settle(0, [profile(10)]);
  await read;
  assert.equal(f.page.profiles.has(10), false);
});

test('keeping search focused pauses refresh only while typing, then polling resumes', async () => {
  const f = fixture();
  const input = {value: 'Ana', matches: selector => selector.includes('[data-la-search]')};
  f.document.activeElement = input;
  f.listeners.input({target: input});
  assert.equal(f.page.search, 'Ana');
  assert.equal(f.page.isEditing(), true);
  assert.equal(f.intervals[0].delay, 15000);
  f.intervals[0].callback();
  assert.equal(f.requests.length, 0);
  f.setNow(11499);
  f.intervals[0].callback();
  assert.equal(f.requests.length, 0);
  f.setNow(11500);
  assert.equal(f.page.isEditing(), false);
  f.intervals[0].callback();
  assert.equal(f.requests.length, 1);
  assert.equal(f.document.activeElement, input, 'A focused search must not block refresh forever');
  await f.settle(0, [profile(10)]);
  assert.equal(f.page.profiles.has(10), true);
});

test('live polling respects modal, page visibility, active route and in-flight requests', async () => {
  const f = fixture();
  const poll = f.intervals[0].callback;
  f.document.hidden = true; poll();
  f.document.hidden = false; f.modal.open = true; poll();
  f.modal.open = false; f.state.view = 'home'; poll();
  assert.equal(f.requests.length, 0);
  f.state.view = 'life'; poll(); poll();
  assert.equal(f.requests.length, 1);
  await f.settle(0, [profile(10)]);
  f.windowListeners.focus();
  assert.equal(f.requests.length, 2, 'Returning to the window requests fresh observations');
  await f.settle(1, [], [10]);
  assert.equal(f.page.profiles.size, 0);
  assert.deepEqual([...f.page.unavailable], [10]);
});

test('failures from a previous selection do not replace the latest selection status', async () => {
  const f = fixture({autoMount: true});
  const oldRead = f.page.loadSelection();
  f.page.config.profile_ids = [20];
  f.page.changed();
  f.requests[0].reject(new Error('Old request failed'));
  await oldRead;
  assert.equal(f.page.error, '');
  assert.equal(f.requests[1].query.ids, '20');
  await f.settle(1, [profile(20)]);
  assert.equal(f.page.profiles.has(20), true);
});

test('unrelated numeric IDs receive different line colors in a small comparison', () => {
  const f = fixture();
  f.page.config.profile_ids = [1, 9, 17, 25];
  assert.equal(new Set(f.page.config.profile_ids.map(id => f.page.color(id))).size, 4);
});

test('a saved original scale survives empty and partially loaded profiles', () => {
  const f = fixture();
  f.page.config.profile_ids = [10, 20];
  f.page.config.scale_mode = 'original';
  f.page.config.scale_key = '-100:100';
  const partial = [{...profile(10), scale_min: 0, scale_max: 10}];
  const complete = [...partial, {...profile(20), scale_min: -100, scale_max: 100}];

  for (const profiles of [[], partial, complete]) {
    const html = f.page.filters(profiles);
    assert.equal(f.page.config.scale_key, '-100:100', 'Rendering must not replace the saved choice with the first available scale');
    assert.match(html, /<option value="-100:100" selected>-100 … 100<\/option>/);
    assert.equal((html.match(/value="-100:100"/g) || []).length, 1, 'The saved option is not duplicated once its profile arrives');
  }

  f.page.config.scale_key = '';
  f.page.filters(partial);
  assert.equal(f.page.config.scale_key, '0:10', 'A default is still chosen when no scale has been selected');
});

test('refresh recovers a saved comparison deep link after its first list request fails', async () => {
  const f = fixture({autoMount: true});
  f.page.reset();
  f.location.href = 'https://example.test/?view=life&life_analysis=7';
  f.page.mount();
  assert.equal(f.requests[0].action, 'lifeAnalysisViews');
  f.requests[0].reject(new Error('Connection lost'));
  await new Promise(setImmediate);
  assert.equal(f.page.viewsError, 'Connection lost');
  assert.notEqual(f.page.routeSeen, '7', 'The unresolved route must remain eligible for recovery');

  const refresh = f.page.handleAction('la-refresh', {}, 0);
  assert.equal(f.requests[1].action, 'lifeAnalysisViews');
  const saved = {id: 7, version: 3, name: 'Mi equilibrio', config: {...f.page.defaults(), profile_ids: [20], scale_mode: 'original', scale_key: '-100:100'}};
  f.requests[1].resolve({views: [saved]});
  await new Promise(setImmediate);
  await refresh;

  assert.equal(f.page.viewId, 7);
  assert.equal(f.page.version, 3);
  assert.equal(f.page.name, 'Mi equilibrio');
  assert.equal(f.page.config.scale_key, '-100:100');
  assert.equal(f.page.routeSeen, '7');
  assert.equal(f.page.viewsError, '');
  assert.equal(f.requests[2].action, 'lifeAnalysis');
  assert.equal(f.requests[2].query.ids, '20');
  await f.settle(2, [profile(20)]);
  assert.deepEqual([...f.page.profiles.keys()], [20]);
});

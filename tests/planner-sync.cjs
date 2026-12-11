const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('only successful planner writes notify the same account and application across tabs', async () => {
  const signals = [];
  let ok = true;
  const context = vm.createContext({
    S:{user:{id:7},csrf:'test'}, URLSearchParams,
    location:{pathname:'/MyRemarkableMind/'},
    document:{getElementById:() => ({textContent:JSON.stringify({saveDiagram:'diagrams',data:'home'})})},
    localStorage:{setItem:(key,value) => signals.push({key,value})},
    sessionActivity:{headers:() => ({}),update:() => {}},
    t:key => key,
    fetch:async () => ({ok,status:ok ? 200 : 422,json:async () => ({ok,result:{saved:true},error:ok ? undefined : 'error_date'})}),
  });
  vm.runInContext(fs.readFileSync('view/global/request.js','utf8') + '\nthis.request = ajaxRequest;', context);
  await context.request.makeRequest('data');
  assert.equal(signals.length, 0);
  await context.request.makeRequest('saveDiagram',{id:17});
  assert.equal(signals.length, 1);
  assert.equal(signals[0].key, 'planner-sync:/MyRemarkableMind/:7');
  assert.match(signals[0].value, /^\d+:[\d.]+$/);
  ok = false;
  await assert.rejects(context.request.makeRequest('saveDiagram',{id:17}), /error_date/);
  assert.equal(signals.length, 1);
  ok = true;
  context.localStorage.setItem = () => {throw new Error('Storage disabled');};
  assert.equal((await context.request.makeRequest('saveDiagram',{id:17})).saved, true);
});

test('a matching change signal refreshes hidden tabs but protects active edits and other accounts', async () => {
  const listeners = {}, calls = [];
  let editing = false, rendered = 0, revision = 0;
  const context = vm.createContext({
    S:{user:{id:7},data:{revision,notifications:[],unread_notifications:0},view:'calendar'},
    document:{hidden:true,addEventListener:() => {}},
    window:{addEventListener:(type,callback) => {listeners[type] = callback;}},
    location:{pathname:'/MyRemarkableMind/'},
    pageControllers:{home:{isEditing:() => editing},calendar:{isEditing:() => false},goals:{isEditing:() => false},lifeAnalysis:{isEditing:() => false}},
    $:() => ({open:false}),
    api:async action => {calls.push(action);return action === 'data' ? {revision:++revision,notifications:[],unread_notifications:0} : {notifications:[],unread_notifications:0};},
    render:() => {rendered++;},updateNotificationBadge:() => {},setInterval:() => {},console,
  });
  const source = fs.readFileSync('view/global/application.js','utf8');
  vm.runInContext(source.slice(source.indexOf('let refreshInFlight = false;'),source.indexOf('(async () => {', source.indexOf('let refreshInFlight = false;'))),context);
  await context.syncQuietly();
  assert.equal(calls.length, 0, 'ordinary polling skips hidden tabs');
  listeners.storage({key:'planner-sync:/MyRemarkableMind/:8'});
  listeners.storage({key:'planner-sync:/OtherApp/:7'});
  await new Promise(setImmediate);
  assert.equal(calls.length, 0);
  listeners.storage({key:'planner-sync:/MyRemarkableMind/:7'});
  await new Promise(setImmediate);
  assert.deepEqual(calls, ['data']);
  assert.equal(rendered, 1);
  editing = true;
  listeners.storage({key:'planner-sync:/MyRemarkableMind/:7'});
  await new Promise(setImmediate);
  assert.deepEqual(calls, ['data','notifications']);
  assert.equal(rendered, 1, 'incoming progress does not replace unsaved edits');
});

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(cachedError = true) {
  const saved = {calendar:{tasks:[],completions:[]},completions:[]};
  const calls = [], rendered = [];
  let readError = null;
  const context = vm.createContext({
    S:{user:{id:7},csrf:'csrf-test',mode:'personal',data:structuredClone(saved)},
    URLSearchParams,
    location:{pathname:'/MyRemarkableMind/'},
    document:{getElementById:() => ({textContent:JSON.stringify({data:'dashboard',complete:'habits',completeCalendarTask:'calendar',saveCalendarEntry:'calendar'})})},
    localStorage:{setItem() {}},
    sessionActivity:{headers:() => ({}),update() {}},
    t:key => key,
    render:() => rendered.push(structuredClone(context.S.data)),
    closeModal() {}, toast() {},
    fetch:async (url, options) => {
      const action = new URLSearchParams(url.split('?')[1]).get('action');
      const body = options.body ? JSON.parse(options.body) : null;
      calls.push({action,body,options});
      if (action === 'data') {
        if (readError) throw readError;
        // Safari can retain a hosting error even after the server recovers.
        if (options.cache !== 'no-store') {
          if (cachedError) return {ok:false,status:404,json:async () => {throw new SyntaxError('HTML hosting error');}};
          return {ok:true,status:200,json:async () => ({ok:true,result:{calendar:{tasks:[],completions:[]},completions:[]}})};
        }
      } else {
        assert.equal(options.method, 'POST');
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.headers['X-CSRF-Token'], 'csrf-test');
        if (action === 'completeCalendarTask') saved.calendar.completions = body.completed ? [{task_id:body.id,completed_on:body.date}] : [];
        if (action === 'complete') saved.completions = body.amount ? [{habit_id:body.habit_id,completed_on:body.date,amount:body.amount}] : [];
        if (action === 'saveCalendarEntry') saved.calendar.tasks.push({...body,id:1});
      }
      return {ok:true,status:200,json:async () => ({ok:true,result:action === 'data' ? structuredClone(saved) : {id:1}})};
    },
  });
  const application = fs.readFileSync('view/global/application.js','utf8');
  vm.runInContext(fs.readFileSync('view/global/request.js','utf8') + '\n' + application.slice(0,application.indexOf('class ApplicationActions')) + '\nthis.api=api;', context);
  return {context,saved,calls,rendered,failRead:() => {readError = new Error('Offline');}};
}

for (const cachedError of [true,false]) {
  test(`task and habit checks refresh after cached ${cachedError ? 'HTML 404' : 'old progress'}`, async () => {
    const {context,calls,rendered} = fixture(cachedError);
    for (const completed of [true,false]) {
      await context.api('completeCalendarTask',{id:3,date:'2026-12-11',completed});
      await context.refresh();
      assert.equal(context.S.data.calendar.completions.length, Number(completed));
      await context.api('complete',{habit_id:4,date:'2026-12-11',amount:completed ? 1 : 0,note:''});
      await context.refresh();
      assert.equal(context.S.data.completions.length, Number(completed));
    }
    assert.equal(rendered.length,4);
    assert.equal(calls.filter(call => call.body).length,4,'Each check is saved exactly once');
  });
}

test('creating a pending task refreshes the list despite a cached hosting error', async () => {
  const {context,calls,rendered} = fixture();
  await context.api('saveCalendarEntry',{kind:'task',name:'New pending task',recurrence:'pending',start_date:null});
  await context.refresh();
  assert.equal(rendered.length,1);
  assert.equal(context.S.data.calendar.tasks.length,1);
  assert.equal(context.S.data.calendar.tasks[0].recurrence,'pending');
  assert.equal(context.S.data.calendar.tasks[0].start_date,null);
  assert.deepEqual(calls.map(call => call.action),['saveCalendarEntry','data']);
});

test('an actual refresh outage stays visible without replaying the successful save', async () => {
  const {context,calls,rendered,saved,failRead} = fixture();
  failRead();
  await assert.rejects(context.mutate('saveCalendarEntry',{kind:'task',name:'Saved once',recurrence:'pending'}), /connection_error/);
  assert.equal(saved.calendar.tasks.length,1);
  assert.equal(rendered.length,0);
  assert.deepEqual(calls.map(call => call.action),['saveCalendarEntry','data']);
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');

function fixture(storage=new Map()) {
  const context=vm.createContext({Intl,Date,URL,location:{href:'https://example.test/?view=calendar'},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    document:{addEventListener(){},querySelector(){return null;}}});
  vm.runInContext(fs.readFileSync('view/global/ui.js','utf8')+'\n'+fs.readFileSync('view/global/priority.js','utf8')+'\nclass PageController {}\n'+fs.readFileSync('view/calendar/calendar.js','utf8')+
    '\nthis.api={S,CalendarPage,plannerUnfinishedEntries,plannerNoteEntries,plannerEntryKey,plannerNoteRow,plannerNotePages,plannerCategoryFilters,plannerCategoryKey,plannerEntries,plannerPendingEntries,restorePlannerCategorySelection};',context);
  const {S}=context.api;
  S.user={id:1}; S.view='calendar'; S.date='2026-12-02';
  const task=(id,name,date,extra={})=>({id,name,start_date:date,recurrence:'once',category_id:1,...extra});
  S.data={today:S.date,categories:[{id:1,name:'Casa',color:'#B8A4D4'}],completions:[],habits:[
    task(80,'Old habit','2000-01-01',{status:'active',permission:'owner'}),
    task(81,'Daily habit','2026-11-01',{recurrence:'daily',status:'active',permission:'owner'}),
    task(82,'Pending habit',null,{recurrence:'pending',status:'active',permission:'owner'}),
  ],calendar:{tasks:[
    task(1,'Old task','2000-01-01'), task(2,'Yesterday','2026-12-01',{category_id:null}),
    task(3,'Completed','2026-11-30'), task(4,'Today',S.date), task(5,'Tomorrow','2026-12-03'),
    task(6,'Pending task',null,{recurrence:'pending'}),
  ],completions:[{task_id:'3',completed_on:'2026-11-30'}],orders:{}}};
  context.render=()=>{}; context.toast=()=>{};
  return {...context.api,context,task};
}

test('Sin terminar gathers all past unfinished tasks, excluding habits, Pendings, today, future and completed tasks',()=>{
  const f=fixture(),before=JSON.stringify(f.S.data);
  assert.deepEqual(Array.from(f.plannerUnfinishedEntries(),e=>[e.id,e.unfinished_date]),[[1,'2000-01-01'],[2,'2026-12-01']]);
  assert.equal(JSON.stringify(f.S.data),before,'grouping preserves stored dates, categories and links');
  assert.deepEqual(Array.from(f.plannerPendingEntries(),e=>e.name).sort(),['Pending habit','Pending task']);
  const entries=f.plannerNoteEntries(f.S.date);
  assert.deepEqual(Array.from(entries,e=>e.id),[81,4,1,2]);
  assert.equal(new Set(entries.map(f.plannerEntryKey)).size,entries.length);
  assert.match(f.plannerCategoryFilters(),/data-category="unfinished"/);
  assert.equal(f.plannerCategoryKey(entries.at(-1)),'unfinished');
});

test('unfinished selection is independent of original categories and survives reload',async()=>{
  const storage=new Map(),f=fixture(storage),page=new f.CalendarPage();
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),e=>e.id),[1,2]);
  await page.handleAction('planner-filter-category',{dataset:{category:'unfinished'}});
  assert.equal(f.plannerNoteEntries(f.S.date).length,0);
  const reloaded=fixture(storage);reloaded.restorePlannerCategorySelection();
  assert.equal(reloaded.plannerNoteEntries(reloaded.S.date).length,0);
  await new reloaded.CalendarPage().handleAction('planner-filter-category',{dataset:{category:'unfinished'}});
  assert.deepEqual(Array.from(reloaded.plannerNoteEntries(reloaded.S.date),e=>e.id),[1,2]);
});

test('past and future sheets retain their own entries while Today collects the backlog',()=>{
  const f=fixture();
  for (const date of ['2000-01-01','2026-12-01','2026-12-03']) {
    assert.deepEqual(Array.from(f.plannerNoteEntries(date),f.plannerEntryKey),Array.from(f.plannerEntries(date),f.plannerEntryKey));
    assert.ok(f.plannerNoteEntries(date).every(e=>!e.unfinished_date));
  }
  f.S.data.today='2026-12-03';f.S.date='2026-12-03';
  assert.deepEqual(Array.from(f.plannerUnfinishedEntries(),e=>e.id),[1,2,4]);
});

test('legacy recurring tasks retain each missed occurrence and show unique dates and accessible IDs',()=>{
  const f=fixture();
  f.S.data.calendar.tasks=[f.task(9,'<Repeat>','2026-11-28',{recurrence:'daily',end_date:'2026-12-01'})];
  f.S.data.calendar.completions=[{task_id:9,completed_on:'2026-11-29'}];
  const entries=f.plannerUnfinishedEntries();
  assert.deepEqual(Array.from(entries,e=>e.unfinished_date),['2026-11-28','2026-11-30','2026-12-01']);
  const html=entries.map(e=>f.plannerNoteRow(e,f.S.date)).join('');
  assert.ok(html.includes('&lt;Repeat&gt;')); assert.ok(!html.includes('<Repeat>'));
  assert.match(html,/data-date="2026-11-28"/);assert.match(html,/data-date="2026-12-01"/);
  assert.doesNotMatch(html,/data-planner-drag|\sdisabled/);
  const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),match=>match[1]).filter(id=>id.startsWith('planner-'));
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(f.plannerNotePages(entries).flat().length,3);
});

test('monthly and weekly task backlogs honor recurrence rules and their end dates',()=>{
  const f=fixture();
  f.S.data.calendar.tasks=[
    f.task(9,'Monthly','2026-09-30',{recurrence:'monthly',end_date:'2026-11-30'}),
    f.task(10,'Weekly','2026-11-23',{recurrence:'weekly',schedule_days:[1,3],end_date:'2026-11-29'})
  ];
  assert.deepEqual(Array.from(f.plannerUnfinishedEntries(),e=>`${e.id}:${e.unfinished_date}`),[
    '9:2026-09-30','9:2026-10-30','10:2026-11-23','10:2026-11-25','9:2026-11-30'
  ]);
});

test('completing a carried task uses its original date and removes it after refresh, including recurring occurrences',async()=>{
  const f=fixture(),page=new f.CalendarPage(),sent=[];
  f.S.data.calendar.tasks.push(f.task(9,'Repeat','2026-11-30',{recurrence:'daily'}));
  f.context.api=async(action,data)=>{sent.push({action,...data});f.S.data.calendar.completions.push({task_id:data.id,completed_on:data.date});};
  f.context.refresh=async()=>{};
  for (const [id,date] of [[1,'2000-01-01'],[9,'2026-11-30']]) {
    await page.handleAction('planner-complete',{dataset:{date},isConnected:true},id);
    assert.ok(!f.plannerUnfinishedEntries().some(e=>e.id===id && e.unfinished_date===date));
    assert.equal(f.plannerEntries(date).find(e=>e.kind==='task'&&e.id===id).completed,true);
  }
  assert.deepEqual(sent.map(({action,id,date,completed})=>[action,id,date,completed]),[
    ['completeCalendarTask',1,'2000-01-01',true],['completeCalendarTask',9,'2026-11-30',true]
  ]);
  assert.ok(f.plannerUnfinishedEntries().some(e=>e.id===9&&e.unfinished_date==='2026-12-01'));
  assert.equal(f.plannerEntries(f.S.date).find(e=>e.kind==='task'&&e.id===9).completed,false);
  f.S.data.calendar.tasks=f.S.data.calendar.tasks.filter(e=>e.id!==2);
  assert.ok(!f.plannerUnfinishedEntries().some(e=>e.id===2),'deleted tasks disappear');
});

test('reordering today never sends overdue occurrences to the daily ordering endpoint',async()=>{
  const f=fixture(),page=new f.CalendarPage();let request;
  page.makeRequest=async(action,data)=>{request={action,data};};
  await page.reorder('task:4','habit:81',false);
  assert.equal(request.action,'saveCalendarOrder');
  assert.deepEqual(Array.from(request.data.order),['task:4','habit:81']);
  request=null;await page.reorder('task:1:2000-01-01','task:4',false);
  assert.equal(request,null);
});

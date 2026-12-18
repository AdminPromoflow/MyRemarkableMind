const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');

function fixture(storage=new Map()) {
  const context=vm.createContext({Intl,Date,URL,location:{href:'https://example.test/?view=calendar'},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    document:{addEventListener(){},querySelector(){return null;}}});
  vm.runInContext(fs.readFileSync('view/global/ui.js','utf8')+'\n'+fs.readFileSync('view/global/priority.js','utf8')+'\nclass PageController {}\n'+fs.readFileSync('view/calendar/calendar.js','utf8')+
    '\nthis.api={S,CalendarPage,plannerUnfinishedEntries,plannerNoteEntries,plannerEntryKey,plannerNoteRow,plannerNotePages,plannerCategoryFilters,plannerCategoryKey,plannerEntryCategory,plannerEntries,plannerPendingEntries,restorePlannerCategorySelection};',context);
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
  assert.equal(f.plannerCategoryKey(entries.at(-1)),'none');
  assert.equal(f.plannerCategoryKey(entries.at(-2)),'1');
});

test('unfinished tasks remain visible through either selected category without duplicate rows, including after reload',async()=>{
  const storage=new Map(),f=fixture(storage),page=new f.CalendarPage();
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),e=>e.id),[1,2]);
  await page.handleAction('planner-filter-category',{dataset:{category:'unfinished'}});
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),e=>e.id),[2],'uncategorized backlog stays in No category');
  await page.handleAction('planner-filter-category',{dataset:{category:'none'}});
  assert.equal(f.plannerNoteEntries(f.S.date).length,0);
  const reloaded=fixture(storage);reloaded.restorePlannerCategorySelection();
  assert.equal(reloaded.plannerNoteEntries(reloaded.S.date).length,0);
  const reloadedPage=new reloaded.CalendarPage();
  await reloadedPage.handleAction('planner-filter-category',{dataset:{category:'unfinished'}});
  assert.deepEqual(Array.from(reloaded.plannerNoteEntries(reloaded.S.date),e=>e.id),[1,2]);
  await reloadedPage.handleAction('planner-filter-category',{dataset:{category:'1'}});
  assert.deepEqual(Array.from(reloaded.plannerNoteEntries(reloaded.S.date),e=>e.id),[81,4,1,2]);
  await reloadedPage.handleAction('planner-filter-category',{dataset:{category:'unfinished'}});
  assert.deepEqual(Array.from(reloaded.plannerNoteEntries(reloaded.S.date),e=>e.id),[81,4,1],'original category includes its overdue task');
});

test('a category with only overdue activities is added to today and keeps its original name and flag color',()=>{
  const f=fixture();
  f.S.data.category_catalog=[{id:2,name:'Trabajo',color:'#498FB5'}];
  f.S.data.calendar.tasks[0].category_id=2;
  const before=JSON.stringify(f.S.data);
  const filters=f.plannerCategoryFilters(),entry=f.plannerUnfinishedEntries().find(e=>e.id===1);
  assert.equal((filters.match(/data-category="2"/g)||[]).length,1);
  assert.match(filters,/title="Trabajo"/);
  assert.equal(f.plannerEntryCategory(entry).name,'Trabajo');
  assert.equal(f.plannerEntryCategory(entry).color,f.plannerEntryCategory(f.S.data.calendar.tasks[0]).color);
  f.S.plannerHiddenCategories=['1','none','unfinished'];
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),e=>e.id),[1]);
  assert.equal(JSON.stringify(f.S.data),before,'showing an overdue category does not create or reschedule stored activities');
  f.S.data.calendar.tasks.push(f.task(7,'New work',f.S.date,{category_id:2}));
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),e=>e.id),[7,1]);
  assert.equal((f.plannerCategoryFilters().match(/data-category="2"/g)||[]).length,1);
});

test('only carried activities display an accessible unfinished clock alongside their original category and date',()=>{
  const f=fixture(),entry=f.plannerUnfinishedEntries().find(e=>e.id===1);
  for (const measure of [false,true]) {
    const html=f.plannerNoteRow(entry,f.S.date,1,measure);
    assert.match(html,/class="planner-unfinished-indicator" role="img" aria-label="planner_unfinished" title="planner_unfinished"><svg/);
    assert.match(html,/2000/);
  }
  const html=f.plannerNoteRow(entry,f.S.date);
  assert.match(html,/id="planner-category-task-1-2000-01-01">Casa<\/span>/);
  assert.match(html,/aria-label="planner_unfinished\. planner_schedule_details"/);
  for (const current of f.plannerEntries(f.S.date)) assert.doesNotMatch(f.plannerNoteRow(current,f.S.date),/planner-unfinished-indicator/);
  for (const historical of f.plannerEntries('2000-01-01')) assert.doesNotMatch(f.plannerNoteRow(historical,'2000-01-01'),/planner-unfinished-indicator/);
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
    for (const hidden of [['unfinished'],['1','none'],[]]) {
      f.S.plannerHiddenCategories=hidden;
      assert.ok(!f.plannerNoteEntries(f.S.date).some(e=>e.id===id && e.unfinished_date===date),'completion removes the occurrence from both filters');
    }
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

test('a multi-category task has one row, visible under either flag and in unfinished',()=>{
  const f=fixture(), {S}=f;
  S.data.categories.push({id:2,name:'Work',color:'#556677'});
  S.data.habits=[];
  S.data.calendar.tasks=[f.task(11,'One task',S.date,{category_ids:[1,2]})];
  const rows=()=>f.plannerNoteEntries(S.date);
  assert.equal(rows().length,1);
  assert.match(f.plannerCategoryFilters(),/data-category="2"/);
  assert.match(f.plannerNoteRow(rows()[0],S.date),/Casa · Work/);
  S.plannerHiddenCategories=['1'];
  assert.equal(rows().length,1);
  assert.equal(f.plannerCategoryKey(rows()[0]),'2');
  S.plannerHiddenCategories=['1','2'];
  assert.equal(rows().length,0);
  S.data.calendar.tasks[0].start_date='2026-12-01';
  assert.equal(rows().length,1);
  S.plannerHiddenCategories.push('unfinished');
  assert.equal(rows().length,0);
  S.plannerHiddenCategories=['2','unfinished'];
  assert.equal(rows().length,1);
});

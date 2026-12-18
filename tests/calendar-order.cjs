const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function fixture(storage=new Map()) {
  const context=vm.createContext({Intl,Date,URL,location:{href:'http://localhost/MyRemarkableMind/?view=calendar'},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    document:{addEventListener(){},querySelector(){return null;}}});
  vm.runInContext(fs.readFileSync('view/global/ui.js','utf8') + '\n' + fs.readFileSync('view/global/priority.js','utf8')+'\nclass PageController {}\n'+fs.readFileSync('view/goals/goals.js','utf8')+'\n'+fs.readFileSync('view/calendar/calendar.js','utf8')+'\nthis.api={S,CalendarPage,plannerEntries,plannerNoteEntries,plannerMovedOrder,plannerCategoryColors,plannerEntryCategory,plannerCategoryFilters,plannerFilterCategories,plannerNoteRow,restorePlannerCategorySelection};',context);
  const {S}=context.api;
  S.user={id:1};S.view='calendar';S.date='2026-11-26';
  S.data={today:S.date,categories:[{id:1,name:'Work',color:'#B8A4D4'},{id:2,name:'Home',color:'#B8A4D4'}],habits:[],completions:[],calendar:{tasks:[
    {id:1,name:'A',category_id:1},{id:2,name:'B',category_id:2},{id:3,name:'C',category_id:1},{id:4,name:'D',category_id:2}
  ].map(task=>({...task,recurrence:'daily',start_date:S.date,scheduled_time:'09:00:00',schedule_days:[]})),completions:[],orders:{}}};
  context.render=()=>{};context.toast=()=>{};
  return {...context.api,context};
}

function tabFixture(storage) {
  const f=fixture(storage), {S}=f, page=new f.CalendarPage();
  S.data.goals={items:[{id:1,name:'Learn'},{id:2,name:'Read'},{id:3,name:'Future'}],links:[
    {kind:'task',id:1,goal_id:1},{kind:'task',id:1,goal_id:2},
    {kind:'card',item_id:9,card_key:'a',goal_id:2},{kind:'habit',id:1,goal_id:1},
    {kind:'task',id:4,goal_id:3}
  ]};
  S.data.life={profiles:['Ana <A>','Luis','Future','Private','Area','Group'].map((name,i)=>({
    name,item_id:i+1,permission:i===3?'viewer':'owner',category_key:i===4?'area':'relationship',profile_kind:i===5?'group':'individual'
  }))};
  const tasks=S.data.calendar.tasks;
  tasks.forEach(t=>{t.recurrence='once';t.scheduled_time='';});
  tasks[0].relationship_ids=[1,2];
  Object.assign(tasks[1],{relationship_ids:[2],source_item_id:9,source_card_key:'a',start_date:'2026-11-25'});
  tasks[2].relationship_ids=[4,5,6,99];
  Object.assign(tasks[3],{relationship_ids:[3],start_date:'2026-11-27'});
  S.data.habits=[{id:1,name:'Habit',permission:'owner',status:'active',start_date:S.date,recurrence:'once',category_id:1}];
  return {...f,page,tab:filterTab=>page.handleAction('planner-filter-tab',{dataset:{filterTab}}),
    toggle:category=>page.handleAction('planner-filter-category',{dataset:{category}}),
    options:()=>Array.from(f.plannerFilterCategories(),option=>option.key),
    rows:()=>Array.from(f.plannerNoteEntries(S.date),entry=>entry.name)};
}

test('goals use only the current sheet, including habits, cards and unfinished tasks, with one row per activity',async()=>{
  const f=tabFixture();
  f.S.plannerPage=2;f.S.plannerCategoryScroll=120;
  await f.tab('goals');
  assert.equal(f.S.plannerPage,0);assert.equal(f.S.plannerCategoryScroll,0);
  assert.deepEqual(f.options().sort(),['1','2','none']);
  assert.deepEqual(f.rows().sort(),['A','B','C','Habit']);
  await f.toggle('none');await f.toggle('1');
  assert.deepEqual(f.rows(),['A','B']);
  assert.match(f.plannerNoteRow(f.plannerNoteEntries(f.S.date)[0],f.S.date),/Learn · Read/);
  await f.toggle('2');assert.deepEqual(f.rows(),[]);
  await f.toggle('1');assert.deepEqual(f.rows(),['A','Habit']);
  f.S.date='2026-11-27';assert.deepEqual(f.options(),['3']);assert.deepEqual(f.rows(),['D']);
});

test('relationship filters use only linked people, escape names and keep unlinked activities accessible',async()=>{
  const f=tabFixture();
  await f.tab('relationships');
  assert.deepEqual(f.options().sort(),['1','2','none']);
  assert.match(f.plannerCategoryFilters(),/Ana &lt;A&gt;/);
  assert.doesNotMatch(f.plannerCategoryFilters(),/Private|Group|Area|Future/);
  await f.toggle('2');assert.deepEqual(f.rows().sort(),['A','C','Habit']);
  await f.toggle('1');assert.deepEqual(f.rows().sort(),['C','Habit']);
  await f.toggle('none');assert.deepEqual(f.rows(),[]);
  await f.toggle('2');assert.deepEqual(f.rows(),['A','B']);
  f.S.date='2026-11-27';assert.deepEqual(f.options(),['3']);
});

test('identical ids in different tabs have independent saved selections and order per account',async()=>{
  const storage=new Map(),f=tabFixture(storage);
  await f.toggle('1');await f.tab('goals');
  assert.deepEqual(Array.from(f.S.plannerHiddenCategories),[]);
  f.page.reorderCategory('2','1',false);
  const order=f.options();
  assert.ok(order.indexOf('2')<order.indexOf('1'));
  await f.toggle('2');await f.tab('relationships');
  assert.deepEqual(Array.from(f.S.plannerHiddenCategories),[]);
  assert.deepEqual(Array.from(f.S.plannerCategoryOrder),[]);
  await f.toggle('none');await f.tab('constructor');
  const next=tabFixture(storage);next.restorePlannerCategorySelection();
  assert.equal(next.S.plannerFilterTab,'relationships');
  assert.deepEqual(next.rows().sort(),['A','B']);
  await next.tab('goals');assert.deepEqual(next.options(),order);
  assert.deepEqual(Array.from(next.S.plannerHiddenCategories),['2']);
  await next.tab('categories');assert.deepEqual(Array.from(next.S.plannerHiddenCategories),['1']);
  await next.tab('goals');next.S.user={id:2};next.restorePlannerCategorySelection();
  assert.equal(next.S.plannerFilterTab,'categories');assert.deepEqual(Array.from(next.S.plannerHiddenCategories),[]);
});
test('flags never repeat colors, including duplicate, missing and shared categories beyond the palette',()=>{
  const {S,plannerCategoryColors,plannerEntryCategory,plannerCategoryFilters,plannerNoteRow}=fixture();
  S.data.categories=Array.from({length:200},(_,id)=>({id:id+1,name:`Category ${id+1}`,color:'#B8A4D4'}));
  S.data.habits=[{id:90,category_id:901,category_name:'Shared',color:'#b8a4d4'}];
  S.data.calendar.tasks.push({id:12,name:'Uncategorized',recurrence:'daily',start_date:S.date});
  const colors=plannerCategoryColors();
  assert.equal(colors.size,202);assert.equal(new Set(colors.values()).size,202);
  assert.ok([...colors.values()].every(color=>/^#[0-9A-F]{6}$/.test(color)));
  assert.ok(![...colors.values()].includes('#87947A'));
  const before=JSON.stringify([...colors]);S.date='2027-01-02';S.plannerHiddenCategories=['2'];S.data.categories.reverse();
  assert.equal(JSON.stringify([...plannerCategoryColors()]),before);
  S.data.categories.push({id:1000,name:'New',color:'#B8A4D4'});
  for(const [key,color] of colors) assert.equal(plannerCategoryColors().get(key),color);
  const entry={kind:'task',...S.data.calendar.tasks[0]};
  const color=plannerEntryCategory(entry).color;
  assert.ok(plannerNoteRow(entry,S.date).includes(`--planner-color:${color}`));
  assert.ok(plannerCategoryFilters().includes(`data-category="1" style="--planner-color:${color}"`));
});
test('manual ordering is per day, survives a fresh snapshot and keeps completion and times',()=>{
  const {S,plannerEntries}=fixture();
  S.data.calendar.orders[S.date]=['task:4','task:1','task:3','task:2'];
  S.data.calendar.completions=[{task_id:4,completed_on:S.date}];
  S.data=JSON.parse(JSON.stringify(S.data));
  const entries=plannerEntries(S.date);
  assert.deepEqual(Array.from(entries,e=>e.id),[4,1,3,2]);
  assert.equal(entries[0].completed,true);assert.equal(entries[0].scheduled_time,'09:00:00');
  assert.deepEqual(Array.from(plannerEntries('2026-11-27'),e=>e.id),[1,2,3,4]);
  S.data.calendar.tasks=S.data.calendar.tasks.filter(task=>task.id!==1);
  S.data.calendar.tasks.push({id:5,name:'New',recurrence:'daily',start_date:S.date});
  assert.deepEqual(Array.from(plannerEntries(S.date),e=>e.id),[4,3,2,5]);
});
test('category filters start all selected without All, toggle independently and allow none selected',async()=>{
  const {S,CalendarPage,plannerNoteEntries,plannerCategoryFilters}=fixture(),page=new CalendarPage();
  const html=plannerCategoryFilters();
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,3);
  assert.doesNotMatch(html,/data-category=""|planner_all_tasks/);
  const visible=()=>Array.from(plannerNoteEntries(S.date),entry=>entry.id);
  assert.deepEqual(visible(),[1,2,3,4]);
  S.plannerPage=3;
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  assert.deepEqual(visible(),[2,4]);assert.equal(S.plannerPage,0);
  await page.handleAction('planner-filter-category',{dataset:{category:'2'}});
  assert.deepEqual(visible(),[]);
  assert.equal((plannerCategoryFilters().match(/aria-pressed="false"/g)||[]).length,2);
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  assert.deepEqual(visible(),[1,3]);
  await page.handleAction('planner-filter-category',{dataset:{category:''}});
  await page.handleAction('planner-filter-category',{dataset:{category:'unknown'}});
  assert.deepEqual(visible(),[1,3]);
});
test('new and uncategorized tasks start visible, and category choices survive date changes and rendering',async()=>{
  const {S,CalendarPage,plannerNoteEntries,plannerCategoryFilters}=fixture(),page=new CalendarPage();
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  S.data.categories.push({id:3,name:'New category'});
  S.data.calendar.tasks.push({...S.data.calendar.tasks[0],id:5,category_id:3},{...S.data.calendar.tasks[0],id:6,category_id:null});
  plannerCategoryFilters();S.date='2026-11-27';
  assert.deepEqual(Array.from(plannerNoteEntries(S.date),entry=>entry.id),[5,6,2,4]);
  await page.handleAction('planner-filter-category',{dataset:{category:'none'}});
  assert.deepEqual(Array.from(plannerNoteEntries(S.date),entry=>entry.id),[5,2,4]);
  S.date='2020-01-01';assert.doesNotMatch(plannerCategoryFilters(),/data-category=/);
  assert.deepEqual(Array.from(S.plannerHiddenCategories),['1','none']);
  S.date='2026-11-27';plannerCategoryFilters();
  assert.deepEqual(Array.from(plannerNoteEntries(S.date),entry=>entry.id),[5,2,4]);
});
test('category selections survive reload, including all deselected and reselecting a category',async()=>{
  const storage=new Map(),first=fixture(storage),page=new first.CalendarPage();
  for(const category of ['1','2']) await page.handleAction('planner-filter-category',{dataset:{category}});
  const reloaded=fixture(storage);reloaded.restorePlannerCategorySelection();
  assert.equal(reloaded.plannerNoteEntries(reloaded.S.date).length,0);
  assert.equal((reloaded.plannerCategoryFilters().match(/aria-pressed="false"/g)||[]).length,2);
  await new reloaded.CalendarPage().handleAction('planner-filter-category',{dataset:{category:'1'}});
  const again=fixture(storage);again.restorePlannerCategorySelection();
  assert.deepEqual(Array.from(again.plannerNoteEntries(again.S.date),entry=>entry.id),[1,3]);
  await new again.CalendarPage().handleAction('planner-filter-category',{dataset:{category:'2'}});
  const all=fixture(storage);all.restorePlannerCategorySelection();
  assert.equal(all.plannerNoteEntries(all.S.date).length,4);
});
test('saved category selection is scoped by account and installation',async()=>{
  const f=fixture(),page=new f.CalendarPage();
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  f.S.user={id:2};f.restorePlannerCategorySelection();
  assert.equal(f.S.plannerHiddenCategories.length,0);
  await page.handleAction('planner-filter-category',{dataset:{category:'2'}});
  f.S.user={id:1};f.restorePlannerCategorySelection();
  assert.deepEqual(Array.from(f.S.plannerHiddenCategories),['1']);
  f.context.location.href='http://localhost/another-installation/?view=calendar';f.restorePlannerCategorySelection();
  assert.equal(f.S.plannerHiddenCategories.length,0);
  f.S.user=null;f.restorePlannerCategorySelection();assert.equal(f.S.plannerHiddenCategories.length,0);
});
test('invalid or unavailable local storage cannot break category filtering',async()=>{
  const storage=new Map(),f=fixture(storage),page=new f.CalendarPage();
  await page.handleAction('planner-filter-category',{dataset:{category:'1'}});
  const key=[...storage.keys()][0];
  for(const value of ['not JSON','null','{}']) {
    storage.set(key,value);f.restorePlannerCategorySelection();assert.equal(f.S.plannerHiddenCategories.length,0);
  }
  storage.set(key,JSON.stringify(['1','1','none',2,null,'invalid']));f.restorePlannerCategorySelection();
  assert.deepEqual(Array.from(f.S.plannerHiddenCategories),['1','none']);
  f.context.localStorage={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
  f.restorePlannerCategorySelection();await page.handleAction('planner-filter-category',{dataset:{category:'2'}});
  assert.deepEqual(Array.from(f.plannerNoteEntries(f.S.date),entry=>entry.id),[1,3]);
});
test('category arrows follow overflow and both ends; toggling retains scroll position and focus',async()=>{
  const {S,CalendarPage,context}=fixture(),page=new CalendarPage();
  let overflowing,scrolled,focused=false,renders=0;
  const left={},right={},filters={scrollWidth:900,clientWidth:250,scrollLeft:0,scrollBy:options=>{scrolled=options;}};
  const bar={clientWidth:300,classList:{toggle:(name,value)=>{overflowing=value;}},querySelector:selector=>selector.includes('-left')?left:right};
  context.document.querySelector=selector=>selector==='.planner-category-bar'?bar:selector==='.planner-category-filters'?filters:{focus:()=>{focused=true;}};
  context.render=()=>renders++;
  page.updateCategoryArrows();assert.equal(overflowing,true);assert.equal(left.hidden,true);assert.equal(right.hidden,false);
  filters.scrollLeft=200;page.updateCategoryArrows();assert.equal(left.hidden,false);assert.equal(right.hidden,false);
  await page.handleAction('planner-filter-category',{dataset:{category:'2'}});
  assert.equal(S.plannerCategoryScroll,200);assert.equal(focused,true);assert.equal(renders,1);
  await page.handleAction('planner-categories-right',{});assert.equal(scrolled.left,187.5);
  await page.handleAction('planner-categories-left',{});assert.equal(scrolled.left,-187.5);
  assert.equal(renders,1);
  filters.scrollLeft=650;page.updateCategoryArrows();assert.equal(right.hidden,true);assert.equal(left.hidden,false);
  bar.clientWidth=1000;filters.clientWidth=1000;filters.scrollWidth=1000;filters.scrollLeft=0;
  page.updateCategoryArrows();assert.equal(overflowing,false);assert.equal(right.hidden,true);assert.equal(left.hidden,true);
});
test('moving up, down or across sheets preserves hidden category slots and distinct habit IDs',()=>{
  const {plannerMovedOrder}=fixture();
  const entries=[{id:1,kind:'task'},{id:1,kind:'habit'},...Array.from({length:20},(_,i)=>({id:i+2,kind:'task'}))];
  const keys=entries.map(e=>`${e.kind}:${e.id}`);
  const moved=Array.from(plannerMovedOrder(entries,keys,'task:1','task:20',true));
  assert.equal(moved[moved.indexOf('task:20')+1],'task:1');assert.equal(new Set(moved).size,entries.length);
  const filtered=Array.from(plannerMovedOrder(entries,['task:1','task:2','task:3'],'task:3','task:1'));
  assert.deepEqual(filtered.slice(0,4),['task:3','habit:1','task:1','task:2']);
  assert.deepEqual(Array.from(plannerMovedOrder(entries,keys,'missing','task:1')),keys);
});
test('reordering saves the complete daily list and restores it after a failed request',async()=>{
  const {S,CalendarPage,plannerEntries}=fixture(),page=new CalendarPage();let sent;
  page.makeRequest=async(action,data)=>{sent={action,data};};
  S.plannerHiddenCategories=['2'];await page.reorder('task:3','task:1',false);
  assert.equal(sent.action,'saveCalendarOrder');assert.equal(sent.data.date,S.date);
  assert.deepEqual(Array.from(sent.data.order),['task:3','task:2','task:1','task:4']);
  page.makeRequest=async()=>{throw new Error('offline');};
  await page.reorder('task:1','task:3',false);
  assert.deepEqual(Array.from(plannerEntries(S.date),entry=>entry.id),[3,2,1,4]);
  assert.equal(page.savingOrder,false);assert.equal(S.busy,false);
});
test('a late failed save never changes another account’s task order',async()=>{
  const {S,CalendarPage}=fixture(),page=new CalendarPage();let reject;
  page.makeRequest=()=>new Promise((resolve,fail)=>reject=fail);
  const pending=page.reorder('task:4','task:1',false);
  S.user={id:2};S.data={calendar:{orders:{[S.date]:['task:99']}}};
  reject(new Error('offline'));await pending;
  assert.deepEqual(S.data.calendar.orders[S.date],['task:99']);
});

function untimedFixture(storage) {
  const f=fixture(storage),{S}=f;
  const tasks=S.data.calendar.tasks;
  for(const task of tasks) task.scheduled_time=null;
  S.data.categories.push({id:3,name:'School'});
  tasks.push({...tasks[0],id:5,name:'A1',category_id:3},{...tasks[0],id:6,name:'D1',category_id:3});
  const page=new f.CalendarPage();
  page.makeRequest=async()=>{};
  return {...f,page,toggle:category=>page.handleAction('planner-filter-category',{dataset:{category}}),
    visible:()=>Array.from(f.plannerNoteEntries(S.date),entry=>entry.id)};
}

test('untimed categories follow activation order, while the buttons stay still until explicitly moved',async()=>{
  const storage=new Map(),f=untimedFixture(storage),{S,page,toggle,visible}=f;
  const original=f.plannerCategoryFilters().match(/data-category="[^"]+"/g);
  for(const key of ['1','2','3']) await toggle(key);
  await toggle('1');assert.deepEqual(visible(),[1,3]);
  await toggle('3');assert.deepEqual(visible(),[1,3,5,6]);
  await toggle('2');assert.deepEqual(visible(),[1,3,5,6,2,4]);
  assert.deepEqual(f.plannerCategoryFilters().match(/data-category="[^"]+"/g),original);
  await page.reorder('task:6','task:5',false);
  assert.deepEqual(visible(),[1,3,6,5,2,4]);
  await toggle('1');await toggle('1');
  assert.deepEqual(visible(),[6,5,2,4,1,3]);
  page.reorderCategory('1','2',false);
  assert.deepEqual(visible(),[1,3,2,4,6,5]);
  assert.deepEqual(Array.from(S.plannerHiddenCategories),[]);
  const next=untimedFixture(storage);
  next.S.data=JSON.parse(JSON.stringify(S.data));next.restorePlannerCategorySelection();
  assert.deepEqual(next.visible(),visible());
  assert.equal(next.plannerCategoryFilters(),f.plannerCategoryFilters());
  next.S.user={id:2};next.restorePlannerCategorySelection();
  assert.deepEqual(Array.from(next.S.plannerCategoryOrder),[]);
  assert.deepEqual(Array.from(next.S.plannerGroupOrder),[]);
});

test('manual drags across groups persist until regrouping and a failed move restores the displayed order',async()=>{
  const storage=new Map(),f=untimedFixture(storage);
  await f.toggle('3');
  assert.deepEqual(f.visible(),[2,4,1,3]);
  f.page.makeRequest=async()=>{throw new Error('offline');};
  await f.page.reorder('task:3','task:2',false);
  assert.deepEqual(f.visible(),[2,4,1,3]);
  assert.equal(f.S.data.calendar.orders[f.S.date],undefined);
  assert.equal(f.S.data.calendar.order_times[f.S.date],undefined);
  assert.equal(f.S.plannerManualDays.length,0);
  f.page.makeRequest=async()=>{};
  await f.page.reorder('task:3','task:2',false);
  assert.deepEqual(f.visible(),[3,2,4,1]);
  const next=untimedFixture(storage);
  next.S.data=JSON.parse(JSON.stringify(f.S.data));next.restorePlannerCategorySelection();
  assert.deepEqual(next.visible(),[3,2,4,1]);
  await next.toggle('3');
  assert.deepEqual(next.visible(),[2,4,3,1,5,6]);
});

test('only new time inversions prompt, including midnight and end-only times; cancel makes no request',async()=>{
  const {S,CalendarPage,context,plannerNoteEntries}=fixture(),page=new CalendarPage();
  const tasks=S.data.calendar.tasks;
  tasks[0].scheduled_time='11:30:00';tasks[1].scheduled_time='00:00:00';
  tasks[2].scheduled_time=null;tasks[2].end_time='09:00:00';tasks[3].scheduled_time=null;
  const visible=()=>Array.from(plannerNoteEntries(S.date),entry=>entry.id);
  const confirmations=[],saves=[];
  context.confirmAction=(message,fn,params)=>{confirmations.push({message,fn,params});};
  context.closeModal=()=>{};
  page.makeRequest=async(action,data)=>saves.push(data);
  assert.deepEqual(visible(),[4,2,3,1]);
  await page.reorder('task:3','task:2',false);
  assert.equal(confirmations[0].message,'planner_time_conflict');
  assert.deepEqual({...confirmations[0].params},{earlier:'B',earlierTime:'00:00',later:'C',laterTime:'09:00'});
  assert.deepEqual(visible(),[4,2,3,1]);
  assert.equal(saves.length,0);
  await page.reorder('task:2','task:3',true);
  await confirmations[1].fn();
  assert.deepEqual(visible(),[4,3,2,1]);
  assert.deepEqual(Array.from(S.data.calendar.order_times[S.date]),['','09:00','00:00','11:30']);
  await page.reorder('task:4','task:3',true);
  assert.deepEqual(visible(),[3,4,2,1]);
  await page.reorder('task:2','task:3',false);
  assert.deepEqual(visible(),[2,3,4,1]);
  assert.equal(confirmations.length,2);assert.equal(saves.length,3);
  assert.equal(tasks[2].scheduled_time,null);assert.equal(tasks[2].end_time,'09:00:00');
});

test('new and rescheduled entries use the clock without losing manual ties or unrelated exceptions',async()=>{
  const {S,CalendarPage,plannerNoteEntries}=fixture(),page=new CalendarPage();
  page.makeRequest=async()=>{};
  const tasks=S.data.calendar.tasks;
  tasks[0].scheduled_time='14:00:00';tasks[1].scheduled_time='07:00:00';
  await page.reorder('task:4','task:3',false);
  const visible=()=>Array.from(plannerNoteEntries(S.date),entry=>entry.id);
  assert.deepEqual(visible(),[2,4,3,1]);
  tasks.push({...tasks[0],id:5,scheduled_time:'08:00:00'});
  tasks[0].scheduled_time='06:00:00';
  assert.deepEqual(visible(),[1,2,5,4,3]);
  page.reorderCategory('1','2',false);
  assert.deepEqual(visible(),[1,2,5,4,3]);
  S.data.calendar.orders[S.date]=['task:3','task:2','task:1','task:4'];
  delete S.data.calendar.order_times[S.date];
  tasks.push({...tasks[0],id:6,scheduled_time:null},{...tasks[0],id:7,scheduled_time:'05:00:00'});
  assert.deepEqual(visible(),[7,1,2,5,3,4,6],'legacy orders follow current hours and preserve manual ties even alongside new entries');
});

test('the warning names the visible activities when a hidden category lies between them',async()=>{
  const {S,CalendarPage,context}=fixture(),page=new CalendarPage();
  S.plannerHiddenCategories=['2'];
  S.data.calendar.tasks[0].scheduled_time='08:00:00';
  S.data.calendar.tasks[2].scheduled_time='10:00:00';
  let warning;
  context.confirmAction=(message,fn,params)=>{warning=params;};
  await page.reorder('task:3','task:1',false);
  assert.deepEqual({...warning},{earlier:'A',earlierTime:'08:00',later:'C',laterTime:'10:00'});
  assert.equal(S.data.calendar.orders[S.date],undefined);
});

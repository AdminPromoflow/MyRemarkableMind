const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
  const location = {href:'http://localhost/?view=week'};
  const context = vm.createContext({Intl,Date,URL,location,PageController:class {}});
  for (const file of ['global/ui','goals/goals','calendar/calendar','calendar/week']) {
    vm.runInContext(fs.readFileSync('view/'+file+'.js','utf8'),context);
  }
  const state = vm.runInContext('S',context);
  context.WeekFilter = vm.runInContext('WeekFilter',context);
  state.data = {today:'2025-01-01',categories:[],calendar:{tasks:[],completions:[]},habits:[],completions:[]};
  return {context,location,state};
}

test('Week follows Monday across year boundaries and ignores malformed dates in the URL',()=>{
  const {context,location} = fixture();
  assert.equal(context.plannerWeekStart(),'2024-12-30');
  assert.equal(context.plannerWeekNumber('2024-12-30'),1);
  assert.equal(context.plannerWeekNumber('2020-12-28'),53);
  location.href += '&week=2025-02-30';
  assert.equal(context.plannerWeekStart(),'2024-12-30');
  location.href = 'http://localhost/?view=week&week=2025-01-12';
  assert.equal(context.plannerWeekStart(),'2025-01-06');
});

test('Slots keep the exact times, overlapping entries, untimed tasks and habit exceptions',()=>{
  const {context,state:{data}} = fixture();
  const base = {recurrence:'once',start_date:data.today,name:'Test'};
  data.calendar.tasks = [
    {...base,id:1,scheduled_time:'05:00:00'},
    {...base,id:2,scheduled_time:'05:29:00'},
    {...base,id:3,scheduled_time:'23:59:00'},
    {...base,id:4,end_time:'05:30:00'},
    {...base,id:5,scheduled_time:'00:00:00'},
    {...base,id:6}, {...base,id:7,start_date:'2026-03-20',scheduled_time:'07:30:00'},
    {...base,id:8,recurrence:'pending',start_date:null}
  ];
  data.calendar.completions.push({task_id:3,completed_on:data.today});
  const habit = {...base,id:1,scheduled_time:'09:00:00',recurrence:'daily',status:'active',permission:'owner',
    exceptions:{rules:[{start_date:'2025-01-03',end_date:'2025-01-04',weekdays:[]}]}};
  data.habits = [habit,{...habit,id:2,permission:'viewer'},{...habit,id:3,status:'archived'}];
  const {dates,slots,list} = context.plannerWeekData('2024-12-30');
  assert.equal(dates[6],'2025-01-05');
  assert.equal(list.length,2);
  assert.equal(list[0].id,8);
  assert.deepEqual(Array.from(slots.get(data.today+' 05:00'),context.plannerTime),['05:00','05:29']);
  assert.equal(slots.get(data.today+' 05:30')[0].id,4);
  assert.equal(slots.get(data.today+' 23:30')[0].completed,true);
  assert.equal(slots.get(data.today+' early')[0].id,5);
  assert.equal(slots.get('2025-01-03 09:00'),undefined);
  assert.equal(slots.get('2025-01-05 09:00').length,1);
  assert.equal([...slots.values()].flat().length,8);
});

test('Weekly groups follow every link without changing the daily filters',()=>{
  const {context,state} = fixture();
  state.plannerFilterTab = 'relationships';
  state.data.categories = [{id:2,name:'Family'},{id:4,name:'Friends'}];
  state.data.goals = {items:[{id:3,name:'Travel'}],links:[{kind:'task',id:4,goal_id:3}]};
  state.data.life = {profiles:[{item_id:7,permission:'owner',name:'Ana',category_key:'relationship'}]};
  const list = [{id:4,name:'Book tickets',kind:'task',relationship_ids:[7],category_ids:[2,4]}];
  const grid = new context.WeekFilter(), panel = new context.WeekFilter();
  const [entry] = list;
  for (const [tab,key,title] of [['categories','2','Family'],['categories','4','Friends'],['goals','3','Travel'],['relationships','7','Ana']]) {
    panel.choose(tab);
    assert.ok(panel.render('list',list,new Map()).includes(title));
    panel.choose(null,key);
    assert.equal(panel.matches(entry),true);
    assert.equal(panel.matches({id:9,kind:'task'}),false);
    assert.equal(grid.matches({id:9,kind:'task'}),true);
    panel.choose(null,'all');
    assert.equal(panel.matches({id:9,kind:'task'}),true);
  }
  assert.equal(state.plannerFilterTab,'relationships');
});

test('Intervals share lanes only during overlaps and resizing never crosses midnight',()=>{
  const {context} = fixture();
  const blocks = context.plannerWeekBlocks([
    {scheduled_time:'08:30',end_time:'10:30'}, {scheduled_time:'09:00'}, {scheduled_time:'09:30'},
    {scheduled_time:'10:30'}, {scheduled_time:'23:30',end_time:'00:00'},
  ]);
  assert.deepEqual(Array.from(blocks,b=>[b.lane,b.count,b.end-b.start]),[[0,2,120],[1,2,30],[1,2,30],[0,1,30],[0,1,30]]);
  assert.equal(context.plannerWeekResize(1410,1440,'end',1).end,1440);
  assert.equal(context.plannerWeekResize(300,330,'start',-1).start,300);
  assert.equal(context.plannerWeekResize(420,480,'end',-1).end,450);
  assert.equal(context.plannerWeekResize(420,480,'start',-1).start,390);
});

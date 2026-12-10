const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
  const context = vm.createContext({Intl, Date, document:{addEventListener(){}}});
  const code = ['view/global/ui.js','view/global/priority.js','view/calendar/calendar.js','view/progress/progress.js','view/habits/habits.js'].map(file => fs.readFileSync(file,'utf8')).join('\n');
  vm.runInContext('class PageController {}\n'+code+'\nthis.api={S,done,counts,stats,streak,progressReport,plannerEntries,plannerNoteRow,HabitsPage};',context);
  const {S} = context.api;
  S.date='2024-02-03';
  S.data={today:S.date,categories:[],habits:[{id:1,name:'Bed <habit>',status:'active',permission:'owner',recurrence:'daily',start_date:'2024-02-01',goal:1}],completions:[],calendar:{tasks:[],completions:[]}};
  return {...context.api, context};
}

test('skips exclude only their occurrence from every period and leave tasks counted',()=>{
  const {S,done,counts,stats,progressReport}=setup();
  S.data.completions=[{habit_id:1,completed_on:'2024-02-01',amount:1,goal_at_time:1,skipped:0},{habit_id:1,completed_on:'2024-02-02',amount:1,goal_at_time:1,skipped:'1'}];
  S.data.calendar.tasks=[{id:1,name:'Task',recurrence:'once',start_date:'2024-02-02'}];
  S.data.calendar.completions=[{task_id:1,completed_on:'2024-02-02'}];
  assert.equal(done(S.data.habits[0],'2024-02-02'),false);
  assert.equal(counts('2024-02-02').total,0);
  assert.deepEqual({...stats('2024-02-01','2024-02-03')},{total:2,completed:1,percent:50});
  assert.equal(progressReport('day','2024-02-02').percent,100);
  for(const period of ['week','month','year']) {
    const report=progressReport(period,S.date);
    assert.equal(report.total,3);assert.equal(report.completed,2);assert.equal(report.pending,1);assert.equal(report.percent,67);
  }
  S.data.completions[1].skipped=0;
  assert.equal(progressReport('day','2024-02-02').total,2);
});

test('a fully skipped day neither adds nor breaks a streak and has no negative chart point',()=>{
  const {S,counts,streak,progressReport}=setup();
  S.data.completions=['2024-02-01','2024-02-02','2024-02-03'].map((date,index)=>({habit_id:1,completed_on:date,amount: index===1 ? 0 : 1,goal_at_time:1,skipped:index===1 ? 1 : 0}));
  assert.equal(streak(),2);
  const report=progressReport('day','2024-02-02');
  assert.equal(report.total,0);assert.equal(report.pending,0);assert.equal(report.percent,null);
  S.data.completions.splice(1,1);
  assert.equal(counts('2024-02-02').total,1);assert.equal(streak(),1);
});

test('daily sheet retains skipped habits, offers undo, and never offers skip for a task',()=>{
  const {S,plannerEntries,plannerNoteRow}=setup();
  S.data.completions=[{habit_id:1,completed_on:S.date,amount:0,goal_at_time:1,skipped:1}];
  const [habit]=plannerEntries(S.date), row=plannerNoteRow(habit,S.date);
  assert.equal(habit.skipped,true);assert.equal(habit.completed,false);
  assert.match(row,/is-skipped/);assert.match(row,/habit_restore_day/);assert.match(row,/habit_skipped/);
  assert.match(row,/Bed &lt;habit&gt;/);assert.match(row,/data-action="skip-habit"[^>]*aria-pressed="true"/);
  assert.match(plannerNoteRow(habit,'2024-02-04'),/data-action="skip-habit"[^>]*disabled/);
  assert.match(plannerNoteRow({...habit,permission:'viewer'},S.date),/data-action="skip-habit"[^>]*disabled/);
  assert.doesNotMatch(plannerNoteRow({...habit,kind:'task'},S.date),/data-action="skip-habit"|is-skipped/);
  assert.doesNotMatch(plannerNoteRow(habit,S.date,1,true),/data-action="skip-habit"/);
});

test('skip sends the selected date, prevents duplicate clicks, and preserves state on failure',async()=>{
  const {S,HabitsPage,context}=setup(), controller=new HabitsPage();
  const element={dataset:{date:'2024-02-02'},disabled:false};
  const calls=[];
  controller.makeRequest=async(action,data)=>calls.push([action,{...data}]);
  context.refresh=async()=>{};context.toast=()=>{};
  await controller.handleAction('skip-habit',element,1);
  assert.deepEqual(calls,[['skipHabit',{habit_id:1,date:'2024-02-02',skipped:true}]]);
  assert.equal(element.disabled,false);assert.equal(S.busy,false);
  S.busy=true;await controller.handleAction('skip-habit',element,1);assert.equal(calls.length,1);S.busy=false;
  controller.makeRequest=async()=>{throw new Error('Network failed');};
  await assert.rejects(controller.handleAction('skip-habit',element,1),/Network failed/);
  assert.equal(S.data.completions.length,0);assert.equal(element.disabled,false);assert.equal(S.busy,false);
  S.data.completions=[{habit_id:1,completed_on:element.dataset.date,skipped:1}];
  controller.makeRequest=async(action,data)=>calls.push([action,{...data}]);
  await controller.handleAction('skip-habit',element,1);
  assert.equal(calls.at(-1)[1].skipped,false);
});

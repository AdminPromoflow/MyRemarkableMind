const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const context = vm.createContext({Intl,Date});
vm.runInContext(fs.readFileSync('view/global/ui.js','utf8') + '\nclass PageController {}\n' + ['view/global/priority.js','view/habits/habits.js','view/calendar/calendar.js','view/progress/progress.js','view/goals/goals.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n') + '\nthis.api={S,scheduled,habitExcluded,done,counts,stats,streak,plannerEntries,plannerNoteRow,progressReport,goalsReport,skippedHabits,habitExceptionsFields};',context);
const api = context.api, {S} = api;
const rule = (start,end,weekdays=[]) => ({start_date:start,end_date:end,weekdays});
const base = {id:1,name:'Dishes',kind:'habit',category_id:1,permission:'owner',status:'active',goal:1,recurrence:'daily',schedule_days:[1,2,3,4,5,6,7],start_date:'2024-02-01',end_date:null};
function setup(exceptions = {rules:[],included_dates:[]}) {
  S.date='2024-02-29';S.data={today:S.date,habits:[{...base,exceptions}],categories:[{id:1,name:'Home',color:'#123456'}],completions:[],calendar:{tasks:[],completions:[]},goals:{items:[{id:1,name:'Clean home'}],links:[{goal_id:1,kind:'habit',id:1}]}};
  return S.data.habits[0];
}
test('date ranges, recurring days, restored dates and ordinary recurrence agree in PHP and JavaScript',()=>{
  const cases = [
    {...base,exceptions:{rules:[rule('2024-02-27','2024-02-29')],included_dates:[]}},
    {...base,exceptions:{rules:[rule('2024-02-03',null,[6,7])],included_dates:['2024-02-10']}},
    {...base,exceptions:{rules:[rule('2024-02-03','2024-02-18',[6,7]),rule('2024-02-16','2024-02-20')],included_dates:['2024-02-17']}},
    {...base,recurrence:'monthly',start_date:'2024-01-31',exceptions:{rules:[rule('2024-02-01','2024-02-29')],included_dates:['2024-02-10']}},
    {...base,recurrence:'pending',start_date:null,exceptions:{rules:[rule('2024-02-01',null,[6])],included_dates:[]}},
    {...base,tracking_start:'2024-02-10',exceptions:{rules:[rule('2024-02-11','2024-02-13')],included_dates:['2024-02-01']}},
  ];
  const dates = ['2024-01-31',...Array.from({length:29},(_,i)=>`2024-02-${String(i+1).padStart(2,'0')}`),'2024-03-01','2024-03-02','2024-03-31'];
  const expected = cases.map(entry=>dates.map(date=>api.scheduled(entry,date)));
  const actual = JSON.parse(execFileSync(process.env.PHP_BIN || 'php',['-r',`require 'controller/security/bootstrap.php'; $input=json_decode(stream_get_contents(STDIN),true); echo json_encode(array_map(fn($h)=>array_map(fn($d)=>Schedule::occurs($h,$d),$input['dates']),$input['cases']));`],{input:JSON.stringify({cases,dates}),encoding:'utf8'}));
  assert.deepEqual(actual,expected);
  assert.equal(api.scheduled(cases[0],'2024-02-29'),false);
  assert.equal(api.scheduled(cases[0],'2024-03-01'),true);
  assert.equal(api.scheduled(cases[1],'2024-02-10'),true);
  assert.equal(api.scheduled(cases[1],'2024-02-11'),false);
  assert.equal(api.scheduled(cases[2],'2024-02-24'),true);
  assert.equal(api.scheduled(cases[3],'2024-02-10'),false,'restoring a date cannot invent an occurrence');
});
test('skipping removes both completed and expected counts, retains history, and restores goals and progress',()=>{
  const habit=setup({rules:[rule('2024-02-29','2024-02-29')],included_dates:[]});
  S.data.completions=[{habit_id:1,completed_on:S.date,amount:1,goal_at_time:1}];
  assert.equal(api.plannerEntries(S.date).length,0);
  assert.equal(api.skippedHabits(S.date).length,1);
  assert.equal(api.done(habit,S.date),false);
  assert.equal(api.counts(S.date).total,0);
  assert.equal(api.progressReport('day',S.date).percent,null);
  assert.equal(api.goalsReport({start:S.date,end:S.date})[0].total,0,'an entirely skipped period cannot penalize the goal');
  assert.equal(api.goalsReport()[0].contributions,0);
  assert.equal(S.data.completions.length,1,'history remains available when an exception is undone');
  habit.exceptions.included_dates=[S.date];
  assert.equal(api.progressReport('day',S.date).percent,100);
  assert.equal(api.goalsReport({start:S.date,end:S.date})[0].contributions,1);
  assert.equal(api.skippedHabits(S.date).length,0);
});
test('vacation days do not reduce weekly progress or break a streak',()=>{
  setup({rules:[rule('2024-02-27','2024-02-29')],included_dates:[]});
  S.data.completions=[{habit_id:1,completed_on:'2024-02-26',amount:1,goal_at_time:1}];
  const report=api.progressReport('week','2024-02-29');
  assert.equal(report.total,1);assert.equal(report.completed,1);assert.equal(report.percent,100);
  assert.equal(api.streak(),1);
  assert.equal(api.stats('2024-02-26','2024-02-29').percent,100);
});
test('daily rows expose an accessible X only for trackable habits; exception editor escapes labels',()=>{
  const habit=setup();
  assert.match(api.plannerNoteRow(habit,S.date),/data-action="habit-skip-day"/);
  assert.match(api.plannerNoteRow(habit,S.date),/data-date="2024-02-29"/);
  assert.ok(!api.plannerNoteRow({...habit,permission:'viewer'},S.date).includes('habit-skip-day'));
  assert.ok(!api.plannerNoteRow({...habit,kind:'task'},S.date).includes('habit-skip-day'));
  const html=api.habitExceptionsFields(habit);
  for (const preset of ['day','three','month','weekends','custom']) assert.ok(html.includes(`data-exception-add="${preset}"`));
});

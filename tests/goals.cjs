const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({Intl,Date});
vm.runInContext(fs.readFileSync('view/home/diagram-links.js','utf8')+'\n'+fs.readFileSync('view/calendar/task-pickers.js','utf8'),context);
vm.runInContext(fs.readFileSync('view/global/ui.js','utf8')+'\nclass PageController {}\n'+fs.readFileSync('view/goals/goals.js','utf8')+'\nthis.api={S,goalsReport,goalCard,goalPicker,goalIdsForEntry,goalsPage,goalCurrentFolder,goalFolderOptions};',context);
const {S,goalsReport,goalCard,goalPicker,goalIdsForEntry,goalsPage,goalCurrentFolder,goalFolderOptions} = context.api;
function fixture() {
  S.data = {today:'2026-11-27',goals:{items:[{id:1,name:'Health',status:'active'},{id:2,name:'Learning',status:'completed'}],links:[]},habits:[],completions:[],calendar:{tasks:[],completions:[]},mindspace:{items:[]}};
  return S.data;
}
test('goals count actual completions, multiple dates, and only fulfilled habit targets',()=>{
  const data = fixture();
  data.calendar.tasks=[{id:1,name:'Exercise',category_id:2},{id:2,name:'Pending'}];
  data.calendar.completions=[{task_id:1,completed_on:'2026-11-26'},{task_id:1,completed_on:'2026-11-27'}];
  data.habits=[{id:3,name:'Read',permission:'owner',status:'archived',category_id:2}];
  data.completions=[{habit_id:3,completed_on:'2026-11-26',amount:2,goal_at_time:5},{habit_id:3,completed_on:'2026-11-27',amount:5,goal_at_time:5}];
  data.goals.links=[{goal_id:1,kind:'task',id:1},{goal_id:1,kind:'task',id:2},{goal_id:1,kind:'habit',id:3},{goal_id:2,kind:'task',id:1}];
  const [health,learning] = goalsReport();
  assert.equal(health.total,3);assert.equal(health.completed,2);assert.equal(health.contributions,3);
  assert.equal(learning.contributions,2);
  const selected = goalsReport({start:'2026-11-27',end:'2026-11-27',category:'2'})[0];
  assert.equal(selected.total,2);assert.equal(selected.contributions,2);
  assert.equal(goalsReport({start:'2026-12-01',end:'2026-12-31'})[0].contributions,0);
});
test('a checked pending task contributes only on its actual completion date and can be reopened',()=>{
  const data=fixture();
  const task={id:7,name:'Call',recurrence:'pending',start_date:null,pending_completed_on:'2026-11-25',category_ids:[2,3]};
  data.calendar.tasks=[task];
  data.goals.links=[{goal_id:1,kind:'task',id:7}];
  assert.equal(goalsReport()[0].contributions,1);
  assert.equal(goalsReport({start:'2026-11-25',end:'2026-11-25',category:'3'})[0].contributions,1);
  assert.equal(goalsReport({start:'2026-11-26',end:'2026-11-27'})[0].contributions,0);
  task.pending_completed_on=null;
  assert.equal(goalsReport()[0].contributions,0);
});
test('a scheduled board card contributes once, based on recorded task dates',()=>{
  const data=fixture();
  data.calendar.tasks=[{id:1,name:'Scheduled exercise',source_item_id:5,source_card_key:'card'}];
  data.calendar.completions=[{task_id:1,completed_on:'2026-11-27'}];
  data.mindspace.items=[{id:5,kind:'kanban',content:{cards:[{id:'card',title:'Board exercise',status:'done'},{id:'other',title:'Only on board',status:'done'}]}}];
  data.goals.links=[{goal_id:1,kind:'task',id:1},{goal_id:1,kind:'card',item_id:5,card_key:'card',completed_on:'2026-11-27'},{goal_id:1,kind:'card',item_id:5,card_key:'other',completed_on:'2026-11-26'}];
  const goal=goalsReport()[0];assert.equal(goal.total,2);assert.equal(goal.contributions,2);
  assert.equal(goalsReport({start:'2026-11-27',end:'2026-11-27'})[0].contributions,1);
  data.calendar.completions=[];
  assert.equal(goalsReport()[0].contributions,1,'Done status cannot replace the missing recurring completion');
  assert.deepEqual(Array.from(goalIdsForEntry({kind:'task',id:1,source_item_id:5,source_card_key:'card'})),[1]);
});
test('empty, removed and inaccessible activities do not contribute; user text is escaped',()=>{
  const data=fixture();
  data.goals.items[0].name='<script>bad</script>';
  data.habits=[{id:3,name:'Hidden',permission:'viewer'}];
  data.goals.links=[{goal_id:1,kind:'task',id:999},{goal_id:1,kind:'habit',id:3},{goal_id:1,kind:'card',item_id:8,card_key:'removed'}];
  data.completions=[{habit_id:3,completed_on:'2026-11-27',amount:1,goal_at_time:1}];
  const goal=goalsReport()[0];assert.equal(goal.total,0);assert.equal(goal.contributions,0);
  assert.ok(goalCard(goal).includes('&lt;script&gt;bad&lt;/script&gt;'));
  assert.ok(!goalPicker().includes('<script>'));
});

test('timeframes render in goals and progress without implying automatic completion',()=>{
  const data = fixture();
  Object.assign(data.goals.items[0],{timeframe:'custom',duration_amount:18,duration_unit:'months'});
  const goal=goalsReport()[0];
  assert.ok(goalCard(goal).includes('18 goals_unit_months'));
  assert.ok(goalCard(goal,true).includes('18 goals_unit_months'));
  assert.equal(goal.status,'active');assert.equal(goal.contributions,0);
  assert.ok(goalCard(goal).includes('data-goal-id="1"'));
  assert.ok(!goalCard(goal,true).includes('data-goal-id'));
});

test('goal directory opens folders, isolates their contents and falls back safely after removal or account change',()=>{
  const data=fixture();
  S.user={id:5};S.goalFolder=null;
  data.goals.folders=[{id:9,name:'<Health>'}];
  data.goals.items[0].folder_id=9;
  let html=goalsPage();
  assert.ok(html.includes('goal-folder-tile'));
  assert.ok(!html.includes('data-goal-id="1"'));
  assert.ok(html.includes('data-goal-id="2"'));
  assert.ok(!html.includes('<details class="goal-folder"'));
  S.goalFolder={user:5,id:9};html=goalsPage();
  assert.ok(html.includes('<h1>&lt;Health&gt;</h1>'));
  assert.ok(html.includes('data-goal-id="1"'));
  assert.ok(!html.includes('data-goal-id="2"'));
  assert.ok(html.includes('data-id="0" data-goal-folder=""'));
  S.user={id:6};assert.equal(goalCurrentFolder(),null);
  S.user={id:5};data.goals.folders=[];assert.equal(goalCurrentFolder(),null);
});

test('nested folders show only immediate children, link ancestors and disambiguate destinations',()=>{
  const data=fixture();S.user={id:5};S.goalFolder=null;
  data.goals.folders=[{id:9,name:'<Health>'},{id:10,name:'Exercise',parent_id:9},{id:11,name:'Weekly',parent_id:10},{id:12,name:'Exercise'}];
  data.goals.items[0].folder_id=11;
  let html=goalsPage();
  assert.ok(html.includes('data-goal-folder-id="9"'));
  assert.ok(html.includes('data-goal-folder-id="12"'));
  assert.ok(!html.includes('data-goal-folder-id="10"'));
  S.goalFolder={user:5,id:9};html=goalsPage();
  assert.ok(html.includes('data-goal-folder-id="10"'));
  assert.ok(!html.includes('data-goal-folder-id="11"'));
  assert.ok(!html.includes('data-goal-folder-id="12"'));
  assert.ok(html.includes('data-action="goal-folder-new"'));
  assert.ok(!html.includes('goals_folder_empty'),'A folder containing subfolders is not empty');
  S.goalFolder.id=11;html=goalsPage();
  assert.ok(html.includes('data-id="9" data-goal-folder="9">&lt;Health&gt;</button>'));
  assert.ok(html.includes('data-id="10" data-goal-folder="10">Exercise</button>'));
  assert.ok(html.includes('data-goal-id="1"'));
  assert.ok(!html.includes('data-goal-id="2"'));
  assert.deepEqual(JSON.parse(JSON.stringify(goalFolderOptions())),[[9,'<Health>'],[10,'<Health> / Exercise'],[11,'<Health> / Exercise / Weekly'],[12,'Exercise']]);
  assert.deepEqual(Array.from(goalFolderOptions(9),entry=>entry[0]),[12],'Moving a folder excludes itself and descendants');
  assert.deepEqual(Array.from(goalFolderOptions(10),entry=>entry[0]),[9,12],'Ancestors remain valid destinations');
});

test('goal selection follows subfolders, and progress matches secondary categories',()=>{
  const data=fixture();
  data.goals.folders=[{id:8,name:'Work'},{id:9,parent_id:8,name:'Projects'}];
  data.goals.items[0].folder_id=9;
  data.calendar.tasks=[{id:7,category_id:1,category_ids:[1,2]}];
  data.goals.links=[{goal_id:1,kind:'task',id:7}];
  const html=goalPicker({kind:'task',id:7});
  assert.match(html,/title="Work \/ Projects \/ Health"/);
  assert.match(html,/name="goal_ids" value="1" data-label="Health" checked/);
  assert.equal(goalsReport({category:'2'})[0].total,1);
});

test('most-used options precede recent ones, break ties by recency and omit inaccessible choices',()=>{
  const data=fixture();
  data.goals.items=Array.from({length:9},(_,i)=>({id:i+1,name:'Goal '+(i+1)}));
  data.calendar.picker_usage={goal:[
    {id:11,count:25},{id:7,count:1},{id:4,count:6},{id:1,count:2},{id:9,count:6},
    {id:8,count:1},{id:2,count:1},{id:6,count:10},{id:3,count:1}
  ]};
  const html = goalPicker();
  assert.ok(html.indexOf('data-activity-suggestions="frequent"') < html.indexOf('data-activity-suggestions="recent"'));
  assert.ok(html.indexOf('data-activity-suggestions="recent"') < html.indexOf('<ul>'));
  assert.deepEqual([...html.matchAll(/data-activity-shortcut value="(\d+)"/g)].map(match=>Number(match[1])),[6,4,9,7,1,8]);
  assert.equal((html.match(/name="goal_ids"/g)||[]).length,9);
});

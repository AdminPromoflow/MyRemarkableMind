const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
  const opened = [], context = vm.createContext({Intl,Date,document:{addEventListener(){}},
    pageControllers:{home:{openDiagram:async (...args)=>opened.push(args)}}});
  vm.runInContext(fs.readFileSync('view/global/ui.js','utf8') + '\n' + fs.readFileSync('view/global/priority.js','utf8') +
    '\nclass PageController {}\n' + fs.readFileSync('view/calendar/calendar.js','utf8') +
    '\nthis.testApi={S,CalendarPage,plannerDiagramSource,plannerDiagramReturn,plannerNoteRow,plannerEntry};',context);
  const task = {id:7,kind:'task',name:'A task',recurrence:'once',start_date:'2026-12-11',source_diagram_id:3,source_node_key:'child'};
  const {S} = context.testApi;
  S.user={id:1};S.view='calendar';S.date='2026-12-11';
  S.data={today:S.date,categories:[],habits:[],completions:[],calendar:{tasks:[task],completions:[]},
    diagrams:[{id:3,name:'Plans <private>',nodes:[{id:'root',text:'Main idea'},{id:'child',text:'Prepare "proposal"'}]}]};
  return {...context.testApi,context,task,opened};
}

test('task backlinks describe the exact source safely and reserve matching space in measured rows',()=>{
  const f=fixture();
  for (const task of [f.task,{...f.task,completed:true},{...f.task,unfinished_date:'2026-12-10'}]) {
    const html=f.plannerNoteRow(task,f.S.date);
    assert.match(html,/data-action="planner-open-diagram" data-id="7"/);
    assert.match(html,/Plans &lt;private&gt;/);assert.match(html,/Prepare \\&quot;proposal/);
    assert.doesNotMatch(html,/<private>/);
    const measured=f.plannerNoteRow(task,f.S.date,1,true);
    assert.match(measured,/class="planner-diagram-return" aria-hidden="true"/);
    assert.doesNotMatch(measured,/planner-open-diagram/);
  }
  assert.match(f.plannerEntry(f.task,f.S.date,true),/planner-open-diagram/);
});

test('habits, tasks without a diagram and deleted source nodes never get a return arrow',()=>{
  const f=fixture();
  for (const change of [{kind:'habit'},{source_diagram_id:null},{source_diagram_id:99},{source_node_key:'missing'}]) {
    assert.equal(f.plannerDiagramReturn({...f.task,...change}),'');
  }
  f.S.sharedWorkspace={id:5};
  assert.equal(f.plannerDiagramReturn(f.task),'');
});

test('returning reads the latest task source and opens its specific node without changing completion',async()=>{
  const f=fixture(), controller=new f.CalendarPage(), calls=[];
  const current={...f.S.data,calendar:{tasks:[{...f.task,source_diagram_id:4,source_node_key:'destination'}],completions:[{task_id:7,completed_on:f.S.date}]},
    diagrams:[{id:4,name:'Moved source',nodes:[{id:'destination',text:'Current source'}]}]};
  controller.makeRequest=async action=>{calls.push(action);return current;};
  await controller.handleAction('planner-open-diagram',{},7);
  assert.deepEqual(calls,['data']);assert.deepEqual(f.opened,[[4,'destination']]);
  assert.equal(f.S.data,current);assert.equal(f.S.busy,false);
  assert.equal(current.calendar.completions.length,1);
});

test('deleted tasks or sources and read failures leave the calendar open and release the busy state',async()=>{
  for (const missing of ['task','diagram','node','network']) {
    const f=fixture(), controller=new f.CalendarPage();
    controller.makeRequest=async()=>{
      if (missing==='network') throw new Error('Unavailable');
      return {...f.S.data,calendar:{tasks:missing==='task' ? [] : [f.task]},
        diagrams:missing==='diagram' ? [] : [{id:3,nodes:[]}]};
    };
    await assert.rejects(controller.openDiagramSource(7));
    assert.deepEqual(f.opened,[]);assert.equal(f.S.busy,false);assert.equal(f.S.view,'calendar');
  }
});

test('a late return request cannot redirect after the user leaves the day or changes account',async()=>{
  for (const change of [f=>{f.S.date='2026-12-12';},f=>{f.S.view='home';},f=>{f.S.user={id:2};f.S.busy=false;}]) {
    const f=fixture(), controller=new f.CalendarPage();
    controller.makeRequest=async()=>{change(f);return f.S.data;};
    await controller.openDiagramSource(7);
    assert.deepEqual(f.opened,[]);assert.equal(f.S.busy,false);
  }
});

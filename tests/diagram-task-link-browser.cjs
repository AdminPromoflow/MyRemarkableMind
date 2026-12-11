// Run against tests/serve.py, passing the Playwright module path if needed.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1280,height:950}});
    context.setDefaultTimeout(15000);
    const page = await context.newPage(), errors = [], tasks = [];
    page.on('pageerror',error=>errors.push(error.message));
    const get = async action => (await (await context.request.get(`${base}/api.php?action=${action}`)).json()).result;
    let csrf = (await get('bootstrap')).csrf;
    const api = async (action,data) => {
      const response = await context.request.post(`${base}/api.php?action=${action}`,{data,headers:{'X-CSRF-Token':csrf}});
      assert.equal(response.status(),200,await response.text());
      return (await response.json()).result;
    };
    csrf = (await api('login',{email:'viewer@example.test',password:'Test-only-password-2026'})).csrf;
    await api('language',{language:'es'});
    const data = await get('data'), date = new Date(`${data.today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate()+30);
    const scheduled = date.toISOString().slice(0,10);
    date.setUTCDate(date.getUTCDate()+1);
    const rescheduled = date.toISOString().slice(0,10), habitKey = randomUUID(), taskKey = randomUUID();
    const target = await api('saveDiagram',{name:'Existing link',client_key:randomUUID()});
    const diagram = await api('saveDiagram',{name:'Enlace a Mi día a día',client_key:randomUUID(),nodes:[
      {id:'root',parent_id:null,text:'Planificación'},
      {id:taskKey,parent_id:'root',text:'Z Preparar propuesta',link:{diagram_id:target.id,node_id:null}},
      {id:habitKey,parent_id:'root',text:'Leer cada día'},
    ]});
    await page.goto(`${base}/?diagram=${diagram.id}`);
    const root = page.locator(`#diagram-root-${taskKey}`), link = root.locator('[data-action=open-diagram-task]');
    await root.locator('.diagram-node').click();
    await root.locator('[data-action=toggle-diagram-menu]').click();
    await root.locator('[data-action=schedule-diagram-node]').click();
    await page.locator('#planner-form [name=start_date]').fill(scheduled);
    await page.locator('#planner-form [type=submit]').click();
    await page.locator('#planner-form').waitFor({state:'detached'});
    await link.waitFor({state:'visible'});
    assert.equal(await root.locator('.diagram-task-checkbox').isChecked(),false);
    assert.equal(await root.locator('[data-action=open-diagram-link]').count(),1,'the original element link remains available');
    const task = (await get('data')).calendar.tasks.find(t=>t.source_diagram_id===diagram.id);
    tasks.push(task.id);
    const habit = (await api('saveCalendarEntry',{kind:'habit',name:'Leer cada día',recurrence:'daily',start_date:scheduled,source_diagram_id:diagram.id,source_node_key:habitKey})).id;
    for (let index=0;index<16;index++) tasks.push((await api('saveCalendarEntry',{kind:'task',name:`A ${String(index).padStart(2,'0')}`,recurrence:'once',start_date:scheduled,category_id:task.category_id})).id);
    await page.reload();
    await link.waitFor({state:'visible'});
    assert.equal(await page.locator(`.diagram-root[data-node-key="${habitKey}"] [data-action=open-diagram-task]`).count(),0,'habits do not receive a calendar link');
    await link.hover();
    await page.locator('#diagram-topic-tooltip').waitFor({state:'visible'});
    await page.locator('#mindmap-stage').screenshot({path:'tests/.runtime/diagram-task-link.png'});
    await page.evaluate(category=>{S.plannerHiddenCategories=[String(category)];S.plannerMode='month';},task.category_id);
    await link.click();
    await page.waitForFunction(date=>S.view==='calendar' && S.date===date,scheduled);
    const row = page.locator(`[data-note-entry="task:${task.id}"]`);
    await row.waitFor({state:'visible'});
    assert.ok(await page.evaluate(()=>S.plannerPage>0),'the link opens the sheet containing the task');
    assert.equal(await row.evaluate(el=>el.classList.contains('is-linked-task')),true);
    assert.equal(await row.locator('.planner-note-name').evaluate(el=>el===document.activeElement),true);
    const back = row.locator('[data-action=planner-open-diagram]');
    await back.hover();
    await page.locator('#diagram-topic-tooltip').waitFor({state:'visible'});
    assert.match(await page.locator('#diagram-topic-tooltip').innerText(),/Enlace a Mi día a día/);
    assert.equal(await page.locator(`[data-note-entry="habit:${habit}"] [data-action=planner-open-diagram]`).count(),0);
    await page.locator('.planner-note').screenshot({path:'tests/.runtime/diagram-task-link-day.png'});
    await back.click();
    await page.waitForFunction(({id,key})=>pageControllers.home.active?.id===id && pageControllers.home.selectedKey===key,{id:diagram.id,key:taskKey});
    assert.equal(await root.locator('.diagram-task-checkbox').isChecked(),false,'returning does not complete the task');
    await link.waitFor({state:'visible'});
    await api('saveCalendarEntry',{...task,kind:'task',start_date:rescheduled});
    await link.click();
    await page.waitForFunction(date=>S.view==='calendar' && S.date===date,rescheduled);
    await row.waitFor({state:'visible'});
    await page.setViewportSize({width:390,height:844});
    await back.waitFor({state:'visible'});
    const bounds=await back.boundingBox();
    assert.ok(bounds.x>=0 && bounds.x+bounds.width<=390,'the return arrow remains accessible on mobile');
    await page.locator('.planner-note').screenshot({path:'tests/.runtime/calendar-diagram-return-mobile.png'});
    await back.click();
    await page.waitForFunction(({id,key})=>pageControllers.home.active?.id===id && pageControllers.home.selectedKey===key,{id:diagram.id,key:taskKey});
    await page.setViewportSize({width:1280,height:950});
    await link.waitFor({state:'visible'});
    await api('saveCalendarEntry',{...task,kind:'task',recurrence:'pending'});
    await page.reload();
    await root.waitFor({state:'visible'});
    assert.equal(await link.count(),0,'removing the schedule removes its calendar arrow');
    assert.equal(await root.locator('[data-action=open-diagram-link]').count(),1);
    assert.deepEqual(errors,[]);
    for (const id of tasks) await api('deleteCalendarTask',{id});
    await api('deleteHabit',{id:habit});
    for (const id of [diagram.id,target.id]) {
      const current=(await get('diagrams')).find(d=>d.id===id);
      await api('deleteDiagram',{id,version:current.version});
    }
    console.log('Passed: bidirectional task links, exact child focus, desktop/mobile return, no habit links, scheduled date, pagination, rescheduling and pending tasks.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});

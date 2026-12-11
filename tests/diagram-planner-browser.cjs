// Run against tests/serve.py (isolated test database), passing a Playwright module path if needed.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1280,height:950}});
    context.setDefaultTimeout(15000);
    const diagramPage = await context.newPage(), errors = [];
    diagramPage.on('pageerror', error => errors.push(error.message));
    let csrf = (await (await context.request.get(`${base}/api.php?action=bootstrap`)).json()).result.csrf;
    const api = async (action, data) => {
      const response = await context.request.post(`${base}/api.php?action=${action}`, {data, headers:{'X-CSRF-Token':csrf}});
      assert.equal(response.status(), 200, await response.text());
      return (await response.json()).result;
    };
    csrf = (await api('login', {email:'viewer@example.test',password:'Test-only-password-2026'})).csrf;
    await api('language', {language:'es'});
    const entries = [];
    const habitKey = randomUUID();
    const diagram = await api('saveDiagram', {name:'Casillas de actividades',client_key:randomUUID(),nodes:[
      {id:'root',parent_id:null,text:'Preparar propuesta'},
      {id:habitKey,parent_id:'root',text:'Leer cada día'},
    ]});
    await diagramPage.goto(`${base}/?diagram=${diagram.id}`);
    const dayPage = await context.newPage();
    dayPage.on('pageerror', error => errors.push(error.message));
    for (const [key,kind] of [['root','task'],[habitKey,'habit']]) {
      console.log(`Checking ${kind} scheduling and completion.`);
      const root = diagramPage.locator(`.diagram-root[data-node-key="${key}"]`);
      const checkbox = root.locator('.diagram-task-checkbox');
      await root.locator('.diagram-node').click();
      await root.locator('[data-action="toggle-diagram-menu"]').click();
      await root.locator('[data-action="schedule-diagram-node"]').click();
      await diagramPage.locator('#planner-form').waitFor();
      await diagramPage.locator(`#planner-form [name=kind][value=${kind}]`).check();
      if (kind === 'habit') await diagramPage.locator('#planner-form [name=repeat_frequency][value=daily]').check();
      await diagramPage.locator('#planner-form [type=submit]').click();
      await diagramPage.locator('#planner-form').waitFor({state:'detached'});
      await checkbox.waitFor({state:'visible'});
      assert.equal(await checkbox.isChecked(), false, 'saving the activity immediately shows an unchecked box');
      await diagramPage.reload();
      await checkbox.waitFor({state:'visible'});
      assert.equal(await checkbox.isChecked(), false);
      const entryId = await diagramPage.evaluate(({key,kind,diagramId}) => (kind === 'task' ? S.data.calendar.tasks : S.data.habits).find(e => e.source_diagram_id === diagramId && e.source_node_key === key).id, {key,kind,diagramId:diagram.id});
      entries.push({id:entryId,kind});
      await dayPage.goto(base);
      await dayPage.locator('[data-view=calendar]').first().click();
      const complete = dayPage.locator(`.planner-note-lines [data-action="${kind === 'task' ? 'planner-complete' : 'toggle-habit'}"][data-id="${entryId}"]`);
      await root.locator('.diagram-node').click();
      for (const checked of [true,false]) {
        await complete.click();
        await dayPage.waitForFunction(({id,kind,checked}) => plannerEntries(S.date).find(e => e.id === id && e.kind === kind)?.completed === checked && !S.busy, {id:entryId,kind,checked});
        try {
          await diagramPage.waitForFunction(({key,checked}) => document.querySelector(`.diagram-root[data-node-key="${key}"] .diagram-task-checkbox`)?.checked === checked, {key,checked}, {timeout:5000});
        } catch (error) {
          console.error('Diagram sync state', await diagramPage.evaluate(({key,checked}) => {
            const home = pageControllers.home;
            return {key,checked,hidden:document.hidden,isEditing:home.isEditing(true),selected:home.selectedKey,
              local:home.nodes.find(n => n.id === key)?.checkbox,version:home.active.version,
              stored:S.data.diagrams.find(d => d.id === home.active.id)?.nodes.find(n => n.id === key)?.checkbox,
              dirty:home.hasChanges(),editing:home.editing,titleEditing:home.titleEditing,menuOpen:home.menuOpen,
              error:home.error,viewport:home.viewport.isInteracting(),busy:S.busy,modal:document.querySelector('#modal').open};
          }, {key,checked}));
          throw error;
        }
        assert.equal(await checkbox.isChecked(), checked, 'another tab’s daily progress reaches the selected diagram node');
      }
      for (const checked of [true,false]) {
        await checkbox.click();
        await diagramPage.waitForFunction(({id,kind,checked}) => {
          const home = pageControllers.home;
          return !home.saving && !home.hasChanges() && plannerEntries(today()).find(e => e.id === id && e.kind === kind)?.completed === checked;
        }, {id:entryId,kind,checked});
        await dayPage.waitForFunction(({id,kind,checked}) => plannerEntries(S.date).find(e => e.id === id && e.kind === kind)?.completed === checked && !S.busy, {id:entryId,kind,checked}, {timeout:5000});
        assert.equal(await complete.getAttribute('aria-pressed'), String(checked), 'a diagram click updates the open daily planner without a reload');
      }
      await complete.click();
      await dayPage.waitForFunction(({id,kind}) => plannerEntries(S.date).find(e => e.id === id && e.kind === kind)?.completed && !S.busy, {id:entryId,kind});
      await diagramPage.reload();
      await checkbox.waitFor({state:'visible'});
      assert.equal(await checkbox.isChecked(), true, 'completed state survives reloading the diagram');
    }
    await diagramPage.locator('#mindmap-stage').screenshot({path:'tests/.runtime/diagram-planner-checked.png'});
    assert.deepEqual(errors, []);
    for (const {id,kind} of entries) await api(kind === 'task' ? 'deleteCalendarTask' : 'deleteHabit', {id});
    const latest = (await (await context.request.get(`${base}/api.php?action=diagrams`)).json()).result.find(d => d.id === diagram.id);
    await api('deleteDiagram', {id:diagram.id,version:latest.version});
    console.log('Passed: task/habit creation, visible unchecked boxes, check/uncheck in both directions, immediate cross-tab refresh and reload.');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});

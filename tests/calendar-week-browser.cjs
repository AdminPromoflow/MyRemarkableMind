// Run against the isolated database served by tests/serve.py.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1366,height:900},hasTouch:true});
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror',error => {errors.push(error.message); console.error(error.message);});
  const read = async action => (await (await page.request.get(base+'/api.php?action='+action)).json()).result;
  let csrf = (await read('bootstrap')).csrf;
  const post = async (action,data,status=200) => {
    const response = await page.request.post(base+'/api.php?action='+action,{data,headers:{'X-CSRF-Token':csrf}});
    assert.equal(response.status(),status,await response.text());
    return (await response.json()).result;
  };
  const created = [];
  const add = async data => {
    const entry = await post('saveCalendarEntry',{kind:'task',recurrence:'once',...data});
    created.push(entry);
    return entry.id;
  };
  const screenshot = name => page.screenshot({path:'tests/.runtime/calendar-week-'+name+'.png',animations:'disabled'});
  const settled = () => page.waitForFunction(()=>!S.busy && !pageControllers.calendar.isEditing());
  const drag = async (source,dest) => {
    const a = await source.boundingBox(), b = await dest.boundingBox();
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
    assert.ok(await dest.evaluate(node => node.classList.contains('is-target')));
    await page.mouse.up();
  };
  try {
    csrf = (await post('login',{email:'viewer@example.test',password:'Test-only-password-2026'})).csrf;
    await post('language',{language:'es'});
    await page.goto(base+'/?view=calendar');
    await page.locator('#planner-section-calendar').waitFor();
    const dates = await page.evaluate(()=>Array.from({length:14},(_,i)=>shift(monday(today()),i)));
    const data = await read('data');
    const cat = async (name,color) => data.categories.find(item=>item.name===name) || await post('saveCategory',{name,color});
    const work = await cat('Proyectos','#9B84CA'), family = await cat('Personal','#58AC96');
    const goal = data.goals.items.find(item => item.name === 'Tiempo en familia') || await post('saveGoal',{name:'Tiempo en familia'});
    const person = data.life.profiles.find(p => p.name === 'Valentina' && p.category_key === 'relationship') ||
      await post('createMindSpaceItem',{kind:'life',name:'Valentina',client_key:randomUUID(),category_key:'relationship'});
    const pending = await add({name:'Llamar a Valentina',recurrence:'pending',category_choices:['category:'+work.id,'category:'+family.id],goal_ids:[goal.id],relationship_ids:[person.item_id || person.id]});
    const proposal = await add({name:'Preparar propuesta',recurrence:'pending',category_id:work.id});
    const flowers = await add({name:'Comprar flores',recurrence:'pending',category_id:family.id});
    const meeting = await add({name:'Reunión <equipo>',start_date:dates[2],scheduled_time:'08:15',end_time:'09:00',category_id:work.id});
    const habit = await add({kind:'habit',name:'Yoga',recurrence:'weekly',schedule_days:[1,3,5],start_date:dates[0],scheduled_time:'06:00',category_id:family.id});
    const untimed = await add({name:'Leer',start_date:dates[3],category_id:family.id});
    const late = await add({name:'Cierre',start_date:dates[6],scheduled_time:'23:30'});
    await add({name:'Madrugada',start_date:dates[0],scheduled_time:'04:56'});
    await add({name:'Café',start_date:dates[1],scheduled_time:'07:00',category_id:family.id});
    await add({name:'Entrega',start_date:dates[4],scheduled_time:'09:30',category_id:work.id});
    await page.reload();
    await page.locator('#planner-section-pendings').click();
    await page.locator('#planner-section-pendings').press('ArrowRight');
    const table = page.locator('.week-scroll');
    await table.waitFor();
    const slot = (day,time) => table.locator(`[data-date="${dates[day]}"][data-time="${time}"]`);
    const item = (id,kind='task') => `[data-week-pick="${kind}:${id}"]`;
    const pick = id => page.locator('#week-list '+item(id));
    const tab = key => page.locator('[data-week-tab="'+key+'"]');
    const task = async id => (await read('data')).calendar.tasks.find(t => t.id === id);
    assert.equal(await table.locator('[data-week-slot]').count(),266);
    assert.deepEqual(await table.locator('thead time').evaluateAll(nodes=>nodes.map(n=>n.dateTime)),dates.slice(0,7));
    assert.equal(await slot(6,'23:30').locator(item(late)).count(),1);
    assert.equal(await table.locator('equipo').count(),0);
    assert.ok((await table.textContent()).includes('Madrugada'));
    assert.equal(await table.locator(item(habit,'habit')).count(),3);
    await screenshot('desktop');
    for (const [group,count] of [['goals',1],['categories',2],['relationships',1],['all',1]]) {
      await tab(group).click();
      assert.equal(await pick(pending).count(),count);
      if (group==='relationships') assert.match(await pick(pending).locator('xpath=ancestor::div[@class="week-group"]').textContent(),/Valentina/);
    }
    const first = slot(1,'07:00');
    await drag(pick(pending),first);
    await first.locator(item(pending)).waitFor();
    await settled();
    assert.equal(await first.locator('.week-item').count(),2);
    const saved = await task(pending);
    assert.deepEqual([saved.recurrence,saved.start_date,saved.scheduled_time],['once',dates[1],'07:00:00']);
    assert.equal(saved.category_ids.length,2);
    assert.equal(saved.relationship_ids.length,1);
    assert.ok((await read('data')).goals.links.some(l=>l.id===pending && l.kind==='task' && l.goal_id===goal.id));
    await drag(first.locator(item(pending)),slot(1,'08:30'));
    await slot(1,'08:30').locator(item(pending)).waitFor();
    await settled();
    await page.reload();
    await slot(1,'08:30').locator(item(pending)).waitFor();
    await drag(slot(2,'08:00').locator(item(meeting)),slot(3,'07:30'));
    await settled();
    assert.equal((await task(meeting)).end_time,'08:15:00');
    await drag(slot(0,'06:00').locator(item(habit,'habit')),slot(0,'06:30'));
    await page.locator('#modal .form-footer [data-action=close-modal]').click();
    assert.equal((await read('data')).habits.find(h=>h.id===habit).scheduled_time,'06:00:00');
    await drag(slot(0,'06:00').locator(item(habit,'habit')),slot(0,'06:30'));
    await page.locator('#modal [data-action=confirm-action]').click();
    await settled();
    assert.equal(await slot(4,'06:30').locator(item(habit,'habit')).count(),1);
    await pick(untimed).click();
    await page.locator('[data-week-nav=next]').click();
    await slot(11,'08:00').click();
    await settled();
    await page.reload();
    await slot(11,'08:00').locator(item(untimed)).waitFor();
    assert.equal((await task(untimed)).start_date,dates[11]);
    await page.locator('[data-week-nav=previous]').click();
    await slot(2,'07:30').click();
    assert.equal(await page.locator('#planner-form [name=start_date]').inputValue(),dates[2]);
    assert.equal(await page.locator('#planner-form [name=scheduled_time]').inputValue(),'07:30');
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await screenshot('mobile');
    await page.locator('.week-search input').fill('flores');
    assert.equal(await page.locator('#week-list .week-item').count(),1);
    const touch = await page.context().newCDPSession(page);
    const send = (type,point) => touch.send('Input.dispatchTouchEvent',{type,touchPoints:point ? [{x:point.x+point.width/2,y:point.y+point.height/2}] : []});
    await send('touchStart',await pick(flowers).locator('.week-grip').boundingBox());
    await send('touchMove',await slot(0,'05:30').boundingBox());
    await send('touchEnd');
    await slot(0,'05:30').locator(item(flowers)).waitFor();
    await settled();
    assert.equal((await task(flowers)).scheduled_time,'05:30:00');
    await page.locator('.week-search input').fill('');
    await pick(proposal).press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await settled();
    await slot(1,'06:00').locator(item(proposal)).waitFor();
    await pick(proposal).tap();
    await slot(6,'23:30').tap();
    await settled();
    await slot(6,'23:30').locator(item(proposal)).waitFor();
    const moved = await task(proposal);
    assert.deepEqual([moved.start_date,moved.scheduled_time],[dates[6],'23:30:00']);
    await screenshot('late');
    for (const width of [320,390,768,1280]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    }
    await page.locator('[data-lang=en]').click();
    assert.equal(await page.locator('#planner-section-week').textContent(),'Week');
    assert.equal(await tab('all').textContent(),'All');
    await page.locator('#planner-section-calendar').click();
    await page.locator('.planner-note').waitFor();
    assert.ok(await page.evaluate(([date,id])=>plannerEntries(date).some(entry=>entry.id===id && plannerTime(entry)==='23:30'),[dates[6],proposal]));
    assert.deepEqual(errors,[]);
    console.log('Weekly planner passed');
  } catch(error) {
    await screenshot('error');
    throw error;
  } finally {
    try { for (const entry of created) await post(entry.kind==='task'?'deleteCalendarTask':'deleteHabit',{id:entry.id}); }
    finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

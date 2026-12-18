// Run against the isolated database from tests/serve.py.
const assert = require('node:assert/strict');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const created = [];
  let post;
  try {
    const page = await browser.newPage({viewport:{width:1280,height:1080},hasTouch:true});
    page.setDefaultTimeout(8000);
    const errors = [], saves = [];
    page.on('pageerror',error => errors.push(error.message));
    page.on('request',request => { if (request.url().includes('action=saveCalendarOrder')) saves.push(request.postDataJSON()); });
    const get = async action => (await (await page.request.get(base+'/api.php?action='+action)).json()).result;
    let csrf = (await get('bootstrap')).csrf;
    post = async (action,data) => {
      const response = await page.request.post(base+'/api.php?action='+action,{data,headers:{'X-CSRF-Token':csrf}});
      assert.equal(response.status(),200,await response.text());
      return (await response.json()).result;
    };
    csrf = (await post('login',{email:'viewer@example.test',password:'Test-only-password-2026'})).csrf;
    await post('language',{language:'es'});
    const date = (await get('data')).today;
    const add = async (name,category,time='') => {
      const task = await post('saveCalendarEntry',{name,kind:'task',recurrence:'once',start_date:date,scheduled_time:time,
        category_choice:'new',new_category_name:category,new_category_color:'#6AA56B'});
      created.push(task.id);
    };
    const names = ['Casa','Estudio','Trabajo'];
    for (const [index,category] of names.entries()) {
      await add(['Hacer la compra','Leer','Enviar informe'][index],category);
      await add(['Regar plantas','Repasar','Planear reunión'][index],category);
    }
    await add('Desayunar','Casa','08:00');
    await add('Reunión <equipo>','Trabajo','11:30');

    const bar = page.locator('.planner-category-filters');
    const category = name => bar.locator('[title="'+name+'"]');
    const rows = page.locator('[data-note-entry]');
    const row = name => rows.filter({has:page.getByText(name,{exact:true})});
    const tasks = () => rows.locator('.planner-note-name').allTextContents();
    const categories = () => bar.locator('.planner-category-name').allTextContents();
    const numbers = () => rows.locator('.planner-note-number').evaluateAll(nodes=>nodes.map(el=>Number(el.textContent)));
    const settled = () => page.waitForFunction(()=>!S.busy && !pageControllers.calendar.savingOrder);
    const reload = async () => { await page.reload(); await bar.waitFor(); await page.evaluate(()=>document.fonts.ready); };
    const drag = async (source,target,across) => {
      const a = await source.boundingBox(), b = await target.boundingBox();
      await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
      await page.mouse.down();
      await page.mouse.move(b.x+b.width*(across ? .2 : .5),b.y+b.height*(across ? .5 : .2),{steps:10});
      assert.equal(await page.locator('[data-planner-drop]').count(),1);
      await page.mouse.up();
      await settled();
    };

    await page.goto(base+'/?view=calendar');
    await bar.waitFor();
    for (const name of names) await category(name).click();
    assert.deepEqual(await numbers(),[]);
    for (const name of ['Trabajo','Casa','Estudio']) await category(name).click();
    const initial = ['Enviar informe','Planear reunión','Hacer la compra','Regar plantas','Leer','Repasar','Desayunar','Reunión <equipo>'];
    assert.deepEqual(await tasks(),initial);
    assert.deepEqual(await numbers(),[1,2,3,4,5,6,7,8]);
    await reload();
    assert.deepEqual(await tasks(),initial);
    await drag(row('Planear reunión').locator('.planner-note-name'),row('Enviar informe'),false);
    assert.deepEqual((await tasks()).slice(0,2),['Planear reunión','Enviar informe']);
    assert.equal(saves.length,1);
    await drag(category('Estudio'),category('Casa'),true);
    assert.deepEqual((await categories()).slice(0,2),['Estudio','Casa']);
    assert.deepEqual((await tasks()).slice(0,2),['Leer','Repasar']);
    await category('Casa').press('Alt+ArrowLeft');
    assert.deepEqual((await categories()).slice(0,2),['Casa','Estudio']);
    assert.deepEqual((await tasks()).slice(0,2),['Hacer la compra','Regar plantas']);
    assert.equal(await category('Casa').getAttribute('aria-pressed'),'true');
    await reload();
    assert.deepEqual((await tasks()).slice(-4),['Planear reunión','Enviar informe','Desayunar','Reunión <equipo>']);
    await page.locator('.planner-note').screenshot({path:'tests/.runtime/calendar-order-desktop.png'});

    const modal = page.locator('#modal[open]');
    await drag(row('Reunión <equipo>').locator('[data-planner-drag]'),row('Desayunar'),false);
    await modal.waitFor();
    assert.match(await modal.innerText(),/Reunión <equipo>.*11:30.*después.*Desayunar.*08:00/);
    assert.equal(await modal.locator('equipo').count(),0);
    await modal.screenshot({path:'tests/.runtime/calendar-order-confirm.png'});
    await modal.locator('.form-footer [data-action=close-modal]').click();
    assert.equal(saves.length,1);
    assert.deepEqual((await tasks()).slice(-2),['Desayunar','Reunión <equipo>']);
    await row('Desayunar').locator('.planner-note-name').press('Alt+ArrowDown');
    await modal.locator('[data-action=confirm-action]').click();
    await settled();
    assert.equal(saves.length,2);
    await reload();
    assert.deepEqual((await tasks()).slice(-2),['Reunión <equipo>','Desayunar']);
    assert.deepEqual((await rows.locator('.planner-note-time').allTextContents()).slice(-2),['11:30','08:00']);
    await page.setViewportSize({width:390,height:844});
    await page.locator('.planner-note').screenshot({path:'tests/.runtime/calendar-order-mobile.png',animations:'disabled'});
    const touch = await page.context().newCDPSession(page);
    const grip = await category('Casa').locator('.planner-category-grip').boundingBox();
    const destination = await category('Estudio').boundingBox();
    const send = (type,x) => touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:grip.y+grip.height/2}]});
    await send('touchStart',grip.x+grip.width/2);
    await send('touchMove',destination.x+destination.width*.8);
    await send('touchEnd');
    await page.waitForFunction(()=>document.querySelector('.planner-category-name').textContent==='Estudio');
    assert.equal(await category('Casa').getAttribute('aria-pressed'),'true');
    assert.deepEqual((await tasks()).slice(0,2),['Leer','Repasar']);
    await page.setViewportSize({width:320,height:760});
    await page.locator('.planner-note').screenshot({path:'tests/.runtime/calendar-order-small.png',animations:'disabled'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.setViewportSize({width:1280,height:1080});
    for (let i=0;i<12;i++) await add('Ejercicio '+String(i+1).padStart(2,'0'),'Estudio');
    await reload();
    assert.deepEqual(await numbers(),Array.from({length:15},(_,i)=>i+1));
    const last = (await tasks()).at(-1);
    await rows.last().locator('[data-planner-drag]').press('Alt+ArrowDown');
    await settled();
    assert.equal((await tasks())[0],last);
    assert.deepEqual(await numbers(),[16,17,18,19,20]);
    await page.locator('[data-action=planner-note-prev]').click();
    assert.equal(await rows.count(),15);
    await page.locator('[data-action=planner-note-next]').click();
    assert.deepEqual(await numbers(),[16,17,18,19,20]);
    await category('Estudio').click();
    assert.deepEqual(await numbers(),[1,2,3,4,5,6]);
    const meeting = (await get('data')).calendar.tasks.find(task=>task.id===created[7]);
    await post('saveCalendarEntry',{...meeting,kind:'task',scheduled_time:'12:30'});
    await reload();
    assert.deepEqual((await tasks()).slice(-2),['Desayunar','Reunión <equipo>']);
    assert.deepEqual((await rows.locator('.planner-note-time').allTextContents()).slice(-2),['08:00','12:30']);
    assert.deepEqual(errors,[]);
    console.log('Calendar passed: activation order, mouse, keyboard and touch, conflict cancel/confirm, reload and continuous pagination.');
  } finally {
    try { for (const id of created) await post('deleteCalendarTask',{id}); }
    finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

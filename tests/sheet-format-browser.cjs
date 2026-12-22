// Run against tests/serve.py with the isolated test database.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:980}});
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const get = async action => (await (await page.request.get(base+'/api.php?action='+action)).json()).result;
  let csrf, sheet;
  const api = async (action,data,expected=200) => {
    const response = await page.request.post(base+'/api.php?action='+action,{data,headers:{'X-CSRF-Token':csrf}});
    assert.equal(response.status(),expected,await response.text());
    return (await response.json()).result;
  };
  const loaded = async () => page.locator('[data-ms-cell=A1]').waitFor();
  const settled = async () => page.waitForFunction(() => {
    const space = pageControllers.home.mindspace;
    return !space.savePromise && !space.dirty() && !space.error;
  });
  const cell = key => page.locator('[data-ms-cell="'+key+'"]');
  const width = key => page.locator('[data-ms-grid-cell="'+key+'"]').evaluate(td => td.getBoundingClientRect().width);
  const header = letter => page.locator('[data-ms-resize-column="'+letter+'"]');
  const border = key => page.locator('[data-ms-grid-cell="'+key+'"]').evaluate(td => {
    const style = getComputedStyle(td);
    return ['Top','Right','Bottom','Left'].map(side => parseInt(style['border'+side+'Width']));
  });
  const screenshot = name => page.locator('.ms-sheet').screenshot({path:'tests/.runtime/sheet-format-'+name+'.png'});
  try {
    csrf = (await get('bootstrap')).csrf;
    csrf = (await api('login',{email:'mindspace@example.test',password:'Test-only-password-2026'})).csrf;
    sheet = await api('createMindSpaceItem',{kind:'spreadsheet',template:'blank',language:'es',name:'Formato de celdas',client_key:randomUUID()});
    Object.assign(sheet.content.cells,{B2:'Proyecto',C2:'Cantidad',D2:'Total',B3:'Estudio',C3:'2',D3:'=C3*350',B4:'Diseño',C4:'4',D4:'=C4*200'});
    sheet = await api('saveMindSpaceItem',{id:sheet.id,version:sheet.version,content:sheet.content});
    await page.goto(base+'/?item='+sheet.id);
    await loaded();
    const a = await width('A2'), b = await width('B2');
    const box = await header('A').boundingBox(), x = box.x + box.width/2, y = box.y + box.height/2;
    await page.mouse.move(x,y);
    assert.equal(await page.evaluate(([x,y]) => getComputedStyle(document.elementFromPoint(x,y)).cursor,[x,y]),'col-resize');
    await page.mouse.down();
    await page.mouse.move(x+84,y+40,{steps:6});
    assert.equal(await width('A2'),a+84);
    assert.equal(await width('B2'),b);
    await page.mouse.up();
    await page.mouse.move(x+84,y);
    await page.mouse.down();
    await page.mouse.move(x+52,y+30,{steps:3});
    assert.equal(await width('A2'),a+52);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await width('A2'),a+84);
    await header('B').press('ArrowRight');
    assert.equal(await width('B2'),b+8);

    const start = await cell('B2').boundingBox(), end = await cell('D4').boundingBox();
    await page.mouse.move(start.x+8,start.y+12);
    await page.mouse.down();
    await page.mouse.move(end.x+8,end.y+12,{steps:8});
    await page.mouse.up();
    assert.equal(await page.locator('td.is-selected').count(),9);
    await page.locator('[data-ms-border=outside]').click();
    assert.deepEqual(await border('B2'),[3,1,1,3]);
    assert.deepEqual(await border('C3'),[0,1,1,0]);
    assert.deepEqual(await border('D4'),[0,3,3,0]);
    await page.locator('[data-ms-color=background]').fill('#cbe8dd');
    await page.locator('[data-ms-color=color]').fill('#274f41');
    assert.equal(await page.locator('td.is-selected').count(),9);
    assert.equal(await cell('C3').evaluate(el => getComputedStyle(el).color),'rgb(39, 79, 65)');
    await settled();
    await page.reload(); await loaded();
    await page.evaluate(() => { S.language = 'es'; render(); });
    await loaded();
    assert.equal(await width('A2'),a+84);
    assert.equal(await width('B2'),b+8);
    assert.deepEqual(await border('B2'),[3,1,1,3]);
    assert.equal(await cell('C3').evaluate(el => getComputedStyle(el).backgroundColor),'rgb(203, 232, 221)');
    assert.equal(await cell('D3').inputValue(),'700');
    await screenshot('outside');
    await cell('D4').click();
    await cell('B2').click({modifiers:['Shift']});
    await page.locator('[data-ms-border=all]').click();
    for (const key of ['B2','C3','D4']) assert.deepEqual(await border(key),[1,1,1,1]);
    await screenshot('selected');
    await cell('E5').click();
    await settled();
    await screenshot('grid');
    await page.setViewportSize({width:390,height:844});
    await page.locator('.sidebar').evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    await page.locator('.ms-sheet').evaluate(el => el.scrollIntoView({block:'center'}));
    await screenshot('mobile');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const stored = (await get('mindspace')).items.find(item => item.id === sheet.id);
    assert.deepEqual(stored.content.column_widths,{A:a+84,B:b+8});
    assert.deepEqual(stored.content.cell_styles.D3,{borders:'all',background:'#cbe8dd',color:'#274f41'});
    assert.equal(stored.content.cells.D3,'=C3*350');
    await page.setViewportSize({width:1440,height:980});
    for (const column_widths of [{A:55},{B:801},{A:'128'},{A:100.5},{AA:123},{a:120}]) {
      await api('saveMindSpaceItem',{id:sheet.id,version:stored.version,content:{...stored.content,column_widths}},422);
    }
    for (const style of [{border_sides:['top']},{borders:'outside',border_sides:['bottom','bottom']},{borders:'outside',border_sides:['invalid']}]) {
      await api('saveMindSpaceItem',{id:sheet.id,version:stored.version,content:{...stored.content,cell_styles:{A1:style}}},422);
    }
    const legacy = {...stored.content};
    delete legacy.column_widths;
    const saved = await api('saveMindSpaceItem',{id:sheet.id,version:stored.version,content:legacy});
    assert.deepEqual(saved.content.column_widths,stored.content.column_widths);
    await page.reload(); await loaded();
    await cell('B2').click();
    await cell('D4').click({modifiers:['Shift']});
    await page.locator('[data-action=ms-sheet-settings]').click();
    await page.locator('#ms-cell-style-form [name=borders]').selectOption('outside');
    await page.locator('#ms-cell-style-form [type=submit]').click();
    await page.locator('#ms-cell-style-form').waitFor({state:'detached'});
    await settled();
    assert.equal(await page.locator('td.is-selected').count(),9);
    assert.deepEqual(await border('B2'),[3,1,1,3]);
    assert.deepEqual(await border('C3'),[0,1,1,0]);
    assert.equal(await cell('D4').evaluate(el => getComputedStyle(el).color),'rgb(39, 79, 65)');
    assert.deepEqual(errors,[]);
    console.log('Passed column resizing, cancellation, keyboard, range formatting, colors, reload, API validation and mobile layout.');
  } finally {
    try {
      if (sheet) {
        const current = (await get('mindspace')).items.find(item => item.id === sheet.id);
        if (current) await api('deleteMindSpaceItem',{id:current.id,version:current.version});
      }
    } finally { await browser.close(); }
  }
})().catch(error => {console.error(error);process.exit(1);});

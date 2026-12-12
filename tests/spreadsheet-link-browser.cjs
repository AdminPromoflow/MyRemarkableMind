// Run against tests/serve.py with the isolated test database.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require(process.argv[2] || 'playwright');
const base=process.env.FINANCE_TEST_URL || 'http://127.0.0.1:8783';

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:950}});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));
  let sheet,diagram,csrf;
  const get=async action=>(await (await context.request.get(`${base}/api.php?action=${action}`)).json()).result;
  const api=async(action,data)=>{
    const response=await context.request.post(`${base}/api.php?action=${action}`,{data,headers:{'X-CSRF-Token':csrf}});
    assert.equal(response.status(),200,await response.text());
    return (await response.json()).result;
  };
  try {
    csrf=(await get('bootstrap')).csrf;
    csrf=(await api('login',{email:process.env.FINANCE_TEST_EMAIL || 'mindspace@example.test',password:'Test-only-password-2026'})).csrf;
    sheet=await api('createMindSpaceItem',{kind:'spreadsheet',template:'ledger',language:'es',name:'Spreadsheet link regression',client_key:randomUUID()});
    const linkedCell={type:'cell',id:'B3'},child=randomUUID();
    diagram=await api('saveDiagram',{client_key:randomUUID(),name:'Spreadsheet link regression',nodes:[
      {id:'root',parent_id:null,text:'11. Mis finanzas',link:{item_id:sheet.id,target:null}},
      {id:child,parent_id:'root',text:'Movimiento',link:{item_id:sheet.id,target:linkedCell}},
    ]});
    let dashboardRequests=0,catalogRequests=0;
    await page.route('**/controller/dashboard/index.php?action=data',route=>{
      dashboardRequests++;
      return route.fulfill({status:404,contentType:'text/html',body:'<h1>Not found</h1>'});
    });
    page.on('request',request=>{if(request.url().includes('/controller/mindspaces/index.php?action=mindspace'))catalogRequests++;});
    await page.goto(`${base}/?diagram=${diagram.id}`);
    await page.locator('#diagram-root [data-action=open-diagram-link]').click();
    await page.waitForURL(url=>url.searchParams.get('item')===String(sheet.id));
    await page.locator('.ms-finance-tabs').waitFor();
    assert.equal(await page.locator('.ms-finance-tabs [role=tab]').count(),4);
    assert.equal(new URL(page.url()).searchParams.has('cell'),false);
    await page.locator('.ms-linked-from [data-action=ms-link-return]').click();
    await page.waitForURL(url=>url.searchParams.get('diagram')===String(diagram.id));
    await page.locator(`#diagram-root-${child}`).waitFor();
    await page.evaluate(id=>pageControllers.home.links.focus(id),child);
    await page.locator(`#diagram-root-${child} [data-action=open-diagram-link]`).click();
    await page.waitForURL(url=>url.searchParams.get('item')===String(sheet.id) && url.searchParams.get('cell')==='B3');
    const cell=page.locator('[data-ms-cell=B3]');
    await cell.waitFor();
    assert.equal(await cell.evaluate(element=>element===document.activeElement && element.classList.contains('ms-link-target')),true);
    await page.reload();await cell.waitFor();
    assert.equal(await cell.evaluate(element=>element===document.activeElement),true);
    await page.locator('[data-ms-sheet-row="3"] [data-action=ms-link-return]').click();
    await page.waitForURL(url=>url.searchParams.get('diagram')===String(diagram.id) && url.searchParams.get('topic')===child);
    assert.equal(dashboardRequests,0,'Spreadsheet navigation never depends on the failing dashboard refresh');
    assert.equal(catalogRequests,2,'Both destinations are checked against a fresh authorized catalog');
    assert.deepEqual(errors,[]);
    console.log('Passed: diagram → workbook, four financial tabs, return, exact cell, reload and return to source with dashboard/data returning HTML 404.');
  } finally {
    try {
      if(diagram){const current=(await get('diagrams')).find(item=>item.id===diagram.id);if(current)await api('deleteDiagram',{id:current.id,version:current.version});}
      if(sheet){const current=(await get('mindspace')).items.find(item=>item.id===sheet.id);if(current)await api('deleteMindSpaceItem',{id:current.id,version:current.version});}
    } finally {await browser.close();}
  }
})().catch(error=>{console.error(error);process.exit(1);});

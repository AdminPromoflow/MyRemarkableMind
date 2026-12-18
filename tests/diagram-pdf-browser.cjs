// Run against tests/serve.py (isolated test database), passing a Playwright module path if needed.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  const page = await browser.newPage({viewport:{width:1280,height:950}});
  page.setDefaultTimeout(10000);
  const errors = [], writes = [], renames = [];
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.url().includes('action=saveDiagram')) writes.push(request.postDataJSON().version);
    if (request.url().includes('action=saveMindSpaceItem')) renames.push(request.postDataJSON().diagram_version);
  });
  let csrf, id;
  const api = async (action, data) => {
    const url = `${base}/api.php?action=${action}`;
    const response = data ? await page.request.post(url, {data, headers:{'X-CSRF-Token':csrf}}) : await page.request.get(url);
    assert.equal(response.status(), 200, (await response.text()).slice(0, 200));
    return (await response.json()).result;
  };
  const saved = async () => (await api('diagrams')).find(d => d.id === id);
  const download = async (button, name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    assert.equal(file.suggestedFilename(), name + '.pdf');
    assert.equal(await file.failure(), null);
    assert.equal(await button.isEnabled(), true);
    return file;
  };
  try {
    csrf = (await api('bootstrap')).csrf;
    csrf = (await api('login', {email:'viewer@example.test', password:'Test-only-password-2026'})).csrf;
    const child = randomUUID(), local = '9. Revisar los términos de búsqueda';
    const diagram = await api('saveDiagram', {client_key:randomUUID(), name:'Plan', nodes:[
      {id:'root', parent_id:null, text:'Campaña'},
      {id:child, parent_id:'root', text:'Revisar palabras'},
    ]});
    id = diagram.id;
    await page.goto(`${base}/?diagram=${id}`);
    const button = page.locator('.mindspace-item-footer [data-action="ms-download-pdf"]');
    await page.locator(`#diagram-node-${child}`).dblclick();
    // A second writer saves while this editor is active, before the local blur.
    const other = await api('saveDiagram', {id, version:diagram.version, name:'Plan actualizado'});
    await page.locator(`#diagram-name-${child}`).fill(local);
    const conflict = page.waitForResponse(r => r.url().includes('action=saveDiagram'));
    await page.keyboard.press('Enter');
    assert.equal((await conflict).status(), 409);
    await page.locator('.diagram-status.is-error').waitFor();
    assert.deepEqual(writes, [diagram.version]);
    const file = await download(button, 'Plan');
    const path = 'tests/.runtime/diagram-conflict.pdf';
    await file.saveAs(path);
    assert.equal(readFileSync(path).subarray(0, 5).toString(), '%PDF-');
    assert.equal(await page.locator('#toast').textContent(), await page.evaluate(() => t('ms_pdf_diagram_conflict')));
    await page.setViewportSize({width:390, height:844});
    const inline = page.locator('.diagram-status.is-error [data-action="ms-download-pdf"]');
    await inline.evaluate(target => pageControllers.home.viewport.focusElement(target));
    await download(inline, 'Plan');
    assert.deepEqual(writes, [diagram.version], 'neither export should retry the stale write');
    assert.equal(await page.locator(`#diagram-name-${child}`).inputValue(), local);
    assert.equal(await page.evaluate(() => pageControllers.home.hasChanges()), true);
    const latest = await saved();
    assert.equal(latest.version, other.version);
    assert.equal(latest.name, other.name);
    assert.equal(latest.nodes[1].text, 'Revisar palabras');
    console.log('Passed: desktop and mobile downloads preserve the local edit and the server version.');

    await page.setViewportSize({width:1280, height:950});
    await page.reload();
    await page.locator('#mindspace-item-name').dblclick();
    const title = page.locator('#mindspace-item-name input');
    await title.fill('Borrador');
    const newer = await api('saveDiagram', {id, version:latest.version, name:'Edición remota'});
    const rename = page.waitForResponse(r => r.url().includes('action=saveMindSpaceItem'));
    await download(button, 'Borrador');
    assert.equal((await rename).status(), 409);
    await download(button, 'Borrador');
    assert.deepEqual(renames, [latest.version], 'another download should not retry the stale rename');
    assert.equal(await title.inputValue(), 'Borrador');
    assert.equal((await saved()).version, newer.version);
    console.log('Passed: conflicts while leaving the title still export the local title.');

    await page.reload();
    const root = page.locator('#diagram-node');
    await root.evaluate(target => pageControllers.home.viewport.focusElement(target));
    await root.dblclick();
    await page.locator('#diagram-name').fill('Cambio guardado');
    await download(button, newer.name);
    const final = await saved();
    assert.equal(final.nodes[0].text, 'Cambio guardado');
    assert.equal(final.version, newer.version + 1);
    assert.equal(await page.evaluate(() => pageControllers.home.hasChanges()), false);
    assert.deepEqual(errors, []);
    console.log('Passed: ordinary downloads still save pending changes once.');
  } finally {
    try {
      if (id) await api('deleteDiagram', {id, version:(await saved()).version});
    } finally { await browser.close(); }
  }
})().catch(error => {console.error(error); process.exitCode = 1;});

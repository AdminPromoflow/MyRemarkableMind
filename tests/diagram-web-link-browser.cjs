// Run against an isolated test database, served on the supplied base URL.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.argv[2] || 'playwright');
const base = process.argv[3] || 'http://127.0.0.1:8786';

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  let page, api, id;
  try {
    const context = await browser.newContext({viewport:{width:1280, height:950}});
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('dialog', dialog => dialog.accept());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let csrf = (await (await page.request.get(`${base}/api.php?action=bootstrap`)).json()).result.csrf;
    api = async (action, data) => {
      const response = await page.request.post(`${base}/api.php?action=${action}`, {data, headers:{'X-CSRF-Token':csrf}});
      assert.equal(response.status(), 200, await response.text());
      return (await response.json()).result;
    };
    csrf = (await api('login', {email:'aleinarossui@gmail.com', password:'Test-only-password-2026'})).csrf;
    await api('language', {language:'es'});
    const child = randomUUID();
    const diagram = await api('saveDiagram', {client_key:randomUUID(), name:'Enlaces web', nodes:[
      {id:'root', parent_id:null, text:'Mis recursos'},
      {id:child, parent_id:'root', text:'Referencia', checkbox:false, labels:[{text:'Lectura', position:'inside'}]},
    ]});
    id = diagram.id;
    await page.goto(`${base}/?diagram=${id}`);
    const node = page.locator('#diagram-node');
    const form = page.locator('#diagram-web-link-form');
    const link = page.locator('#diagram-web-link');
    const saved = () => page.waitForFunction(() => !pageControllers.home.saving && !pageControllers.home.hasChanges());
    const open = async (key = 'root') => {
      const suffix = key === 'root' ? '' : `-${key}`;
      await page.locator(`#diagram-node${suffix}`).click({position:{x:6,y:6}});
      await page.locator(`#diagram-more${suffix}`).click();
      const button = page.locator(`#diagram-menu${suffix} .diagram-menu-row`).nth(1).locator('button').last();
      assert.equal(await button.getAttribute('data-action'), 'web-link-diagram-node');
      assert.equal(await button.getAttribute('title'), 'Enlace a página web');
      await button.click();
      await form.waitFor();
    };
    await open();
    assert.equal(await form.locator('[name=name]').inputValue(), 'Mis recursos');
    assert.equal(await form.locator('[name=url]').inputValue(), '');
    await form.locator('[name=name]').fill('Cancelado');
    await form.locator('[data-action=close-modal]').click();
    assert.equal(await page.locator('#diagram-name').inputValue(), 'Mis recursos');
    await open();
    await form.locator('[name=url]').fill('javascript:alert(1)');
    await form.locator('[type=submit]').click();
    assert.match(await form.locator('.form-error').textContent(), /dirección web válida/);
    await form.locator('[name=name]').fill('Guía del proyecto');
    await form.locator('[name=url]').fill('example.com/guide?lang=es#ideas');
    await page.screenshot({path:'tests/.runtime/diagram-web-link-dialog.png'});
    await form.locator('[type=submit]').click();
    await saved();
    assert.equal(await link.getAttribute('href'), 'https://example.com/guide?lang=es#ideas');
    assert.equal(await link.locator('span').textContent(), 'Guía del proyecto');
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await link.locator('svg').count(), 1);
    assert.equal(await page.locator('#diagram-name').evaluate(el => getComputedStyle(el).visibility), 'hidden');
    const color = await link.evaluate(el => getComputedStyle(el).color);
    assert.match(color, /^rgb\(/);
    await page.screenshot({path:'tests/.runtime/diagram-web-link-desktop.png'});
    console.log('Passed: web link form and initial save.');

    await page.keyboard.press('Meta+z');
    await saved();
    assert.equal(await link.count(), 0);
    assert.equal(await page.locator('#diagram-name').inputValue(), 'Mis recursos');
    const undone = (await (await page.request.get(`${base}/api.php?action=diagrams`)).json()).result.find(item => item.id === id);
    assert.equal(undone.nodes[0].web_url, undefined, 'Undoing creation removes the saved destination');
    await open();
    await form.locator('[name=name]').fill('Guía del proyecto');
    await form.locator('[name=url]').fill('https://example.com/guide?lang=es#ideas');
    await form.locator('[type=submit]').click();
    await saved();

    await context.route('https://example.com/**', route => route.fulfill({contentType:'text/html', body:'<title>Website destination</title>'}));
    const popupPromise = context.waitForEvent('page');
    await link.click();
    const popup = await popupPromise;
    await popup.waitForLoadState();
    assert.equal(popup.url(), 'https://example.com/guide?lang=es#ideas');
    assert.equal(await popup.evaluate(() => window.opener), null);
    assert.equal(new URL(page.url()).searchParams.get('diagram'), String(id));
    await popup.close();
    const keyboardPopup = context.waitForEvent('page');
    await link.focus();
    await page.keyboard.press('Enter');
    const keyboardTab = await keyboardPopup;
    await keyboardTab.waitForLoadState();
    assert.equal(keyboardTab.url(), 'https://example.com/guide?lang=es#ideas');
    await keyboardTab.close();
    console.log('Passed: new tab destination and opener isolation.');
    await page.reload();
    await link.waitFor();
    assert.equal(await link.locator('span').textContent(), 'Guía del proyecto');
    await open();
    assert.equal(await form.locator('[name=name]').inputValue(), 'Guía del proyecto');
    assert.equal(await form.locator('[name=url]').inputValue(), 'https://example.com/guide?lang=es#ideas');
    await form.locator('[name=url]').fill('https://example.com/updated');
    await form.locator('[type=submit]').click();
    await saved();
    assert.equal(await link.getAttribute('href'), 'https://example.com/updated');
    console.log('Passed: reload and destination update.');

    // The node remains editable with its existing keyboard shortcut.
    await node.focus();
    await page.keyboard.press('F2');
    await page.locator('#diagram-name').fill('Guía editada\nSegunda línea');
    await page.keyboard.press('Enter');
    await saved();
    assert.equal(await link.locator('span').textContent(), 'Guía editada\nSegunda línea');
    await open();
    await page.locator('#diagram-web-link-remove').click();
    await saved();
    assert.equal(await link.count(), 0);
    assert.equal(await page.locator('#diagram-name').inputValue(), 'Guía editada\nSegunda línea');
    await page.keyboard.press('Meta+z');
    await saved();
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), 'https://example.com/updated');

    // Copy and paste carry the destination with the rest of the node content.
    await node.click({position:{x:6,y:6}});
    await page.locator('#diagram-more').click();
    await page.locator('#diagram-menu [data-action=copy-diagram-node]').click();
    await page.locator('#diagram-menu [data-action=paste-diagram-node]').click();
    await saved();
    assert.equal(await page.locator('.diagram-node-web-link').count(), 2);
    await page.keyboard.press('Meta+z');
    await saved();

    await open(child);
    await form.locator('[name=url]').fill('https://example.com/child');
    await form.locator('[type=submit]').click();
    await saved();
    await page.locator(`#diagram-checkbox-${child}`).check();
    await saved();
    assert.equal(await page.locator(`#diagram-web-link-${child}`).count(), 1);
    await page.setViewportSize({width:390, height:844});
    await page.evaluate(async () => { await pageControllers.home.colors.apply({theme:'mono'}); });
    await saved();
    await page.evaluate(() => pageControllers.home.viewport.reveal(pageControllers.home.element('root', 'root')));
    assert.notEqual(await link.evaluate(el => getComputedStyle(el).color), color, 'Blue adapts to dark node backgrounds');
    await page.screenshot({path:'tests/.runtime/diagram-web-link-mobile.png', animations:'disabled'});
    await open();
    assert.ok(await form.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await page.screenshot({path:'tests/.runtime/diagram-web-link-mobile-dialog.png'});
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    console.log('Passed: menu placement, prefilled name, cancel, URL validation, name/URL saving, reload, new tab, editing, removal, undo, copy/paste, checkbox, mobile dialog and dark backgrounds.');
  } finally {
    if (id && api) {
      const current = (await (await page.request.get(`${base}/api.php?action=diagrams`)).json()).result.find(item => item.id === id);
      if (current) await api('deleteDiagram', {id, version:current.version});
    }
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

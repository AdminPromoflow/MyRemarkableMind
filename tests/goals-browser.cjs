// Run against an isolated tests/serve.py database.
const assert = require('node:assert/strict');
const {chromium} = require(process.argv[2] || 'playwright');
const base = process.env.GOALS_TEST_URL;
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('An isolated GOALS_TEST_URL is required.');

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(base);
    await page.locator('[data-form=login] [name=email]').fill('mindspace-other@example.test');
    await page.locator('[data-form=login] [name=password]').fill('Test-only-password-2026');
    await page.locator('[data-form=login] button[type=submit]').click();
    await page.locator('[data-view=goals]').first().click();
    const prefix = 'Nested QA '+Date.now();
    const save = async () => {
      await page.locator('#modal button[type=submit]').click();
      await page.waitForFunction(() => !document.querySelector('#modal').open);
    };
    const create = async (name, parent = '') => {
      await page.locator('[data-action=goal-folder-new]').click();
      assert.equal(await page.locator('#modal [name=parent_id]').inputValue(),String(parent));
      await page.locator('#modal [name=name]').fill(name);
      await save();
      return page.evaluate(name => S.data.goals.folders.find(folder => folder.name === name).id,name);
    };
    const open = async id => {
      await page.locator(`.goal-directory [data-action=goal-folder-open][data-id="${id}"]`).click();
    };
    const root = await create(prefix);
    await open(root);
    const child = await create(prefix+' child',root);
    await open(child);
    const leaf = await create(prefix+' leaf',child);
    await open(leaf);
    assert.equal(await page.locator('.goal-folder-path [aria-current=page]').textContent(),prefix+' leaf');
    assert.equal(await page.locator('.goal-folder-path [data-action=goal-folder-open]').count(),3);
    await page.locator('.goals-toolbar [data-action=goal-new]').click();
    assert.equal(await page.locator('#modal [name=folder_id]').inputValue(),String(leaf));
    assert.equal(await page.locator(`#modal [name=folder_id] option[value="${leaf}"]`).textContent(),`${prefix} / ${prefix} child / ${prefix} leaf`);
    await page.locator('#modal [name=name]').fill(prefix+' goal');
    await save();
    await page.reload();
    await page.locator('[data-view=goals]').first().click();
    assert.equal(await page.locator(`[data-goal-folder-id="${child}"]`).count(),0);
    await open(root);await open(child);await open(leaf);
    assert.equal(await page.locator('.goal-card h3').textContent(),prefix+' goal');
    console.log('PASS: folders and goals persist across reload at three levels; creation defaults to the open folder.');

    await page.locator(`.goal-folder-path [data-id="${child}"]`).click();
    await page.locator('.goals-toolbar [data-action=goal-folder-edit]').click();
    assert.equal(await page.locator('#modal [name=parent_id]').inputValue(),String(root));
    assert.equal(await page.locator(`#modal [name=parent_id] option[value="${child}"],#modal [name=parent_id] option[value="${leaf}"]`).count(),0);
    await page.locator('#modal [name=parent_id]').selectOption('');
    await save();
    assert.equal(await page.locator('.goal-folder-path [data-action=goal-folder-open]').count(),1);
    await page.locator('.goals-toolbar [data-action=goal-folder-edit]').click();
    await page.locator('#modal [name=parent_id]').selectOption(String(root));
    await save();
    await page.locator('.goals-toolbar [data-action=goal-folder-edit]').click();
    await page.locator('#modal [data-action=goal-folder-delete]').click();
    await page.locator('#modal [data-action=confirm-action]').click();
    await page.waitForFunction(id => !S.data.goals.folders.some(folder => folder.id === id),child);
    assert.equal(await page.locator('.goal-folder-path [aria-current=page]').textContent(),prefix);
    await open(leaf);
    assert.equal(await page.locator('.goal-card h3').textContent(),prefix+' goal');
    console.log('PASS: editing excludes cyclic destinations; moving and deleting folders preserve descendants and goals.');

    await page.locator('[data-lang=es]').click();
    await page.waitForFunction(() => S.language === 'es');
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 1);
    assert.equal(await page.locator('[data-action=goal-folder-new]').textContent(),'Nueva carpeta');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:'tests/.runtime/goal-subfolders-mobile.png',fullPage:true});
    await page.locator('[data-action=goal-folder-new]').click();
    assert.equal(await page.getByRole('combobox',{name:'Crear dentro de'}).inputValue(),String(leaf));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:'tests/.runtime/goal-subfolders-form-mobile.png',fullPage:true});
    assert.deepEqual(errors,[]);
    console.log('PASS: Spanish folder navigation and creation fit a mobile viewport without browser errors.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});

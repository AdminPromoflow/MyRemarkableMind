const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require(process.argv[2] || 'playwright');
const base = process.env.CALCULATOR_TEST_URL;
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('An isolated CALCULATOR_TEST_URL is required.');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  let page;
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const csrf = (await (await page.request.get(`${base}/api.php?action=bootstrap`)).json()).result.csrf;
    const password = 'Browser-test-password-2026';
    const register = await page.request.post(`${base}/api.php?action=register`, {
      data: { name: 'Calculator test', email: `${randomUUID()}@example.test`, password, language: 'es' },
      headers: { 'X-CSRF-Token': csrf },
    });
    assert.equal(register.status(), 200);
    await page.goto(base);
    await page.locator('[data-view="profile"]').first().click();
    await page.waitForFunction(() => !!S.timezones);
    let form = page.locator('[data-form="calculatorSettings"]');
    await form.locator('[name="calculator_enabled"]').check();
    await form.locator('[name="calculator_code"]').fill('001234');
    await form.locator('[name="confirm_calculator_code"]').fill('001234');
    await form.locator('[name="current_password"]').fill(password);
    const [saved] = await Promise.all([
      page.waitForResponse(response => response.url().includes('action=calculatorSettings')),
      form.locator('[type="submit"]').click(),
    ]);
    assert.equal(saved.status(), 200, await saved.text());
    await page.waitForFunction(() => S.user.calculator_enabled);
    await page.reload();
    await page.locator('.calculator-key').first().waitFor();
    assert.equal(await page.title(), 'Calculadora');
    assert.equal(await page.locator('.app-shell').count(), 0);
    await page.keyboard.type('12+7');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.calculator-display').textContent(), '19');
    await page.locator('[data-key="clear"]').click();
    for (const key of ['2', '0', '0', '+', '1', '0', '%', '=']) await page.locator(`[data-key="${key}"]`).click();
    assert.equal(await page.locator('.calculator-display').textContent(), '220');
    await page.keyboard.press('Escape');
    await page.keyboard.type('123450+6');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => S.user), null, 'An operation result never authenticates');
    await page.keyboard.press('Escape');
    await page.keyboard.type('999999');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !pageControllers.calculator.pending);
    assert.equal(await page.locator('.calculator-display').textContent(), '999999');
    assert.equal(await page.evaluate(() => S.user), null);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: 'tests/.runtime/calculator/desktop.png' });
    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
      const box = await page.locator('.calculator-keys').boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, 'All keys fit on screen');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'tests/.runtime/calculator/mobile.png' });
    await page.locator('[data-action="calculator-menu"]').click();
    await page.locator('[data-action="calculator-login"]').click();
    await page.locator('[data-form="login"]').waitFor();
    await page.locator('[data-action="calculator-return"]').click();
    await page.keyboard.type('001234');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!S.user);
    assert.equal(await page.locator('.calculator-screen').count(), 0);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.locator('[data-view="profile"]').first().click();
    form = page.locator('[data-form="calculatorSettings"]');
    assert.ok(await form.locator('[name="calculator_code"]').isEnabled());
    await form.locator('[name="calculator_code"]').fill('987654');
    await form.locator('[name="confirm_calculator_code"]').fill('987654');
    await form.locator('[name="current_password"]').fill(password);
    const [changed] = await Promise.all([
      page.waitForResponse(response => response.url().includes('action=calculatorSettings')),
      form.locator('[type="submit"]').click(),
    ]);
    assert.equal(changed.status(), 200, await changed.text());
    assert.equal(changed.request().postDataJSON().calculator_code, '987654');
    await page.waitForFunction(() => !document.querySelector('[data-form="calculatorSettings"] [name="current_password"]').value);
    await page.reload();
    await page.locator('.calculator-key').first().waitFor();
    await page.keyboard.type('001234');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !pageControllers.calculator.pending);
    assert.equal(await page.evaluate(() => S.user), null);
    await page.keyboard.press('Escape');
    await page.keyboard.type('987654');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!S.user);
    await page.locator('[data-action="logout"]').first().click();
    await page.locator('.calculator-screen').waitFor();
    assert.deepEqual(errors, [], 'No uncaught browser errors');
    console.log('PASS: profile setup, real arithmetic, code replacement, login/logout, recovery menu and desktop/mobile layouts');
  } catch (error) {
    if (page) {
      await page.screenshot({path: 'tests/.runtime/calculator/failure.png', fullPage: true});
      console.error(await page.evaluate(() => ({ view: S.view, fields: [...document.querySelectorAll('[data-form="calculatorSettings"] input')].map(el => ({name:el.name, disabled:el.disabled, valid:el.checkValidity(), length:el.value.length})), error:document.querySelector('[data-form="calculatorSettings"] .form-error')?.textContent })));
    }
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

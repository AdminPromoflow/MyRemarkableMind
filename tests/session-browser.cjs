// Run against the isolated tests/serve.py database (or SESSION_TEST_URL).
const assert = require('node:assert/strict');
const {chromium} = require(process.argv[2] || 'playwright');
const url = process.env.SESSION_TEST_URL || 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  let context = await browser.newContext({viewport:{width:1280,height:900}});
  const errors = [];
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    return page;
  };
  try {
    let page = await open();
    await page.locator('[data-form=login] [name=email]').fill('mindspace-other@example.test');
    await page.locator('[data-form=login] [name=password]').fill('Test-only-password-2026');
    await page.locator('[data-form=login] button[type=submit]').click();
    await page.locator('[data-view=settings]').click();
    const save = async () => {
      await Promise.all([
        page.waitForResponse(response => response.url().includes('action=bootstrap')),
        page.locator('[data-session-settings] button[type=submit]').click(),
      ]);
      await page.locator('[data-session-settings] button[type=submit]').waitFor();
    };
    await page.locator('[data-session-mode]').selectOption('always');
    assert.equal(await page.locator('[name=session_timeout_minutes]').isVisible(), false);
    await save();
    await page.waitForFunction(() => S.user?.session_timeout_minutes === 0);
    const cookies = await context.cookies();
    for (const name of ['mi_rutina_login','mi_rutina_session']) {
      const cookie = cookies.find(cookie => cookie.name === name);
      assert.ok(cookie?.httpOnly && cookie.expires > Date.now()/1000 && cookie.sameSite === 'Lax');
    }
    const state = await context.storageState();
    // Also discard the PHP cookie to simulate cleanup of its temporary session.
    state.cookies = state.cookies.filter(cookie => cookie.name !== 'mi_rutina_session');
    await context.close();
    context = await browser.newContext({storageState:state, viewport:{width:1280,height:900}});
    page = await open();
    await page.locator('[data-view=settings]').click();
    assert.equal(await page.locator('[data-session-mode]').inputValue(), 'always');
    console.log('PASS: saved unlimited login survives a new browser context without the PHP session cookie.');

    await page.locator('[data-session-mode]').selectOption('timed');
    await page.locator('[name=session_timeout_minutes]').fill('37');
    await save();
    await page.reload();
    await page.locator('[data-view=settings]').click();
    assert.equal(await page.locator('[name=session_timeout_minutes]').inputValue(), '37');
    assert.equal((await context.cookies()).some(cookie => cookie.name === 'mi_rutina_login'), false);
    await page.locator('[data-lang=es]').click();
    await page.waitForFunction(() => S.language === 'es');
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(400);
    await page.screenshot({path:'tests/.runtime/session-settings-mobile.png',fullPage:true});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.setViewportSize({width:1280,height:900});
    await page.screenshot({path:'tests/.runtime/session-settings-desktop.png',fullPage:true});
    console.log('PASS: custom minutes survive reload; Spanish settings fit mobile and desktop.');

    await page.locator('[name=session_timeout_minutes]').fill('1');
    await save();
    await page.locator('[data-view=profile]').first().click();
    const name = page.locator('[data-form=settings] [name=name]');
    await name.waitFor();
    await page.waitForTimeout(35000);
    await name.fill('Still editing');
    await page.waitForTimeout(35000);
    assert.equal(await page.evaluate(() => !!S.user), true);
    console.log('PASS: editing keeps the session open beyond one minute from sign-in.');
    await page.waitForFunction(() => !S.user, null, {timeout:40000});
    await page.locator('[data-form=login]').waitFor();
    console.log('PASS: background polling does not prevent automatic logout after one idle minute.');
    // Fresh CSRF from expiry must allow signing straight back in.
    await page.locator('[data-form=login] [name=email]').fill('mindspace-other@example.test');
    await page.locator('[data-form=login] [name=password]').fill('Test-only-password-2026');
    await page.locator('[data-form=login] button[type=submit]').click();
    await page.locator('[data-view=settings]').click();
    await page.locator('[name=session_timeout_minutes]').fill('1440');
    await save();
    assert.deepEqual(errors, []);
    console.log('PASS: signing in after expiry works without reloading; no browser errors.');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});

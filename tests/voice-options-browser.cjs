// Run with tests/serve.py and an isolated test database. No real microphone is opened.
const assert = require('node:assert/strict');
const {chromium} = require(process.argv[2] || 'playwright');
const base = 'http://127.0.0.1:8783';

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  const page = await browser.newPage({viewport:{width:1366,height:900}});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.starts = 0;
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = class {
      start() { window.starts++; window.speech = this; this.onstart(); }
      abort() { this.aborted = true; this.onend(); }
      say(transcript, final) {
        const result = Object.assign([{transcript}], {isFinal:final});
        this.onresult({results:[result], resultIndex:0});
      }
    };
  });
  const say = (text, final = true) => page.evaluate(([text, final]) => speech.say(text, final), [text, final]);
  const count = () => page.locator('.voice-numbers span').count();
  const number = selector => page.evaluate(selector => {
    const control = document.querySelector(selector);
    return [...voiceOptions.overlay.targets].find(([,target]) => target === control)?.[0];
  }, selector);
  const shot = async name => {
    await page.screenshot({path:'tests/.runtime/voice-'+name+'.png'});
    const collisions = await page.locator('.voice-numbers span').evaluateAll(labels => {
      const rects = labels.map(label => label.getBoundingClientRect());
      return labels.filter((label,i) => rects.slice(0,i).some(r =>
        r.left < rects[i].right && rects[i].left < r.right &&
        r.top < rects[i].bottom && rects[i].top < r.bottom
      )).map(label => label.textContent);
    });
    assert.deepEqual(collisions,[],name + ' overlapping numbers');
  };
  const mic = page.locator('.voice-toggle');
  try {
    const response = await page.goto(base);
    assert.match(response.headers()['permissions-policy'],/microphone=\(self\)/);
    await mic.waitFor();
    assert.equal(await page.evaluate(() => starts),0);
    assert.deepEqual(await page.evaluate(() => ['one','twenty three','one hundred and four','301'].map(VoiceOptions.number)),[1,23,104,301]);
    await mic.click();
    assert.deepEqual(await page.evaluate(() => [speech.lang, speech.continuous, speech.interimResults]),['en-US',true,true]);
    await say('optional');
    assert.equal(await count(),0);
    await say('options',false);
    await page.keyboard.press('Escape');
    await say('options');
    assert.equal(await count(),0,'a late final result must not undo Escape');
    await say('Options!',false);
    const initial = await count();
    assert.ok(initial >= 6);
    await say('options');
    assert.equal(await count(),initial);
    await say('three people');
    assert.equal(await count(),initial);
    await shot('login');
    const email = await number('input[name=email]');
    assert.ok(email);
    await say(String(email),false);
    assert.equal(await count(),initial);
    await say(String(email));
    assert.equal(await page.evaluate(() => document.activeElement.name),'email');
    assert.equal(await count(),0);
    await page.locator('input[name=email]').fill('mindspace@example.test');
    await page.locator('input[name=password]').fill('Test-only-password-2026');
    await page.locator('#auth-form [type=submit]').click();
    await page.locator('.topbar .voice-toggle').waitFor();
    await page.locator('[data-lang=es]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    assert.equal(await mic.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(() => starts),1);
    await say('OPTIONS.');
    await shot('home');
    assert.ok(await number('.sidebar [data-view=calendar]'));
    assert.ok(await number('.topbar .notification-btn'));
    assert.equal(await number('.mobile-menu'),undefined);
    await say('hide');
    assert.equal(await count(),0);
    await say('options');
    await say(String(await number('.sidebar [data-view=calendar]')));
    await page.locator('.planner-section-tabs').waitFor();
    assert.equal(await count(),0);
    await say('options');
    assert.ok(await number('[data-view=pendings]'));
    await shot('calendar');
    console.log('PASS login, interim results, controls, language and navigation');

    await page.locator('.notification-btn').click();
    await page.locator('#modal[open]').waitFor();
    await say('options');
    assert.ok(await count() >= 1);
    assert.equal(await number('.notification-btn'),undefined);
    assert.equal(await number('[data-action=close-modal]'),1);
    await page.locator('#modal').evaluate(dialog => { dialog.scrollTop = dialog.scrollHeight; });
    await page.waitForFunction(() => [...voiceOptions.overlay.targets.values()].some(el => el.dataset.action === 'read-notifications'));
    assert.equal(await count(),2);
    await shot('modal');
    await page.keyboard.press('Escape');
    assert.equal(await count(),0);
    assert.equal(await page.locator('#modal[open]').count(),1);
    await say('options');
    await say('one');
    await page.locator('#modal[open]').waitFor({state:'detached'});
    await page.reload();
    await mic.waitFor();
    assert.equal(await page.evaluate(() => starts),1);
    await page.evaluate(() => speech.onend());
    await page.waitForFunction(() => starts === 2);
    assert.equal(await mic.getAttribute('aria-pressed'),'true');
    console.log('PASS modal scope, Escape, spoken selection, reload and restart');

    for (const view of ['mindspaces','life','goals','progress','sharing','settings','profile','pendings','calendar']) {
      await page.evaluate(view => navigate(view),view);
      await page.waitForTimeout(100);
      await say('options');
      assert.ok(await number('.notification-btn'),view);
      assert.ok(await page.evaluate(() => [...voiceOptions.overlay.targets.values()].some(el => el.closest('#main'))),view);
      assert.equal(await page.evaluate(() => [...voiceOptions.overlay.targets.values()].some(el => el.matches(':disabled'))),false);
      await shot(view);
      await say('hide');
    }
    assert.equal(await page.evaluate(() => starts),2);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', {configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(() => speech.aborted),true);
    await say('options');
    assert.equal(await count(),0);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(() => starts),3);
    console.log('PASS personal sections, background pause and resume');

    await page.setViewportSize({width:320,height:640});
    await page.waitForTimeout(300);
    await say('options');
    assert.equal(await number('.sidebar [data-view=calendar]'),undefined);
    assert.ok(await number('.mobile-menu'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('mobile');
    await say(String(await number('.mobile-menu')));
    await page.waitForTimeout(300);
    await say('options');
    assert.ok(await number('.sidebar [data-view=calendar]'));
    assert.equal(await number('.notification-btn'),undefined);
    await shot('menu');
    await page.locator('.sidebar [data-view=profile]').click();
    await page.locator('[data-form=settings]').waitFor();
    await say('options');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForFunction(() => ![...voiceOptions.overlay.targets.values()].some(el => el.matches('.notification-btn')));
    assert.ok(await count() > 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => [...voiceOptions.overlay.targets.values()].some(el => el.matches('.notification-btn')));
    await say('hide');
    await mic.click();
    assert.equal(await page.evaluate(() => speech.aborted), true);
    await say('options');
    assert.equal(await count(),0);
    await mic.click();
    await page.evaluate(() => speech.onerror({error:'not-allowed'}));
    assert.equal(await mic.getAttribute('aria-pressed'),'false');
    assert.match(await page.locator('#toast').textContent(),/micrófono/);
    await page.keyboard.press('Alt+Shift+O');
    assert.ok(await count() > 0);
    await page.keyboard.press('Escape');
    assert.equal(await count(),0);
    await page.reload();
    await mic.waitFor();
    assert.equal(await page.evaluate(() => starts),0);
    console.log('PASS mobile menu, scrolling, microphone off, permission denial and shortcut');
    await page.setViewportSize({width:1366,height:900});
    await mic.click();
    await page.locator('[data-action=logout]').click();
    await page.locator('#auth-form').waitFor();
    assert.equal(await page.evaluate(() => speech.aborted),true);
    assert.equal(await mic.getAttribute('aria-pressed'),'false');
    await page.evaluate(() => { S.calculatorMode = true; render(); });
    await mic.click();
    await say('options');
    assert.ok(await number('.calculator-key'));
    assert.equal(await number('#calculator-options button'),undefined);
    await shot('calculator');
    await mic.click();
    await page.evaluate(() => { S.calculatorMode = false; render(); });
    await page.locator('input[name=email]').fill('aleinarossui@gmail.com');
    await page.locator('input[name=password]').fill('Test-only-password-2026');
    await page.locator('#auth-form [type=submit]').click();
    await page.locator('[data-action=switch-mode]').click();
    await page.locator('[data-view=users]').waitFor();
    await mic.click();
    for (const view of ['overview','users','categories','requests','templates','statistics','settings']) {
      await page.evaluate(view => navigate(view),view);
      await say('options');
      assert.ok(await number('.sidebar [data-view='+view+']'),view);
      assert.ok(await number('[data-action=switch-mode]'));
      await say('hide');
    }
    await mic.click();
    await page.locator('[data-action=logout]').click();
    await page.locator('#auth-form').waitFor();
    console.log('PASS administration and logout');
    await page.addInitScript(() => { Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined}); });
    await page.reload();
    await mic.waitFor();
    assert.equal(await mic.textContent(),'#');
    await mic.click();
    assert.ok(await count() > 0);
    await mic.click();
    assert.equal(await count(),0);
    console.log('PASS logout, calculator and unsupported browser');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode = 1;});

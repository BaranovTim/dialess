const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const OUT = path.resolve(__dirname, '../shots'); fs.rmSync(OUT, {recursive:true, force:true}); fs.mkdirSync(OUT, {recursive:true});
const BASE = 'http://localhost:8811';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGE ERR', e.message));
  const W = ms => page.waitForTimeout(ms);
  let n = 0; const t0 = Date.now(); const log = [];
  const shot = async (name) => { const f = String(n++).padStart(3,'0') + '_' + name + '.png'; await page.screenshot({ path: path.join(OUT, f) }); log.push({f, name, t: (Date.now()-t0)/1000}); };
  await page.goto(BASE + '/?demo=1&ask=45');
  await page.addStyleTag({ content: '.banner{display:none!important} *{caret-color:transparent!important}' });
  await page.waitForSelector('input[name=phone]');
  await page.evaluate(() => window.Api && window.Api.updateProfile && window.Api.updateProfile({ fallback_answers: [] })).catch(()=>{});
  await W(600); await shot('signup_empty');
  await page.fill('input[name=phone]', '+370 612 34 567'); await W(200); await shot('signup_phone');
  await page.click('form[data-form=phone-start] button');
  await page.waitForSelector('input[name=code]'); await W(600); await shot('code_empty');
  await page.fill('input[name=code]', '123456'); await W(200); await shot('code_filled');
  await page.click('form[data-form=phone-code] button');
  await page.waitForSelector('[data-act=pick-lang]'); await W(700);
  if (await page.$('#setup-name')) { await page.fill('#setup-name', 'Timothee'); }
  await shot('lang');
  await page.locator('[data-act=pick-lang] >> text=English').first().click(); await W(400); await shot('lang_picked');
  await page.click('[data-act=lang-next]'); await W(300);
  if (await page.waitForSelector('[data-act=pick-avatar]', { timeout: 4000 }).catch(() => null)) {
    await W(600); await shot('avatar');
    await page.locator('[data-act=pick-avatar]').nth(3).click(); await W(400); await shot('avatar_picked');
    await page.click('[data-act=setup-done]');
  }
  await W(600);
  if (await page.$('form[data-form=verify]')) {
    await page.fill('form[data-form=verify] input[name=phone]', '+370 612 34 567');
    await page.click('form[data-form=verify] button');
    await page.waitForFunction(() => !location.hash.includes('setup'), null, { timeout: 30000 });
  }
  await page.waitForSelector('textarea[name=text]'); await W(1500);
  await page.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.remove(); });
  await shot('home_empty');
  const txt = 'Order one large pizza for pick-up tonight.';
  for (const k of [10, 22, txt.length]) { await page.fill('textarea[name=text]', txt.slice(0, k)); await W(120); await shot('home_type' + k); }
  await page.fill('input[name=to]', '+370 5 212 3456'); await W(300); await shot('home_ready');
  await page.click('form[data-form=draft] button.send');
  await page.waitForSelector('[data-act=confirm]', { timeout: 30000 }); await W(700);
  await shot('card_top');
  await page.screenshot({ path: path.join(OUT, 'card_full.png'), fullPage: true });
  const scroll = async (by) => page.evaluate((by) => { const c = [document.querySelector('#main'), document.querySelector('.maincol'), document.scrollingElement]; const el = c.find(e => e && e.scrollHeight > e.clientHeight + 4) || document.scrollingElement; el.scrollTop += by; }, by);
  await scroll(380); await W(300); await shot('card_mid'); await scroll(520); await W(300); await shot('card_bottom');
  await page.click('[data-act=confirm]');
  const tl = Date.now(); let k = 0, answered = false, done = false;
  while (Date.now() - tl < 90000) {
    await W(650); await shot('live' + String(k++).padStart(2,'0'));
    if (!answered && await page.$('[data-act=answer]')) { await W(900); await shot('question'); await page.click('[data-act=answer][data-a="Pepperoni"]'); answered = true; await W(300); await shot('answered'); }
    done = await page.evaluate(() => /Confirmed|Done|confirmed|Ordered/.test((document.querySelector('.pill.ok') || {}).textContent || '') || !!document.querySelector('.bigresult'));
    if (done) break;
  }
  await W(900); await shot('result_top'); await page.screenshot({ path: path.join(OUT, 'result_full.png'), fullPage: true });
  await scroll(360); await W(300); await shot('result_mid'); await scroll(400); await W(300); await shot('result_bottom');
  await page.goto(BASE + '/?demo=1#/balance'); await W(1500); await page.addStyleTag({ content: '.banner{display:none!important}' }); await W(300); await shot('balance');
  // live site landing (desktop)
  const d = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p2 = await d.newPage();
  try { await p2.goto('https://www.dialess.live', { waitUntil: 'networkidle', timeout: 25000 }); await p2.waitForTimeout(1500); await p2.screenshot({ path: path.join(OUT, 'site_top.png') }); await p2.screenshot({ path: path.join(OUT, 'site_full.png'), fullPage: true }); } catch (e) { console.log('site err', e.message); }
  fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify(log, null, 1));
  await browser.close(); console.log('shots', n, 'done', done);
})().catch(e => { console.error(e); process.exit(1); });

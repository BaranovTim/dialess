// Records the Dialess demo video from the real web app in demo mode.
// Usage: node record.js <landscape|portrait> <outdir>   (site served at BASE)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ORIENT = process.argv[2] || 'landscape';
const OUT = path.resolve(process.argv[3] || 'out');
const BASE = process.env.BASE || 'http://localhost:8811';
const port = ORIENT === 'portrait';
const VW = port ? 720 : 1280, VH = port ? 1280 : 720, DSF = 1.5;

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'f'), { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGE ERR', e.message));

  // ---- screencast with pause support
  const frames = []; // {file, t}
  let recording = false, pausedTotal = 0, pausedAt = null, n = 0;
  const now = () => Date.now() / 1000;
  const vt = () => now() - pausedTotal; // virtual time
  const cdp = await ctx.newCDPSession(page);
  cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (!recording) return;
    const file = path.join(OUT, 'f', String(n++).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, t: vt() });
  });
  const rec = (on) => {
    if (on && !recording) { if (pausedAt != null) pausedTotal += now() - pausedAt; pausedAt = null; recording = true; }
    if (!on && recording) { recording = false; pausedAt = now(); }
  };

  const W = (ms) => page.waitForTimeout(ms);
  await page.goto(BASE + '/stage.html?o=' + (port ? 'portrait' : 'landscape'));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((u) => window.stage.load(u), BASE + '/?demo=1&ask=45');
  const frame = page.frames().find(f => f.url().includes('demo=1'));
  const css = '.banner{display:none!important}';
  await frame.addStyleTag({ content: css });
  await frame.waitForSelector('input[name=phone]');
  // No "ready answers" in the film: the AI asks the user instead.
  await frame.evaluate(() => window.Api.updateProfile({ fallback_answers: [] }));

  async function tap(sel, opts = {}) {
    const el = frame.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const bb = await el.boundingBox();
    await page.evaluate(([x, y]) => window.stage.tap(x, y), [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    await W(opts.pre ?? 260);
    await el.click();
  }
  async function type(sel, text, delay = 55) {
    const el = frame.locator(sel).first();
    await el.click();
    await el.fill('');
    await el.pressSequentially(text, { delay });
  }
  const cap = (i) => page.evaluate((i) => window.stage.cap(i), i);
  async function scrollMain(by, ms) {
    await frame.evaluate(async ([by, ms]) => {
      const cands = [document.querySelector('#main'), document.querySelector('.maincol'), document.scrollingElement];
      const el = cands.find(e => e && e.scrollHeight > e.clientHeight + 4) || document.scrollingElement;
      const start = el.scrollTop, t0 = performance.now();
      await new Promise(res => { (function step(t) { const k = Math.min(1, (t - t0) / ms); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; el.scrollTop = start + by * e; k < 1 ? requestAnimationFrame(step) : res(); })(t0); });
    }, [by, ms]);
  }

  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  rec(true);
  // ---- intro card
  await W(5200);
  await page.evaluate(() => window.stage.card('intro', false));
  await cap(0);
  await W(1400);
  // ---- 1 sign up
  await type('input[name=phone]', '+370 612 34 567', 70);
  await W(400);
  await tap('form[data-form=phone-start] button');
  await frame.waitForSelector('input[name=code]');
  await W(900);
  await type('input[name=code]', '123456', 120);
  await W(300);
  await tap('form[data-form=phone-code] button');
  await frame.waitForSelector('[data-act=pick-lang]');
  // ---- 2 name, language, picture
  await cap(1);
  await W(1200);
  if (await frame.$('#setup-name')) { await type('#setup-name', 'Amara Okafor', 70); await W(500); }
  await tap('[data-act=pick-lang] >> text=English');
  await W(700);
  await tap('[data-act=lang-next]');
  await W(300);
  if (await frame.waitForSelector('[data-act=pick-avatar]', { timeout: 4000 }).catch(() => null)) {
    await W(1200);
    await tap('[data-act=pick-avatar] >> nth=3');
    await W(900);
    await tap('[data-act=setup-done]');
  }
  // a number check, if this build still has one, is cut from the film
  rec(false);
  await frame.waitForTimeout(600);
  if (await frame.$('form[data-form=verify]')) {
    await frame.fill('form[data-form=verify] input[name=phone]', '+370 612 34 567');
    await frame.click('form[data-form=verify] button');
    await frame.waitForFunction(() => !location.hash.includes('setup'), null, { timeout: 30000 });
  }
  await frame.waitForSelector('textarea[name=text]');
  await W(1500);
  await frame.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.remove(); });
  rec(true);
  // ---- 3 type the request
  await cap(2);
  await W(1400);
  await type('textarea[name=text]', 'Move my dentist appointment from Wednesday 10:00 to Friday afternoon. No extra fees.', 38);
  await W(500);
  await tap('input[name=to]');
  await frame.fill('input[name=to]', '');
  await frame.locator('input[name=to]').pressSequentially('+370 5 212 3456', { delay: 60 });
  await W(700);
  await tap('form[data-form=draft] button.send');
  // card writing time is cut
  await W(600);
  rec(false);
  await frame.waitForSelector('[data-act=confirm]', { timeout: 30000 });
  await W(400);
  rec(true);
  // ---- 4 call card
  await cap(3);
  await W(2600);
  await scrollMain(380, 2200);
  await W(1800);
  await scrollMain(520, 2400);
  await W(2600);
  await tap('[data-act=confirm]');
  // ---- 5 live
  await cap(4);
  await frame.waitForSelector('.msg', { timeout: 30000 });
  await W(5200);
  await frame.waitForFunction(() => /Not shared/.test(document.body.innerText), null, { timeout: 30000 });
  await cap(5);
  await frame.waitForSelector('[data-act=answer]', { timeout: 40000 });
  await cap(6);
  await W(3200);
  await tap('[data-act=answer][data-a="Check-up"]');
  // ---- 8 result
  await frame.waitForFunction(() => /Confirmed|Done|confirmed/.test((document.querySelector('.pill.ok') || {}).textContent || '') || !!document.querySelector('.bigresult'), null, { timeout: 60000 });
  await W(400);
  rec(false); await W(10); rec(true);
  await cap(7);
  await W(4200);
  await scrollMain(360, 2200);
  await W(2600);
  // ---- outro
  await page.evaluate(() => window.stage.card('outro', true));
  await W(5500);
  rec(false);
  await cdp.send('Page.stopScreencast');
  const end = vt();
  await browser.close();

  // ---- encode: concat demuxer with per-frame durations
  let list = '';
  for (let i = 0; i < frames.length; i++) {
    const d = Math.max(0.001, ((frames[i + 1] ? frames[i + 1].t : end) - frames[i].t));
    list += `file '${frames[i].file}'\nduration ${d.toFixed(4)}\n`;
  }
  list += `file '${frames[frames.length - 1].file}'\n`;
  fs.writeFileSync(path.join(OUT, 'list.txt'), list);
  const outW = VW * DSF, outH = VH * DSF;
  const mp4 = path.join(OUT, `dialess-demo-${ORIENT}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(OUT, 'list.txt'),
    '-vf', `scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-profile:v', 'high',
    '-movflags', '+faststart', '-an', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.5', '-i', mp4, '-frames:v', '1', '-q:v', '3', path.join(OUT, `dialess-demo-${ORIENT}.jpg`)]);
  console.log('frames', frames.length, 'seconds', end.toFixed(1), '->', mp4);
})().catch(e => { console.error(e); process.exit(1); });

// Records the Dialess demo video from the real web app in demo mode (the chat design of Dec 2026).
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
  await frame.waitForSelector('form[data-form=phone-start]');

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
  async function scrollChat(by, ms) {
    await frame.evaluate(async ([by, ms]) => {
      const cands = [document.querySelector('.chat-scroll'), document.querySelector('#main'), document.scrollingElement];
      const el = cands.find(e => e && e.scrollHeight > e.clientHeight + 4) || document.scrollingElement;
      const start = el.scrollTop, t0 = performance.now();
      await new Promise(res => { (function step(t) { const k = Math.min(1, (t - t0) / ms); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; el.scrollTop = start + by * e; k < 1 ? requestAnimationFrame(step) : res(); })(t0); });
    }, [by, ms]);
  }

  // Sign-up is done off camera: the film starts in the empty chat.
  await frame.click('form[data-form=phone-start] .pf-cc'); await W(400);
  await frame.click('.modal >> text=Lithuania'); await W(300);
  await frame.fill('form[data-form=phone-start] .pf-local', '612 34 567');
  await frame.click('form[data-form=phone-start] button.primary');
  await frame.waitForSelector('input[name=code]');
  await frame.fill('input[name=code]', '123456');
  await frame.click('form[data-form=phone-code] button.primary');
  await frame.waitForSelector('[data-act=pick-lang]');
  if (await frame.$('#setup-name')) await frame.fill('#setup-name', 'Amara Okafor');
  await frame.click('[data-act=pick-lang] >> text=English'); await frame.click('[data-act=lang-next]');
  if (await frame.waitForSelector('[data-act=type-next]', { timeout: 4000 }).catch(() => null)) await frame.click('[data-act=type-next]');
  if (await frame.waitForSelector('[data-act=pick-avatar]', { timeout: 4000 }).catch(() => null)) { await frame.click('[data-act=pick-avatar] >> nth=3'); await frame.click('[data-act=setup-done]'); }
  await W(800);
  if (await frame.$('form[data-form=verify]')) {
    await frame.fill('form[data-form=verify] .pf-local', '612 34 567');
    await frame.click('form[data-form=verify] button.primary');
    await frame.waitForFunction(() => !location.hash.includes('setup'), null, { timeout: 30000 });
  }
  await frame.waitForSelector('form[data-form=draft] textarea[name=text]');
  // No "ready answers" in the film: the AI asks the user instead.
  await frame.evaluate(() => window.Api.updateProfile({ fallback_answers: [] }));
  await frame.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.remove(); });
  await W(1200);

  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  rec(true);
  // ---- intro card
  await W(5600);
  await page.evaluate(() => window.stage.card('intro', false));
  await cap(0);
  await W(1600);
  // ---- 1 write the request (the clinic's number is already in the number field in demo mode)
  await type('form[data-form=draft] textarea[name=text]', 'Move my dentist appointment from Wednesday 10:00 to Friday afternoon. No extra fees.', 40);
  await W(900);
  await tap('form[data-form=draft] button.send');
  // "On it…" stays in, the thinking time is cut
  await W(1500);
  rec(false);
  await frame.waitForSelector('[data-act=confirm]', { timeout: 30000 });
  await W(500);
  await scrollChat(-3000, 10); // start at the top of the plan
  await W(300);
  rec(true);
  // ---- 2 the plan
  await cap(1);
  await W(3800);
  await scrollChat(600, 2400);
  await W(2600);
  await tap('[data-act=confirm]');
  // ---- 3 live
  await cap(2);
  await frame.waitForSelector('[data-act=tr-toggle]', { timeout: 30000 });
  await frame.waitForFunction(() => /Live/.test((document.querySelector('[data-act=tr-toggle]') || {}).textContent || ''), null, { timeout: 30000 });
  await W(2400);
  await tap('[data-act=tr-toggle]');
  await frame.waitForFunction(() => /Not shared/.test(document.body.innerText), null, { timeout: 40000 });
  await W(3200);
  // ---- 4 the question
  await frame.waitForSelector('[data-act=answer]', { timeout: 40000 });
  await cap(3);
  await W(3400);
  await tap('[data-act=answer][data-a="Check-up"]');
  // ---- 5 result
  await frame.waitForFunction(() => /confirmed by the clinic|Moved/.test(document.body.innerText) && !!document.querySelector('[data-act=tr-toggle] .st.ok, .st.ok'), null, { timeout: 90000 }).catch(() => {});
  await frame.waitForFunction(() => /Add to calendar/.test(document.body.innerText), null, { timeout: 60000 });
  await W(500);
  await cap(4);
  await W(5200);
  await scrollChat(-420, 2200);
  await W(2600);
  await scrollChat(800, 2000);
  await W(1400);
  // ---- 6 keep chatting
  await cap(5);
  await W(1400);
  await type('form[data-form=chat] textarea[name=text]', 'Thanks! Is there a coffee place near the clinic?', 45);
  await W(700);
  await tap('form[data-form=chat] button.send');
  await frame.waitForSelector('[data-act=chat-offer]', { timeout: 30000 });
  // The demo's places are made up and say so; the note is left out of the film.
  await frame.evaluate(() => { for (const el of document.querySelectorAll('.chat-col *')) for (const n of el.childNodes) if (n.nodeType === 3 && /In the demo these are made up\./.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\s*In the demo these are made up\./, ''); });
  await W(5200);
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
    '-vf', `scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-profile:v', 'main', '-level:v', '4.2', '-tag:v', 'avc1',
    '-movflags', '+faststart', '-an', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '2', '-i', mp4, '-frames:v', '1', '-q:v', '3', path.join(OUT, `dialess-demo-${ORIENT}.jpg`)]);
  console.log('frames', frames.length, 'seconds', end.toFixed(1), '->', mp4);
})().catch(e => { console.error(e); process.exit(1); });

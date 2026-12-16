const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const seed = require('fs').readFileSync('/tmp/seed.json', 'utf8');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  async function page(w, seedIt) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    if (seedIt) await ctx.addInitScript(s => { if (!localStorage.getItem('b2:state')) localStorage.setItem('b2:state', s); }, seed);
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(500);
    return p;
  }
  const shot = (p, n, full) => p.screenshot({ path: '/home/claude/shots/' + n + '.png', fullPage: !!full });
  // first run
  let p = await page(390, false); await shot(p, '01-firstrun');
  // seeded
  p = await page(390, true); await shot(p, '02-home', true);
  await p.click('[data-act="start-session"]'); await p.waitForTimeout(300); await shot(p, '03-workout');
  await p.fill('#in-w', '125'); await p.fill('#in-r', '6'); await p.click('[data-act="rir"][data-v="1"]'); await p.click('[data-act="log"]'); await p.waitForTimeout(400);
  await shot(p, '04-workout-rest');
  // overflow check: any element wider than viewport?
  const over = await p.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.className || e.tagName).slice(0, 5));
  console.log('overflow @390:', over);
  await p.click('[data-act="info"]'); await p.waitForTimeout(300); await shot(p, '05-info');
  await p.click('.sheet-x'); await p.click('[data-act="pick"][data-mode="swap"]'); await p.waitForTimeout(300); await shot(p, '06-swap');
  await p.click('.sheet-x'); await p.click('[data-act="minimise"]'); await p.click('[data-act="nav"][data-v="progress"]'); await p.waitForTimeout(300);
  await shot(p, '07-progress', true);
  await p.click('[data-act="nav"][data-v="programs"]'); await shot(p, '08-programs', true);
  await p.click('[data-act="open-program"][data-id="block-1"]'); await p.click('[data-act="dup-program"]'); await p.waitForTimeout(200); await shot(p, '09-builder');
  await p.click('[data-act="cancel-builder"]'); await p.click('[data-act="nav"][data-v="more"]'); await shot(p, '10-more', true);
  // narrow phone
  const n = await page(320, true); await n.click('[data-act="resume"]').catch(() => {}); await n.waitForTimeout(300);
  if (!(await n.$('.wk'))) { await n.click('[data-act="start-session"]'); await n.waitForTimeout(300); }
  await shot(n, '11-workout-320');
  const over2 = await n.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).map(e => e.className || e.tagName).slice(0, 5));
  const repsW = await n.evaluate(() => document.getElementById('in-r').getBoundingClientRect().width);
  console.log('overflow @320:', over2, '| reps input width @320:', repsW);
  console.log('page errors:', errs);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

// 截圖與基本檢查：先在 public/pruning-sim/ 執行 python3 -m http.server 8765
const { chromium } = require('playwright');
const path = require('path');
const BASE = 'http://localhost:8765/index.html';
const OUT = path.join(__dirname, 'shots');
const errors = [];
function hook(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
}
async function overflow(page, tag) {
  const r = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  console.log('scrollWidth', tag, r.join('/'), r[0] <= r[1] ? 'ok' : 'OVERFLOW');
  if (r[0] > r[1]) errors.push('overflow ' + tag);
}
async function startField(page, id, seed) {
  await page.goto(BASE + '#home'); await page.waitForSelector('.scn');
  await page.evaluate(([i, s]) => window.OCApp.start(i, s), [id, seed]);
  await page.waitForSelector('#screen-field:not([hidden])');
  await page.waitForTimeout(500);
}
async function clickBranch(page, pred, tweak) {
  const pt = await page.evaluate((predSrc) => {
    const A = window.OCApp, segs = A.renderer.segs, tree = A.S.tree;
    const f = new Function('b', 'return ' + predSrc);
    const c = segs.filter(s => { const b = tree.branches.get(s.id); return b && f(b); });
    if (!c.length) return null;
    const s = c[Math.floor(c.length / 3)];
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.left + (s.x0 + s.x1) / 2, y: r.top + (s.y0 + s.y1) / 2 };
  }, pred);
  if (!pt) return false;
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(150);
  return true;
}
(async () => {
  const browser = await chromium.launch();
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  let page = await ctx.newPage(); hook(page, 'desktop');
  await page.goto(BASE + '#home'); await page.waitForSelector('.scn'); await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + '/home.png' });
  await overflow(page, 'home');

  await startField(page, 'mature', 20240);
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/field-desktop.png' });
  await overflow(page, 'field');

  // 選取一根枝
  await clickBranch(page, "b.order===2 && b.health==='healthy' && b.leaf>0");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/field-selected.png' });

  // 剪幾刀：點兩下同一位置
  async function cutOne(pred) {
    if (!(await clickBranch(page, pred))) return;
    const t = await page.evaluate(() => window.OCApp.S.selected);
    if (!t) return;
    const pt = await page.evaluate(() => { const S = window.OCApp.S, s = window.OCApp.renderer.segs.filter(x => x.id === S.selected.id)[0]; const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left + s.x0 + (s.x1 - s.x0) * S.selected.t, y: r.top + s.y0 + (s.y1 - s.y0) * S.selected.t }; });
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(150);
  }
  await page.evaluate(() => document.getElementById('btn-hints').click());
  await cutOne("b.flags.indexOf('inward')>=0");
  await cutOne("b.flags.indexOf('crossing')>=0");
  await cutOne("b.flags.indexOf('dead')>=0 && b.order>=2");
  await cutOne("b.flags.indexOf('waterSprout')>=0");
  await page.waitForTimeout(400);
  console.log('log after cuts', await page.evaluate(() => window.OCApp.S.tree.log.length));
  await page.screenshot({ path: OUT + '/field-cuts.png' });

  async function runYear() {
    await page.click('#btn-advance');
    await page.waitForTimeout(1500);
    const skip = await page.$('#btn-skip:not([hidden])'); if (skip) await skip.click();
    await page.waitForSelector('.modal-box', { timeout: 8000 });
    await page.waitForTimeout(300);
  }
  await runYear();
  await page.screenshot({ path: OUT + '/year-result.png' });
  await overflow(page, 'year-modal');
  for (let y = 2; y <= 5; y++) {
    await page.click('.modal-actions .primary'); await page.waitForTimeout(300);
    await cutOne("b.order>=3 && b.health==='healthy'");
    await runYear();
  }
  await page.click('.modal-actions .primary'); await page.waitForSelector('.grade'); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/final.png' });
  await overflow(page, 'final');
  await page.evaluate(() => document.getElementById('modal-root').querySelector('.btn:not(.primary)') && 0);
  // 關閉彈窗
  await page.evaluate(() => { const r = document.getElementById('modal-root'); r.innerHTML = ''; r.hidden = true; document.body.classList.remove('modal-open'); });
  await page.goto(BASE + '#notes'); await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + '/notes.png' });
  await page.goto(BASE + '#guide'); await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + '/guide.png', fullPage: true });
  await overflow(page, 'guide');
  await page.goto(BASE + '#sources'); await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + '/sources.png', fullPage: false });
  await overflow(page, 'sources');
  await page.goto(BASE + '#field'); await page.waitForTimeout(300);

  // 其他情境
  for (const id of ['young', 'early', 'old']) {
    await startField(page, id, 777);
    await page.screenshot({ path: OUT + '/sc-' + id + '.png' });
  }
  await page.evaluate(() => document.getElementById('view-top').click()); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/sc-old-top.png' });
  await page.evaluate(() => document.getElementById('ov-light').click()); await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('view-side').click()); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/sc-old-light.png' });
  await ctx.close();

  // 手機
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page = await ctx.newPage(); hook(page, 'mobile');
  await page.goto(BASE + '#home'); await page.waitForSelector('.scn'); await overflow(page, 'm-home');
  await page.screenshot({ path: OUT + '/home-mobile.png' });
  await startField(page, 'mature', 20240);
  await page.screenshot({ path: OUT + '/field-mobile.png' });
  await overflow(page, 'm-field');
  await page.screenshot({ path: OUT + '/field-mobile-full.png', fullPage: true });
  const pt = await page.evaluate(() => { const A = window.OCApp, tree = A.S.tree; const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order === 2 && b.leaf > 0; }); const s = c[5]; const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left + (s.x0 + s.x1) / 2, y: r.top + (s.y0 + s.y1) / 2 }; });
  await page.touchscreen.tap(pt.x, pt.y); await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/field-mobile-selected.png' });
  await overflow(page, 'm-field-sel');
  await page.goto(BASE + '#guide'); await page.waitForTimeout(500); await overflow(page, 'm-guide');
  await page.goto(BASE + '#sources'); await page.waitForTimeout(500); await overflow(page, 'm-sources');
  await ctx.close();

  // 深色
  ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  page = await ctx.newPage(); hook(page, 'dark');
  await page.goto(BASE + '#home'); await page.waitForSelector('.scn'); await page.screenshot({ path: OUT + '/home-dark.png' });
  await startField(page, 'mature', 20240);
  await clickBranch(page, "b.order===2 && b.health==='healthy' && b.leaf>0");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/field-dark.png' });
  await ctx.close();
  await browser.close();
  console.log('ERRORS:', errors.length); errors.forEach(e => console.log(' -', e));
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

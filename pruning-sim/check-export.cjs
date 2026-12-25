// 匯出／匯入／結果圖檢查：先在 dist/ 執行 python3 -m http.server 8767
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8767/pruning-sim/';
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const errors = [], results = [];
function ok(name, cond, extra) { results.push([name, !!cond]); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); }
function hook(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
}
async function cutOne(page) {
  const pt = await page.evaluate(() => {
    const A = window.OCApp, tree = A.S.tree;
    const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order >= 2 && b.length > 10 && s.my > 190 && s.mx < window.innerWidth - 430 && s.my < window.innerHeight - 150; });
    if (!c.length) return null;
    const s = c[Math.floor(c.length / 2)];
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.left + s.mx, y: r.top + s.my, id: s.id };
  });
  await page.evaluate(id => window.OCApp.selectBranch(id, 0.05), pt.id); await page.waitForTimeout(200);
  await page.locator('#ip-cut').click(); await page.waitForTimeout(150);
}
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage(); hook(page, 'A');
  // headless Chromium 對中文下載檔名會回報 'download'，改在頁面端記錄 a.download 屬性
  await page.addInitScript(() => { window.__dl = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); return c.call(this); }; });
  const lastName = async () => (await page.evaluate(() => window.__dl)).slice(-1)[0];
  await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card');
  await page.evaluate(() => window.OCApp.start('mature', 4242));
  await page.waitForSelector('#screen-field:not([hidden])'); await page.waitForTimeout(700);
  for (let i = 0; i < 3; i++) await cutOne(page);
  ok('剪 3 刀', await page.evaluate(() => window.OCApp.S.tree.log.length) === 3);
  for (let y = 1; y <= 5; y++) {
    await page.click('#btn-advance');
    await page.waitForSelector('#btn-skip', { state: 'visible' }); await page.click('#btn-skip');
    await page.waitForSelector('.ycard');
    if (y < 5) { await page.getByRole('button', { name: '下一個冬天' }).click(); await page.waitForTimeout(200); }
    else await page.getByRole('button', { name: '看五年結算' }).click();
  }
  await page.waitForSelector('.fcard');
  await page.waitForTimeout(300);
  let [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.fcard').getByRole('button', { name: '下載結果圖' }).click()]);
  const png = path.join(OUT, 'result.png'); await dl.saveAs(png);
  const sz = fs.statSync(png).size;
  ok('結果圖 > 50KB', sz > 50 * 1024, sz + ' bytes');
  ok('結果圖檔名', /^油茶五年計畫_結果_.+_\d{8}\.png$/.test(await lastName()), await lastName());
  await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = '#notes'; });
  await page.waitForSelector('#ex-title'); await page.waitForTimeout(500);
  ok('筆記頁完成五年也有結果圖按鈕', await page.getByRole('button', { name: '下載結果圖' }).count() === 1);
  [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下載表格（CSV）' }).click()]);
  const csvP = path.join(OUT, 'notes.csv'); await dl.saveAs(csvP);
  ok('CSV 檔名', /^油茶五年計畫_.+_\d{8}\.csv$/.test(await lastName()), await lastName());
  const csvB = fs.readFileSync(csvP);
  ok('CSV BOM', csvB[0] === 0xEF && csvB[1] === 0xBB && csvB[2] === 0xBF);
  const csv = csvB.toString('utf8').replace(/^﻿/, '');
  const lines = csv.split('\r\n').filter(Boolean);
  ok('CSV 6 列', lines.length === 6, String(lines.length));
  ok('CSV 無 NaN/undefined', !/NaN|undefined/.test(csv));
  ok('CSV 欄數一致(31：24 欄＋剪枝分、樹況分、年度得分＋園地朝向、三個部位的花芽)', lines.every(l => l.split(',').length === 31), lines[0]);
  ok('CSV 新欄位有數字', /剪枝分,樹況分,年度得分,園地朝向,向陽側花芽,背陽側花芽,內膛花芽$/.test(lines[0]) && lines.slice(1).every(l => /,\d+,\d+,\d+,(平地|向陽坡|背陽坡),\d+,\d+,\d+$/.test(l)), lines[1]);
  console.log(lines.slice(0, 3).join('\n'));
  [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下載備份（JSON）' }).click()]);
  const jsonP = path.join(OUT, 'backup.json'); await dl.saveAs(jsonP);
  const bj = JSON.parse(fs.readFileSync(jsonP, 'utf8'));
  ok('JSON 檔名', /^油茶五年計畫_備份_\d{8}\.json$/.test(await lastName()), await lastName());
  ok('JSON app/format', bj.app === 'oc-pruning-sim' && bj.format === 1 && bj.save && bj.save.tree.history.length === 5 && !isNaN(Date.parse(bj.exportedAt)));
  await page.screenshot({ path: path.join(OUT, 'notes-1280.png'), fullPage: true });

  // 已有紀錄時匯入 → 頁內確認
  await page.setInputFiles('#ex-file', jsonP); await page.waitForTimeout(300);
  ok('已有紀錄：出現確認區塊', await page.locator('#ex-confirm:not([hidden])').count() === 1 && await page.getByRole('button', { name: '取代' }).count() === 1);
  await page.screenshot({ path: path.join(OUT, 'notes-confirm.png') });
  await page.getByRole('button', { name: '取消' }).click();
  ok('取消後確認區塊關閉', await page.locator('#ex-confirm:not([hidden])').count() === 0);
  await page.setInputFiles('#ex-file', jsonP); await page.waitForTimeout(200);
  await page.getByRole('button', { name: '取代' }).click(); await page.waitForTimeout(400);
  ok('取代後顯示已匯入', (await page.locator('#ex-msg').textContent()).includes('已匯入'));
  // 錯誤檔
  const bad = path.join(OUT, 'bad.json'); fs.writeFileSync(bad, '{"a":1}');
  await page.setInputFiles('#ex-file', bad); await page.waitForTimeout(300);
  const errTxt = await page.locator('#ex-msg').textContent();
  ok('錯誤 JSON 顯示訊息', /不是油茶五年計畫的備份檔/.test(errTxt), errTxt);
  const bad2 = path.join(OUT, 'bad2.json'); fs.writeFileSync(bad2, 'not json');
  await page.setInputFiles('#ex-file', bad2); await page.waitForTimeout(300);
  ok('非 JSON 顯示訊息', /不是有效的 JSON/.test(await page.locator('#ex-msg').textContent()));
  // #sources
  await page.goto(BASE + '#sources'); await page.waitForTimeout(500);
  ok('#sources 導回 #home', new URL(page.url()).hash === '#home');
  ok('頁面無 #sources 連結', await page.evaluate(() => document.querySelectorAll('a[href="#sources"]').length) === 0);
  ok('沒有 screen-sources', await page.evaluate(() => !document.getElementById('screen-sources')));
  await ctx.close();

  // 全新 context 匯入
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true });
  const p2 = await ctx2.newPage(); hook(p2, 'B');
  await p2.goto(BASE + '#notes'); await p2.waitForSelector('#ex-title');
  ok('空白：下載按鈕停用', await p2.getByRole('button', { name: '下載表格（CSV）' }).isDisabled() && await p2.getByRole('button', { name: '下載備份（JSON）' }).isDisabled());
  ok('空白：說明文字', (await p2.locator('.ex-block').textContent()).includes('推進至少一年後就能下載'));
  await p2.screenshot({ path: path.join(OUT, 'notes-empty.png') });
  await p2.setInputFiles('#ex-file', jsonP); await p2.waitForTimeout(600);
  ok('空白匯入：無確認區塊', await p2.locator('#ex-confirm:not([hidden])').count() === 0);
  ok('匯入後顯示已匯入', (await p2.locator('#ex-msg').textContent()).includes('已匯入'));
  ok('筆記表 5 年', await p2.locator('.tbl tbody tr').count() === 5);
  ok('oc.save 已寫入', await p2.evaluate(() => !!JSON.parse(localStorage.getItem('oc.save')).tree.history.length));
  await p2.reload(); await p2.waitForSelector('#ex-title'); await p2.waitForTimeout(500);
  ok('重新整理後仍有 5 年', await p2.locator('.tbl tbody tr').count() === 5);
  await p2.screenshot({ path: path.join(OUT, 'notes-1280-imported.png'), fullPage: true });
  await ctx2.close();

  // 手機
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, acceptDownloads: true });
  const p3 = await ctx3.newPage(); hook(p3, 'C');
  await p3.goto(BASE + '#notes'); await p3.waitForSelector('#ex-title');
  await p3.setInputFiles('#ex-file', jsonP); await p3.waitForTimeout(600);
  await p3.screenshot({ path: path.join(OUT, 'notes-390.png'), fullPage: true });
  const ov = await p3.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  ok('手機無橫向捲動', ov[0] <= ov[1], ov.join('/'));
  await ctx3.close();
  await browser.close();
  ok('pageerror/console error = 0', errors.length === 0, errors.join(' | '));
  const fail = results.filter(r => !r[1]).length;
  console.log(fail ? fail + ' FAILED' : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

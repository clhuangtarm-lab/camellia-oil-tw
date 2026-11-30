// 遊戲流程驗收（GAME-DESIGN §11、§5.1）：先在 dist/ 執行 python3 -m http.server 8768
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8768/pruning-sim/';
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const errors = [], results = [];
function ok(name, cond, extra) { results.push([name, !!cond]); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); }
function hook(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, 'game-' + name + '.png') });
const textLen = page => page.evaluate(() => document.body.innerText.replace(/\s/g, '').length);
const noCodes = page => page.evaluate(() => !/\b[SR]\d{2}\b/.test(document.body.innerText));
const overflow = async (page, tag) => {
  const r = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, document.body.scrollWidth]);
  ok('無水平捲動 ' + tag, r[0] <= r[1] && r[2] <= r[1], r.join('/'));
};
// 從畫面上挑 n 根可剪的枝，點選後按「剪」
async function cutSome(page, n) {
  for (let k = 0; k < n; k++) {
    const before = await page.evaluate(() => window.OCApp.S.tree.log.length);
    for (let attempt = 0; attempt < 8; attempt++) {
      const pt = await page.evaluate(([skip]) => {
        const A = window.OCApp, tree = A.S.tree;
        const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order >= 2 && b.length > 25 && b.health !== 'dead' && b.leaf > 0.5; });
        if (!c.length) return null;
        const s = c[(skip * 7 + 3) % c.length];
        return { x: s.mx, y: s.my };
      }, [attempt + k * 3]);
      if (!pt) break;
      await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(120);
      if (await page.locator('#cut-fab:not([hidden])').count()) { await page.click('#cut-fab'); await page.waitForTimeout(150); }
      if ((await page.evaluate(() => window.OCApp.S.tree.log.length)) > before) break;
    }
  }
}
async function playYear(page, speed) {
  await page.click('#btn-advance');
  await page.waitForSelector('#speed:not([hidden])');
  if (speed) await page.click('#speed [data-sp="' + speed + '"]');
}
(async () => {
  const browser = await chromium.launch();

  // ================= 桌面主流程 =================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage(); hook(page, 'D');
  await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card'); await page.waitForTimeout(1200);
  await shot(page, 'home-desktop');
  ok('開場：免責聲明一行', (await page.locator('.foot-line').textContent()).length > 6);
  ok('開場：無 S##/R## 代號', await noCodes(page));
  await overflow(page, '開場 1280');

  // ---- §5.1 聲音 ----
  ok('音訊：OC.audio 存在且 AudioContext 已建立', await page.evaluate(() => !!window.OC.audio && window.OC.audio.status().state !== 'none'));
  await page.mouse.click(60, 400); await page.waitForTimeout(500);
  ok("音訊：點一下空白處後 AudioContext 為 'running'", await page.evaluate(() => window.OC.audio.status().state) === 'running', await page.evaluate(() => window.OC.audio.status().state));
  let st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：預設全開（桌面）', st.music && st.ambient && st.sfx && st.mode === 'all' && st.master > 0.7);
  ok('音訊：開場為冬季環境音（冬聲道權重 1）', st.weights[0] === 1);
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 1 下 → 只有環境音', st.mode === 'ambient' && !st.music && st.ambient);
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 2 下 → 靜音且 master 為 0', st.mode === 'mute' && st.master === 0, 'master=' + st.master);
  ok('音訊：狀態寫入 oc.sound', await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('oc.sound')); return o && o.music === false && o.ambient === false && o.sfx === false; }));
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 3 下 → 全部開', st.mode === 'all' && st.master > 0.7);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：切到背景頁面 master 淡出為 0', st.master === 0);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：回到頁面後恢復', st.master > 0.7);
  // 選單三個開關
  await page.click('#btn-menu'); await page.waitForSelector('.menu-box');
  ok('選單：項目齊全', await page.evaluate(() => ['修剪手冊', '研究筆記', '背景音樂', '環境音', '音效', '俯視看樹形', '重新開始', '回到好油品味'].every(t => document.querySelector('.menu-box').innerText.includes(t))));
  await page.click('.menu-box [data-k="music"]'); st = await page.evaluate(() => window.OC.audio.status());
  ok('選單：背景音樂獨立開關', !st.music && st.ambient && st.sfx);
  await page.click('.menu-box [data-k="music"]');
  await page.click('.menu-box .icon-btn');

  // ---- 教學冬天 ----
  await page.click('#btn-tutorial'); await page.waitForSelector('#screen-field:not([hidden])'); await page.waitForTimeout(900);
  ok('教學：步驟 1 有教練字幕與手指', (await page.locator('#coach-text').textContent()).includes('枯枝') && await page.locator('#finger:not([hidden])').count() === 1);
  ok('教學：過一年在步驟 4 前停用', await page.locator('#btn-advance').isDisabled());
  await shot(page, 'tutorial-1');
  async function tutClick(step, tpos) {
    const pt = await page.evaluate(([i, t]) => { const T = window.OCApp.S.tutorial; const id = [0, T.ids.dead, T.ids.ws, T.ids.outer][i]; const p = window.OCApp.renderer.pointAt(id, t); return p ? { x: p.x, y: p.y } : null; }, [step, tpos]);
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(250);
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(1200);
  }
  await tutClick(1, 0.4);
  ok('教學：剪枯枝後進入步驟 2', await page.evaluate(() => window.OCApp.S.tutorial.step) === 2);
  await tutClick(2, 0.07);
  ok('教學：疏剪徒長枝後進入步驟 3', await page.evaluate(() => window.OCApp.S.tutorial.step) === 3);
  await tutClick(3, 0.5);
  ok('教學：短截後進入步驟 4', await page.evaluate(() => window.OCApp.S.tutorial.step) === 4);
  ok('教學：步驟 4 過一年可按', !(await page.locator('#btn-advance').isDisabled()));
  await page.click('#btn-advance', { force: true }); await page.waitForSelector('#btn-skip', { state: 'visible' }); await page.waitForTimeout(500);
  await page.click('#btn-skip'); await page.waitForSelector('.ycard');
  ok('教學：年度小卡按鈕「接下來自己來！」', (await page.locator('#yc-next').textContent()).includes('接下來自己來'));
  await page.click('#yc-next'); await page.waitForTimeout(500);
  ok('教學：完成後回選樹且記錄 oc.tutorialDone', new URL(page.url()).hash === '#home' && await page.evaluate(() => localStorage.getItem('oc.tutorialDone') === '1'));

  // ---- 難度與提示 ----
  async function diffCheck(diff) {
    await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card');
    await page.click('.tree-card[data-scn="mature"]'); await page.click('.diff [data-diff="' + diff + '"]'); await page.click('#btn-go');
    await page.waitForSelector('#screen-field:not([hidden])'); await page.waitForTimeout(500);
    return page.evaluate(() => ({ glow: window.OCApp.S.glow.size, ring: document.getElementById('ring-pct').textContent, allOk: [...window.OCApp.S.glow].every(id => { const b = window.OCApp.S.tree.branches.get(id); return b.flags.includes('dead') || b.flags.includes('waterSprout'); }) }));
  }
  let d = await diffCheck('easy'); ok('難度輕鬆：有提示光暈（≤15）', d.glow > 0 && d.glow <= 15, String(d.glow));
  d = await diffCheck('hard'); ok('難度挑戰：無提示、環內不顯示數字', d.glow === 0 && d.ring === '', JSON.stringify(d));
  d = await diffCheck('normal'); ok('難度一般：只標枯枝與徒長枝', d.allOk, String(d.glow));

  // ---- 曲線命中測試 ----
  const hit = await page.evaluate(() => {
    const A = window.OCApp, tree = A.S.tree; let n = 0, good = 0;
    A.renderer.segs.filter(s => tree.branches.get(s.id).order >= 1).forEach((s, i) => {
      if (i % 3) return; const p = A.renderer.pointAt(s.id, 0.5); if (!p) return; n++;
      const h = A.renderer.hitTest(p.x, p.y, false); if (h && h.id === s.id) good++;
    });
    return [good, n];
  });
  ok('命中測試：彎曲枝條取樣點命中自己 ≥ 70%', hit[1] > 5 && hit[0] / hit[1] >= 0.7, hit.join('/'));

  // ---- 正式遊戲：成年樹、一般、每年 2 刀、快速播放 ----
  const pruneLen0 = await (async () => { await cutSome(page, 2); await page.waitForTimeout(300); return textLen(page); })();
  await shot(page, 'winter-cut');
  ok('字數：修剪畫面 ≤ 80', pruneLen0 <= 80, pruneLen0 + ' 字');
  ok('修剪畫面：無代號', await noCodes(page));
  // 選取中截圖
  await page.evaluate(() => { const A = window.OCApp; A.S.selected = null; });
  await cutSome(page, 0);
  const sel = await page.evaluate(() => { const A = window.OCApp, tree = A.S.tree; const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order >= 2 && b.length > 30 && b.health !== 'dead' && b.leaf > 0.5; }); const s = c[5 % c.length]; return { x: s.mx, y: s.my }; });
  await page.mouse.click(sel.x, sel.y); await page.waitForTimeout(400);
  await shot(page, 'winter-selected');
  ok('選取枝條：出現「剪」按鈕', await page.locator('#cut-fab:not([hidden])').count() === 1);
  await page.mouse.click(10, 300); await page.waitForTimeout(200);
  ok('點空白取消選取', await page.evaluate(() => window.OCApp.S.selected === null));
  // 資訊泡泡（滑鼠停留）
  await page.mouse.move(sel.x - 40, sel.y - 40); await page.mouse.move(sel.x, sel.y); await page.waitForTimeout(900);
  const bub = await page.evaluate(() => { const b = document.getElementById('bubble'); return b.hidden ? null : b.innerText.replace(/\s/g, ''); });
  ok('資訊泡泡：懸停 0.6 秒顯示，≤ 30 字且無代號', bub && bub.length <= 30 && !/[SR]\d{2}/.test(bub), String(bub));
  await shot(page, 'winter-bubble');
  await page.mouse.move(5, 5);
  // 復原
  const l1 = await page.evaluate(() => window.OCApp.S.tree.log.length);
  await page.click('#btn-undo'); await page.waitForTimeout(500);
  ok('復原', await page.evaluate(() => window.OCApp.S.tree.log.length) === l1 - 1);
  await cutSome(page, 1);
  // 量高度、光照
  await page.click('#btn-height'); await page.waitForTimeout(300); await shot(page, 'height'); await page.click('#btn-height');
  await page.click('#btn-light'); await page.waitForTimeout(300); await shot(page, 'light'); await page.click('#btn-light');

  let fps = null, momentShot = false, springShot = false, autumnShot = false, cardLen = 0, playLen = 0, cardShot = false;
  for (let y = 1; y <= 5; y++) {
    if (y > 1) await cutSome(page, 2);
    await page.click('#btn-advance'); await page.waitForSelector('#speed:not([hidden])');
    if (y === 2) { // 中速量 fps 與字數
      await page.waitForTimeout(500);
      playLen = await textLen(page);
      fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); })(); }));
      await page.click('#speed [data-sp="fast"]');
    } else await page.click('#speed [data-sp="fast"]');
    const t0 = Date.now();
    while (await page.locator('.ycard').count() === 0 && Date.now() - t0 < 40000) {
      const pr = await page.evaluate(() => window.OCApp.S.pb ? window.OCApp.S.pb.p : null);
      if (!momentShot && await page.locator('#moment:not([hidden])').count()) { await page.waitForTimeout(150); await shot(page, 'moment'); momentShot = true; }
      if (!springShot && pr != null && pr > 0.1 && pr < 0.25) { await shot(page, 'spring'); springShot = true; }
      if (!autumnShot && pr != null && pr > 0.55 && pr < 0.7) { await shot(page, 'autumn'); autumnShot = true; }
      await page.waitForTimeout(80);
    }
    await page.waitForSelector('.ycard'); await page.waitForTimeout(1100);
    if (y === 1) { cardLen = await textLen(page); await shot(page, 'yearcard'); cardShot = true; ok('年度小卡：無代號', await noCodes(page)); ok('年度小卡：寬度 ≤ 360', await page.evaluate(() => document.querySelector('.ycard').getBoundingClientRect().width <= 360.5)); await overflow(page, '年度小卡'); }
    if (y < 5) await page.click('#yc-next'); else await page.getByRole('button', { name: '看五年結算' }).click();
    await page.waitForTimeout(250);
  }
  ok('字數：播放畫面 ≤ 80', playLen > 0 && playLen <= 80, playLen + ' 字');
  ok('字數：年度小卡畫面 ≤ 80', cardLen > 0 && cardLen <= 80, cardLen + ' 字');
  ok('效能：1280×800 播放 rAF 平均 ≥ 45 fps', fps >= 45, fps ? fps.toFixed(1) + ' fps' : 'n/a');
  ok('截圖：春、秋播放、重點時刻', springShot && autumnShot, 'moment=' + momentShot);
  await page.waitForSelector('.fcard'); await page.waitForTimeout(500);
  await shot(page, 'final');
  const fin = await page.evaluate(() => ({ score: +document.getElementById('fc-score').textContent, title: document.getElementById('fc-title').textContent, stars: document.querySelectorAll('.fc-stars .star.on').length }));
  const expectTitle = fin.score >= 80 ? '油茶職人' : fin.score >= 65 ? '修剪好手' : fin.score >= 50 ? '田間學徒' : '油茶新手';
  ok('結算：分數 0–100、頭銜符合門檻、星等 1–3', fin.score >= 0 && fin.score <= 100 && fin.title === expectTitle && fin.stars >= 1 && fin.stars <= 3, JSON.stringify(fin));
  ok('結算：oc.best 已記錄', await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('oc.best') || '{}'); return typeof b['mature:normal'] === 'number'; }));
  ok('結算：免責聲明', (await page.locator('.fcard').textContent()).includes('教育用相對指數'));
  ok('結算：無代號', await noCodes(page));
  await overflow(page, '結算 1280');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.fcard').getByRole('button', { name: '下載結果圖' }).click()]);
  const png = path.join(OUT, 'game-result.png'); await dl.saveAs(png);
  ok('下載結果圖 > 50KB', fs.statSync(png).size > 50 * 1024, fs.statSync(png).size + ' bytes');

  // ---- 回顧 ----
  await page.getByRole('button', { name: '為什麼會這樣？' }).click(); await page.waitForSelector('#screen-review:not([hidden])');
  await page.locator('.rv-cell[data-year="3"]').click(); await page.waitForTimeout(300);
  const rv = await page.locator('#rv-detail').innerText();
  ok('回顧：點第 3 年顯示該年內容', rv.includes('第 3 年冬') && rv.includes('學到的事'), rv.slice(0, 40).replace(/\n/g, ' '));
  ok('回顧：無代號', await noCodes(page));
  await shot(page, 'review');
  await overflow(page, '回顧 1280');
  await page.locator('.rv-cell[data-year="next"]').click(); await page.waitForTimeout(200);
  ok('回顧：最後一頁「下次可以試試」', (await page.locator('#rv-detail').innerText()).includes('下次可以試試'));
  await page.getByRole('button', { name: '回到結算' }).click(); await page.waitForSelector('.fcard');

  // ---- 手冊與筆記沒有內部代碼 ----
  await page.goto(BASE + '#guide'); await page.waitForSelector('#guide-body h2'); await page.waitForTimeout(400);
  ok('手冊：無 S##/R## 代號', await noCodes(page));
  ok('手冊：技術參考值表沒有來源欄', await page.evaluate(() => [...document.querySelectorAll('#guide-body .tbl')].every(t => !t.innerText.includes('來源'))));
  ok('手冊：無 .rule-ref', await page.locator('.rule-ref').count() === 0);
  await overflow(page, '手冊 1280');
  await page.goto(BASE + '#notes'); await page.waitForSelector('#ex-title'); await page.waitForTimeout(400);
  ok('筆記：無 S##/R## 代號', await noCodes(page));
  await overflow(page, '筆記 1280');
  await ctx.close();

  // ================= 手機 390×844 =================
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const m = await mctx.newPage(); hook(m, 'M');
  await m.goto(BASE + '#home'); await m.waitForSelector('.tree-card'); await m.waitForTimeout(1200);
  await shot(m, 'home-mobile'); await overflow(m, '開場 390');
  ok('手機：開場預設全開（桌面預設）', await m.evaluate(() => window.OC.audio.status().mode) === 'all');
  await m.tap('.tree-card[data-scn="mature"]'); await m.tap('#btn-go'); await m.waitForSelector('#screen-field:not([hidden])'); await m.waitForTimeout(800);
  await overflow(m, '修剪 390');
  const pt = await m.evaluate(() => { const A = window.OCApp, tree = A.S.tree; const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order >= 2 && b.length > 30 && b.health !== 'dead' && b.leaf > 0.5; }); const s = c[4 % c.length]; return { x: s.mx, y: s.my }; });
  await m.touchscreen.tap(pt.x, pt.y); await m.waitForTimeout(400);
  await shot(m, 'pruning-mobile');
  const sizes = await m.evaluate(() => ['#btn-undo', '#btn-advance', '#cut-fab', '#btn-height', '#btn-light', '#btn-sound', '#btn-menu', '#ring'].map(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return [q, Math.round(Math.min(r.width, r.height)), e.hidden]; }));
  ok('手機：觸控區 ≥ 44px', sizes.every(s => s[1] >= 44), JSON.stringify(sizes.filter(s => s[1] < 44)));
  await m.tap('#cut-fab'); await m.waitForTimeout(300);
  ok('手機：點選後剪下', await m.evaluate(() => window.OCApp.S.tree.log.length) === 1);
  // 長按泡泡
  const pt2 = await m.evaluate(() => { const A = window.OCApp, tree = A.S.tree; const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); return b && b.order >= 2 && b.length > 30 && b.health !== 'dead'; }); const s = c[2 % c.length]; return { x: s.mx, y: s.my }; });
  const cdp = await mctx.newCDPSession(m);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt2.x, y: pt2.y }] }); await m.waitForTimeout(700);
  const mb = await m.evaluate(() => !document.getElementById('bubble').hidden);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  ok('手機：長按枝條出現資訊泡泡', mb);
  await m.waitForTimeout(1800);
  await m.tap('#btn-advance'); await m.waitForSelector('#speed:not([hidden])'); await m.tap('#speed [data-sp="fast"]'); await m.waitForTimeout(1500);
  await shot(m, 'playback-mobile'); await overflow(m, '播放 390');
  await m.waitForSelector('.ycard', { timeout: 20000 }); await m.waitForTimeout(1100);
  await shot(m, 'yearcard-mobile'); await overflow(m, '年度小卡 390');
  await m.tap('#yc-next'); await m.waitForTimeout(300);
  await m.goto(BASE + '#guide'); await m.waitForSelector('#guide-body h2'); await overflow(m, '手冊 390');
  await m.goto(BASE + '#notes'); await m.waitForSelector('#ex-title'); await overflow(m, '筆記 390');
  await mctx.close();

  // ================= reduced motion =================
  const rctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const r = await rctx.newPage(); hook(r, 'R');
  await r.goto(BASE + '#home'); await r.waitForSelector('.tree-card');
  await r.click('#btn-go'); await r.waitForSelector('#screen-field:not([hidden])'); await r.waitForTimeout(500);
  await cutSome(r, 1);
  ok('減少動態：不產生掉落特效', await r.evaluate(() => !window.OCApp.renderer.busy));
  await r.click('#btn-advance'); await r.waitForSelector('#speed:not([hidden])');
  const states = await r.evaluate(() => new Promise(res => { const seen = new Set(); const t0 = performance.now(); (function f() { const pb = window.OCApp.S.pb; if (pb) seen.add(pb.p); if (performance.now() - t0 < 6500 && pb) requestAnimationFrame(f); else res([...seen]); })(); }));
  ok('減少動態：季節播放只在 4 個節點間切換（淡入）', states.length > 0 && states.length <= 4 && states.every(p => [0.25, 0.5, 0.75, 1].includes(p)), JSON.stringify(states));
  await r.waitForSelector('.ycard', { timeout: 10000 });
  await rctx.close();

  // ================= 開場 AudioContext（自動播放放行參數）=================
  const b2 = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c2 = await b2.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await c2.newPage(); hook(p2, 'A');
  await p2.goto(BASE + '#home'); await p2.waitForSelector('.tree-card'); await p2.waitForTimeout(1200);
  ok("音訊：自動播放放行時載入即為 'running'（開場就有聲音）", await p2.evaluate(() => window.OC.audio.status().state) === 'running');
  await p2.evaluate(() => { const a = window.OC.audio; a.snip(); a.thud(); a.ding(); a.phraseCard(); a.phraseFinal('油茶職人'); a.phraseFinal('油茶新手'); a.setSeason(1.5); a.setSeason(2.5); a.setSeason(3.5); });
  await p2.waitForTimeout(600);
  await b2.close();

  await browser.close();
  ok('pageerror/console error = 0', errors.length === 0, errors.join(' | '));
  const fail = results.filter(x => !x[1]).length;
  console.log(fail ? fail + ' FAILED' : 'ALL PASS (' + results.length + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

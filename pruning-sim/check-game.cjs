// 遊戲流程驗收（GAME-DESIGN §11、§5.1，GAME-DESIGN-v05 §10，以及 GAME-DESIGN-v06 §9、§11）
// 先在 dist/ 執行 python3 -m http.server 8770，或以環境變數 BASE 指定網址
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8770/pruning-sim/';
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const errors = [], results = [];
function ok(name, cond, extra) { results.push([name, !!cond]); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); }
function hook(page, tag) {
  page.on('console', m => { if (m.type() === 'error') errors.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, 'v06-' + name + '.png') });
const textLen = page => page.evaluate(() => document.body.innerText.replace(/\s/g, '').length);
const noCodes = page => page.evaluate(() => !/\b[SR]\d{2}\b/.test(document.body.innerText));
const overflow = async (page, tag) => {
  const r = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, document.body.scrollWidth]);
  ok('無水平捲動 ' + tag, r[0] <= r[1] && r[2] <= r[1], r.join('/'));
};
const sleep = (p, ms) => p.waitForTimeout(ms);
// 離開鈕：可見且最上層（不被遮罩或卡片蓋住）
const exitUsable = page => page.evaluate(() => {
  const b = document.getElementById('btn-exit'); if (!b || b.hidden) return false;
  const r = b.getBoundingClientRect(); if (r.width < 20) return false;
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!(e && e.closest('#btn-exit'));
});
// 從畫面上挑一根可點的枝（避開 HUD）
async function branchPt(page, skip, opts) {
  return page.evaluate(([skip, minLen]) => {
    const A = window.OCApp, tree = A.S.tree, W = window.innerWidth, H = window.innerHeight;
    const stage = document.getElementById('stage');
    const c = A.renderer.segs.filter(s => { const b = tree.branches.get(s.id); if (!(b && b.order >= 2 && b.length > minLen && b.health !== 'dead' && b.leaf > 0.5 && s.my > 190 && s.my < H - 150 && s.mx > 40 && s.mx < W - (W > 900 ? 430 : 60))) return false; const e = document.elementFromPoint(s.mx, s.my); return e === stage; });
    if (!c.length) return null;
    const s = c[(skip * 7 + 3) % c.length];
    return { x: s.mx, y: s.my };
  }, [skip, (opts && opts.minLen) || 25]);
}
const AUDIT = { minFont: 99, minBtn: 999, minMain: 999 };
// v0.6 §9：字級、按鈕尺寸、水平捲動、主要按鈕在視窗內
async function audit(page, tag, o) {
  const r = await page.evaluate(() => {
    const vis = el => { const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const small = [], para = [], btn = [], main = [], out = [];
    let minFont = 99, minBtn = 999, minMain = 999;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent.trim(); if (!t) continue; const el = n.parentElement;
      if (!el || el.closest('script,style,canvas,noscript,[hidden]') || el.closest('.tiny') || !vis(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize); minFont = Math.min(minFont, fs);
      if (fs < 15) small.push(t.slice(0, 12) + ' ' + fs);
    }
    document.querySelectorAll('p').forEach(el => { if (el.closest('[hidden]') || el.closest('.tiny') || el.classList.contains('tiny') || !vis(el) || !el.textContent.trim()) return; const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 16) para.push(el.textContent.trim().slice(0, 12) + ' ' + fs); });
    document.querySelectorAll('button, a[href], summary').forEach(el => {
      if (el.closest('[hidden]') || el.closest('#tut-blk') || !vis(el)) return;
      const r = el.getBoundingClientRect(), m = Math.min(r.width, r.height); minBtn = Math.min(minBtn, m);
      if (m < 47.5) btn.push((el.id || el.textContent.trim().slice(0, 8)) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
    });
    const W = window.innerWidth, H = window.innerHeight;
    ['btn-advance', 'ip-cut', 'btn-next', 'btn-go', 'yc-next', 'btn-pause', 'tut-next', 'fc-why', 'btn-undo'].forEach(id => {
      const el = document.getElementById(id); if (!el || el.closest('[hidden]') || !vis(el)) return;
      const r = el.getBoundingClientRect(); minMain = Math.min(minMain, r.height);
      if (id !== 'btn-undo' && id !== 'tut-next' && r.height < 55.5) main.push(id + ' h=' + Math.round(r.height));
      if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.push(id + ' 超出視窗');
    });
    return { small, para, btn, main, out, minFont, minBtn, minMain, sw: document.documentElement.scrollWidth, W };
  });
  AUDIT.minFont = Math.min(AUDIT.minFont, r.minFont); AUDIT.minBtn = Math.min(AUDIT.minBtn, r.minBtn); if (r.minMain < 999) AUDIT.minMain = Math.min(AUDIT.minMain, r.minMain);
  ok(tag + '：可見文字 ≥ 15px（最小 ' + r.minFont + '）', r.small.length === 0, r.small.slice(0, 6).join(' | '));
  ok(tag + '：內文段落 ≥ 16px', r.para.length === 0, r.para.slice(0, 6).join(' | '));
  ok(tag + '：按鈕／連結寬高 ≥ 48px（最小 ' + Math.round(r.minBtn) + '）', r.btn.length === 0, r.btn.slice(0, 8).join(' | '));
  ok(tag + '：主要按鈕高度 ≥ 56px 且在視窗內', r.main.length === 0 && r.out.length === 0, r.main.concat(r.out).join(' | '));
  ok(tag + '：無水平捲動', r.sw <= r.W, r.sw + '/' + r.W);
}
async function cutSome(page, n) {
  for (let k = 0; k < n; k++) {
    const before = await page.evaluate(() => window.OCApp.S.tree.log.length);
    for (let attempt = 0; attempt < 8; attempt++) {
      const pt = await branchPt(page, attempt + k * 3);
      if (!pt) break;
      await page.mouse.click(pt.x, pt.y); await sleep(page, 150);
      if (await page.locator('#ip-cut:not([disabled])').count()) { await page.click('#ip-cut'); await sleep(page, 200); }
      if ((await page.evaluate(() => window.OCApp.S.tree.log.length)) > before) break;
    }
  }
}
async function playYear(page, speed) {
  await page.click('#btn-advance');
  await page.waitForSelector('#speed:not([hidden])');
  if (speed) await page.click('#speed [data-sp="' + speed + '"]');
}
async function freshHome(page) { await page.goto('about:blank'); await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card'); }
async function startGame(page, scn, diff) {
  await page.click('.tree-card[data-scn="' + scn + '"]'); await page.click('.diff [data-diff="' + diff + '"]'); await page.click('#btn-go');
  await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 600);
}

(async () => {
  const browser = await chromium.launch();

  // ================= 桌面主流程 =================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage(); hook(page, 'D');
  await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card'); await sleep(page, 1200);
  await shot(page, 'home-desktop');
  ok('開場：免責聲明一行', (await page.locator('.foot-line').textContent()).length > 6);
  ok('開場：無 S##/R## 代號', await noCodes(page));
  ok('開場：最上方主要按鈕「第一次玩？先練習一個冬天」', (await page.locator('.panel > :first-child').textContent()).includes('先練習一個冬天') && await page.evaluate(() => getComputedStyle(document.getElementById('btn-tutorial')).backgroundColor) === 'rgb(79, 107, 58)');
  ok('開場：未練習時「下田」旁有小字「建議先練習」', (await page.locator('#go-note').textContent()).includes('建議先練習'));
  await overflow(page, '開場 1280');
  await audit(page, '桌面 開場');
  ok('--fs-base 預設 16px', await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs-base').trim()) === '16px');

  // ---- §5.1 聲音 ----
  ok('音訊：OC.audio 存在且 AudioContext 已建立', await page.evaluate(() => !!window.OC.audio && window.OC.audio.status().state !== 'none'));
  await page.mouse.click(60, 400); await sleep(page, 500);
  ok("音訊：點一下空白處後 AudioContext 為 'running'", await page.evaluate(() => window.OC.audio.status().state) === 'running');
  let st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：預設全開（桌面）', st.music && st.ambient && st.sfx && st.mode === 'all' && st.master > 0.7);
  ok('音訊：開場為冬季環境音（冬聲道權重 1）', st.weights[0] === 1);
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 1 下 → 只有環境音', st.mode === 'ambient' && !st.music && st.ambient);
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 2 下 → 靜音且 master 為 0', st.mode === 'mute' && st.master === 0, 'master=' + st.master);
  await page.click('#btn-sound'); st = await page.evaluate(() => window.OC.audio.status());
  ok('音訊：喇叭第 3 下 → 全部開', st.mode === 'all' && st.master > 0.7);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok('音訊：切到背景頁面 master 淡出為 0', (await page.evaluate(() => window.OC.audio.status())).master === 0);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok('音訊：回到頁面後恢復', (await page.evaluate(() => window.OC.audio.status())).master > 0.7);
  await page.click('#btn-menu'); await page.waitForSelector('.menu-box');
  ok('選單（開場）：項目齊全', await page.evaluate(() => ['再看一次教學', '手冊', '研究筆記', '背景音樂', '環境音', '音效', '回到好油品味'].every(t => document.querySelector('.menu-box').innerText.includes(t))));
  ok('選單：已移除俯視', await page.evaluate(() => !document.querySelector('.menu-box').innerText.includes('俯視')));
  await page.click('.menu-box [data-k="music"]'); st = await page.evaluate(() => window.OC.audio.status());
  ok('選單：背景音樂獨立開關', !st.music && st.ambient && st.sfx);
  await page.click('.menu-box [data-k="music"]');
  await page.click('.menu-box .menu-x');

  // ---- §2 焦點式教學（9 步）----
  await page.click('#btn-tutorial'); await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 900);
  const tutInfo = () => page.evaluate(() => {
    const tut = document.getElementById('tut'), hole = document.getElementById('tut-hole'), card = document.getElementById('tut-card');
    const hr = hole.getBoundingClientRect(), cr = card.getBoundingClientRect();
    const T = window.OCApp.S.tutorial;
    return {
      step: T ? T.step : 0, vis: !tut.hidden, shadow: getComputedStyle(hole).boxShadow, hole: { l: hr.left, t: hr.top, w: hr.width, h: hr.height },
      card: { l: cr.left, t: cr.top, w: cr.width, h: cr.height }, text: document.getElementById('tut-text').innerText.replace(/\s/g, ''), n: document.getElementById('tut-n').textContent,
      W: window.innerWidth, H: window.innerHeight, exit: document.getElementById('exit-txt').textContent
    };
  });
  async function checkTutStep(page, tag, n, kind) {
    const i = await tutInfo();
    ok(tag + ' 步驟 ' + n + '：遮罩存在（深色半透明）', i.vis && i.step === n && /rgba\(20, 30, 20, 0\.45\)/.test(i.shadow) && /9999px/.test(i.shadow));
    ok(tag + ' 步驟 ' + n + '：說明文字 ≤ 45 字', i.text.length > 0 && i.text.length <= 45, i.text.length + ' 字');
    ok(tag + ' 步驟 ' + n + '：說明卡在畫面內', i.card.l >= 0 && i.card.t >= 0 && i.card.l + i.card.w <= i.W + 1 && i.card.t + i.card.h <= i.H + 1);
    if (kind !== 'center') {
      const noOverlap = i.card.l + i.card.w <= i.hole.l || i.hole.l + i.hole.w <= i.card.l || i.card.t + i.card.h <= i.hole.t || i.hole.t + i.hole.h <= i.card.t;
      ok(tag + ' 步驟 ' + n + '：說明卡不遮住挖空的目標', i.hole.w > 8 && noOverlap, JSON.stringify([i.card, i.hole]));
    }
    ok(tag + ' 步驟 ' + n + '：「✕ 結束練習」可用', (await exitUsable(page)) && i.exit === '結束練習');
    if (kind === 'open') {
      const tgt = await page.evaluate(() => { const h = document.getElementById('tut-hole').getBoundingClientRect(); const e = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2); return !!e && !e.closest('#tut-blk') && !!e.closest('#rot-row'); });
      ok(tag + ' 步驟 ' + n + '：旋轉按鈕可點，其他地方（含拖曳樹）不被擋住', tgt);
    }
    if (kind === 'action') {
      const pass = await page.evaluate(() => { const h = document.getElementById('tut-hole').getBoundingClientRect(); const e = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2); return !!e && !e.closest('#tut-blk'); });
      ok(tag + ' 步驟 ' + n + '：目標處可點（遮罩讓出）', pass);
      const blocked = await page.evaluate(() => {
        const h = document.getElementById('tut-hole').getBoundingClientRect(), c = document.getElementById('tut-card').getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
        const inR = (x, y, r) => x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4;
        const pts = [[60, 300], [W - 60, 300], [W / 2, H / 2], [W / 2, 150], [60, H - 300], [W - 60, H - 300]].filter(p => !inR(p[0], p[1], h) && !inR(p[0], p[1], c));
        if (!pts.length) return false;
        return pts.every(p => { const e = document.elementFromPoint(p[0], p[1]); return !!e && !!e.closest('#tut-blk'); });
      });
      ok(tag + ' 步驟 ' + n + '：目標以外的地方被擋住', blocked);
    }
    return i;
  }
  await shot(page, 'tutorial-1');
  await checkTutStep(page, '教學', 1, 'center');
  ok('教學：不寫入存檔', await page.evaluate(() => localStorage.getItem('oc.save') === null));
  await page.click('#tut-next'); await sleep(page, 500);
  // 2 旋轉
  await shot(page, 'tutorial-2'); await checkTutStep(page, '教學', 2, 'open');
  await page.click('#btn-rot-l'); await sleep(page, 1200);
  ok('教學 2：按「左轉」後（yaw ≥ 30°）進入步驟 3', await page.evaluate(() => window.OCApp.S.tutorial.step) === 3, 'yaw=' + await page.evaluate(() => window.OCApp.S.cam.yaw.toFixed(1)));
  // 3 提示
  await shot(page, 'tutorial-3'); await checkTutStep(page, '教學', 3, 'action');
  await page.click('#btn-hints'); await sleep(page, 900);
  ok('教學 3：按提示後該處理的枝發光', await page.evaluate(() => window.OCApp.S.hintsOn && window.OCApp.S.glow.size > 0));
  // 4 選枝
  await sleep(page, 400);
  await shot(page, 'tutorial-4'); await checkTutStep(page, '教學', 4, 'action');
  await page.click('#btn-next'); await sleep(page, 1300);
  ok('教學 4：按「下一根」後進入步驟 5（面板開啟）', await page.evaluate(() => window.OCApp.S.tutorial.step) === 5 && await page.locator('#info-panel:not([hidden])').count() === 1);
  // 5 說明面板
  await sleep(page, 300);
  await shot(page, 'tutorial-5'); await checkTutStep(page, '教學', 5, 'info');
  ok('教學 5：說明面板有類型與建議剪法', (await page.locator('#info-panel .ip-type').textContent()).length > 0 && (await page.locator('#info-panel .ip-advice').textContent()).length > 0);
  await page.click('#tut-next'); await sleep(page, 400);
  // 6 剪
  await shot(page, 'tutorial-6'); await checkTutStep(page, '教學', 6, 'action');
  await page.click('#ip-cut'); await sleep(page, 1300);
  ok('教學 6：按「剪」後進入步驟 7', await page.evaluate(() => window.OCApp.S.tutorial.step) === 7);
  // 7 樹況條
  await shot(page, 'tutorial-7'); await checkTutStep(page, '教學', 7, 'info');
  await page.click('#tut-next'); await sleep(page, 400);
  // 8 下一根
  await shot(page, 'tutorial-8'); await checkTutStep(page, '教學', 8, 'action');
  await page.click('#btn-next'); await sleep(page, 1000);
  await shot(page, 'tutorial-8b');
  ok('教學 8：按「下一根」後挖空改到「剪」鈕', await page.evaluate(() => { const h = document.getElementById('tut-hole').getBoundingClientRect(), b = document.getElementById('ip-cut').getBoundingClientRect(); return Math.abs(h.left + h.width / 2 - (b.left + b.width / 2)) < 12 && Math.abs(h.top + h.height / 2 - (b.top + b.height / 2)) < 12; }));
  await page.click('#ip-cut'); await sleep(page, 1300);
  ok('教學 8：再剪 1 次後進入步驟 9', await page.evaluate(() => window.OCApp.S.tutorial.step) === 9);
  // 9 過一年
  await shot(page, 'tutorial-9'); await checkTutStep(page, '教學', 9, 'action');
  await page.click('#btn-advance', { force: true }); await page.waitForSelector('#btn-skip', { state: 'visible' }); await sleep(page, 500);
  ok('教學 9：播放時遮罩收起，離開鈕仍可用', await page.evaluate(() => document.getElementById('tut').hidden) && await exitUsable(page));
  await page.click('#btn-skip'); await page.waitForSelector('.ycard'); await sleep(page, 1000);
  ok('教學：年度小卡顯示分數（練習不計分、不寫 oc.best2）', /今年\s*\d+\s*分/.test(await page.locator('.ycard').innerText()) && await page.evaluate(() => localStorage.getItem('oc.best2') === null));
  ok('教學：年度小卡有「結束練習」鈕', await exitUsable(page) && (await page.locator('#exit-txt').textContent()) === '結束練習');
  await page.click('#yc-next'); await sleep(page, 600);
  await shot(page, 'tutorial-end');
  ok('教學：結尾卡文字（練習結束、練習不計分）', (await page.locator('#tut-text').innerText()).includes('練習結束') && (await page.locator('#tut-text').innerText()).includes('練習不計分'));
  await page.click('#tut-next'); await sleep(page, 500);
  ok('教學：完成後回開場且記錄 oc.tutorialDone、不留存檔', new URL(page.url()).hash === '#home' && await page.evaluate(() => localStorage.getItem('oc.tutorialDone') === '1' && localStorage.getItem('oc.save') === null));

  // 每一步都能「✕ 結束練習」：中途結束
  await page.click('#btn-tutorial'); await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 500);
  await page.evaluate(() => window.OCApp.tutGo(3)); await sleep(page, 300);
  await page.click('#btn-exit'); await sleep(page, 500);
  ok('教學：中途按「✕ 結束練習」直接回開場（沒有對話框）', new URL(page.url()).hash === '#home' && await page.locator('#leave-root:not([hidden])').count() === 0);
  // 其餘步驟的版面（直接跳步）
  await page.click('#btn-tutorial'); await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 500);
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    await page.evaluate(n => { const A = window.OCApp; A.tutGo(n); if (n >= 5 && n <= 6) { const T = A.S.tutorial; A.selectBranch(T.target || [...A.S.tree.branches.keys()][5], 0.05); } if (n < 5 || n > 6) A.S.selected = null; }, n);
    await sleep(page, 700);
    const i = await tutInfo();
    ok('教學（跳步）步驟 ' + n + '：說明卡在畫面內且不遮目標', i.card.l >= 0 && i.card.t >= 0 && i.card.l + i.card.w <= i.W + 1 && i.card.t + i.card.h <= i.H + 1 && (i.card.l + i.card.w <= i.hole.l || i.hole.l + i.hole.w <= i.card.l || i.card.t + i.card.h <= i.hole.t || i.hole.t + i.hole.h <= i.card.t));
  }
  await page.click('#btn-exit'); await sleep(page, 500);

  // ---- 難度與提示（「該處理的枝」開關）----
  async function diffCheck(diff) {
    await freshHome(page); await page.waitForTimeout(300);
    await page.click('.tree-card[data-scn="mature"]'); await page.click('.diff [data-diff="' + diff + '"]'); await page.click('#btn-go');
    await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 500);
    return page.evaluate(() => ({ glow: window.OCApp.S.glow.size, hintBtn: !document.getElementById('btn-hints').hidden, nextBtn: !document.getElementById('btn-next').hidden, n: +document.getElementById('hint-n').textContent, cands: window.OCApp.S.cands.length, loss: document.getElementById('sb-loss-txt').textContent }));
  }
  let d = await diffCheck('easy'); ok('難度輕鬆：預設有提示光暈（≤15），按鈕與下一根在', d.glow > 0 && d.glow <= 15 && d.hintBtn && d.nextBtn, JSON.stringify(d));
  d = await diffCheck('hard'); ok('難度挑戰：無提示、「該處理的枝」與「下一根」隱藏、剪掉的葉不顯示數字', d.glow === 0 && !d.hintBtn && !d.nextBtn && !/\d%/.test(d.loss), JSON.stringify(d));
  d = await diffCheck('normal'); ok('難度一般：預設不發光，「該處理的枝」徽章數字等於候選數', d.glow === 0 && d.hintBtn && d.n === d.cands && d.n > 0, JSON.stringify(d));
  await page.click('#btn-hints'); await sleep(page, 300);
  ok('「該處理的枝」開啟後候選枝發光', await page.evaluate(() => window.OCApp.S.glow.size > 0 && window.OCApp.S.glow.size <= 15));
  await shot(page, 'hints-on');

  // ---- §4 拖曳旋轉與縮放 ----
  const yaw0 = await page.evaluate(() => window.OCApp.S.cam.yaw);
  await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(400, 300, { steps: 6 }); await page.mouse.move(500, 300, { steps: 6 }); await page.mouse.up(); await sleep(page, 900);
  const yaw1 = await page.evaluate(() => window.OCApp.S.cam.yaw);
  ok('拖曳 200px：yaw 改變（約 80°）', Math.abs(yaw1 - yaw0) > 60 && Math.abs(yaw1 - yaw0) < 140, yaw0.toFixed(1) + ' → ' + yaw1.toFixed(1));
  ok('拖曳 200px：沒有觸發選枝', await page.evaluate(() => window.OCApp.S.selected === null) && await page.locator('#info-panel:not([hidden])').count() === 0);
  await page.evaluate(() => window.OCApp.camTo({ yaw: 0 }, 0)); await sleep(page, 300);
  await shot(page, 'rotate-000');
  await page.evaluate(() => window.OCApp.camTo({ yaw: 90 }, 0)); await sleep(page, 300);
  await shot(page, 'rotate-090');
  const hit90 = await page.evaluate(() => {
    const A = window.OCApp, tree = A.S.tree; A.camTo({ yaw: 137 }, 0); A.renderer.draw && 0;
    return new Promise(res => setTimeout(() => {
      const segs = A.renderer.segs.filter(s => tree.branches.get(s.id).order >= 1 && tree.branches.get(s.id).length > 12);
      let n = 0, good = 0; const step = Math.max(1, Math.floor(segs.length / 20));
      for (let i = 0; i < segs.length && n < 20; i += step) { const p = A.renderer.pointAt(segs[i].id, 0.5); if (!p) continue; n++; const h = A.renderer.hitTest(p.x, p.y, false); if (h && h.id === segs[i].id) good++; }
      res([good, n]);
    }, 200));
  });
  ok('旋轉 137° 後 hitTest 取樣 20 次命中率 ≥ 80%', hit90[1] >= 15 && hit90[0] / hit90[1] >= 0.8, hit90.join('/'));
  await page.evaluate(() => window.OCApp.camTo({ yaw: 180 }, 0)); await sleep(page, 300);
  await shot(page, 'rotate-180');
  ok('已移除指南針', await page.locator('#compass').count() === 0);
  await page.evaluate(() => window.OCApp.camTo({ yaw: 0 }, 0));
  const z0 = await page.evaluate(() => window.OCApp.S.cam.zoom);
  await page.click('#btn-zoom-in'); await page.click('#btn-zoom-in'); await sleep(page, 500);
  const z1 = await page.evaluate(() => window.OCApp.S.cam.zoom);
  ok('縮放：＋ 放大、範圍 0.8–2.2', z1 > z0 + 0.4 && z1 <= 2.2, z0 + ' → ' + z1);
  await page.mouse.move(640, 400); await page.mouse.wheel(0, -300); await sleep(page, 100);
  ok('縮放：滑鼠滾輪', await page.evaluate(() => window.OCApp.S.cam.zoom) > z1);
  for (let i = 0; i < 12; i++) await page.click('#btn-zoom-out');
  await sleep(page, 500);
  const zEnd = await page.evaluate(() => [window.OCApp.S.cam.zoom, window.OCApp.S.cam.px, window.OCApp.S.cam.py]);
  ok('縮放：－ 到底為 0.8，回到 1 以下時置中', Math.abs(zEnd[0] - 0.8) < 0.02 && Math.abs(zEnd[1]) < 1 && Math.abs(zEnd[2]) < 1, zEnd.join(','));
  await page.evaluate(() => window.OCApp.camTo({ zoom: 1 }, 0));

  // ---- §3 說明面板 ----
  const sel = await branchPt(page, 5, { minLen: 30 });
  await page.mouse.click(sel.x, sel.y); await sleep(page, 500);
  const pn = await page.evaluate(() => {
    const el = document.getElementById('info-panel'), r = el.getBoundingClientRect();
    const q = s => { const e = el.querySelector(s); return e ? e.innerText.trim() : null; };
    return { vis: !el.hidden, w: r.width, verdict: q('.ip-verdict'), type: q('.ip-type'), adv: q('.ip-advtag'), meta: q('.ip-meta'), desc: q('.ip-desc'), advice: q('.ip-advice'), nums: q('.ip-nums'), cut: q('#ip-cut'), parent: q('#ip-parent'), mid: q('#ip-mid'), more: q('.ip-more summary'), icon: !!el.querySelector('canvas'), text: el.innerText.replace(/\s/g, '') };
  });
  ok('說明面板：桌面寬 400px', pn.vis && Math.abs(pn.w - 400) < 2, String(pn.w));
  ok('說明面板：判定標籤含符號（✂ 該處理／✓ 可以留／◆ 骨架枝）', ['✂ 該處理', '✓ 可以留', '◆ 骨架枝'].includes(pn.verdict), pn.verdict);
  ok('說明面板：類型、建議剪法、圖示', pn.type && pn.adv && pn.icon && ['疏剪', '短截', '回縮', '不剪'].includes(pn.adv), pn.type + '/' + pn.adv);
  ok('說明面板：資料行「N 年生 · 長 N cm · 方向」', /^\d+ 年生 · 長 \d+ cm · (直立|斜上|斜向|水平|下垂)$/.test(pn.meta || ''), pn.meta);
  ok('說明面板：一句說明、建議剪法說明、剪了會怎樣、數字列', !!pn.desc && !!pn.advice && /剪了會怎樣/.test(pn.more || '') && /這一剪會帶走/.test(pn.nums || ''), pn.nums);
  ok('說明面板：剪／改選母枝／從中間剪', /^✂ 剪/.test(pn.cut || '') && pn.parent === '改選母枝' && pn.mid === '從中間剪');
  ok('說明面板：無代號', !/[SR]\d{2}/.test(pn.text));
  await page.click('#info-panel .ip-more summary'); await sleep(page, 150);
  ok('說明面板：「剪了會怎樣」可展開並顯示留下會怎樣', await page.evaluate(() => document.querySelector('.ip-more').open && /留下/.test(document.querySelector('.ip-more').innerText) && /帶走花芽/.test(document.querySelector('.ip-more').innerText)));
  await sleep(page, 400);
  await shot(page, 'panel-desktop');
  await audit(page, '桌面 說明面板（選枝後）');
  ok('說明面板：沒有遮住被選的枝', await page.evaluate(() => { const A = window.OCApp, p = A.renderer.pointAt(A.S.selected.id, Math.max(0.3, A.S.selected.t)), r = document.getElementById('info-panel').getBoundingClientRect(); return !(p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom); }));
  const parentBefore = await page.evaluate(() => { const A = window.OCApp, b = A.S.tree.branches.get(A.S.selected.id); return { id: b.id, parent: b.parentId }; });
  await page.click('#ip-parent'); await sleep(page, 300);
  ok('「改選母枝」：selected 變為母枝', await page.evaluate(() => window.OCApp.S.selected.id) === parentBefore.parent);
  await page.click('#ip-mid'); await sleep(page, 200);
  ok('「從中間剪」：剪點 t=0.5（短截）', await page.evaluate(() => window.OCApp.S.selected.t) === 0.5 && /短截|剪/.test(await page.locator('#ip-cut').textContent()));
  await page.keyboard.press('Escape'); await sleep(page, 200);
  ok('Esc 關閉說明面板', await page.locator('#info-panel:not([hidden])').count() === 0);
  // 下一根
  let nextOk = 0, coverOk = 0, seen = new Set();
  for (let i = 0; i < 6; i++) {
    await page.click('#btn-next'); await sleep(page, 900);
    const r = await page.evaluate(() => { const A = window.OCApp, s = A.S.selected; if (!s) return null; const b = A.S.tree.branches.get(s.id), j = window.OC.ui.judge(A.S.tree, b), p = A.renderer.pointAt(s.id, 0.3), r = document.getElementById('info-panel').getBoundingClientRect(); return { id: s.id, act: j.verdict === 'act', panel: !document.getElementById('info-panel').hidden, covered: p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom }; });
    if (r && r.act && r.panel) nextOk++; if (r && !r.covered) coverOk++; if (r) seen.add(r.id);
    if (i === 1) await shot(page, 'next-branch');
  }
  ok('「› 下一根」：選取該處理的枝並開啟說明面板', nextOk === 6, String(nextOk));
  ok('「› 下一根」：不重複、面板不遮住該枝', seen.size >= 4 && coverOk === 6, 'seen=' + seen.size + ' cover=' + coverOk);
  await page.keyboard.press('Escape');
  // 剪下回饋與樹況條
  const lossBefore = await page.locator('#sb-loss-txt').textContent();
  await page.click('#btn-next'); await sleep(page, 900);
  // 被剪的枝（含子孫）是否有活葉：枯枝不計入活葉損失，屬正常
  const liveLeaf = await page.evaluate(() => { const A = window.OCApp, T = A.S.tree, id = A.S.selected.id; let sum = 0; const walk = i => { const b = T.branches.get(i); if (!b) return; if (b.health !== 'dead') sum += b.leaf || 0; b.children.forEach(walk); }; walk(id); return sum; });
  await page.click('#ip-cut'); await sleep(page, 250);
  ok('剪下：切口處浮出剪法字樣', await page.locator('.cut-float').count() >= 1 && /疏剪|短截|回縮/.test(await page.locator('.cut-float').first().innerText()));
  await shot(page, 'cut-float');
  await sleep(page, 900);
  const bar = await page.evaluate(() => ({ loss: document.getElementById('sb-loss-txt').textContent, dens: document.getElementById('sb-density-txt').textContent, buds: document.getElementById('sb-buds-txt').textContent, txt: document.getElementById('statebar').innerText.replace(/\s/g, ''), w: document.getElementById('statebar').getBoundingClientRect().width }));
  ok('樹況條：夏天長密了嗎／剪掉的葉子／夏天花芽，且寬 ≤ 560；狀態含 ✓△✕ 符號', /夏天長密了嗎/.test(bar.txt) && /剪掉的葉子/.test(bar.txt) && /夏天花芽/.test(bar.txt) && bar.w <= 561 && ['△ 偏疏', '✓ 剛好', '△ 偏密', '✕ 過密'].includes(bar.dens) && /^(✓|△|✕) .+\d+%$/.test(bar.loss) && /^約 \d+ 個$/.test(bar.buds), JSON.stringify(bar));
  const pct = t => parseFloat((String(t).match(/(\d+(?:\.\d+)?)%/) || [0, 0])[1]);
  ok('樹況條：剪了有活葉的枝 → 剪掉的葉增加；剪枯枝 → 不變', liveLeaf > 0.05 ? pct(bar.loss) > pct(lossBefore) : pct(bar.loss) === pct(lossBefore), lossBefore + ' → ' + bar.loss + '（被剪枝活葉 ' + liveLeaf.toFixed(2) + '）');
  const coach = await page.evaluate(() => ({ main: document.getElementById('coach-main').innerText, pills: [...document.querySelectorAll('#coach-pills span')].map(e => e.innerText) }));
  ok('教練提示：主句 ≤ 30 字與小膠囊', coach.main.length > 0 && coach.main.length <= 30 && coach.pills.length === 2 && /春天冒強枝 (少|中|多)/.test(coach.pills[0]) && /夏天 /.test(coach.pills[1]), JSON.stringify(coach));
  await shot(page, 'winter-hud');
  await page.keyboard.press('Escape'); await sleep(page, 200);
  await audit(page, '桌面 修剪（未選枝）');


  // ---- v0.6 §4 取消「再點一下就剪」、剪後提示列 ----
  await page.evaluate(() => window.OCApp.start('mature', 4242)); await sleep(page, 700);
  {
    const pt = await branchPt(page, 2, { minLen: 30 });
    await page.mouse.click(pt.x, pt.y); await sleep(page, 350);
    await page.mouse.click(pt.x, pt.y); await sleep(page, 350);
    await page.mouse.click(pt.x, pt.y); await sleep(page, 350);
    ok('v0.6：點同一根枝兩次、三次都不會剪', (await page.evaluate(() => window.OCApp.S.tree.log.length)) === 0 && await page.evaluate(() => !!window.OCApp.S.selected));
    await page.click('#ip-cut'); await sleep(page, 350);
    ok('v0.6：按「剪」才剪', (await page.evaluate(() => window.OCApp.S.tree.log.length)) === 1);
    const cb = await page.evaluate(() => { const e = document.getElementById('cut-bar'), b = document.getElementById('cut-undo').getBoundingClientRect(); return { vis: !e.hidden, t: e.innerText.replace(/\s+/g, ' '), h: b.height }; });
    ok('v0.6：剪後出現「已剪下　↶ 復原」提示列（復原鈕 ≥56px）', cb.vis && /已剪下/.test(cb.t) && /復原/.test(cb.t) && cb.h >= 55.5, JSON.stringify(cb));
    await shot(page, 'cutbar');
    await page.click('#cut-undo'); await sleep(page, 700);
    ok('v0.6：按提示列「復原」回復，提示列收起', (await page.evaluate(() => window.OCApp.S.tree.log.length)) === 0 && await page.locator('#cut-bar:not([hidden])').count() === 0);
    await page.click('#ip-x').catch(() => { });
  }
  // ---- v0.6 §11：單刀評分（剪該處理 +、剪可以留 −、復原後回到原值）----
  {
    const pick = kind => page.evaluate(kind => {
      const A = window.OCApp, T = A.S.tree; let id = null;
      T.branches.forEach(b => {
        if (id != null || b.order < 2 || b.health === 'dead' && kind !== 'act') return;
        const v = window.OC.score.verdict(T, b);
        if (kind === 'act' && v.verdict === 'act' && v.advice === 'thin' && b.length > 20) id = b.id;
        if (kind === 'fruit' && v.verdict === 'keep' && (b.buds >= 3 || b.flags.indexOf('fruiting') >= 0) && b.length > 20) id = b.id;
        if (kind === 'keep' && v.verdict === 'keep' && b.buds < 3 && b.flags.indexOf('fruiting') < 0 && b.length > 20 && b.leaf > 0.3) id = b.id;
      });
      return id;
    }, kind);
    const ptsTxt = () => page.locator('#pts-pill').innerText();
    ok('§11 冬天畫面：「今年剪枝 N 分」膠囊（字 ≥ 15px）', /^今年剪枝 \d+ 分$/.test(await ptsTxt()) && await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('pts-pill')).fontSize) >= 15), await ptsTxt());
    const base = await ptsTxt();
    const idAct = await pick('act');
    await page.evaluate(id => window.OCApp.selectBranch(id, 0.05), idAct); await sleep(page, 400);
    await page.click('#ip-cut'); await sleep(page, 300);
    const f1 = await page.locator('.cut-float').first().innerText().catch(() => '');
    ok('§11 剪該處理的枝：浮字「疏剪　+2 剪對了」', /疏剪\s+\+2 剪對了/.test(f1), f1);
    await shot(page, 'score-float');
    ok('§11 剪該處理的枝：剪後提示列也顯示同一句＋復原', /\+2 剪對了/.test(await page.locator('#cut-bar').innerText()) && /復原/.test(await page.locator('#cut-bar').innerText()));
    ok('§11 剪該處理的枝：今年剪枝膠囊 +2', /\+2 分/.test(await ptsTxt()), await ptsTxt());
    await shot(page, 'score-pill');
    await page.click('#cut-undo'); await sleep(page, 700);
    ok('§11 復原後「今年剪枝」回到原值', (await ptsTxt()) === base, base + ' → ' + await ptsTxt());
    const idFruit = await pick('fruit');
    if (idFruit != null) {
      await page.evaluate(id => window.OCApp.selectBranch(id, 0.05), idFruit); await sleep(page, 400);
      await page.click('#ip-cut'); await sleep(page, 300);
      const f2 = await page.locator('.cut-float').first().innerText().catch(() => '');
      ok('§11 剪結果枝（可以留）：浮字「−2 帶走了花果」（符號顯示）', /−2 帶走了花果/.test(f2), f2);
      await page.click('#cut-undo'); await sleep(page, 700);
    } else ok('§11 剪結果枝：此樹找不到結果枝（略過）', true);
    const idKeep = await pick('keep');
    if (idKeep != null) {
      await page.evaluate(id => window.OCApp.selectBranch(id, 0.05), idKeep); await sleep(page, 400);
      await page.click('#ip-cut'); await sleep(page, 300);
      const f3 = await page.locator('.cut-float').first().innerText().catch(() => '');
      ok('§11 剪可以留的枝：浮字「−1 這根可以留」', /−1 這根可以留/.test(f3), f3);
      ok('§11 剪可以留的枝：今年剪枝不低於 0（顯示 0 分）', /^今年剪枝 0 分$/.test(await ptsTxt()), await ptsTxt());
      await page.click('#cut-undo'); await sleep(page, 700);
    }
    // 說明面板的判定與計分共用 OC.score.verdict
    const agree = await page.evaluate(() => { const A = window.OCApp, T = A.S.tree; let bad = 0, n = 0; T.branches.forEach(b => { const j = window.OC.ui.judge(T, b), v = window.OC.score.verdict(T, b); n++; if (j.verdict !== v.verdict || j.advice !== v.advice) bad++; }); return [bad, n]; });
    ok('§11 說明面板判定＝OC.score.verdict（全樹每根枝）', agree[0] === 0, agree.join('/'));
  }
  // ---- v0.6 §5 旋轉按鈕 ----
  {
    await page.evaluate(() => window.OCApp.camTo({ yaw: 0, zoom: 1, px: 0, py: 0 }, 0)); await sleep(page, 300);
    const d0 = await page.locator('#dir-pill').innerText();
    await page.click('#btn-rot-l'); await sleep(page, 800);
    const yl = await page.evaluate(() => window.OCApp.S.cam.yaw), dl = await page.locator('#dir-pill').innerText();
    ok('§5 按「左轉」1 次：yaw +45°，方向文字改變', Math.abs(yl - 45) < 1 && dl !== d0, d0 + ' → ' + dl + ' ' + yl.toFixed(1));
    await page.click('#btn-rot-r'); await page.click('#btn-rot-r'); await sleep(page, 1000);
    const yr = await page.evaluate(() => window.OCApp.S.cam.yaw), dr2 = await page.locator('#dir-pill').innerText();
    ok('§5 按「右轉」2 次：yaw 再 −90°（共 −45°），方向文字改變', Math.abs(yr + 45) < 1 && dr2 !== dl, dl + ' → ' + dr2 + ' ' + yr.toFixed(1));
    ok('§5 方向文字名稱：正面／右側／背面／左側', await page.evaluate(() => [0, -90, 180, 90].map(y => window.OCApp.dirName(y)).join('/')) === '正面/右側/背面/左側');
    await page.hover('#btn-rot-r'); await page.mouse.down(); await sleep(page, 1500); await page.mouse.up(); await sleep(page, 200);
    const yh = await page.evaluate(() => window.OCApp.S.cam.yaw);
    ok('§5 長按連續旋轉', yh < yr - 60, yr.toFixed(0) + ' → ' + yh.toFixed(0));
    await page.evaluate(() => window.OCApp.camTo({ yaw: 0 }, 0)); await sleep(page, 200);
    await shot(page, 'rotate-buttons');
  }
  // ---- v0.6 §12 先花後果：取樣 ----
  {
    const r = await page.evaluate(() => {
      const V = window.OCApp.visualAt, SE = window.OC.season, ps = []; for (let i = 0; i <= 50; i++) ps.push(i * 0.02);
      const vs = ps.map(p => V(p)); let minD = 1, minPos = 1, mono = true;
      for (let i = 1; i < vs.length; i++) { const d = vs[i].ripe - vs[i - 1].ripe; if (d < -1e-9) mono = false; if (d < minD) minD = d; if (d > 1e-9 && d < minPos) minPos = d; }
      let flowerWhenFruit = 1, firstFruitFlower = null, firstFruitP = null;
      vs.forEach(v => { if (v.newFruit > 0.05) flowerWhenFruit = Math.min(flowerWhenFruit, v.flower); if (v.newFruit > 0 && firstFruitFlower == null) { firstFruitFlower = v.flower; firstFruitP = v.p; } });
      const spring = vs.filter(v => v.p <= 0.12 + 1e-9).map(v => v.flower); let sprDec = true, maxJump = 0;
      for (let i = 1; i < spring.length; i++) { if (spring[i] > spring[i - 1] + 1e-9) sprDec = false; maxJump = Math.max(maxJump, spring[i - 1] - spring[i]); }
      return { mono: mono, minD: minD, minPos: minPos, winter: SE.RIPE.winter, ripe0: vs[0].ripe, newFruit: SE.RIPE.newFruit, flowerWhenFruit: flowerWhenFruit, firstFruitFlower: firstFruitFlower, firstFruitP: firstFruitP, f0: vs[0].flower, sprDec: sprDec, maxJump: maxJump, f12: V(0.12).flower, bloomMid: V(0.8).flower, nfBefore: V(0.86).newFruit, ripeEnd: vs[vs.length - 1].ripe };
    });
    console.log('§12 實測', JSON.stringify(r));
    global.SEASON_NUM = r;
    ok('§12 取樣 p=0,0.02,…,1：舊果成熟度單調不減', r.mono, '最小增量 ' + r.minD.toFixed(4) + '（高原段為 0），最小正增量 ' + r.minPos.toFixed(4));
    ok('§12 冬天靜態熟度 ≤ 播放開頭熟度 + 0.001', r.winter <= r.ripe0 + 0.001, r.winter + ' vs ' + r.ripe0);
    ok('§12 播放結尾（新果）熟度 = 下一個冬天靜態熟度（誤差 0.01）', Math.abs(r.newFruit - r.winter) <= 0.01, r.newFruit + ' vs ' + r.winter);
    ok('§12 新果出現（newFruit > 0.05）時花已全開（≥ 0.95）', r.flowerWhenFruit >= 0.95, '新果最早在 p=' + r.firstFruitP.toFixed(2) + '，當時花開度 ' + r.firstFruitFlower);
    ok('§12 春天 p∈[0,0.12]：花單調遞減、非突然歸零、p=0 時為 1', r.sprDec && r.maxJump < 0.2 && r.f0 === 1 && r.f12 === 0, '每步最大降幅 ' + r.maxJump.toFixed(3));
  }


  // ---- v0.6 §12 截圖：冬天、春初（花凋落）、夏天、秋天採收、開花、新果剛出現 ----
  {
    await page.evaluate(() => window.OCApp.start('mature', 4242)); await sleep(page, 600);
    await cutSome(page, 2);
    await page.click('#btn-advance'); await page.waitForSelector('#btn-skip', { state: 'visible' }); await page.click('#btn-skip');
    await page.waitForSelector('.ycard'); await sleep(page, 900); await page.click('#yc-next'); await sleep(page, 700);
    await shot(page, 'order-1-winter');
    await page.click('#btn-advance'); await page.waitForSelector('#speed:not([hidden])'); await sleep(page, 200);
    const stills = [[0.08, 'order-2-spring-flowers-fading'], [0.4, 'order-3-summer'], [0.6, 'order-4-autumn-harvest'], [0.8, 'order-5-blooming'], [0.93, 'order-6-new-fruit']];
    for (const [pp, nm] of stills) { await page.evaluate(p => window.OCApp.seek(p), pp); await sleep(page, 350); await shot(page, nm); }
    await page.evaluate(() => window.OCApp.seek(0.999)); await sleep(page, 300);
    await page.click('#btn-skip'); await page.waitForSelector('.ycard'); await sleep(page, 900); await page.click('#yc-next'); await sleep(page, 700);
    await shot(page, 'order-7-next-winter');
  }

  // ---- §9 量高度（四種情境）----
  for (const scn of ['young', 'early', 'mature', 'old']) {
    await page.evaluate(id => { window.OCApp.start(id, 4242); }, scn); await sleep(page, 600);
    await page.click('#btn-height'); await sleep(page, 900);
    const hy = await page.evaluate(() => { const y = window.OCApp.renderer.heightY, H = window.innerHeight; return y ? { y200: y.y200, y250: y.y250, y300: y.y300, H: H, zoom: window.OCApp.S.cam.zoom } : null; });
    // v0.5 修正：只拉遠到樹高 1.3 倍（至少 220 公分），矮樹不縮到看不見；200 線一定在畫面內，更高的線若超出畫面改以頂端箭頭標示
    ok('量高度 ' + scn + '：200 線在畫布內，其餘線在畫布內或位於上方（以箭頭標示）', hy && hy.y200 > 0 && hy.y200 < hy.H && [hy.y250, hy.y300].every(v => v < hy.H), JSON.stringify(hy));
    ok('量高度 ' + scn + '：樹沒有被縮到太小（zoom ≥ 0.25）', hy && hy.zoom >= 0.25, String(hy && hy.zoom));
    if (scn === 'young' || scn === 'old') await shot(page, 'height-' + scn);
    await page.click('#btn-height'); await sleep(page, 600);
    ok('量高度 ' + scn + '：關閉後恢復縮放', Math.abs(await page.evaluate(() => window.OCApp.S.cam.zoom) - 1) < 0.02);
  }
  await page.evaluate(() => { window.OCApp.start('mature', 4242); }); await sleep(page, 600);

  // ---- §6 離開 ----
  ok('離開：修剪畫面右上有「✕ 離開」', await exitUsable(page));
  await cutSome(page, 2);
  await shot(page, 'winter-cut');
  const pruneLen = await textLen(page);
  ok('字數：修剪畫面（未選枝，含樹況條、按鈕與計分膠囊）≤ 150', pruneLen <= 150, pruneLen + ' 字');
  ok('修剪畫面：無代號', await noCodes(page));
  const logBeforeLeave = await page.evaluate(() => window.OCApp.S.tree.log.length);
  await page.click('#btn-exit'); await page.waitForSelector('#leave-save');
  await shot(page, 'leave-dialog');
  ok('離開對話框：「存檔並回到開場」「繼續玩」', (await page.locator('#leave-save').textContent()) === '存檔並回到開場' && (await page.locator('#leave-stay').textContent()) === '繼續玩');
  await page.click('#leave-stay'); await sleep(page, 200);
  ok('離開對話框：「繼續玩」關閉對話框並留在遊戲', await page.locator('#leave-root:not([hidden])').count() === 0 && new URL(page.url()).hash === '#field');
  await page.click('#btn-exit'); await page.click('#leave-save'); await sleep(page, 600);
  ok('離開：存檔並回到開場', new URL(page.url()).hash === '#home' && await page.locator('#btn-resume').count() === 1);
  await page.click('#btn-resume'); await page.waitForSelector('#screen-field:not([hidden])'); await sleep(page, 600);
  ok('離開後可「繼續上次的樹」且進度相同', await page.evaluate(() => window.OCApp.S.tree.log.length) === logBeforeLeave, 'log=' + logBeforeLeave);
  // 瀏覽器返回鍵
  await page.goBack(); await sleep(page, 700);
  ok('返回鍵：在遊戲中按返回 → 開出離開對話框並留在遊戲', await page.locator('#leave-root:not([hidden])').count() === 1 && new URL(page.url()).hash === '#field', page.url());
  await page.click('#leave-stay');

  // ---- 向陽與受光 ----
  await page.evaluate(() => window.OCApp.start('mature', 4242, 'normal', 'shade')); await sleep(page, 600);
  await page.click('#btn-light'); await sleep(page, 300);
  const lc = await page.locator('#light-card').innerText();
  ok('光照：圖例卡列出三個部位、園地與太陽方向，提示句收起', /向陽側/.test(lc) && /背陽側/.test(lc) && /內膛/.test(lc) && /背陽坡/.test(lc) && /太陽在左邊/.test(lc) && await page.locator('#coach').isHidden(), lc.replace(/\s+/g, ' '));
  await page.click('#btn-rot-r'); await sleep(page, 700);
  ok('光照：轉樹後太陽方向文字跟著變', !/太陽在左邊/.test(await page.locator('#light-card').innerText()));
  await audit(page, '桌面 光照'); await shot(page, 'light');
  await page.evaluate(() => { const A = window.OCApp, t = A.S.tree; let id = null; t.branches.forEach(b => { if (id == null && b.order === 2 && b.health !== 'dead' && b.leaf > 0) id = b.id; }); A.selectBranch(id); }); await sleep(page, 700);
  ok('選枝：說明列出在哪一側與受光', /(向陽側|背陽側|內膛)・受光 \d+%/.test(await page.locator('#ip-light').innerText()));
  await page.click('#ip-x');
  await page.click('#btn-advance'); await sleep(page, 900);
  ok('光照：播放時收起圖例，樹用一般畫面', await page.locator('#light-card').isHidden() && await page.evaluate(() => window.OCApp.S.phase === 'playback'));
  await page.click('#btn-skip'); await page.waitForSelector('.ycard'); await sleep(page, 300);
  const sd = await page.evaluate(() => { const r = window.OCApp.S.tree.history[0]; return { t: document.getElementById('yc-sides').innerText.replace(/\s+/g, ' '), b: r.budSide, n: r.newBuds, site: r.site }; });
  ok('年度小卡：三個部位的夏天花芽，加總等於全部花芽', sd.b.s + sd.b.n + sd.b['in'] === sd.n && sd.t.includes('向陽側 ' + sd.b.s) && sd.site === 'shade', JSON.stringify(sd));
  await page.click('#yc-next'); await sleep(page, 400);

  // ---- 手冊與筆記（全螢幕）----
  await page.click('#btn-menu'); await page.waitForSelector('.menu-box');
  ok('選單（遊戲中）：回到開場、再看一次教學、手冊、研究筆記', await page.evaluate(() => ['回到開場', '再看一次教學', '手冊', '研究筆記', '回到好油品味'].every(t => document.querySelector('.menu-box').innerText.includes(t))));
  await page.click('#mn-guide'); await page.waitForSelector('#guide-body .g-tabs'); await sleep(page, 400);
  const fs1 = await page.evaluate(() => { const r = document.getElementById('screen-guide').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, W: window.innerWidth, H: window.innerHeight, pos: getComputedStyle(document.getElementById('screen-guide')).position, bg: getComputedStyle(document.getElementById('screen-guide')).backgroundColor, bar: document.querySelector('#screen-guide .sheet-bar').innerText }; });
  ok('#guide 覆蓋整個視窗（position fixed、不透明背景）', fs1.l === 0 && fs1.t === 0 && fs1.w === fs1.W && fs1.h === fs1.H && fs1.pos === 'fixed' && !/rgba\(.*, 0\)/.test(fs1.bg), JSON.stringify(fs1));
  ok('#guide 頂部有「← 回到遊戲」與頁名', fs1.bar.includes('← 回到遊戲') && fs1.bar.includes('手冊'));
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.g-tab')].map(t => t.innerText));
  ok('手冊分頁籤：怎麼玩、枝條辨識、樹形、向陽與剪法、生育曆、老樹改造、技術參考值', JSON.stringify(tabs) === JSON.stringify(['怎麼玩', '枝條辨識', '樹形', '向陽與剪法', '生育曆', '老樹改造', '技術參考值']), tabs.join('/'));
  const tabKeys = ['play', 'types', 'forms', 'sun', 'cal', 'old', 'ref'];
  for (let i = 0; i < 7; i++) {
    if (tabKeys[i] === 'cal') ok('手冊「向陽與剪法」：7 則教學都有出處、來源連結 6 個', await page.locator('.tip').count() === 7 && await page.evaluate(() => [...document.querySelectorAll('.tip .src-in')].every(x => x.textContent.length > 2) && [...document.querySelectorAll('.g-src')].some(x => x.querySelectorAll('a').length === 6)));
    await page.click('.g-tab[data-tab="' + tabKeys[i] + '"]'); await sleep(page, 300);
    await shot(page, 'guide-' + tabKeys[i]);
    if (tabKeys[i] === 'play') ok('手冊「怎麼玩」：4 張圖文卡', await page.locator('.play-card').count() === 4);
    if (tabKeys[i] === 'types') {
      const ic = await page.evaluate(() => { const cards = [...document.querySelectorAll('.type-card')]; return cards.map(c => { const cv = c.querySelector('canvas'); if (!cv) return -1; const x = cv.getContext('2d'), w = cv.width, h = cv.height, dt = x.getImageData(0, 0, w, h).data, bg = [dt[0], dt[1], dt[2]]; let n = 0; for (let i = 0; i < dt.length; i += 4) if (Math.abs(dt[i] - bg[0]) + Math.abs(dt[i + 1] - bg[1]) + Math.abs(dt[i + 2] - bg[2]) > 40) n++; return n; }); });
      ok('手冊「枝條辨識」：每張卡都有 canvas 圖示且非空白', ic.length >= 10 && ic.every(n => n > 150), ic.join(','));
      ok('手冊「枝條辨識」：桌面兩欄', await page.evaluate(() => getComputedStyle(document.querySelector('.type-grid')).gridTemplateColumns.split(' ').length === 2));
    }
    if (tabKeys[i] === 'forms') ok('手冊「樹形」：兩種樹形各三個角度並排（側視，無俯視圖）', await page.locator('.form-cv').count() === 6 && await page.locator('.form-fig figcaption').count() === 6);
  }
  ok('手冊：無 S##/R## 代號', await noCodes(page));
  await overflow(page, '手冊 1280');
  await page.click('.sheet-back'); await sleep(page, 500);
  ok('手冊：← 回到遊戲', new URL(page.url()).hash === '#field');
  await page.goto(BASE + '#notes'); await page.waitForSelector('#ex-title'); await sleep(page, 400);
  const fs2 = await page.evaluate(() => { const r = document.getElementById('screen-notes').getBoundingClientRect(); return [r.left, r.top, r.width, r.height, window.innerWidth, window.innerHeight, getComputedStyle(document.getElementById('screen-notes')).position]; });
  ok('#notes 覆蓋整個視窗', fs2[0] === 0 && fs2[1] === 0 && fs2[2] === fs2[4] && fs2[3] === fs2[5] && fs2[6] === 'fixed', fs2.join(','));
  await shot(page, 'notes');
  ok('筆記：無 S##/R## 代號', await noCodes(page));
  await overflow(page, '筆記 1280');
  await page.goto('about:blank');

  // ---- 完整五年（成年樹、一般、每年 2 刀、快速）----
  await page.goto(BASE + '#home'); await page.waitForSelector('.tree-card');
  await startGame(page, 'mature', 'normal');
  const hitS = await page.evaluate(() => {
    const A = window.OCApp, tree = A.S.tree; let n = 0, good = 0;
    A.renderer.segs.filter(s => tree.branches.get(s.id).order >= 1).forEach((s, i) => { if (i % 3) return; const p = A.renderer.pointAt(s.id, 0.5); if (!p) return; n++; const h = A.renderer.hitTest(p.x, p.y, false); if (h && h.id === s.id) good++; });
    return [good, n];
  });
  ok('命中測試：彎曲枝條取樣點命中自己 ≥ 70%', hitS[1] > 5 && hitS[0] / hitS[1] >= 0.7, hitS.join('/'));
  // 播放中的離開與量高度
  let fps = null, momentShot = false, springShot = false, autumnShot = false, cardLen = 0, playLen = 0;
  for (let y = 1; y <= 5; y++) {
    await cutSome(page, 2);
    await page.click('#btn-advance'); await page.waitForSelector('#speed:not([hidden])');
    if (y === 1) {
      await sleep(page, 600);
      ok('播放中：「量高度」停用並提示「冬天才能量」', await page.getAttribute('#btn-height', 'aria-disabled') === 'true');
      await page.click('#btn-height', { force: true }); await sleep(page, 200);
      ok('播放中：按「量高度」顯示「冬天才能量」', (await page.locator('#toast').innerText()).includes('冬天才能量'));
      ok('播放中：右上有「✕ 離開」', await exitUsable(page));
      const p0 = await page.evaluate(() => window.OCApp.S.pb.p);
      await page.click('#btn-exit'); await page.waitForSelector('#leave-save'); await sleep(page, 700);
      const p1 = await page.evaluate(() => window.OCApp.S.pb.p);
      ok('播放中按 ✕：先暫停播放並顯示對話框', Math.abs(p1 - p0) < 0.02 && await page.evaluate(() => window.OCApp.S.paused), p0.toFixed(3) + '→' + p1.toFixed(3));
      await page.click('#leave-stay'); await sleep(page, 500);
      ok('播放中按「繼續玩」：恢復播放', await page.evaluate(() => !window.OCApp.S.paused && window.OCApp.S.pb.p) > p1);
    }
    if (y === 2) {
      await sleep(page, 500); playLen = await textLen(page);
      fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); })(); }));
    }
    if (y === 1) {
      ok('播放：預設速度為「慢」', await page.evaluate(() => document.querySelector('#speed [aria-pressed="true"]').dataset.sp) === 'slow');
      ok('播放：有「暫停」按鈕（≥56px）、「跳到結果」', await page.evaluate(() => { const b = document.getElementById('btn-pause').getBoundingClientRect(); return b.height >= 55.5 && b.width >= 48 && document.getElementById('btn-skip').innerText === '跳到結果'; }) && (await page.locator('#pause-txt').innerText()) === '暫停');
      ok('§12 時間軸第四節點為「開花結果」', (await page.locator('.tl-nodes li').nth(3).innerText()) === '開花結果');
      await audit(page, '桌面 季節播放');
      await shot(page, 'playback-desktop');
      // 暫停：3 秒內時間軸進度不變，按「繼續」恢復
      const pa = await page.evaluate(() => window.OCApp.S.pb.p);
      await page.click('#btn-pause'); await sleep(page, 200);
      const pa2 = await page.evaluate(() => window.OCApp.S.pb.p);
      await sleep(page, 3000);
      const pa3 = await page.evaluate(() => window.OCApp.S.pb.p);
      ok('播放：按「暫停」後 3 秒內進度不變，按鈕變「繼續」', Math.abs(pa3 - pa2) < 0.0005 && (await page.locator('#pause-txt').innerText()) === '繼續', pa2.toFixed(4) + ' → ' + pa3.toFixed(4));
      ok('播放：暫停時當季說明文字仍在', (await page.locator('#tl-desc').innerText()).length > 3);
      await shot(page, 'playback-paused');
      await page.click('#btn-pause'); await sleep(page, 700);
      ok('播放：按「繼續」後進度恢復', (await page.evaluate(() => window.OCApp.S.pb.p)) > pa3 + 0.01 || (await page.locator('.ycard').count()) === 1);
      await page.mouse.click(70, 420); await sleep(page, 300);
      ok('播放：點畫面空白處也可暫停', await page.evaluate(() => window.OCApp.S.paused));
      await page.mouse.click(70, 420); await sleep(page, 300);
      ok('播放：再點空白處繼續', await page.evaluate(() => !window.OCApp.S.paused));
      // 慢速：每個季節說明字至少停留 4 秒（量「夏」到「秋」兩次切換的間隔）
      const chg = await page.evaluate(() => new Promise(res => { const out = []; let last = document.getElementById('tl-desc').textContent; const t0 = performance.now(); const iv = setInterval(() => { const t = document.getElementById('tl-desc').textContent; if (t !== last) { last = t; out.push(Math.round(performance.now() - t0)); } if (out.length >= 2 || performance.now() - t0 > 16000) { clearInterval(iv); res(out); } }, 40); }));
      ok('播放（慢）：季節說明字至少停留 4 秒', chg.length >= 2 && chg[1] - chg[0] >= 3900, JSON.stringify(chg));
    }
    await page.click('#speed [data-sp="fast"]');
    const t0 = Date.now();
    while (await page.locator('.ycard').count() === 0 && Date.now() - t0 < 40000) {
      const pr = await page.evaluate(() => window.OCApp.S.pb ? window.OCApp.S.pb.p : null);
      if (!momentShot && await page.locator('#moment:not([hidden])').count()) {
        await sleep(page, 150); await shot(page, 'moment'); momentShot = true;
        const mo = await page.evaluate(() => { const b = document.getElementById('moment-ok').getBoundingClientRect(), t = document.getElementById('moment-txt').textContent; return { h: b.height, w: b.width, len: t.length, txt: t }; });
        ok('重點時刻：說明 ≤ 16 字，「知道了」按鈕 ≥ 48px', mo.len <= 16 && mo.h >= 47.5 && mo.w >= 47.5, JSON.stringify(mo));
        await sleep(page, 500);
        ok('重點時刻：暫停停留（3 秒，原為 1.5 秒；開機取樣時已過 ≥ 1 秒仍在）', await page.locator('#moment:not([hidden])').count() === 1);
        await page.click('#moment-ok'); await sleep(page, 150);
        ok('重點時刻：按「知道了」提前繼續', await page.locator('#moment:not([hidden])').count() === 0);
      }
      if (!springShot && pr != null && pr > 0.1 && pr < 0.25) { await shot(page, 'spring'); springShot = true; }
      if (!autumnShot && pr != null && pr > 0.55 && pr < 0.7) { await shot(page, 'autumn'); autumnShot = true; }
      await sleep(page, 80);
    }
    await page.waitForSelector('.ycard'); await sleep(page, 1100);
    if (y === 1) {
      cardLen = await textLen(page); await shot(page, 'yearcard');
      ok('年度小卡：無代號', await noCodes(page)); ok('年度小卡：寬度 ≤ 380', await page.evaluate(() => document.querySelector('.ycard').getBoundingClientRect().width <= 380.5));
      ok('年度小卡：右上有「✕ 離開」', await exitUsable(page));
      await audit(page, '桌面 年度小卡');
      const ct = await page.locator('.ycard').innerText();
      const tags = await page.$$eval('.ycard .ytag', els => els.map(e => e.innerText));
      ok('§11 年度小卡：今年 N 分、剪枝 a/8、樹況 b/12', /今年\s*\d+\s*分/.test(ct) && /剪枝 \d+\/8/.test(ct) && /樹況 \d+\/12/.test(ct), ct.replace(/\s+/g, ' ').slice(0, 80));
      ok('§11 年度小卡：三個樹況標籤各含分數 N/4（夏天密度、修剪量、目標）', tags.length === 3 && tags.every(t => /\d\/4/.test(t)) && /^夏天密度 \d\/4 (偏疏|剛好|偏密|過密|疏)$/.test(tags[0]) && /^修剪量 \d\/4$/.test(tags[1]), JSON.stringify(tags));
      ok('§11 年度小卡：收成 N 顆茶果為次要一行', /收成 \d+ 顆茶果/.test(ct));
      await page.click('#yc-detail-btn'); await sleep(page, 200);
      ok('§11 年度小卡：看細節 → 每一刀清單與十項指標', await page.evaluate(() => { const t = document.getElementById('yc-detail').innerText; return /這個冬天的每一刀/.test(t) && /十項指標/.test(t) && /(剪對了|方向對|可以留|花果|骨架)/.test(t); }));
      await shot(page, 'score-yearcard-detail');
      await page.click('#yc-detail-btn'); await sleep(page, 100);
      await shot(page, 'score-yearcard');
      await overflow(page, '年度小卡');
    }
    if (y < 5) await page.click('#yc-next'); else await page.getByRole('button', { name: '看五年結算' }).click();
    await sleep(page, 250);
  }
  ok('字數：播放畫面 ≤ 130（含時間軸、旋轉／縮放按鈕）', playLen > 0 && playLen <= 130, playLen + ' 字');
  ok('字數：年度小卡畫面 ≤ 170（含分數、樹況標籤、徽章）', cardLen > 0 && cardLen <= 170, cardLen + ' 字');
  ok('效能：1280×800 播放 rAF 平均 ≥ 45 fps', fps >= 45, fps ? fps.toFixed(1) + ' fps' : 'n/a');
  ok('截圖：春、秋播放', springShot && autumnShot, 'moment=' + momentShot);
  await page.waitForSelector('.fcard'); await sleep(page, 500);
  await shot(page, 'final'); await shot(page, 'score-final');
  ok('結算：右上有「✕ 離開」', await exitUsable(page));
  const fin = await page.evaluate(() => ({ score: +document.getElementById('fc-score').textContent, title: document.getElementById('fc-title').textContent, stars: document.querySelectorAll('.fc-stars .star.on').length }));
  const expectTitle = fin.score >= 80 ? '油茶職人' : fin.score >= 65 ? '修剪好手' : fin.score >= 50 ? '田間學徒' : '油茶新手';
  ok('結算：總分為 0–100 的整數、頭銜屬於四種之一且符合門檻、星等 0–3', Number.isInteger(fin.score) && fin.score >= 0 && fin.score <= 100 && fin.title === expectTitle && fin.stars === (fin.score >= 80 ? 3 : fin.score >= 65 ? 2 : fin.score >= 50 ? 1 : 0), JSON.stringify(fin));
  ok('結算：總分 = OC.score.total × 難度倍率（一般 1.0）', await page.evaluate(() => Math.min(100, Math.round(window.OC.score.total(window.OCApp.S.tree).score)) === +document.getElementById('fc-score').textContent));
  ok('結算：長條圖畫每年得分（5 根、值 0–20）', await page.evaluate(() => { const v = [...document.querySelectorAll('#fc-bars .fc-bar span')].map(e => +e.textContent); return v.length === 5 && v.every(x => x >= 0 && x <= 20); }));
  ok('結算：oc.best2 已寫入、舊的 oc.best 不動', await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('oc.best2') || '{}'); return typeof b['mature:normal'] === 'number' && localStorage.getItem('oc.best') === null; }));
  ok('結算：免責聲明', (await page.locator('.fcard').textContent()).includes('教育用相對指數'));
  ok('結算：無代號', await noCodes(page));
  await overflow(page, '結算 1280');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.fcard').getByRole('button', { name: '下載結果圖' }).click()]);
  const png = path.join(OUT, 'v06-result.png'); await dl.saveAs(png);
  ok('下載結果圖 > 50KB', fs.statSync(png).size > 50 * 1024, fs.statSync(png).size + ' bytes');
  // 回顧
  await page.getByRole('button', { name: '為什麼會這樣？' }).click(); await page.waitForSelector('#screen-review:not([hidden])');
  await page.locator('.rv-cell[data-year="3"]').click(); await sleep(page, 300);
  const rv = await page.locator('#rv-detail').innerText();
  ok('回顧：點第 3 年顯示該年內容', rv.includes('第 3 年冬') && rv.includes('學到的事'), rv.slice(0, 40).replace(/\n/g, ' '));
  ok('§11 回顧：標題「第 3 年　N 分」、樹況三項、下次可以試試', /第 3 年\s+\d+ 分/.test(rv) && /夏天密度 \d\/4/.test(rv) && /修剪量 \d\/4/.test(rv) && /下次可以試試/.test(rv), rv.slice(0, 60).replace(/\n/g, ' '));
  ok('§11 回顧：年份卡顯示分數', await page.evaluate(() => [...document.querySelectorAll('.rv-cell[data-year]:not(.rv-next) .rv-h')].every(e => /\d+ 分/.test(e.textContent))));
  await shot(page, 'score-review');
  ok('回顧：無代號', await noCodes(page));
  ok('回顧：右上有「✕ 離開」', await exitUsable(page));
  await shot(page, 'review');
  await overflow(page, '回顧 1280');
  await page.locator('.rv-cell[data-year="next"]').click(); await sleep(page, 200);
  ok('回顧：最後一頁「下次可以試試」', (await page.locator('#rv-detail').innerText()).includes('下次可以試試'));
  await page.click('#btn-exit'); await page.click('#leave-save'); await sleep(page, 600);
  ok('回顧按 ✕ 離開：回到開場，存檔可繼續', new URL(page.url()).hash === '#home' && await page.locator('#btn-resume').count() === 1);
  await page.click('#btn-resume'); await page.waitForSelector('.fcard'); await sleep(page, 300);
  ok('繼續上次的樹（已完成五年）回到結算', await page.locator('.fcard').count() === 1);
  // §11 舊存檔：移除 points 後載入不報錯，總分退回舊算法並註記「舊版紀錄」
  const b2before = await page.evaluate(() => localStorage.getItem('oc.best2'));
  await page.evaluate(() => { const sv = JSON.parse(localStorage.getItem('oc.save')); sv.tree.history.forEach(h => { delete h.points; delete h.cutNotes; }); localStorage.setItem('oc.save', JSON.stringify(sv)); });
  await page.goto('about:blank'); await page.goto(BASE + '#home'); await page.waitForSelector('#btn-resume'); await page.click('#btn-resume'); await page.waitForSelector('.fcard'); await sleep(page, 500);
  const lg = await page.evaluate(() => ({ t: document.querySelector('.fcard').innerText, s: +document.getElementById('fc-score').textContent, csv: window.OC.exporter.csvText(window.OCApp.S.tree), b2: localStorage.getItem('oc.best2') }));
  ok('§11 舊存檔（沒有 points）：結算顯示分數與「舊版紀錄」、不報錯', Number.isInteger(lg.s) && lg.s >= 0 && lg.s <= 100 && /舊版紀錄/.test(lg.t), lg.s + '');
  ok('§11 舊存檔：CSV 新欄位顯示「—」、oc.best2 不被舊紀錄改動', /—,—,—/.test(lg.csv) && lg.b2 === b2before);
  await page.click('#fc-why'); await page.waitForSelector('#screen-review:not([hidden])'); await sleep(page, 300);
  ok('§11 舊存檔：回顧可開啟（顯示「— 分」）', /舊版紀錄|— 分/.test(await page.locator('#rv-detail').innerText()));
  await shot(page, 'score-review-legacy');
  await ctx.close();

  // ================= 手機 390×844 =================
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const m = await mctx.newPage(); hook(m, 'M');
  await m.goto(BASE + '#home'); await m.waitForSelector('.tree-card'); await sleep(m, 1200);
  await shot(m, 'home-mobile'); await overflow(m, '開場 390');
  await audit(m, '手機 開場');
  ok('手機：開場預設全開（桌面預設）', await m.evaluate(() => window.OC.audio.status().mode) === 'all');
  await m.tap('.tree-card[data-scn="mature"]'); await m.tap('#btn-go'); await m.waitForSelector('#screen-field:not([hidden])'); await sleep(m, 800);
  await overflow(m, '修剪 390');
  await shot(m, 'winter-mobile');
  await audit(m, '手機 修剪（未選枝）');
  const sizes = await m.evaluate(() => ['#btn-undo', '#btn-hints', '#btn-advance', '#btn-next', '#btn-zoom-in', '#btn-zoom-out', '#btn-rot-l', '#btn-rot-r', '#btn-height', '#btn-light', '#btn-sound', '#btn-menu', '#btn-exit'].map(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return [q, Math.round(Math.min(r.width, r.height)), e.hidden]; }));
  ok('手機：觸控區 ≥ 48px', sizes.every(s => s[1] >= 48), JSON.stringify(sizes.filter(s => s[1] < 48)));
  const mOver = await m.evaluate(() => { const els = ['#btn-undo', '#btn-hints', '#btn-advance', '#btn-next', '#btn-zoom-in', '#btn-zoom-out', '#btn-rot-l', '#btn-rot-r', '#btn-height', '#btn-light', '#btn-exit', '#btn-sound', '#btn-menu', '#statebar', '#dir-pill', '.hud-tl'].map(q => [q, document.querySelector(q).getBoundingClientRect()]); const bad = []; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i][1], b = els[j][1]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(els[i][0] + '×' + els[j][0]); } return bad; });
  ok('手機：HUD 按鈕互不重疊', mOver.length === 0, mOver.join(','));
  // 枯枝／可點的枝 → 抽屜
  await m.tap('#btn-next'); await sleep(m, 1000);
  const dr = await m.evaluate(() => { const el = document.getElementById('info-panel'), r = el.getBoundingClientRect(), A = window.OCApp, s = A.S.selected, p = s ? A.renderer.pointAt(s.id, 0.3) : null; return { vis: !el.hidden, top: r.top, h: r.height, H: window.innerHeight, w: r.width, W: window.innerWidth, ptY: p ? p.y : null, ptX: p ? p.x : null }; });
  ok('手機：說明面板為底部抽屜（≤ 45vh）', dr.vis && dr.h <= dr.H * 0.45 + 2 && Math.abs(dr.w - dr.W) < 2 && dr.top + dr.h >= dr.H - 1, JSON.stringify(dr));
  ok('手機：抽屜沒有遮住被選的枝', dr.ptY != null && dr.ptY < dr.top - 4, JSON.stringify(dr));
  await shot(m, 'panel-mobile');
  await audit(m, '手機 說明面板');
  await overflow(m, '說明面板 390');
  ok('手機：抽屜開著時右下按鈕在抽屜之上', await m.evaluate(() => { const r = document.getElementById('info-panel').getBoundingClientRect(), b = document.getElementById('btn-rot-l').getBoundingClientRect(); return b.bottom <= r.top + 2; }));
  await m.tap('#ip-cut'); await sleep(m, 400);
  ok('手機：點「剪」後剪下', await m.evaluate(() => window.OCApp.S.tree.log.length) === 1);
  await sleep(m, 300); await shot(m, 'cutbar-mobile');
  ok('手機：剪後提示列在畫面內、不蓋住「過一年」', await m.evaluate(() => { const c = document.getElementById('cut-bar').getBoundingClientRect(), a = document.getElementById('btn-advance').getBoundingClientRect(), W = innerWidth; return !document.getElementById('cut-bar').hidden && c.left >= 0 && c.right <= W && c.bottom <= a.top + 1; }));
  await m.tap('#cut-undo'); await sleep(m, 600);
  ok('手機：提示列「復原」', await m.evaluate(() => window.OCApp.S.tree.log.length) === 0);
  // §3 觸控隨機點樹冠 200 次
  const hr = await m.evaluate(() => {
    const A = window.OCApp, R = A.renderer, stage = document.getElementById('stage');
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; R.segs.forEach(s => { for (let i = 0; i < s.pts.length; i += 2) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); } });
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    let n = 0, hit = 0, list = 0, guard = 0, mouse = 0;
    while (n < 200 && guard++ < 20000) {
      const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0); if (document.elementFromPoint(x, y) !== stage) continue;
      n++; const c = A.distinctCands(R.hitCandidates(x, y, true)); if (c.length >= 1) hit++; if (c.length >= 2) list++; if (R.hitTest(x, y, false)) mouse++;
    }
    return { n: n, hit: hit, list: list, mouse: mouse, box: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)] };
  });
  console.log('§3 觸控隨機點樹冠', JSON.stringify(hr)); global.HIT = hr;
  ok('§3 觸控隨機點樹冠範圍 200 次，命中（選取或跳出清單）≥ 70%', hr.n === 200 && hr.hit / hr.n >= 0.7, (hr.hit / hr.n * 100).toFixed(1) + '%，其中跳出清單 ' + hr.list + ' 次；滑鼠 14px 命中 ' + (hr.mouse / hr.n * 100).toFixed(1) + '%');
  // §3 選擇清單（真實觸控）
  const mp = await m.evaluate(() => {
    const A = window.OCApp, R = A.renderer, stage = document.getElementById('stage'); let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    for (let k = 0; k < 4000; k++) { const x = 40 + rnd() * 250, y = 330 + rnd() * 300; if (document.elementFromPoint(x, y) !== stage) continue; const c = A.distinctCands(R.hitCandidates(x, y, true)); if (c.length >= 2) return { x: x, y: y, n: c.length }; }
    return null;
  });
  ok('§3 找得到會跳出選擇清單的位置（多根重疊處）', !!mp);
  if (mp) {
    await m.touchscreen.tap(mp.x, mp.y); await sleep(m, 600);
    const pk = await m.evaluate(() => { const c = document.querySelector('#pick-root .pick-card'); if (!c) return null; const items = [...c.querySelectorAll('.pick-item')]; return { head: c.querySelector('.pick-h').innerText, n: items.length, hs: items.map(i => Math.round(i.getBoundingClientRect().height)), txt: items.map(i => i.innerText.replace(/\s+/g, ' ')), cancel: !!document.getElementById('pick-cancel'), bottom: c.getBoundingClientRect().bottom, H: innerHeight, ids: window.OCApp.S.pickItems.map(i => i.id) }; });
    ok('§3 選擇清單：標題「你要選哪一根？」、≤4 項、每項 ≥56px、有「取消」', pk && pk.head === '你要選哪一根？' && pk.n >= 2 && pk.n <= 4 && pk.hs.every(h => h >= 55.5) && pk.cancel && pk.bottom <= pk.H, JSON.stringify(pk));
    ok('§3 選擇清單：每項「類型 · 長 N cm · 方向」', pk && pk.txt.every(t => /^\d .+ · 長 \d+ cm · (直立|斜上|斜向|水平|下垂)$/.test(t)), JSON.stringify(pk && pk.txt));
    await shot(m, 'pick-list');
    await m.tap('#pick-root .pick-item:nth-child(2)'); await sleep(m, 700);
    ok('§3 選擇清單：點項目後該枝成為 selected、清單關閉、說明面板開啟', await m.evaluate(ids => window.OCApp.S.selected && window.OCApp.S.selected.id === ids[1] && !window.OCApp.S.pickItems && !document.getElementById('info-panel').hidden, pk.ids));
    await m.tap('#ip-x'); await sleep(m, 500);
    await m.touchscreen.tap(mp.x, mp.y); await sleep(m, 600);
    await m.tap('#pick-cancel'); await sleep(m, 300);
    ok('§3 選擇清單：「取消」關閉', await m.evaluate(() => !window.OCApp.S.pickItems && document.getElementById('pick-root').hidden));
    await m.touchscreen.tap(mp.x, mp.y); await sleep(m, 600);
    await m.touchscreen.tap(30, 220); await sleep(m, 300);
    ok('§3 選擇清單：清單外點一下關閉', await m.evaluate(() => !window.OCApp.S.pickItems && document.getElementById('pick-root').hidden));
  }
  // §5 旋轉按鈕（手機）
  await m.evaluate(() => window.OCApp.camTo({ yaw: 0, zoom: 1, px: 0, py: 0 }, 0)); await sleep(m, 300);
  await m.tap('#btn-rot-l'); await sleep(m, 800);
  ok('§5 手機：按「左轉」yaw +45°、方向文字改變', Math.abs(await m.evaluate(() => window.OCApp.S.cam.yaw) - 45) < 1 && (await m.locator('#dir-pill').innerText()) !== '正面');
  await shot(m, 'rotate-mobile');
  await m.evaluate(() => window.OCApp.camTo({ yaw: 0 }, 0));
  // 觸控拖曳旋轉
  const cdp = await mctx.newCDPSession(m);
  const y0 = await m.evaluate(() => window.OCApp.S.cam.yaw);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 400 }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100 + i * 18, y: 400 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(m, 700);
  ok('手機：單指拖曳旋轉（不觸發選枝）', Math.abs(await m.evaluate(() => window.OCApp.S.cam.yaw) - y0) > 30 && await m.evaluate(() => window.OCApp.S.selected === null));
  // 雙指捏合
  const z0m = await m.evaluate(() => window.OCApp.S.cam.zoom);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 400, id: 1 }, { x: 240, y: 400, id: 2 }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 150 - i * 10, y: 400, id: 1 }, { x: 240 + i * 10, y: 400, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(m, 300);
  ok('手機：雙指捏合縮放', await m.evaluate(() => window.OCApp.S.cam.zoom) > z0m + 0.3, z0m + ' → ' + await m.evaluate(() => window.OCApp.S.cam.zoom));
  await m.evaluate(() => window.OCApp.camTo({ zoom: 1, px: 0, py: 0, yaw: 0 }, 0));
  // 樹況條展開
  await m.tap('#sb-density'); await sleep(m, 200);
  ok('手機：點樹況條膠囊可展開完整', await m.evaluate(() => document.getElementById('statebar').classList.contains('open') && document.querySelector('#statebar .sb-track') && getComputedStyle(document.querySelector('#statebar .sb-track')).display !== 'none'));
  await shot(m, 'statebar-open-mobile');
  await m.tap('#sb-density');
  // 離開對話框（手機）
  await m.tap('#btn-exit'); await m.waitForSelector('#leave-save'); await shot(m, 'leave-mobile'); await m.tap('#leave-stay');
  await m.tap('#btn-advance'); await m.waitForSelector('#speed:not([hidden])'); await m.tap('#speed [data-sp="fast"]'); await sleep(m, 1500);
  await shot(m, 'playback-mobile'); await overflow(m, '播放 390');
  await audit(m, '手機 季節播放');
  ok('手機：播放中有「✕ 離開」', await exitUsable(m));
  await m.waitForSelector('.ycard', { timeout: 20000 }); await sleep(m, 1100);
  await shot(m, 'yearcard-mobile'); await overflow(m, '年度小卡 390');
  await audit(m, '手機 年度小卡');
  ok('手機：年度小卡畫面有「✕ 離開」', await exitUsable(m));
  await m.tap('#yc-next'); await sleep(m, 300);
  // 手機量高度
  await m.tap('#btn-height'); await sleep(m, 900);
  const hym = await m.evaluate(() => { const y = window.OCApp.renderer.heightY; return [y.y200, y.y250, y.y300, window.innerHeight]; });
  ok('手機：量高度三條線在畫面內', hym.slice(0, 3).every(v => v > 0 && v < hym[3]), hym.join(','));
  await shot(m, 'height-mobile'); await m.tap('#btn-height');
  // 手機教學（跳步檢查版面）
  await m.goto('about:blank'); await m.goto(BASE + '#home'); await m.waitForSelector('.tree-card');
  await m.tap('#btn-tutorial'); await m.waitForSelector('#screen-field:not([hidden])'); await sleep(m, 700);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    await m.evaluate(n => { const A = window.OCApp; A.tutGo(n); if (n >= 5 && n <= 6) { const T = A.S.tutorial; A.selectBranch(T.target || [...A.S.tree.branches.keys()][5], 0.05); } else A.S.selected = null; }, n);
    await sleep(m, 800);
    const g = await m.evaluate(() => { const hole = document.getElementById('tut-hole').getBoundingClientRect(), card = document.getElementById('tut-card').getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight; return { inView: card.left >= 0 && card.top >= 0 && card.right <= W + 1 && card.bottom <= H + 1, apart: card.right <= hole.left || hole.right <= card.left || card.bottom <= hole.top || hole.bottom <= card.top || hole.width < 8 }; });
    ok('手機教學步驟 ' + n + '：說明卡在畫面內且不遮目標', g.inView && g.apart, JSON.stringify(g));
    if (n === 1 || n === 3 || n === 4 || n === 5 || n === 6 || n === 8) await shot(m, 'tutorial-mobile-' + n);
  }
  await m.tap('#btn-exit'); await sleep(m, 400);
  await m.goto(BASE + '#guide'); await m.waitForSelector('#guide-body .g-tabs'); await overflow(m, '手冊 390');
  await audit(m, '手機 手冊（怎麼玩）'); await shot(m, 'guide-play-mobile');
  ok('手冊「怎麼玩」：怎麼算分、手機操作小提醒', await m.evaluate(() => { const t = document.getElementById('guide-body').innerText; return /怎麼算分/.test(t) && /每年 20 分/.test(t) && /手機操作小提醒/.test(t) && /左轉/.test(t) && /按「剪」/.test(t) && /復原/.test(t); }));
  await m.click('.g-tab[data-tab="types"]'); await sleep(m, 300); await shot(m, 'guide-types-mobile'); await overflow(m, '手冊枝條辨識 390');
  ok('手機：枝條辨識卡片一欄', await m.evaluate(() => getComputedStyle(document.querySelector('.type-grid')).gridTemplateColumns.split(' ').length === 1));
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
  const states0 = await r.evaluate(() => document.querySelector('#speed [aria-pressed="true"]').dataset.sp);
  ok('預設播放速度為「慢」', states0 === 'slow');
  const states = await r.evaluate(() => new Promise(res => { const seen = new Set(); const t0 = performance.now(); (function f() { const pb = window.OCApp.S.pb; if (pb) seen.add(pb.p); if (performance.now() - t0 < 6500 && pb) requestAnimationFrame(f); else res([...seen]); })(); }));
  ok('減少動態：季節播放只在 4 個節點間切換（淡入）', states.length > 0 && states.length <= 4 && states.every(p => [0.25, 0.5, 0.75, 1].includes(p)), JSON.stringify(states));
  await r.click('#speed [data-sp="fast"]');
  await r.waitForSelector('.ycard', { timeout: 10000 });
  await rctx.close();

  // ================= v0.6 §1 大字模式（--fs-base 19px）：手機與桌面 =================
  async function bigFlow(vp, mobile, tag) {
    const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
    await c.addInitScript(() => { try { if (!sessionStorage.getItem('seen')) { localStorage.setItem('oc.bigText', '1'); sessionStorage.setItem('seen', '1'); } } catch (e) { } });
    const q = await c.newPage(); hook(q, 'B' + tag);
    await q.goto(BASE + '#home'); await q.waitForSelector('.tree-card'); await sleep(q, 900);
    const T = '大字 ' + tag;
    ok(T + '：--fs-base 為 19px（記憶 oc.bigText）', await q.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs-base').trim()) === '19px');
    await shot(q, 'home-' + tag + '-big'); await overflow(q, T + ' 開場'); await audit(q, T + ' 開場');
    ok(T + '：開場「字太小？」連結顯示為「字已放大。按這裡縮小」', (await q.locator('#btn-bigtext-link').innerText()).includes('縮小'));
    await q.click('.tree-card[data-scn="mature"]'); await q.click('#btn-go'); await q.waitForSelector('#screen-field:not([hidden])'); await sleep(q, 900);
    await shot(q, 'field-' + tag + '-big'); await overflow(q, T + ' 修剪'); await audit(q, T + ' 修剪（未選枝）');
    await q.click('#btn-next'); await sleep(q, 1100);
    await shot(q, 'panel-' + tag + '-big'); await overflow(q, T + ' 說明面板'); await audit(q, T + ' 說明面板');
    ok(T + '：說明面板「剪」鈕在畫面內且可見', await q.evaluate(() => { const r = document.getElementById('ip-cut').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 55.5; }));
    await q.click('#ip-cut'); await sleep(q, 500); await shot(q, 'cutbar-' + tag + '-big');
    ok(T + '：剪後提示列在畫面內', await q.evaluate(() => { const c = document.getElementById('cut-bar').getBoundingClientRect(); return !document.getElementById('cut-bar').hidden && c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight; }));
    await q.click('#btn-advance'); await q.waitForSelector('#speed:not([hidden])'); await sleep(q, 1500);
    await shot(q, 'playback-' + tag + '-big'); await overflow(q, T + ' 播放'); await audit(q, T + ' 季節播放');
    await q.click('#btn-skip'); await q.waitForSelector('.ycard'); await sleep(q, 1100);
    await shot(q, 'yearcard-' + tag + '-big'); await overflow(q, T + ' 年度小卡'); await audit(q, T + ' 年度小卡');
    await q.click('#yc-next'); await sleep(q, 400);
    await q.click('#btn-menu'); await q.waitForSelector('.menu-box'); await audit(q, T + ' 選單');
    ok(T + '：選單有「大字模式」開關且為開', await q.getAttribute('#mn-big', 'aria-checked') === 'true');
    await q.click('#mn-big'); await sleep(q, 300);
    ok(T + '：選單關掉大字模式 → 16px 並記憶', await q.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs-base').trim() === '16px' && localStorage.getItem('oc.bigText') === '0'));
    await q.click('#mn-big'); await q.click('.menu-box .menu-x'); await sleep(q, 300);
    await q.goto(BASE + '#guide'); await q.waitForSelector('#guide-body .g-tabs'); await sleep(q, 300);
    await overflow(q, T + ' 手冊'); await audit(q, T + ' 手冊（怎麼玩）');
    await c.close();
  }
  await bigFlow({ width: 390, height: 844 }, true, 'mobile');
  await bigFlow({ width: 1280, height: 800 }, false, 'desktop');

  // ================= 開場 AudioContext（自動播放放行參數）=================
  const b2 = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c2 = await b2.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await c2.newPage(); hook(p2, 'A');
  await p2.goto(BASE + '#home'); await p2.waitForSelector('.tree-card'); await sleep(p2, 1200);
  ok("音訊：自動播放放行時載入即為 'running'（開場就有聲音）", await p2.evaluate(() => window.OC.audio.status().state) === 'running');
  await p2.evaluate(() => { const a = window.OC.audio; a.snip(); a.thud(); a.ding(); a.phraseCard(); a.phraseFinal('油茶職人'); a.phraseFinal('油茶新手'); a.setSeason(1.5); a.setSeason(2.5); a.setSeason(3.5); });
  await sleep(p2, 600);
  await b2.close();

  await browser.close();
  ok('pageerror/console error = 0', errors.length === 0, errors.join(' | '));
  const fail = results.filter(x => !x[1]).length;
  console.log(fail ? fail + ' FAILED' : 'ALL PASS (' + results.length + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

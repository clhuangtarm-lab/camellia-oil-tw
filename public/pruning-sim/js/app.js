(function () {
  var G = window;
  var OC = G.OC = G.OC || {};
  var TR, UI, AU, $;
  var rules, P, renderer = null;
  var S = {
    screen: 'home', phase: 'home', tree: null, demo: null, winterSnapshot: null, scenarioId: null, seed: 0, difficulty: 'normal',
    view: 'side', overlay: 'none', showHeight: false, selected: null, hover: null, album: [], finished: false,
    thumbs: {}, speed: 'slow', pick: { scn: 'mature', diff: 'normal' }, tutorial: null, pb: null, sv: null, glow: null, basketN: 0,
    hideIds: null, trunc: null, veil: 0, msg: '',
    cam: { yaw: 0, zoom: 1, px: 0, py: 0 }, camAnim: null, camSaved: null, inertia: null,
    hintsOn: false, visited: new Set(), cands: [], pred: null, ipOpen: false, leaving: false, paused: false,
    pickItems: null, big: false, rotHold: 0
  };
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
  var DUR = { slow: 16, mid: 10, fast: 5 };
  var DIR_NAMES = ['正面', '左前側', '左側', '左後側', '背面', '右後側', '右側', '右前側'];
  var cutBarT = 0, cutBarT2 = 0;
  var TL_DESC = ['新梢從枝端冒出來', '花芽在夏天悄悄形成', '果實成熟，落進籃子', '白花先開，之後結出小果'];
  var SEASON_CH = ['春', '夏', '秋', '冬'];
  var lastTs = 0, dirty = true, debrisStack = [], albumFull = false, lastThud = 0, lastLanded = 0, lastSeasonSent = -1, prevHash = '#home';
  var ZMIN = 0.8, ZMAX = 2.2;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function diffInfo(id) { return UI.DIFF.filter(function (d) { return d.id === id; })[0] || UI.DIFF[1]; }
  function ease(x) { return x * x * (3 - 2 * x); }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }

  // ---------- 存讀 ----------
  function saveObject() { return { scenarioId: S.scenarioId, seed: S.seed, tree: TR.toJSON(S.tree), finished: S.finished || S.tree.year > 5, difficulty: S.difficulty }; }
  function save() {
    if (!S.tree || S.tutorial) return;
    lsSet('oc.save', JSON.stringify(saveObject()));
    lsSet('oc.album', JSON.stringify(S.album));
  }
  function loadSave() {
    var raw = lsGet('oc.save');
    if (!raw) return null;
    try { var o = JSON.parse(raw); if (o && o.tree && o.tree.branches) return o; } catch (e) { }
    return null;
  }
  function defaultHints() { S.hintsOn = S.difficulty === 'easy'; }
  function restore(o) {
    S.scenarioId = o.scenarioId; S.seed = o.seed; S.finished = !!o.finished; S.difficulty = o.difficulty || 'normal'; S.tutorial = null;
    S.tree = TR.fromJSON(o.tree);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    var snap = TR.clone(S.tree);
    while (snap.log.length) TR.undo(snap);
    S.winterSnapshot = snap;
    S.cam = { yaw: 0, zoom: 1, px: 0, py: 0 }; S.camAnim = null; S.camSaved = null; S.showHeight = false; defaultHints();
    resetWinterState(); S.phase = S.finished ? 'final' : 'winter';
  }
  function resetWinterState() {
    hideCutBar(); S.selected = null; S.msg = ''; S.sv = null; S.pb = null; S.hideIds = null; S.trunc = null; S.veil = 0; debrisStack = []; S.visited = new Set(); S.pred = null; S.paused = false;
    if (renderer) { renderer.clearFx(); renderer.invalidate(); }
    if (S.tree) { renderer && renderer.fitTo(S.tree, false); computeGlow(); refreshPred(); }
    S.basketN = S.tree && S.tree.history.length ? Math.min(40, renderer ? S.basketN : 0) : 0;
    dirty = true;
  }
  function resume() {
    var o = loadSave(); if (!o) return;
    restore(o);
    if (location.hash === '#field') route(); else location.hash = '#field';
  }

  // ---------- 匯出／匯入（研究筆記） ----------
  function noteHandlers() {
    return {
      csv: function () { OC.exporter.downloadCsv(S.tree); },
      json: function () { OC.exporter.downloadBackup(saveObject()); },
      image: function () { return OC.exporter.downloadResult(S.tree, finalData()); },
      parseImport: function (text) { return OC.exporter.parseBackup(text); },
      hasCurrent: function () { return !!(S.tree || loadSave()); },
      applyImport: function (sv) {
        if (!lsSet('oc.save', JSON.stringify(sv))) return { ok: false, error: '瀏覽器空間不足，備份沒有寫進去。請清出一些空間（例如刪除相簿照片）後再匯入。' };
        try { restore(sv); } catch (e) { return { ok: false, error: '備份讀進來後無法還原（' + e.message + '）。請重新下載備份再試。' }; }
        return { ok: true };
      },
      rerender: renderNotesScreen,
      albumFull: function () { return albumFull; }
    };
  }
  function renderNotesScreen() { UI.renderNotes($('notes-body'), S.tree, S.album, noteHandlers()); }

  // ---------- 開始新局 ----------
  function start(id, seed, diff, site) {
    site = site || (S.tree && S.tree.site) || 'flat'; S.overlay = 'none';
    S.scenarioId = id; S.seed = seed != null ? seed : (Date.now() % 1000000);
    if (diff) S.difficulty = diff; else if (!S.difficulty) S.difficulty = 'normal';
    S.tutorial = null; hideTut();
    S.tree = OC.scenarios.create(id, S.seed, site);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    S.winterSnapshot = TR.clone(S.tree);
    S.finished = false; S.thumbs = {}; S.basketN = 0; S.phase = 'winter';
    S.cam = { yaw: 0, zoom: 1, px: 0, py: 0 }; S.camAnim = null; S.camSaved = null; S.showHeight = false; defaultHints();
    try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
    resetWinterState();
    save();
    if (location.hash === '#field') route(); else location.hash = '#field';
  }

  // ---------- 攝影機（旋轉、縮放、平移） ----------
  function zMin() { return S.showHeight ? 0.08 : ZMIN; }
  function camTo(to, dur, done) {
    var c = S.cam, t = { yaw: c.yaw, zoom: c.zoom, px: c.px, py: c.py }, k;
    for (k in to) t[k] = to[k];
    S.inertia = null;
    if (!dur || reduce) { S.cam = t; S.camAnim = null; dirty = true; if (done) done(); return; }
    S.camAnim = { from: { yaw: c.yaw, zoom: c.zoom, px: c.px, py: c.py }, to: t, t0: performance.now(), dur: dur * 1000, done: done }; dirty = true;
  }
  function stepCam(ts) {
    var a = S.camAnim; if (!a) return;
    var p = clamp((performance.now() - a.t0) / a.dur, 0, 1), e = ease(p);
    ['yaw', 'zoom', 'px', 'py'].forEach(function (k) { S.cam[k] = a.from[k] + (a.to[k] - a.from[k]) * e; });
    dirty = true;
    if (p >= 1) { S.camAnim = null; if (a.done) a.done(); }
  }
  function stepInertia(dt) {
    var v = S.inertia; if (!v) return;
    S.cam.yaw += v.v * dt; v.v *= Math.pow(0.02, dt / 0.5); dirty = true;
    if (Math.abs(v.v) < 2) S.inertia = null;
  }
  function clampPan() {
    var W = window.innerWidth, H = window.innerHeight, z = S.cam.zoom, mx = 0.3 * W + Math.max(0, z - 1) * 0.5 * W, my = 0.3 * H + Math.max(0, z - 1) * 0.5 * H;
    S.cam.px = clamp(S.cam.px, -mx, mx); S.cam.py = clamp(S.cam.py, -my, my);
  }
  // 以畫面上的 (cx, cy) 為不動點縮放到 z2；z2 回到 1 以下時平移歸零
  function zoomAt(z2, cx, cy, dur) {
    var F = renderer.fit; if (!F) return;
    var c = S.cam, z0 = c.zoom; z2 = clamp(z2, zMin(), ZMAX);
    var fx = F.cx, fy = F.fy != null ? F.fy : F.gy;
    if (cx == null) { cx = fx; cy = fy; }
    var px = cx - fx - (cx - fx - c.px) * z2 / z0, py = cy - fy - (cy - fy - c.py) * z2 / z0;
    if (z2 <= 1.001 && !S.showHeight) { px = 0; py = 0; }
    camTo({ zoom: z2, px: px, py: py }, dur == null ? 0.18 : dur);
    if (!dur && dur !== 0) { /* 動畫中不夾平移 */ }
  }
  function zBase() { return S.camAnim ? S.camAnim.to.zoom : S.cam.zoom; }
  function yawNear(cur, target) { return target + 360 * Math.round((cur - target) / 360); }
  // 轉到讓枝條正對觀看者（最短角度，0.5 秒）
  function faceBranch(b, done) {
    var mx = (b.p0.x + b.p1.x) / 2, my = (b.p0.y + b.p1.y) / 2, r = Math.sqrt(mx * mx + my * my);
    var tgt = r < 12 ? S.cam.yaw : yawNear(S.cam.yaw, -90 - Math.atan2(my, mx) * 180 / Math.PI);
    camTo({ yaw: tgt, px: 0, py: 0, zoom: Math.min(S.cam.zoom, 1.4) }, 0.5, done);
  }
  // 說明面板擋到被選的枝時，把樹平移開
  function ensureVisible() {
    if (!S.selected || !renderer) return;
    var pt = renderer.pointAt(S.selected.id, S.selected.t <= OC.P.cut.thinMaxT.value ? 0.3 : S.selected.t); if (!pt) return;
    var pn = $('info-panel'); if (pn.hidden) return;
    var r = pn.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, to = {};
    if (W >= 900) {
      var left = r.left - 110;
      if (pt.x > left - 30 && pt.y > r.top - 30) { to.px = clamp(S.cam.px - (pt.x - (left - 70)), -0.5 * W, 0.5 * W); }
    } else {
      var bl = visRect('hud-bl'), sb = visRect('statebar') || visRect('hud-tl'), lo = (bl ? Math.min(bl.top, r.top) : r.top) - 34, hi = (sb ? sb.bottom : 100) + 34, br = visRect('hud-br');
      if (lo < hi) lo = hi;
      if (pt.y > lo || pt.y < hi) to.py = clamp(S.cam.py - (pt.y - (lo * 0.6 + hi * 0.4)), -0.7 * H, 0.7 * H);
      if (br && pt.x > br.left - 24) to.px = clamp(S.cam.px - (pt.x - (br.left - 60)), -0.5 * W, 0.5 * W);
    }
    if (to.px != null || to.py != null) camTo(to, 0.3);
  }
  function resetPanIfIdle() { if (S.cam.zoom <= 1.02 && !S.showHeight && (S.cam.px || S.cam.py)) camTo({ px: 0, py: 0 }, 0.3); }


  // ---------- 大字模式（v0.6） ----------
  function applyBigText(on, persist) {
    S.big = !!on; OC.fs = on ? 19 : 16;
    document.documentElement.classList.toggle('big-text', !!on);
    if (persist) lsSet('oc.bigText', on ? '1' : '0');
    var b = $('btn-bigtext'); if (b) { b.setAttribute('aria-pressed', String(!!on)); $('bigtext-txt').textContent = on ? '大字 ✓' : '大字'; }
    var lk = $('btn-bigtext-link'); if (lk) lk.textContent = on ? '字已放大。按這裡縮小' : '字太小？按這裡放大';
    if (renderer) { lastSafeKey = ''; renderer.invalidate(); setTimeout(function () { layoutHud(); applyLayout(); dirty = true; }, 30); layoutHud(); dirty = true; }
  }
  function toggleBig() { applyBigText(!S.big, true); }

  // ---------- 旋轉按鈕（取代指南針） ----------
  function dirName(yaw) { var n = ((yaw % 360) + 360) % 360; return DIR_NAMES[Math.round(n / 45) % 8]; }
  function rotStep(dir) {
    if (S.screen !== 'field') return;
    var base = S.camAnim ? S.camAnim.to.yaw : S.cam.yaw;
    camTo({ yaw: base + dir * 45 }, 0.4);
  }
  function bindRot(id, dir) {
    var b = $(id), timer = 0, held = false;
    function stop() { clearTimeout(timer); timer = 0; if (held) { held = false; S.rotHold = 0; } }
    b.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      held = false; clearTimeout(timer);
      timer = setTimeout(function () { held = true; S.camAnim = null; S.rotHold = dir; }, 450);
    });
    b.addEventListener('pointerup', function () { var was = held, pending = !!timer; stop(); if (!was && pending) rotStep(dir); });
    b.addEventListener('pointercancel', stop);
    b.addEventListener('pointerleave', stop);
    b.addEventListener('click', function (e) { if (e.detail === 0) rotStep(dir); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function updateDir() { var d = $('dir-pill'); if (d) { var t = dirName(S.cam.yaw); if (d.textContent !== t) d.textContent = t; } }

  // ---------- 上方 HUD 的相對位置（教練提示、暫停鈕）與樹的安全區 ----------
  function visRect(id) { var e = $(id); if (!e || e.hidden || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; var r = e.getBoundingClientRect(); return r.width > 0 ? r : null; }
  function layoutHud() {
    var sb = visRect('statebar'), tl = visRect('timeline'), co = $('coach'), pz = $('btn-pause'), cn = $('counters');
    if (sb && co) co.style.top = $('light-card').style.top = Math.round(sb.bottom + 8) + 'px';
    if (tl && pz) {
      var top = Math.round(tl.bottom + 8); pz.style.top = top + 'px'; if (cn) cn.style.top = top + 'px';
    }
  }
  function hudInset() {
    var H = window.innerHeight, t = 0, b = 0;
    ['statebar', 'timeline', 'btn-pause', 'topright', 'hud-tl'].forEach(function (id) { var q = visRect(id); if (q && q.top < H * 0.5) t = Math.max(t, q.bottom); });
    ['hud-bar', 'hud-bl', 'speed'].forEach(function (id) { var q = visRect(id); if (q && q.top > H * 0.5) b = Math.max(b, H - q.top); });
    return { t: t, b: b };
  }

  // ---------- 修剪 ----------
  function leafLoss() {
    var t = S.tree, r = 0;
    t.log.forEach(function (a) { r += a.leafRemoved; });
    return t.winterLeaf0 > 0 ? r / t.winterLeaf0 : 0;
  }
  function previewLoss() {
    if (!S.selected || !S.tree || !S.tree.branches.has(S.selected.id)) return 0;
    return UI.cutStats(S.tree, S.selected.id, S.selected.t).loss;
  }
  function refreshPred() { try { S.pred = S.tree && S.tree.season === 'winter' ? OC.metrics.predictView(S.tree) : S.pred; } catch (e) { S.pred = null; } }
  function computeGlow() {
    var set = new Set();
    S.cands = S.tree && S.phase === 'winter' ? UI.actCandidates(S.tree) : [];
    if (S.tree && S.phase === 'winter' && S.hintsOn && S.difficulty !== 'hard') S.cands.forEach(function (id) { set.add(id); });
    S.glow = set;
  }
  function afterChange() {
    var t = S.tree;
    TR.recompute(t); OC.metrics.computeLight(t);
    if (S.selected && !t.branches.has(S.selected.id)) S.selected = null;
    refreshPred(); computeGlow(); updateAll(); save();
  }
  function selectedPoint() {
    if (!S.selected) return null;
    var thin = S.selected.t <= OC.P.cut.thinMaxT.value;
    return renderer.pointAt(S.selected.id, thin ? 0.02 : S.selected.t);
  }
  function floatText(x, y, html) {
    var el = document.createElement('div'); el.className = 'cut-float'; el.innerHTML = html;
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
    $('screen-field').appendChild(el); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1300);
  }
  function doCut(id, tt) {
    if (S.phase !== 'winter') return;
    var b0 = S.tree.branches.get(id), j = b0 ? UI.judge(S.tree, b0) : null;
    var fruity = !!(b0 && (b0.buds > 0 || b0.flags.indexOf('fruiting') >= 0));
    var sp = (S.selected && S.selected.id === id) ? selectedPoint() : null;
    if (!sp && b0) sp = renderer.pointAt(id, tt <= OC.P.cut.thinMaxT.value ? 0.05 : tt);
    var r = TR.cut(S.tree, id, tt);
    if (!r.ok) { S.msg = r.reason; toast(r.reason); updateAll(); return; }
    var partial = r.mode === 'head' ? { id: id, t: tt } : null;
    var deb = renderer.spawnDebris(r.removedIds, partial, lastTs);
    if (sp) renderer.snip(sp.x, sp.y, sp.ang + Math.PI / 2, lastTs); else renderer.shake(lastTs);
    var last = S.tree.log[S.tree.log.length - 1], rt = last && last.rating, name = r.mode === 'thin' ? '疏剪' : (j && j.advice === 'pullback' ? '回縮' : '短截');
    if (last && j) { last.typeName = j.typeName; last.modeName = name; }
    var line = rt ? UI.ratingLine(rt, name) : name;
    if (sp) floatText(sp.x, sp.y - 14, '<span class="' + (rt && rt.pts < 0 ? 'cf-warn' : 'cf-ok') + '">' + line + '</span>');
    S.cutLine = line;
    debrisStack.push({ n: S.tree.log.length, deb: deb });
    AU && AU.snip(); setTimeout(function () { AU && AU.thud(); }, 380);
    S.selected = null; S.msg = '';
    closePick();
    afterChange();
    resetPanIfIdle();
    showCutBar();
  }
  function doUndo() {
    if (S.phase !== 'winter' || !S.tree.log.length) return;
    closePick(); hideCutBar();
    var act = S.tree.log[S.tree.log.length - 1], n = S.tree.log.length;
    var rec = debrisStack.length && debrisStack[debrisStack.length - 1].n === n ? debrisStack.pop() : null;
    TR.undo(S.tree); S.selected = null;
    if (rec && rec.deb && !reduce) {
      var hide = new Set(); act.removed.forEach(function (r) { hide.add(r.id); });
      S.hideIds = hide; S.trunc = act.mode === 'head' ? (function () { var o = {}; o[act.branchId] = act.t; return o; })() : null;
      renderer.spawnReverse(rec.deb);
      setTimeout(function () { S.hideIds = null; S.trunc = null; dirty = true; }, 410);
    }
    afterChange();
  }
  // 剪完後的提示列：已剪下　[↶ 復原]，停留 6 秒後淡出；再剪一刀則重新計時
  function showCutBar() {
    var el = $('cut-bar'); if (!el) return;
    $('cut-note').textContent = S.cutLine || '';
    clearTimeout(cutBarT); clearTimeout(cutBarT2);
    el.classList.remove('fade'); el.hidden = false;
    cutBarT = setTimeout(function () { el.classList.add('fade'); cutBarT2 = setTimeout(function () { el.hidden = true; el.classList.remove('fade'); }, 600); }, 5400);
  }
  function hideCutBar() { var el = $('cut-bar'); if (!el) return; clearTimeout(cutBarT); clearTimeout(cutBarT2); el.hidden = true; el.classList.remove('fade'); }
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); $('app').appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 1800);
  }

  // ---------- 點選與說明面板 ----------
  function selectBranch(id, t, noView) {
    S.selected = { id: id, t: t }; S.msg = '';
    updateAll();
    if (!noView) ensureVisible();
  }
  function panelHandlers() {
    var thinMax = function () { return OC.P.cut.thinMaxT.value; };
    return {
      close: function () { S.selected = null; updateAll(); resetPanIfIdle(); },
      cut: function () { if (S.selected) doCut(S.selected.id, S.selected.t <= thinMax() ? 0.05 : S.selected.t); },
      parent: function () {
        var b = S.tree.branches.get(S.selected.id); if (!b || b.parentId == null) return;
        selectBranch(b.parentId, 0.05);
      },
      mid: function () { if (S.selected) { S.selected.t = 0.5; updateAll(); } },
      hint: function () {
        var b = S.tree.branches.get(S.selected.id), j = UI.judge(S.tree, b);
        S.selected.t = j.advice === 'pullback' ? UI.pullbackT(S.tree, b) : 0.05; updateAll();
      },
      moreToggled: function (open) { S.ipOpen = open; var pn = $('info-panel'); if (!pn.hidden) { $('app').style.setProperty('--drawer-h', pn.offsetHeight + 'px'); ensureVisible(); } }
    };
  }
  // 預設剪點：疏剪建議→基部、回縮建議→下方分叉處，其他照點的位置
  function defaultCutT(id, hitT) {
    var hb = S.tree.branches.get(id), hj = hb ? UI.judge(S.tree, hb) : null;
    if (hj && hj.advice === 'thin') return 0.05;
    if (hj && hj.advice === 'pullback') return UI.pullbackT(S.tree, hb);
    return hitT;
  }
  // 範圍內「不同的」枝：互為父子且彼此距離 < 12px 的算同一根（留較近的）
  var PICK_CLOSE = 14, PICK_GAP = 14; // 觸控點離最近枝 ≤ 14px，且第二根比它至少遠 14px → 直接選
  function distinctCands(list) {
    var kept = [];
    list.forEach(function (c) {
      var b = S.tree.branches.get(c.id); if (!b) return;
      for (var i = 0; i < kept.length; i++) {
        var k = kept[i], kb = S.tree.branches.get(k.id);
        var rel = (b.parentId === k.id) || (kb && kb.parentId === c.id);
        if (rel && Math.sqrt((c.x - k.x) * (c.x - k.x) + (c.y - k.y) * (c.y - k.y)) < 12) return;
      }
      kept.push(c);
    });
    return kept;
  }
  function closePick() { if (!S.pickItems) return; S.pickItems = null; UI.closePick($('pick-root')); dirty = true; }
  function openPick(cands) {
    var items = cands.slice(0, 4).map(function (c, i) {
      var b = S.tree.branches.get(c.id), bl = UI.branchLine(S.tree, b);
      return { id: c.id, t: c.t, t0: defaultCutT(c.id, c.t), n: i + 1, typeKey: bl.typeKey, text: bl.text };
    });
    S.pickItems = items; var born = performance.now();
    // 手指離開螢幕後瀏覽器會補一個 click，剛好落在新出現的清單上；開啟後 0.4 秒內忽略，避免誤選
    var late = function () { return performance.now() - born > 400; };
    UI.renderPick($('pick-root'), items, {
      choose: function (it) { if (late()) { closePick(); selectBranch(it.id, it.t0); } },
      cancel: function () { if (late()) closePick(); }
    });
    // 清單蓋住畫面下方：若被點的枝在清單底下，把樹往上平移
    requestAnimationFrame(function () {
      var card = document.querySelector('#pick-root .pick-card'); if (!card || !renderer) return;
      var top = card.getBoundingClientRect().top, lowest = 0;
      items.forEach(function (it) { var pt = renderer.pointAt(it.id, it.t); if (pt && pt.y > lowest) lowest = pt.y; });
      if (lowest > top - 90) camTo({ py: S.cam.py - (lowest - (top - 110)) }, 0.3);
    });
    dirty = true;
  }
  var PH = null;
  function updatePanel() {
    var el = $('info-panel'), app = $('app');
    var show = S.selected && S.phase === 'winter' && S.screen === 'field' && S.tree && S.tree.branches.has(S.selected.id);
    if (!show) { el.hidden = true; app.classList.remove('has-panel'); app.style.removeProperty('--drawer-h'); return; }
    var b = S.tree.branches.get(S.selected.id);
    var d = UI.describeBranch(S.tree, b, S.selected, leafLoss());
    if (!PH) PH = panelHandlers();
    UI.renderInfo(el, d, PH, S.ipOpen);
    el.hidden = false; app.classList.add('has-panel');
    app.style.setProperty('--drawer-h', el.offsetHeight + 'px');
  }
  function nextBranch() {
    if (S.phase !== 'winter' || !S.tree) return;
    closePick();
    var c = UI.actCandidates(S.tree), pick = null, i;
    for (i = 0; i < c.length; i++) if (!S.visited.has(c[i])) { pick = c[i]; break; }
    if (pick == null) {
      if (!c.length) { toast('該處理的枝都處理完了，可以過一年'); return; }
      S.visited = new Set(); toast('該處理的枝都看過了'); return;
    }
    S.visited.add(pick);
    var b = S.tree.branches.get(pick), j = UI.judge(S.tree, b);
    selectBranch(pick, j.advice === 'pullback' ? UI.pullbackT(S.tree, b) : 0.05, true);
    faceBranch(b, ensureVisible);
  }

  // ---------- 量高度 ----------
  function setHeight(on) {
    if (S.phase !== 'winter') { toast('冬天才能量'); return; }
    if (on === S.showHeight) return;
    S.showHeight = on;
    if (on) {
      S.camSaved = { zoom: S.cam.zoom, px: S.cam.px, py: S.cam.py };
      // 只拉遠到「樹高的 1.3 倍、且至少看得到 200 公分」為止（上限 320），矮樹不會縮到看不見；更高的線在畫面頂端以箭頭標示
      var th = 0; S.tree.branches.forEach(function (b) { if (b.health !== 'dead' && b.p1.z > th) th = b.p1.z; });
      var fitZ = clamp(Math.max(220, th * 1.3), 220, 320);
      var need = renderer.heightZoom(fitZ, window.innerWidth < 760 ? 120 : 96);
      camTo({ zoom: clamp(Math.min(S.cam.zoom, need), 0.08, ZMAX), px: 0, py: 0 }, 0.4);
    } else if (S.camSaved) { var sv = S.camSaved; S.camSaved = null; camTo(sv, 0.4); }
    updateAll();
  }

  // ---------- 畫面更新 ----------
  function coachFor() {
    var lines = (rules.coachLines && rules.coachLines.lines) || [], ll = leafLoss(), lim = UI.lossLimit(S.tree), lab = S.pred ? S.pred.label : '', sc = S.scenarioId, id = 'default';
    if (ll > lim) id = 'tooMuch';
    else if (ll > 0.25) id = sc === 'young' ? 'youngMany' : 'oldMany';
    else if (S.tree.log.length && lab === '剛好') id = 'goodDensity';
    else if (sc === 'old') id = 'old';
    else if (sc === 'young') id = 'young';
    else if ((sc === 'mature' || sc === 'early') && (lab === '偏密' || lab === '過密')) id = 'dense';
    var ln = lines.filter(function (x) { return x.id === id; })[0];
    return ln ? ln.text : '';
  }
  function updateCoach() {
    var c = $('coach');
    if (S.tutorial || S.showHeight || S.overlay === 'light' || S.phase !== 'winter' || S.screen !== 'field' || !S.pred || !S.tree) { c.hidden = true; return; }
    $('coach-main').textContent = coachFor();
    var ps = 0; S.tree.log.forEach(function (a) { if (a.rating) ps += a.rating.pts; });
    ps = Math.max(0, Math.min(OC.score.cfg.year.skillMax, ps));
    $('pts-pill').textContent = '今年剪枝 ' + (ps > 0 ? '+' : '') + ps + ' 分';
    var sp = S.pred.waterSprouts, lv = sp <= 1 ? 'low' : (sp <= 4 ? 'mid' : 'high'), word = rules.coachLines.sprouts[lv];
    var pills = $('coach-pills'); UI.clear(pills);
    pills.appendChild(UI.h('span', {}, ['春天冒強枝 ', UI.h('b', { text: word })]));
    pills.appendChild(UI.h('span', {}, ['夏天 ', UI.h('b', { text: S.pred.label })]));
    c.hidden = false;
  }
  // 光照圖例卡：各部位受光，和這個冬天剛開始時比較
  function updateLightCard() {
    var el = $('light-card'), on = S.overlay === 'light' && S.phase === 'winter' && S.screen === 'field' && !!S.tree && !S.showHeight;
    el.hidden = !on; $('app').classList.toggle('light-on', on); if (on) UI.renderLightCard(el, S.tree, S.winterSnapshot, S.cam.yaw);
  }
  function updateAll() {
    var t = S.tree; if (!t) return;
    renderer.invalidate();
    var yr = Math.min(5, t.year), hudSeason = S.pb ? SEASON_CH[Math.min(3, Math.floor(S.pb.p * 4))] : '冬';
    $('hud-year').textContent = '第 ' + yr + ' 年 · ' + hudSeason;
    var dots = $('hud-dots'); UI.clear(dots);
    for (var i = 1; i <= 5; i++) dots.appendChild(UI.h('i', { class: i < t.year ? 'done' : (i === t.year && !S.finished ? 'cur' : '') }));
    if (S.phase === 'winter') {
      if (!S.pred) refreshPred();
      S.cands = UI.actCandidates(t);
      var ll = leafLoss(), pv = previewLoss(), pr = S.pred || { density: 0.9, label: '剛好', nextBuds: null };
      UI.updateStateBar({ loss: ll, preview: pv, density: pr.density, label: pr.label, buds: pr.nextBuds, hard: S.difficulty === 'hard' });
    }
    $('btn-undo').disabled = !t.log.length || S.phase !== 'winter';
    var adv = $('btn-advance');
    adv.disabled = S.phase !== 'winter';
    adv.classList.toggle('nudge', !!S.tutorial && S.tutorial.step === 9);
    var hard = S.difficulty === 'hard';
    $('btn-hints').hidden = hard; $('btn-next').hidden = hard || S.phase !== 'winter';
    $('btn-hints').setAttribute('aria-pressed', String(S.hintsOn));
    $('hint-n').textContent = String(S.cands.length);
    $('btn-height').setAttribute('aria-pressed', String(S.showHeight));
    $('btn-height').setAttribute('aria-disabled', String(S.phase !== 'winter'));
    $('btn-light').setAttribute('aria-pressed', String(S.overlay === 'light'));
    updatePanel(); updateCoach(); updateLightCard(); updateDir(); layoutHud();
    tutCheck();
    dirty = true;
  }
  function updateSoundBtn() {
    var st = AU.status(), b = $('btn-sound');
    var txt = { all: '聲音：開', ambient: '只有環境音', mute: '聲音：關', custom: '聲音：自訂' }[st.mode];
    UI.clear(b); b.appendChild(UI.soundIcon(st.mode)); b.appendChild(UI.h('span', { class: 'snd-txt', text: txt }));
    b.setAttribute('data-mode', st.mode);
  }
  function applyPhase() {
    var scr = S.screen, ph = S.phase, f = $('screen-field');
    $('app').setAttribute('data-phase', scr === 'field' ? ph : scr);
    f.hidden = !(scr === 'field' && (ph === 'winter' || ph === 'playback'));
    var win = ph === 'winter', pb = ph === 'playback';
    $('statebar').hidden = !win; $('hud-bar').hidden = !win; $('hud-bl').hidden = !win; $('hud-br').hidden = !(win || pb);
    $('btn-pause').hidden = !pb; if (!win) { hideCutBar(); closePick(); }
    $('app').classList.toggle('pb-on', pb);
    $('btn-light').hidden = pb;
    $('timeline').hidden = !pb; $('counters').hidden = !pb; $('speed').hidden = !pb;
    if (!win) { $('info-panel').hidden = true; $('coach').hidden = true; $('light-card').hidden = true; $('btn-next').hidden = true; $('app').classList.remove('has-panel'); }
    if (!pb) $('moment').hidden = true;
    var inGame = scr === 'field' || scr === 'review';
    $('topright').hidden = !(scr === 'home' || inGame);
    $('btn-exit').hidden = !inGame; $('btn-bigtext').hidden = scr !== 'home';
    $('exit-txt').textContent = S.tutorial ? '結束練習' : '離開';
    $('btn-exit').setAttribute('aria-label', S.tutorial ? '結束練習' : '離開');
    $('card-root').hidden = !(scr === 'field' && (ph === 'card' || ph === 'final')) || !$('card-root').firstChild;
    layoutTut(); layoutHud();
  }

  // ---------- 繪圖狀態 ----------
  function renderState(ts) {
    return {
      view: 'side', overlay: S.phase === 'winter' ? S.overlay : 'none', selectedId: S.selected && S.phase === 'winter' ? S.selected.id : null, hoverId: S.phase === 'winter' && S.screen === 'field' ? S.hover : null,
      cutPreview: S.selected && S.phase === 'winter' ? { id: S.selected.id, t: S.selected.t } : null, glowIds: S.screen === 'field' ? S.glow : null,
      seasonVisual: S.sv, time: ts || 0, showHeight: S.showHeight && S.phase === 'winter', basket: S.basketN, moment: S.pb && S.pb.moment ? S.pb.moment.ref : null,
      pickMarks: S.pickItems, hideIds: S.hideIds, trunc: S.trunc, veil: S.veil, dim: S.phase === 'final' ? 0.18 : 0, scaleLeft: false, sp: 0, camera: S.cam, sidePad: S.selected && S.phase === 'winter' && window.innerWidth >= 900 ? 560 : 0
    };
  }
  function drawNow(ts) {
    if (!renderer) return;
    var tree, st = renderState(ts);
    if (S.screen === 'home') { tree = S.demo; st.glowIds = null; st.selectedId = null; st.cutPreview = null; st.hoverId = null; st.moment = null; st.basket = 6; st.noScale = true; st.camera = null; }
    else if (S.screen === 'field' && S.tree) { tree = S.sv && S.sv.tree ? S.sv.tree : S.tree; }
    else return;
    if (!tree) return;
    renderer.draw(tree, st);
  }

  // ---------- 季節播放 ----------
  function pickMoments(rec, stages, prevRecs) {
    var list = [], y = rec.year;
    if (rec.waterSprouts > 0) {
      var best = null;
      stages[0].tree.branches.forEach(function (b) { if (stages[0].ids.has(b.id) && (b.kind === 'waterSprout' || b.flags.indexOf('waterSprout') >= 0) && (!best || b.length > best.length)) best = b; });
      if (best) list.push({ p: 0.2, text: '剪太重，冒出 ' + rec.waterSprouts + ' 根徒長枝', ref: { id: best.id, t: 0.55 } });
    }
    if (rec.deadNew > 0) {
      var dd = null;
      stages[1].tree.branches.forEach(function (b) {
        var pb = stages[0].tree.branches.get(b.id);
        if (b.health === 'dead' && pb && pb.health !== 'dead' && b.order >= 1 && (!dd || b.p1.z > dd.p1.z)) dd = b;
      });
      if (dd) list.push({ p: 0.44, text: '內膛太暗，枯了 ' + rec.deadNew + ' 根', ref: { id: dd.id, t: 0.55 } });
    }
    var pn = prevRecs.length ? prevRecs[prevRecs.length - 1].newBuds : 0;
    if (rec.newBuds >= 60 || (pn && rec.newBuds >= pn * 1.25 && rec.newBuds >= 30)) {
      var bb = null, bs = 0;
      stages[1].tree.branches.forEach(function (b) { var sc = b.buds * (b.light || 0); if (sc > bs) { bs = sc; bb = b; } });
      if (bb) list.push({ p: 0.38, text: OC.metrics.sideOf(stages[1].tree, bb) === 's' ? '向陽側光線好，花芽多' : '這裡光線好，花芽多', ref: { id: bb.id, t: 0.7 } });
    }
    var mx = 0; prevRecs.forEach(function (r) { if (r.harvest > mx) mx = r.harvest; });
    if (prevRecs.length && rec.harvest > mx && rec.harvest > 0) {
      var ht = OC.tree.height(stages[2].tree);
      list.push({ p: 0.7, text: '今年豐收！', ref: { pos: { x: 0, y: 0, z: ht * 0.62 } } });
    }
    list = list.slice(0, 2); list.sort(function (a, b) { return a.p - b.p; });
    return list;
  }
  function advance() {
    if (S.phase !== 'winter' || !S.tree) return;
    if (S.finished) { showFinal(); return; }
    if (S.tutorial && S.tutorial.step < 9) return;
    var t = S.tree;
    if (S.showHeight) setHeight(false);
    S.selected = null; S.msg = ''; S.paused = false; closePick(); hideCutBar();
    var prevRecs = t.history.slice();
    var cutNotes = t.log.map(function (a) { return { name: a.typeName || '枝', modeName: a.modeName || '', rating: a.rating ? { kind: a.rating.kind, pts: a.rating.pts, label: a.rating.label } : null }; });
    var base = { buds: 0, height: Math.round(TR.height(t)) };
    t.branches.forEach(function (b) { base.buds += b.buds; });
    S.retrySnapshot = TR.clone(S.winterSnapshot);
    var stages = [], rng = OC.rng(S.seed + t.year);
    var rec = OC.sim.advanceYear(t, P, rng, { onSeason: function (season, tr, rep) { stages.push({ season: season, tree: TR.clone(tr), ids: new Set((rep && rep.newShootIds) || tr.newShootIds || []) }); } });
    rec.cutNotes = cutNotes;
    var autumn = stages[2].tree, summer = stages[1].tree;
    var old = summer.fruitsOnTree.filter(function (f) { return f.cohortYear === rec.year - 1; });
    var hv = {}; for (var k in autumn) hv[k] = autumn[k];
    hv.fruitsOnTree = old.concat(autumn.fruitsOnTree);
    var ids = stages[0].ids;
    S.pb = { rec: rec, stages: stages, htree: hv, ids: ids, p: 0, prevRecs: prevRecs, base: base, moments: S.tutorial ? [] : pickMoments(rec, stages, prevRecs), mi: 0, pause: 0, moment: null, elapsed: 0, speed: S.tutorial ? 'fast' : S.speed, lastNode: -1, cnt: { fruit: 0, flower: 0, set: 0 }, autumnTree: autumn };
    S.phase = 'playback'; S.sv = null; S.veil = 0; lastLanded = 0; S.glow = new Set(); hideTut();
    AU && AU.setMood('play');
    document.querySelectorAll('#speed [data-sp]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sp') === S.pb.speed)); });
    $('cnt-fruit').querySelector('b').textContent = '0'; $('cnt-flower').querySelector('b').textContent = '0'; $('cnt-set').querySelector('b').textContent = '0';
    applyPhase(); updateAll();
    stepPlayback(0);
  }
  // 播放畫面：數值全部來自純函式 OC.season.visualAt(p)（先花後果、成熟度單調不減）
  function setPlaybackVisual(p) {
    var pb = S.pb, st = pb.stages, v = OC.season.visualAt(p);
    var tree = p < OC.season.T.springEnd ? st[0].tree : (p < OC.season.T.summerEnd ? st[1].tree : pb.htree);
    var sv = { tree: tree, newIds: pb.ids, grow: v.grow, leafOpen: v.leafOpen, bud: v.bud, ripe: v.ripe, flower: v.flower, newFruit: v.newFruit };
    if (v.harvest != null) sv.harvest = v.harvest;
    sv.sp = 4 * p;
    S.sv = sv;
    if (AU && Math.abs(sv.sp - lastSeasonSent) > 0.04) { lastSeasonSent = sv.sp; AU.setSeason(sv.sp); }
  }
  function updatePlaybackUI(p) {
    var node = Math.min(3, Math.floor(p * 4));
    $('tl-fill').style.width = (p * 100).toFixed(1) + '%';
    if (node !== S.pb.lastNode) {
      S.pb.lastNode = node;
      Array.prototype.forEach.call(document.querySelectorAll('.tl-nodes li'), function (li, i) { li.classList.toggle('on', i === node); li.classList.toggle('past', i < node); });
      $('tl-desc').textContent = TL_DESC[node];
      $('hud-year').textContent = '第 ' + Math.min(5, S.pb.rec.year) + ' 年 · ' + SEASON_CH[node];
      layoutHud();
    }
    var rs = renderer.stats, total = Math.max(1, rs.fruitDots), pbk = S.pb, rec = pbk.rec;
    var fruit = p >= 0.5 ? Math.round(rec.harvest * clamp(S.sv && S.sv.harvest >= 1 ? 1 : rs.landed / total, 0, 1)) : 0;
    var vis = OC.season.visualAt(p);
    var flower = p >= OC.season.T.bloom0 ? Math.round(rec.flowers * vis.flower) : 0;
    var setN = Math.round((rec.set || 0) * vis.newFruit);
    if (setN !== pbk.cnt.set) { pbk.cnt.set = setN; var e3 = $('cnt-set'); e3.querySelector('b').textContent = setN; bump(e3); }
    if (fruit !== pbk.cnt.fruit) { pbk.cnt.fruit = fruit; var e = $('cnt-fruit'); e.querySelector('b').textContent = fruit; bump(e); }
    if (flower !== pbk.cnt.flower) { pbk.cnt.flower = flower; var e2 = $('cnt-flower'); e2.querySelector('b').textContent = flower; bump(e2); }
    if (rs.landed > lastLanded && lastTs - lastThud > 110) { lastThud = lastTs; AU && AU.thud(); }
    lastLanded = rs.landed;
  }
  function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  function stepPlayback(dt) {
    var pb = S.pb; if (!pb || S.paused) return;
    if (reduce) {
      pb.elapsed += dt;
      var per = pb.speed === 'fast' ? 0.7 : (pb.speed === 'slow' ? 4 : 1.3), idx = Math.min(3, Math.floor(pb.elapsed / per));
      pb.p = (idx + 1) * 0.25; S.veil = Math.max(0, 0.9 * (1 - (pb.elapsed - idx * per) / 0.35));
      if (pb.elapsed >= per * 4) { S.veil = 0; return finishPlayback(); }
    } else if (pb.pause > 0) {
      pb.pause -= dt;
      if (pb.pause <= 0) endMoment();
    } else {
      pb.p = Math.min(1, pb.p + dt / DUR[pb.speed]);
      var m = pb.moments[pb.mi];
      if (m && pb.p >= m.p) { pb.mi++; pb.moment = m; pb.pause = 3; pb.p = m.p; var mt = $('moment'); $('moment-txt').textContent = m.text; mt.hidden = false; }
      if (pb.p >= 1) return finishPlayback();
    }
    setPlaybackVisual(pb.p); updatePlaybackUI(pb.p);
    if (pb.moment) { var sp = renderer.screenOf(pb.moment.ref); if (sp) positionNear($('moment'), sp.x, sp.y - 62); }
  }
  function endMoment() { var pb = S.pb; if (pb) { pb.pause = 0; pb.moment = null; } $('moment').hidden = true; }
  function positionNear(el, x, y) {
    var w = el.offsetWidth || 160, h = el.offsetHeight || 90, W = window.innerWidth, H = window.innerHeight;
    var pz = visRect('btn-pause'), minTop = pz ? pz.bottom + 8 : 110, sp = visRect('speed'), maxTop = (sp ? sp.top : H - 90) - h - 8;
    el.style.left = clamp(x - w / 2, 8, W - w - 8) + 'px'; el.style.top = Math.round(clamp(y, minTop, Math.max(minTop, maxTop))) + 'px';
  }
  function togglePause() { if (!S.pb) return; S.paused = !S.paused; syncPause(); }
  function syncPause() {
    var t = S.paused ? '繼續' : '暫停', e = $('pause-txt'), ic = document.querySelector('#btn-pause .pz-ico');
    if (e && e.textContent !== t) { e.textContent = t; if (ic) ic.textContent = S.paused ? '▶' : '❚❚'; }
  }
  function makeThumb() {
    try {
      var cv = $('stage'), o = document.createElement('canvas'), v = renderer.view;
      o.width = 192; o.height = 240;
      var c = o.getContext('2d'), sh = cv.height * 0.9, sw = sh * 0.8, d = cv.width / (renderer.size.w);
      var cx = (v ? v.cx : renderer.size.w / 2) * d, sx = clamp(cx - sw / 2, 0, Math.max(0, cv.width - sw));
      c.drawImage(cv, sx, cv.height * 0.06, sw, sh, 0, 0, 192, 240);
      return o.toDataURL('image/jpeg', 0.6);
    } catch (e) { return null; }
  }
  function finishPlayback() {
    var pb = S.pb, rec = pb.rec;
    pb.p = 1; setPlaybackVisual(1); S.veil = 0;
    var camKeep = S.cam; S.cam = { yaw: 0, zoom: 1, px: 0, py: 0 };
    drawNow(performance.now());
    S.thumbs[rec.year] = makeThumb();
    S.cam = camKeep;
    S.basketN = Math.min(40, renderer.stats.landed || 0);
    S.sv = null; S.pb = null; lastSeasonSent = -1;
    AU && (AU.setSeason(0), AU.setMood('quiet'));
    renderer.clearFx();
    if (S.tree.year > 5) S.finished = true;
    S.winterSnapshot = TR.clone(S.tree);
    if (!S.tutorial) { saveAlbum(rec); save(); }
    S.phase = 'card'; renderer.fitTo(S.tree, false); refreshPred();
    showYearCard(rec, pb);
  }
  function saveAlbum(rec) {
    var img = S.thumbs[rec.year];
    if (!img) { albumFull = true; return; }
    var before = S.album.slice();
    S.album.push({ img: img, label: OC.scenarios.find(S.scenarioId).short + ' · 第 ' + rec.year + ' 年秋' });
    if (S.album.length > 10) S.album.shift();
    if (!lsSet('oc.album', JSON.stringify(S.album))) { S.album = before; albumFull = true; } else albumFull = false;
  }
  function showYearCard(rec, pb) {
    var prevRec = pb.prevRecs.length ? pb.prevRecs[pb.prevRecs.length - 1] : null;
    var texts = OC.metrics.yearTexts(rec, S.tree.scenarioId, 1);
    var prevM = prevRec ? prevRec.metrics : S.tree.startMetrics;
    var isLast = S.finished && !S.tutorial;
    var d = {
      year: rec.year, harvest: Math.round(rec.harvest), points: rec.points || null, cuts: rec.cutNotes || null, badges: UI.buildBadges(S.tree, rec, prevRec, pb.base), note: texts.length ? UI.firstSentence(texts[0].text, 30) : '',
      metrics: rec.metrics, prevMetrics: prevM, budSide: S.tutorial ? null : rec.budSide, tutorial: !!S.tutorial, nextLabel: S.tutorial ? '下一步' : (isLast ? '看五年結算' : '下一個冬天')
    };
    S.phase = 'card'; applyPhase();
    UI.yearCard($('card-root'), d, {
      next: function () {
        if (S.tutorial) { UI.closeCard($('card-root')); S.phase = 'winter'; computeGlow(); applyPhase(); updateAll(); tutGo(10); return; }
        UI.closeCard($('card-root'));
        if (isLast) { showFinal(); } else { S.phase = 'winter'; computeGlow(); applyPhase(); updateAll(); }
      },
      retry: function () {
        // 重剪這個冬天：回到這一年冬天剛開始的樹
        UI.closeCard($('card-root')); retryWinter(rec.year, pb);
      }
    });
    applyPhase(); updateAll();
    AU && (AU.ding(), AU.phraseCard());
  }
  function retryWinter(year, pb) {
    // 還原到推進之前的樹（以冬季快照與歷史紀錄重算）：由存檔復原上一年的狀態
    var snap = S.retrySnapshot;
    if (!snap) { S.phase = 'winter'; applyPhase(); updateAll(); return; }
    S.tree = TR.clone(snap); S.winterSnapshot = TR.clone(snap); S.finished = false;
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    delete S.thumbs[year];
    S.phase = 'winter'; resetWinterState(); applyPhase(); updateAll(); save();
  }

  // ---------- 結算與回顧 ----------
  function titleOf(score) { return score >= 80 ? '油茶職人' : (score >= 65 ? '修剪好手' : (score >= 50 ? '田間學徒' : '油茶新手')); }
  function finalData() {
    var review = OC.metrics.finalReview(S.tree), di = diffInfo(S.difficulty), legacy = !S.tree.history.length || S.tree.history.some(function (r) { return !r.points; });
    var raw, title, stars, score;
    if (legacy) {
      raw = review.score; score = Math.min(100, Math.round(raw * di.mult)); title = titleOf(score); stars = score >= 80 ? 3 : (score >= 65 ? 2 : 1);
    } else {
      raw = OC.score.total(S.tree).score; score = Math.min(100, Math.round(raw * di.mult));
      var tt = OC.score.titleFor(score); title = tt.title; stars = tt.stars;
    }
    return { review: review, score: score, raw: raw, title: title, stars: stars, di: di, legacy: legacy };
  }
  function showFinal() {
    if (!S.tree) return;
    var fd = finalData(), key = S.scenarioId + ':' + S.difficulty + (S.tree.site && S.tree.site !== 'flat' ? ':' + S.tree.site : ''), best = {}, prev;
    try { best = JSON.parse(lsGet('oc.best2') || '{}') || {}; } catch (e) { best = {}; }
    prev = best[key];
    var isNew = prev != null && fd.score > prev;
    // 練習（教學）與舊版紀錄不寫入最佳紀錄
    if (!S.tutorial && !fd.legacy && (prev == null || fd.score > prev)) { best[key] = fd.score; lsSet('oc.best2', JSON.stringify(best)); }
    S.final = fd;
    S.phase = 'final'; S.screen = 'field'; applyPhase();
    UI.finalCard($('card-root'), {
      scn: UI.SCN_LABEL[S.scenarioId] || S.scenarioId, diff: fd.di.label, score: fd.score, title: fd.title, stars: fd.stars, isNew: isNew, best: best[key],
      harvests: S.tree.history.map(function (r) { return r.harvest; }), yearPts: fd.legacy ? null : S.tree.history.map(function (r) { return { pts: r.points.total, max: r.points.max }; })
    }, {
      why: function () { location.hash = '#review'; },
      image: function () { return OC.exporter.downloadResult(S.tree, S.final); },
      again: function () { UI.closeCard($('card-root')); start(S.scenarioId, S.seed, S.difficulty); },
      other: function () { UI.closeCard($('card-root')); S.phase = 'home'; location.hash = '#home'; }
    });
    applyPhase(); dirty = true;
    AU && (AU.ding(), AU.phraseFinal(fd.title));
  }
  function showReview() {
    var fd = S.final || finalData();
    var d = UI.reviewData(S.tree, fd.review);
    d.thumbs = S.thumbs; d.scn = (UI.SCN_LABEL[S.scenarioId] || '') + ' · ' + fd.di.label;
    UI.renderReview($('screen-review'), d, {
      back: function () { location.hash = '#field'; },
      again: function () { S.phase = 'winter'; UI.closeCard($('card-root')); start(S.scenarioId, S.seed, S.difficulty); },
      other: function () { UI.closeCard($('card-root')); S.phase = 'home'; location.hash = '#home'; }
    });
  }

  // ---------- 離開 ----------
  function closeLeave() { var r = $('leave-root'); UI.clear(r); r.hidden = true; if (S.pb) S.paused = false; }
  function abortPlayback() {
    S.pb = null; S.sv = null; S.veil = 0; S.paused = false; lastSeasonSent = -1;
    if (renderer) renderer.clearFx();
    AU && (AU.setSeason(0), AU.setMood('quiet'));
  }
  function doLeave() {
    closeLeave();
    if (S.pb) abortPlayback();
    S.selected = null;
    save();
    S.phase = 'home'; S.leaving = true;
    if (location.hash === '#home') route(); else location.hash = '#home';
  }
  function requestLeave() {
    if (S.tutorial) { endTutorial(true); return; }
    if (S.screen !== 'field' && S.screen !== 'review') return;
    if (!$('leave-root').hidden) return;
    if (S.pb) S.paused = true;
    UI.leaveDialog($('leave-root'), { save: doLeave, stay: closeLeave });
  }

  // ---------- 焦點式教學 ----------
  var TUT = [null,
    { text: '冬天剪枝，看一年後樹怎麼回應。這棵是練習用的樹，不會留下紀錄。', kind: 'info', center: true },
    { text: '按 **左轉／右轉**，或左右拖曳，從不同方向看樹。', kind: 'action', target: '#rot-row', pref: ['left', 'above', 'below'], open: true },
    { text: '按這裡，**該處理的枝**會發黃光。', kind: 'action', target: '#btn-hints', pref: ['above'] },
    { text: '按 **下一根**，系統會幫你選一根該處理的枝。', kind: 'action', target: 'next', pref: ['above', 'right'] },
    { text: '這裡告訴你**枝條類型**和**建議剪法**。', kind: 'info', target: '#info-panel', pref: ['left', 'above', 'below'] },
    { text: '按 **剪**。', kind: 'action', target: '#ip-cut', pref: ['left', 'above'] },
    { text: '剪了以後，**夏天密度**會下降、**剪掉的葉**會增加。剪掉的葉超過 25% 要小心。', kind: 'info', target: '#statebar', pref: ['below'] },
    { text: '不知道剪哪裡？按 **下一根**，再剪 1–2 根。', kind: 'action', target: 'next', pref: ['above', 'right'] },
    { text: '剪好了就按 **過一年**。', kind: 'action', target: '#btn-advance', pref: ['above', 'left'] },
    { text: '練習結束！練習不計分，回到開場選一棵樹開始吧。', kind: 'end', center: true }
  ];
  function startTutorial() {
    closeLeave(); closeMenu();
    S.scenarioId = 'mature'; S.seed = 1; S.difficulty = 'normal'; S.finished = false; S.thumbs = {}; S.basketN = 0;
    S.tree = OC.scenarios.create('mature', 1);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    S.winterSnapshot = TR.clone(S.tree);
    S.phase = 'winter'; S.pb = null; S.sv = null; S.paused = false;
    S.cam = { yaw: 0, zoom: 1, px: 0, py: 0 }; S.camAnim = null; S.camSaved = null; S.showHeight = false; S.hintsOn = false; S.overlay = 'none';
    S.tutorial = { step: 1, target: null, advancing: false, logAt: 0, cuts0: 0, tapKey: '' };
    try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
    resetWinterState();
    if (location.hash === '#field') route(); else location.hash = '#field';
  }
  function tutDoneFlag() { lsSet('oc.tutorialDone', '1'); }
  function endTutorial(toHome) {
    tutDoneFlag(); S.tutorial = null; S.tree = null; S.sv = null; S.pb = null; S.selected = null; AU && AU.setMood('quiet');
    hideTut(); UI.closeCard($('card-root')); closeLeave();
    S.phase = 'home'; S.leaving = true;
    if (toHome) { if (location.hash === '#home') route(); else location.hash = '#home'; }
  }
  function hideTut() { var t = $('tut'); if (t) t.hidden = true; }
  function tutGo(n) {
    var T = S.tutorial; if (!T) return;
    T.step = n; T.advancing = false;
    var hl = $('tut-hole'); hl.classList.add('moving'); clearTimeout(tutGo.t); tutGo.t = setTimeout(function () { hl.classList.remove('moving'); }, 360);
    if (n === 4) {
      // 挑最容易看見的候選枝：受光多（在外圍）、夠長、徒長枝優先，避免目標藏在葉叢裡
      var c = UI.actCandidates(S.tree), id = null, best = -1;
      c.forEach(function (cid) {
        var b = S.tree.branches.get(cid); if (!b) return;
        var r = Math.sqrt(b.p1.x * b.p1.x + b.p1.y * b.p1.y);
        var sc = (b.light || 0) * 2 + Math.min(b.length, 80) / 60 + r / 120 + (b.flags.indexOf('waterSprout') >= 0 ? 0.6 : 0);
        if (sc > best) { best = sc; id = cid; }
      });
      if (id == null) S.tree.branches.forEach(function (b) { if (id == null && b.order >= 2 && b.leaf > 0.5 && b.health !== 'dead') id = b.id; });
      T.target = id;
    }
    if (n === 6) T.logAt = S.tree.log.length;
    if (n === 8) T.cuts0 = S.tree.log.length;
    updateAll(); layoutTut();
  }
  function tutAfter() { var T = S.tutorial; if (!T || T.advancing) return; T.advancing = true; var s = T.step; setTimeout(function () { if (S.tutorial && S.tutorial.step === s) tutGo(s + 1); }, 450); }
  function tutCheck() {
    var T = S.tutorial; if (!T || S.phase !== 'winter' || T.advancing) return;
    var st = T.step;
    if (st === 2 && Math.abs(S.cam.yaw) > 30) tutAfter();
    else if (st === 3 && S.hintsOn) tutAfter();
    else if (st === 4 && S.selected) tutAfter();
    else if (st === 6 && S.tree.log.length > T.logAt) tutAfter();
    else if (st === 8 && S.tree.log.length >= T.cuts0 + 1) tutAfter();
  }
  function tutHtml(t) { return t.split('**').map(function (x, i) { return i % 2 ? '<b>' + x + '</b>' : x.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }).join(''); }
  function rectOf(target) {
    var W = window.innerWidth, H = window.innerHeight, T = S.tutorial, r, el;
    if (!target) return null;
    if (target === 'tree') {
      var b0 = renderer.project({ x: 0, y: 0, z: 0 }), F = renderer.fit; if (!b0 || !F) return null;
      var tp = renderer.project({ x: 0, y: 0, z: F.hMax }), w = Math.min(W * 0.84, 520);
      var l = clamp(b0.x - w / 2, 8, W - w - 8), t = clamp(tp.y - 24, 90, H * 0.4), bt = Math.min(H - 90, b0.y + 20);
      return { l: l, t: t, w: w, h: Math.max(120, bt - t), round: 24 };
    }
    if (target === 'branch') {
      var pt = T.target != null ? renderer.pointAt(T.target, 0.5) : null; if (!pt) return null;
      return { l: pt.x - 50, t: pt.y - 50, w: 100, h: 100, round: 50 };
    }
    if (target === 'next') target = '#btn-next';
    el = document.querySelector(target); if (!el || el.hidden) return null;
    r = el.getBoundingClientRect(); if (r.width < 2) return null;
    return { l: r.left - 6, t: r.top - 6, w: r.width + 12, h: r.height + 12, round: Math.min(26, Math.min(r.width, r.height) / 2 + 6) };
  }
  function placeCard(card, r, pref, center) {
    var W = window.innerWidth, H = window.innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, M = 12, i, c;
    card.classList.toggle('center', !!center);
    if (center || !r) return;
    var cx = r.l + r.w / 2, cy = r.t + r.h / 2, TOPMIN = W < 900 ? Math.max(150, Math.round(hudInset().t) + 8) : 96;
    var cand = {
      below: { x: clamp(cx - cw / 2, M, W - cw - M), y: r.t + r.h + 16 },
      above: { x: clamp(cx - cw / 2, M, W - cw - M), y: r.t - ch - 16 },
      right: { x: r.l + r.w + 16, y: clamp(cy - ch / 2, TOPMIN, H - ch - M) },
      left: { x: r.l - cw - 16, y: clamp(cy - ch / 2, TOPMIN, H - ch - M) }
    };
    for (i = 0; i < pref.length; i++) {
      c = cand[pref[i]];
      if (c.x >= M && c.x + cw <= W - M && c.y >= (pref[i] === 'above' ? TOPMIN - 40 : M) && c.y + ch <= H - M) { card.style.left = Math.round(c.x) + 'px'; card.style.top = Math.round(c.y) + 'px'; return; }
    }
    c = cand[pref[0]]; card.style.left = Math.round(clamp(c.x, M, W - cw - M)) + 'px'; card.style.top = Math.round(clamp(c.y, M, H - ch - M)) + 'px';
  }
  function layoutTut() {
    var root = $('tut'); if (!root) return;
    var T = S.tutorial;
    if (!T || S.screen !== 'field' || S.phase !== 'winter') { root.hidden = true; return; }
    root.hidden = false;
    var st = TUT[T.step], W = window.innerWidth, H = window.innerHeight, card = $('tut-card'), txt = st.text, target = st.target;
    if (T.step === 8 && S.selected) { target = '#ip-cut'; txt = '按 **剪**。'; }
    var key = T.step + '|' + txt;
    if (card.getAttribute('data-k') !== key) { card.setAttribute('data-k', key); $('tut-text').innerHTML = tutHtml(txt); }
    $('tut-n').textContent = T.step <= 9 ? T.step + ' / 9' : '';
    var isInfo = st.kind === 'info' || st.kind === 'end';
    $('tut-next').hidden = !isInfo; $('tut-next').textContent = st.kind === 'end' ? '回到開場' : '下一步';
    $('tut-do').hidden = isInfo;
    var r = rectOf(target), hole = $('tut-hole'), blk = $('tut-blk');
    if (!blk.firstChild) for (var q = 0; q < 4; q++) blk.appendChild(document.createElement('div'));
    var kids = blk.children;
    function box(i, l, t, w, h) { var s = kids[i].style; s.left = l + 'px'; s.top = t + 'px'; s.width = Math.max(0, w) + 'px'; s.height = Math.max(0, h) + 'px'; }
    if (!r) {
      hole.className = 'tut-hole none'; hole.style.cssText = 'left:' + W / 2 + 'px;top:' + H / 2 + 'px;width:0;height:0';
      box(0, 0, 0, W, H); box(1, 0, 0, 0, 0); box(2, 0, 0, 0, 0); box(3, 0, 0, 0, 0);
    } else {
      hole.className = 'tut-hole';
      hole.style.cssText = 'left:' + r.l + 'px;top:' + r.t + 'px;width:' + r.w + 'px;height:' + r.h + 'px;border-radius:' + (r.round === 50 ? '50%' : r.round + 'px');
      if (st.open) { box(0, 0, 0, 0, 0); box(1, 0, 0, 0, 0); box(2, 0, 0, 0, 0); box(3, 0, 0, 0, 0); }   // 步驟 2：拖曳樹也算數，不擋住其他地方
      else if (isInfo) { box(0, 0, 0, W, H); box(1, 0, 0, 0, 0); box(2, 0, 0, 0, 0); box(3, 0, 0, 0, 0); }
      else {
        box(0, 0, 0, W, r.t); box(1, 0, r.t + r.h, W, H - r.t - r.h); box(2, 0, r.t, r.l, r.h); box(3, r.l + r.w, r.t, W - r.l - r.w, r.h);
      }
    }
    var tap = $('tut-tap');
    if (r && !isInfo) { tap.hidden = false; tap.style.transform = 'translate(' + Math.round(r.l + r.w / 2 - 22) + 'px,' + Math.round(r.t + r.h / 2 - 22) + 'px)'; tap.classList.toggle('swipe', false); }
    else tap.hidden = true;
    var pr = r;
    if (target === '#ip-cut') { var pe = $('info-panel'); if (pe && !pe.hidden) { var pb2 = pe.getBoundingClientRect(); pr = { l: pb2.left, t: pb2.top, w: pb2.width, h: pb2.height }; } }
    placeCard(card, pr, st.pref || ['below'], !!st.center || !r);
  }

  // ---------- 點選、拖曳旋轉、縮放 ----------
  function bindCanvas() {
    var cv = $('stage'), ptrs = new Map(), g = null;
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function pdist(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
    cv.addEventListener('pointerdown', function (e) {
      if (S.screen !== 'field' || $('leave-root').hidden === false) return;
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { g = { x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, type: e.pointerType, drag: false, pinch: false, vs: [] }; S.inertia = null; }
      else if (ptrs.size === 2 && g) { var a = Array.from(ptrs.values()); g.pinch = true; g.drag = true; g.d0 = pdist(a[0], a[1]) || 1; g.z0 = S.cam.zoom; }
    });
    cv.addEventListener('pointermove', function (e) {
      if (S.screen !== 'field') return;
      if (!ptrs.has(e.pointerId)) {
        if (e.pointerType === 'touch' || S.phase !== 'winter') return;
        var p0 = pos(e), hit0 = renderer.hitTest(p0.x, p0.y, false), id0 = hit0 ? hit0.id : null;
        if (id0 !== S.hover) { S.hover = id0; cv.style.cursor = id0 != null ? 'pointer' : 'grab'; dirty = true; }
        return;
      }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!g) return;
      if (g.pinch && ptrs.size >= 2) {
        var a = Array.from(ptrs.values()), d = pdist(a[0], a[1]), r = cv.getBoundingClientRect();
        zoomAt(g.z0 * d / g.d0, (a[0].x + a[1].x) / 2 - r.left, (a[0].y + a[1].y) / 2 - r.top, 0); clampPan();
        return;
      }
      if (g.pinch) return;
      var dx = e.clientX - g.lx, dy = e.clientY - g.ly; g.lx = e.clientX; g.ly = e.clientY;
      if (!g.drag && Math.sqrt((e.clientX - g.x0) * (e.clientX - g.x0) + (e.clientY - g.y0) * (e.clientY - g.y0)) > 6) { g.drag = true; S.camAnim = null; cv.style.cursor = 'grabbing'; }
      if (g.drag) {
        S.cam.yaw += dx * 0.4;
        if (S.cam.zoom > 1.02) { S.cam.py += dy; clampPan(); }
        var now = performance.now(); g.vs.push({ t: now, d: dx * 0.4 }); while (g.vs.length && now - g.vs[0].t > 90) g.vs.shift();
        dirty = true;
      }
    });
    function finish(e, cancel) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (!g) return;
      if (ptrs.size > 0) return;
      var gg = g; g = null; cv.style.cursor = 'default';
      if (gg.drag) {
        if (!gg.pinch && !cancel && gg.vs.length > 1) {
          var span = gg.vs[gg.vs.length - 1].t - gg.vs[0].t, sum = 0; gg.vs.forEach(function (x) { sum += x.d; });
          var v = span > 5 ? sum / span * 1000 : 0;
          if (Math.abs(v) > 40 && performance.now() - gg.vs[gg.vs.length - 1].t < 80 && !reduce) S.inertia = { v: clamp(v, -900, 900) };
        }
        return;
      }
      if (cancel || S.screen !== 'field') return;
      if (S.phase === 'playback' && S.pb) { togglePause(); return; }   // 點畫面空白處＝暫停／繼續
      if (S.phase !== 'winter') return;
      var touch = gg.type !== 'mouse', p = pos(e), hit;
      if (touch) {
        // 手指：半徑 32px 內有 2 根以上不同的枝 → 不猜，跳出選擇清單
        var cands = distinctCands(renderer.hitCandidates(p.x, p.y, true));
        // 有明顯最近的一根（很貼近手指，第二名又遠）就直接選；真的分不清才跳出清單
        var clearWinner = cands.length >= 2 && cands[0].dist <= PICK_CLOSE && cands[1].dist - cands[0].dist >= PICK_GAP;
        if (cands.length >= 2 && !clearWinner) { openPick(cands); return; }
        hit = cands[0] || null;
      } else hit = renderer.hitTest(p.x, p.y, false);
      if (!hit) { if (S.selected) { S.selected = null; updateAll(); resetPanIfIdle(); } return; }
      // 只有按「剪」才會剪：點同一根只是重新選取、（沒有建議剪點時）更新剪點位置
      var t0 = defaultCutT(hit.id, hit.t);
      if (S.selected && S.selected.id === hit.id) {
        var hb = S.tree.branches.get(hit.id), hj = hb ? UI.judge(S.tree, hb) : null;
        if (!(hj && (hj.advice === 'thin' || hj.advice === 'pullback'))) S.selected.t = hit.t;
        updateAll(); return;
      }
      selectBranch(hit.id, t0);
    }
    cv.addEventListener('pointerup', function (e) { finish(e, false); });
    cv.addEventListener('pointercancel', function (e) { finish(e, true); });
    cv.addEventListener('pointerleave', function (e) { if (S.hover != null && !ptrs.has(e.pointerId)) { S.hover = null; dirty = true; } });
    cv.addEventListener('wheel', function (e) {
      if (S.screen !== 'field') return;
      e.preventDefault();
      var r = cv.getBoundingClientRect();
      zoomAt(S.cam.zoom * Math.exp(-e.deltaY * 0.0014), e.clientX - r.left, e.clientY - r.top, 0); clampPan();
    }, { passive: false });
  }

  // ---------- 選單 ----------
  function openMenu() {
    UI.renderMenu($('menu'), {
      close: closeMenu, soundChanged: updateSoundBtn, inGame: S.screen === 'field' || S.screen === 'review',
      big: function () { return S.big; }, toggleBig: toggleBig,
      home: function () { closeMenu(); requestLeave(); },
      tutorial: function () { closeMenu(); if (S.pb) { abortPlayback(); save(); } startTutorial(); }
    });
    $('menu').hidden = false; $('btn-menu').setAttribute('aria-expanded', 'true');
    var f = $('menu').querySelector('.menu-x'); if (f) f.focus();
  }
  function closeMenu() { var m = $('menu'); if (!m) return; if (!m.hidden && m.contains(document.activeElement)) $('btn-menu').focus(); $('btn-menu').setAttribute('aria-expanded', 'false'); m.hidden = true; UI.clear(m); }

  function bindUI() {
    $('btn-undo').addEventListener('click', doUndo);
    $('btn-advance').addEventListener('click', advance);
    $('btn-next').addEventListener('click', nextBranch);
    $('btn-hints').addEventListener('click', function () { S.hintsOn = !S.hintsOn; computeGlow(); updateAll(); });
    $('btn-height').addEventListener('click', function () { if (S.phase !== 'winter') { toast('冬天才能量'); return; } setHeight(!S.showHeight); });
    $('btn-light').addEventListener('click', function () { S.overlay = S.overlay === 'light' ? 'none' : 'light'; updateAll(); });
    bindRot('btn-rot-l', 1); bindRot('btn-rot-r', -1);
    $('btn-bigtext').addEventListener('click', toggleBig);
    $('cut-undo').addEventListener('click', function () { doUndo(); hideCutBar(); });
    $('btn-pause').addEventListener('click', togglePause);
    $('moment-ok').addEventListener('click', endMoment);
    $('btn-zoom-in').addEventListener('click', function () { zoomAt(zBase() + 0.25, null, null, 0.18); });
    $('btn-zoom-out').addEventListener('click', function () { zoomAt(zBase() - 0.25, null, null, 0.18); });
    $('btn-exit').addEventListener('click', requestLeave);
    $('statebar').addEventListener('click', function (e) { if (window.innerWidth < 900 && e.target.closest('.sb-cell')) { $('statebar').classList.toggle('open'); layoutHud(); } });
    $('btn-menu').addEventListener('click', function () { if ($('menu').hidden) openMenu(); else closeMenu(); });
    $('btn-sound').addEventListener('click', function () { AU.cycle(); updateSoundBtn(); });
    $('menu').addEventListener('click', function (e) { if (e.target === $('menu') || (e.target.closest && e.target.closest('a.menu-row'))) closeMenu(); });
    $('tut-next').addEventListener('click', function () { var T = S.tutorial; if (!T) return; if (TUT[T.step].kind === 'end') endTutorial(true); else tutGo(T.step + 1); });
    document.querySelectorAll('#speed [data-sp]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!S.pb) return; S.pb.speed = b.getAttribute('data-sp'); S.speed = S.pb.speed;
        document.querySelectorAll('#speed [data-sp]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    $('btn-skip').addEventListener('click', function () { if (S.pb) finishPlayback(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('leave-root').hidden) { closeLeave(); return; }
        if (!$('menu').hidden) { closeMenu(); return; }
        if (S.selected && !S.tutorial) { S.selected = null; updateAll(); resetPanIfIdle(); }
        return;
      }
      if (S.screen !== 'field') return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (S.phase === 'winter' && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); doUndo(); return; }
      if (tag !== 'INPUT' && !S.tutorial && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && $('menu').hidden && $('leave-root').hidden) {
        e.preventDefault(); camTo({ yaw: S.cam.yaw + (e.key === 'ArrowLeft' ? -15 : 15) }, 0.15);
      }
    });
    window.addEventListener('hashchange', route);
    window.addEventListener('resize', onResize);
    try { var mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { renderer.refreshColors(); dirty = true; }); } catch (e) { }
  }
  var safeCache = null;
  function layoutSafe() {
    var W = window.innerWidth, H = window.innerHeight, safe = { l: 0, r: 0, t: 0, b: 0 };
    if (S.screen === 'home') { safeCache = null; if (W >= 760) safe.r = Math.min(W * 0.42, 470); else { var hp = document.querySelector('#screen-home .panel'); safe.t = 136; safe.b = Math.min(H - 250, hp && hp.offsetHeight ? hp.offsetHeight - 14 : H * 0.6); } return safe; }
    // 說明面板（手機抽屜）開著時底部列會隱藏，沿用先前量到的安全區，避免樹被重新縮放
    if ($('app').classList.contains('has-panel') && safeCache && safeCache.w === W + 'x' + H) return safeCache.v;
    var hi = hudInset();
    if (W >= 900) { safe.r = 90; safe.t = Math.max(64, Math.round(hi.t) + 4); }
    else { safe.t = Math.max(92, Math.round(hi.t) + 6 + (S.phase === 'winter' ? 52 : 0)); safe.b = Math.round(hi.b) + 6; safe.r = 66; }
    if (hi.t > 0) safeCache = { w: W + 'x' + H, v: safe };
    return safe;
  }
  var lastSafeKey = '';
  function applyLayout() {
    var sf = layoutSafe(), key = JSON.stringify(sf) + window.innerWidth + 'x' + window.innerHeight;
    if (key === lastSafeKey) return; lastSafeKey = key;
    renderer.resize(); renderer.setSafe(sf);
    var t = S.screen === 'home' ? S.demo : S.tree;
    if (t) renderer.fitTo(t, false);
    setTimeout(function () { renderer.warm(); }, 30);
    dirty = true;
  }
  function onResize() { lastSafeKey = ''; layoutHud(); applyLayout(); layoutTut(); if (S.selected) updatePanel(); }

  // ---------- 路由 ----------
  function gameActive() { return !!S.tree && (S.phase === 'winter' || S.phase === 'playback' || S.phase === 'card' || S.phase === 'final'); }
  function route() {
    var name = (location.hash || '#home').replace('#', '');
    if (['home', 'field', 'review', 'guide', 'notes'].indexOf(name) < 0) {
      if (location.hash && location.hash !== '#home') { location.replace('#home'); return; }
      name = 'home';
    }
    // 在遊戲中按瀏覽器返回：同「✕ 離開」
    if (name === 'home' && S.screen === 'field' && !S.leaving && gameActive()) {
      if (S.tutorial) endTutorial(false);
      else {
        requestLeave();
        try { history.forward(); } catch (e) { }
        setTimeout(function () { if (location.hash !== '#field') location.replace('#field'); }, 160);
        return;
      }
    }
    S.leaving = false;
    if (name === 'field' && !S.tree) { var o = loadSave(); if (o) { restore(o); } else { location.replace('#home'); return; } }
    if (name === 'review' && !(S.tree && S.finished)) { location.replace(S.tree ? '#field' : '#home'); return; }
    if (S.screen !== name && (name === 'guide' || name === 'notes')) prevHash = S.screen === 'home' ? '#home' : '#' + S.screen;
    S.screen = name; closeMenu(); var ts = document.getElementById('toast'); if (ts) ts.hidden = true; if (name !== 'field') closeLeave();
    ['home', 'field', 'review', 'guide', 'notes'].forEach(function (n) { var el = $('screen-' + n); if (n !== 'field') el.hidden = n !== name; });
    if (name === 'home') {
      if (S.phase !== 'home') { S.phase = 'home'; }
      S.tutorial = null; hideTut();
      UI.closeCard($('card-root'));
      renderHome();
      AU && (AU.setSeason(0), AU.setMood('quiet'));
    }
    if (name === 'field') {
      if (S.tutorial == null && S.finished && S.phase !== 'final' && S.phase !== 'card') S.phase = 'final';
      if (S.phase === 'home') S.phase = S.finished ? 'final' : 'winter';
      lastSafeKey = ''; applyLayout();
      if (S.phase === 'winter') { renderer.fitTo(S.tree, false); refreshPred(); computeGlow(); }
      if (S.phase === 'final' && !$('card-root').firstChild) showFinal();
    }
    if (name === 'review') showReview();
    if (name === 'guide' || name === 'notes') {
      var hasGame = !!S.tree || !!loadSave();
      Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (a) { a.setAttribute('href', S.tree ? '#field' : '#home'); a.textContent = S.tree ? '← 回到遊戲' : '← 回到開場'; });
      if (name === 'guide') UI.renderGuide($('guide-body'));
      if (!S.tree && hasGame) { var sv = loadSave(); if (sv) { try { restore(sv); } catch (e) { } } }
      if (name === 'notes') renderNotesScreen();
      var sh = $('screen-' + name); sh.scrollTop = 0;
    }
    lastSafeKey = ''; applyLayout();
    applyPhase(); if (S.tree && name === 'field') { updateAll(); safeCache = null; lastSafeKey = ''; applyLayout(); }
    $('stage').style.visibility = (name === 'guide' || name === 'notes' || name === 'review') ? 'hidden' : 'visible';
    dirty = true;
  }
  function renderHome() {
    if (!S.demo) { S.demo = OC.scenarios.create('mature', 20240); TR.recompute(S.demo); OC.metrics.computeLight(S.demo); }
    var sc = null; try { sc = JSON.parse(lsGet('oc.pick') || 'null'); } catch (e) { }
    if (sc && sc.scn && OC.scenarios.find(sc.scn)) S.pick = { scn: sc.scn, diff: ['easy', 'normal', 'hard'].indexOf(sc.diff) >= 0 ? sc.diff : 'normal', site: ['flat', 'sunny', 'shade'].indexOf(sc.site) >= 0 ? sc.site : 'flat' };
    UI.renderHome($('screen-home'), {
      pick: S.pick, hasSave: !!loadSave(), tutorialDone: lsGet('oc.tutorialDone') === '1', big: S.big, toggleBig: toggleBig,
      onPick: function (p) { S.pick = { scn: p.scn, diff: p.diff, site: p.site || 'flat' }; lsSet('oc.pick', JSON.stringify(S.pick)); },
      start: function () { S.phase = 'winter'; start(S.pick.scn, null, S.pick.diff, S.pick.site || 'flat'); },
      tutorial: startTutorial, resume: resume
    });
  }

  // ---------- 主迴圈 ----------
  function frame(ts) {
    requestAnimationFrame(frame);
    if (document.hidden || !renderer) return;
    var dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016; lastTs = ts;
    if (S.screen === 'guide' || S.screen === 'notes' || S.screen === 'review') return;
    stepCam(ts); stepInertia(dt);
    if (S.pb && !S.paused) stepPlayback(dt);
    if (S.screen === 'field') {
      var yawKey = Math.round(S.cam.yaw * 10);
      if (S.rotHold) { S.cam.yaw += S.rotHold * 110 * dt; dirty = true; }
      if (frame.yk !== yawKey) { frame.yk = yawKey; updateDir(); var sk = Math.round(S.cam.yaw / 45); if (frame.sk !== sk) { frame.sk = sk; updateLightCard(); } if (S.tutorial) tutCheck(); }
      if (S.pb) syncPause(); else if (S.paused === false && $('pause-txt').textContent !== '暫停') syncPause();
      if (S.tutorial) layoutTut();
    }
    var always = S.screen === 'home' || S.pb || (S.glow && S.glow.size && S.screen === 'field') || renderer.busy || S.overlay === 'vigor';
    if (reduce && !dirty && !S.pb && !renderer.busy) return;
    if (!reduce || dirty || S.pb || renderer.busy || always) { drawNow(ts); dirty = false; }
  }

  function boot() {
    TR = OC.tree; UI = OC.ui; AU = OC.audio; $ = UI.$;
    Promise.all([fetch('data/rules.json').then(function (r) { return r.json(); }), fetch('data/scoring.json').then(function (r) { return r.json(); })]).then(function (both) {
      var data = both[0]; rules = data; OC.score.init(both[1]);
      P = OC.sim.params(rules); TR.setParams(P);
      OC.metrics.setRules(rules); OC.exporter.setRules(rules); OC.scenarios.init(rules.scenarios); UI.init(rules);
      renderer = OC.render.create($('stage'));
      try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
      $('tut-tap').appendChild(UI.handSVG());
      applyBigText(lsGet('oc.bigText') === '1', false);
      bindCanvas(); bindUI(); updateSoundBtn();
      if ('ResizeObserver' in window) new ResizeObserver(function () { onResize(); }).observe($('stage'));
      S.retrySnapshot = null;
      window.OCApp = {
        distinctCands: distinctCands, visualAt: OC.season.visualAt, seek: function (p) { if (!S.pb) return; S.paused = true; S.pb.p = p; S.pb.pause = 0; S.pb.moment = null; $('moment').hidden = true; setPlaybackVisual(p); updatePlaybackUI(p); dirty = true; }, S: S, start: start, advance: advance, startTutorial: startTutorial, renderer: renderer, route: route, showFinal: showFinal, doCut: doCut, audio: AU,
        nextBranch: nextBranch, setHeight: setHeight, camTo: camTo, requestLeave: requestLeave, tutGo: tutGo, selectBranch: selectBranch, rotStep: rotStep, dirName: dirName, openPick: openPick, closePick: closePick, applyBigText: applyBigText, togglePause: togglePause, layoutHud: layoutHud
      };
      route();
      requestAnimationFrame(frame);
    }).catch(function (err) {
      var m = document.getElementById('screen-home'); m.hidden = false;
      m.textContent = '資料載入失敗：' + err.message + '。請用本機伺服器開啟（例如 python3 -m http.server）。';
    });
  }
  OC.app = { boot: boot };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

(function () {
  var G = window;
  var OC = G.OC = G.OC || {};
  var TR, UI, $;
  var rules, P, renderer = null;
  var S = {
    screen: 'home', tree: null, winterSnapshot: null, scenarioId: null, seed: 0, view: 'side', overlay: 'none',
    selected: null, hover: null, hints: false, animating: false, album: [], pred: null, anim: null, msg: '', finished: false
  };
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
  var predTimer = null, rafId = 0, skipFlag = false;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  // ---------- 存讀 ----------
  function saveObject() { return { scenarioId: S.scenarioId, seed: S.seed, tree: TR.toJSON(S.tree), finished: S.finished }; }
  function save() {
    if (!S.tree) return;
    lsSet('oc.save', JSON.stringify(saveObject()));
    lsSet('oc.album', JSON.stringify(S.album));
  }
  function loadSave() {
    var raw = lsGet('oc.save');
    if (!raw) return null;
    try { var o = JSON.parse(raw); if (o && o.tree && o.tree.branches) return o; } catch (e) { }
    return null;
  }
  function restore(o) {
    S.scenarioId = o.scenarioId; S.seed = o.seed; S.finished = !!o.finished;
    S.tree = TR.fromJSON(o.tree);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    var snap = TR.clone(S.tree);
    while (snap.log.length) TR.undo(snap);
    S.winterSnapshot = snap;
    S.selected = null; S.msg = ''; S.anim = null; S.pred = null;
  }
  function resume() {
    var o = loadSave(); if (!o) return;
    restore(o);
    location.hash = '#field'; route();
  }

  // ---------- 匯出／匯入（研究筆記） ----------
  var albumFull = false;
  function noteHandlers() {
    return {
      csv: function () { OC.exporter.downloadCsv(S.tree); },
      json: function () { OC.exporter.downloadBackup(saveObject()); },
      image: function () { return OC.exporter.downloadResult(S.tree); },
      parseImport: function (text) { return OC.exporter.parseBackup(text); },
      hasCurrent: function () { return !!(S.tree || loadSave()); },
      applyImport: function (sv) {
        if (!lsSet('oc.save', JSON.stringify(sv))) return { ok: false, error: '瀏覽器空間不足，備份沒有寫進去。請清出一些空間（例如刪除相簿照片）後再匯入。' };
        try { restore(sv); } catch (e) { return { ok: false, error: '備份讀進來後無法還原（' + e.message + '）。請重新下載備份再試。' }; }
        UI.closeModal();
        return { ok: true };
      },
      rerender: renderNotesScreen,
      albumFull: function () { return albumFull; }
    };
  }
  function renderNotesScreen() { UI.renderNotes($('screen-notes'), S.tree, S.album, noteHandlers()); }

  // ---------- 情境 ----------
  function start(id, seed) {
    S.scenarioId = id; S.seed = seed != null ? seed : (Date.now() % 1000000);
    S.tree = OC.scenarios.create(id, S.seed);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    S.winterSnapshot = TR.clone(S.tree);
    S.selected = null; S.msg = ''; S.finished = false; S.pred = null;
    try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
    save();
    if (location.hash === '#field') route(); else location.hash = '#field';
  }

  // ---------- 修剪 ----------
  function leafLoss() {
    var t = S.tree, r = 0;
    t.log.forEach(function (a) { r += a.leafRemoved; });
    return t.winterLeaf0 > 0 ? r / t.winterLeaf0 : 0;
  }
  function afterChange() {
    var t = S.tree;
    TR.recompute(t); OC.metrics.computeLight(t);
    // 重算光照後，選取枝若已不存在則取消
    if (S.selected && !t.branches.has(S.selected.id)) S.selected = null;
    updateAll(true);
  }
  function doCut(id, tt) {
    if (S.animating || S.finished) return;
    var r = TR.cut(S.tree, id, tt);
    if (!r.ok) { S.msg = r.reason; updateAll(false); return; }
    S.selected = null; S.msg = '';
    afterChange();
  }
  var cardHandlers = {
    thin: function () { if (S.selected) doCut(S.selected.id, 0.05); },
    head: function () {
      if (!S.selected) return;
      var t = S.selected.t > OC.P.cut.thinMaxT.value ? S.selected.t : 0.5;
      doCut(S.selected.id, t);
    },
    keep: function () { S.selected = null; S.msg = ''; updateAll(false); },
    cancel: function () { S.selected = null; S.msg = ''; updateAll(false); },
    setT: function (t) {
      if (!S.selected) return;
      S.selected.t = t; S.msg = '';
      UI.updateCutOut(t); requestRender();
    }
  };

  // ---------- 畫面更新 ----------
  function updateAll(withPredict) {
    var t = S.tree; if (!t) return;
    UI.updateHead(t, S);
    var ll = leafLoss();
    UI.updatePredict(t, ll, withPredict ? null : S.pred);
    UI.renderCard(t, S.selected, cardHandlers, S.msg);
    $('btn-undo').disabled = !t.log.length || S.animating || S.finished;
    $('btn-redo').disabled = !t.log.length || S.animating || S.finished;
    var adv = $('btn-advance');
    adv.disabled = S.animating;
    adv.textContent = S.finished ? '看五年總評' : '推進一年 ▶';
    $('done-banner').hidden = !S.finished;
    $('adv-tier').hidden = S.finished;
    requestRender();
    if (withPredict) schedulePredict();
  }
  function schedulePredict() {
    clearTimeout(predTimer);
    predTimer = setTimeout(function () {
      if (!S.tree || S.finished) { return; }
      try { S.pred = OC.metrics.predict(S.tree); } catch (e) { S.pred = null; }
      UI.updatePredict(S.tree, leafLoss(), S.pred);
    }, 70);
  }

  function hintSet() {
    if (!S.hints || !S.tree) return null;
    var s = new Set();
    UI.hintCandidates(S.tree).forEach(function (id) { s.add(id); });
    return s;
  }
  function renderState(time) {
    return {
      view: S.view, overlay: S.overlay, selectedId: S.selected ? S.selected.id : null, hoverId: S.hover,
      cutPreview: S.selected ? { id: S.selected.id, t: S.selected.t } : null, hintIds: hintSet(),
      seasonVisual: S.anim, time: time || 0
    };
  }
  function requestRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(function (ts) {
      rafId = 0;
      drawNow(ts);
      if (S.screen === 'field' && S.overlay === 'vigor' && !reduce && !document.hidden) requestRender();
    });
  }
  function drawNow(ts) {
    if (!renderer || S.screen !== 'field' || !S.tree) return;
    var tree = S.anim && S.anim.tree ? S.anim.tree : S.tree;
    renderer.draw(tree, renderState(ts));
  }

  // ---------- 推進一年 ----------
  function advance() {
    if (S.animating) return;
    if (S.finished) { showFinal(); return; }
    var t = S.tree;
    S.selected = null; S.msg = '';
    var prevMetrics = t.history.length ? t.history[t.history.length - 1].metrics : t.startMetrics;
    var stages = [];
    var rng = OC.rng(S.seed + t.year);
    var rec = OC.sim.advanceYear(t, P, rng, { onSeason: function (season, tr, rep) { stages.push({ season: season, tree: TR.clone(tr), ids: new Set(rep.newShootIds || tr.newShootIds || []) }); } });
    S.animating = true; skipFlag = false;
    updateAll(false);
    $('btn-skip').hidden = false;
    var names = { spring: '春　春梢萌發', summer: '夏　樹冠長密、花芽分化', autumn: '秋　採收與開花' };
    function done() {
      S.anim = null; S.animating = false; $('btn-skip').hidden = true; $('season-tag').hidden = true;
      if (S.tree.year > 5) S.finished = true;
      S.winterSnapshot = TR.clone(S.tree);
      S.pred = null;
      var thumb = makeThumb(rec);
      save();
      updateAll(true);
      UI.showYear(S.tree, rec, prevMetrics, {
        next: function () { UI.closeModal(); },
        final: function () { UI.closeModal(); showFinal(); },
        album: function (img) { return addAlbum(rec, img); }
      }, thumb, S.finished);
    }
    if (reduce) {
      // 直接切換：仍用秋季畫面截圖
      S.anim = { tree: stages[2].tree, season: 'autumn', anim: 1, newIds: stages[2].ids };
      drawNow(0);
      done();
      return;
    }
    var si = 0, t0 = performance.now(), DUR = 1200;
    function frame(now) {
      if (skipFlag || si >= stages.length) { return done(); }
      var st = stages[si], p = Math.min(1, (now - t0) / DUR);
      S.anim = { tree: st.tree, season: st.season, anim: p, newIds: st.ids };
      var tag = $('season-tag'); tag.hidden = false; tag.textContent = names[st.season];
      drawNow(now);
      if (p >= 1) { si++; t0 = now; if (si >= stages.length) { S.anim = { tree: stages[2].tree, season: 'autumn', anim: 1, newIds: stages[2].ids }; drawNow(now); return done(); } }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function makeThumb() {
    try {
      var cv = $('stage'), o = document.createElement('canvas');
      o.width = 240; o.height = 300;
      var c = o.getContext('2d'), sw = cv.width, sh = cv.height, r = 240 / 300;
      var cw = Math.min(sw, sh * r), ch = cw / r;
      c.drawImage(cv, (sw - cw) / 2, sh - ch, cw, ch, 0, 0, 240, 300);
      return o.toDataURL('image/jpeg', 0.6);
    } catch (e) { return null; }
  }
  function addAlbum(rec, img) {
    if (!img) { albumFull = true; return false; }
    var before = S.album.slice();
    S.album.push({ img: img, label: OC.scenarios.find(S.scenarioId).short + ' · 第 ' + rec.year + ' 年秋' });
    if (S.album.length > 10) S.album.shift();
    if (!lsSet('oc.album', JSON.stringify(S.album))) { S.album = before; albumFull = true; return false; }
    albumFull = false;
    return true;
  }
  function showFinal() {
    var review = OC.metrics.finalReview(S.tree);
    UI.showFinal(S.tree, review, {
      again: function () { UI.closeModal(); start(S.scenarioId, S.seed); },
      other: function () { UI.closeModal(); location.hash = '#home'; },
      image: function () { return OC.exporter.downloadResult(S.tree); }
    });
  }

  // ---------- 畫布互動 ----------
  function bindCanvas() {
    var cv = $('stage'), down = null;
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    cv.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, type: e.pointerType }; });
    cv.addEventListener('pointermove', function (e) {
      if (S.animating || e.pointerType === 'touch') return;
      var p = pos(e), hit = renderer.hitTest(p.x, p.y, false), id = hit ? hit.id : null;
      if (id !== S.hover) { S.hover = id; cv.style.cursor = id != null ? 'pointer' : 'default'; requestRender(); }
    });
    cv.addEventListener('pointerleave', function () { if (S.hover != null) { S.hover = null; requestRender(); } });
    cv.addEventListener('pointerup', function (e) {
      if (!down) return;
      var moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
      var touch = down.type === 'touch'; down = null;
      if (moved > 8 || S.animating || S.finished) return;
      var p = pos(e), hit = renderer.hitTest(p.x, p.y, touch);
      if (!hit) { if (S.selected) { S.selected = null; S.msg = ''; updateAll(false); } return; }
      var thinMax = OC.P.cut.thinMaxT.value;
      if (S.selected && S.selected.id === hit.id) {
        var a = S.selected.t <= thinMax, b = hit.t <= thinMax;
        if ((a && b) || Math.abs(hit.t - S.selected.t) < 0.1) { doCut(hit.id, S.selected.t <= thinMax ? 0.05 : S.selected.t); return; }
      }
      S.selected = { id: hit.id, t: hit.t }; S.msg = '';
      updateAll(false);
    });
    cv.addEventListener('keydown', function (e) { if (e.key === 'Escape') cardHandlers.cancel(); });
  }

  function bindUI() {
    $('view-side').addEventListener('click', function () { S.view = 'side'; updateAll(false); });
    $('view-top').addEventListener('click', function () { S.view = 'top'; updateAll(false); });
    ['none', 'light', 'vigor'].forEach(function (o) { $('ov-' + o).addEventListener('click', function () { S.overlay = o; updateAll(false); }); });
    $('btn-hints').addEventListener('click', function () { S.hints = !S.hints; updateAll(false); });
    $('btn-undo').addEventListener('click', function () { if (!S.animating && TR.undo(S.tree)) { S.selected = null; afterChange(); } });
    $('btn-redo').addEventListener('click', function () {
      if (S.animating || !S.winterSnapshot) return;
      S.tree = TR.clone(S.winterSnapshot); S.selected = null; S.msg = '';
      TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
      updateAll(true);
    });
    $('btn-advance').addEventListener('click', advance);
    $('btn-skip').addEventListener('click', function () { skipFlag = true; });
    $('btn-final').addEventListener('click', showFinal);
    $('btn-restart').addEventListener('click', function () { start(S.scenarioId, S.seed); });
    $('btn-other').addEventListener('click', function () { location.hash = '#home'; });
    document.addEventListener('keydown', function (e) {
      if (S.screen !== 'field') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('btn-undo').click(); }
      if (e.key === 'Escape' && S.selected) cardHandlers.cancel();
    });
    window.addEventListener('hashchange', route);
    window.addEventListener('resize', function () { if (renderer && S.screen === 'field') { renderer.resize(); requestRender(); } });
    try {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onc = function () { if (renderer) { renderer.refreshColors(); requestRender(); } };
      if (mq.addEventListener) mq.addEventListener('change', onc);
    } catch (e) { }
  }

  // ---------- 路由 ----------
  function route() {
    var name = (location.hash || '#home').replace('#', '');
    if (['home', 'field', 'guide', 'notes'].indexOf(name) < 0) {
      if (location.hash && location.hash !== '#home') { location.replace('#home'); return; }
      name = 'home';
    }
    if (name === 'field' && !S.tree) { var o = loadSave(); if (o) { resume(); return; } location.hash = '#home'; return; }
    S.screen = name;
    ['home', 'field', 'guide', 'notes'].forEach(function (n) { $('screen-' + n).hidden = n !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + name ? 'page' : 'false'); });
    if (name !== 'field') UI.closeModal();
    if (name === 'home') UI.renderHome($('screen-home'), !!loadSave(), { start: function (id) { start(id); }, resume: resume });
    if (name === 'guide') UI.renderGuide($('screen-guide'));
    if (name === 'notes') {
      if (!S.tree) { var sv = loadSave(); if (sv) { try { restore(sv); } catch (e) { } } }
      renderNotesScreen();
    }
    if (name === 'field') {
      requestAnimationFrame(function () { renderer.resize(); updateAll(true); });
    }
    window.scrollTo(0, 0);
  }

  function boot() {
    TR = OC.tree; UI = OC.ui; $ = UI.$;
    fetch('data/rules.json').then(function (r) { return r.json(); }).then(function (data) {
      rules = data;
      P = OC.sim.params(rules); TR.setParams(P);
      OC.metrics.setRules(rules); OC.exporter.setRules(rules); OC.scenarios.init(rules.scenarios); UI.init(rules);
      $('disclaimer').textContent = rules.meta.disclaimer;
      renderer = OC.render.create($('stage'));
      try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
      bindCanvas(); bindUI();
      if ('ResizeObserver' in window) new ResizeObserver(function () { if (S.screen === 'field') { renderer.resize(); requestRender(); } }).observe($('stage').parentNode);
      route();
      window.OCApp = { S: S, start: start, advance: advance, renderer: renderer };
    }).catch(function (err) {
      var m = document.getElementById('screen-home');
      m.textContent = '資料載入失敗：' + err.message + '。請用本機伺服器開啟（例如 python3 -m http.server）。';
    });
  }
  OC.app = { boot: boot };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

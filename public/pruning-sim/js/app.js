(function () {
  var G = window;
  var OC = G.OC = G.OC || {};
  var TR, UI, AU, $;
  var rules, P, renderer = null;
  var S = {
    screen: 'home', phase: 'home', tree: null, demo: null, winterSnapshot: null, scenarioId: null, seed: 0, difficulty: 'normal',
    view: 'side', overlay: 'none', showHeight: false, selected: null, hover: null, bubbleId: null, album: [], finished: false,
    thumbs: {}, speed: 'mid', pick: { scn: 'mature', diff: 'normal' }, tutorial: null, pb: null, sv: null, glow: null, basketN: 0,
    hideIds: null, trunc: null, veil: 0, msg: ''
  };
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
  var DUR = { slow: 15, mid: 10, fast: 5 };
  var TL_DESC = ['新梢從枝端冒出來', '花芽在夏天悄悄形成', '果實成熟，落進籃子', '白花開了，新果結上'];
  var SEASON_CH = ['春', '夏', '秋', '冬'];
  var lastTs = 0, dirty = true, debrisStack = [], albumFull = false, lastThud = 0, lastLanded = 0, lastSeasonSent = -1, prevHash = '#home';

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function diffInfo(id) { return UI.DIFF.filter(function (d) { return d.id === id; })[0] || UI.DIFF[1]; }

  // ---------- 存讀 ----------
  function saveObject() { return { scenarioId: S.scenarioId, seed: S.seed, tree: TR.toJSON(S.tree), finished: S.finished, difficulty: S.difficulty }; }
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
  function restore(o) {
    S.scenarioId = o.scenarioId; S.seed = o.seed; S.finished = !!o.finished; S.difficulty = o.difficulty || 'normal'; S.tutorial = null;
    S.tree = TR.fromJSON(o.tree);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    var snap = TR.clone(S.tree);
    while (snap.log.length) TR.undo(snap);
    S.winterSnapshot = snap;
    resetWinterState(); S.phase = S.finished ? 'final' : 'winter';
  }
  function resetWinterState() {
    S.selected = null; S.msg = ''; S.sv = null; S.pb = null; S.hideIds = null; S.trunc = null; S.veil = 0; debrisStack = []; hideBubble();
    if (renderer) { renderer.clearFx(); renderer.invalidate(); }
    if (S.tree) { renderer && renderer.fitTo(S.tree, S.view === 'top'); computeGlow(); }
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
      image: function () { return OC.exporter.downloadResult(S.tree); },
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
  function start(id, seed, diff) {
    S.scenarioId = id; S.seed = seed != null ? seed : (Date.now() % 1000000);
    if (diff) S.difficulty = diff; else if (!S.difficulty) S.difficulty = 'normal';
    S.tutorial = null;
    S.tree = OC.scenarios.create(id, S.seed);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    S.winterSnapshot = TR.clone(S.tree);
    S.finished = false; S.thumbs = {}; S.basketN = 0; S.phase = 'winter';
    try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
    resetWinterState();
    save();
    if (location.hash === '#field') route(); else location.hash = '#field';
  }
  function startTutorial() {
    S.scenarioId = 'mature'; S.seed = 1; S.difficulty = 'normal'; S.finished = false; S.thumbs = {}; S.basketN = 0;
    S.tree = OC.scenarios.create('mature', 1);
    TR.recompute(S.tree); OC.metrics.computeLight(S.tree);
    S.winterSnapshot = TR.clone(S.tree);
    S.phase = 'winter';
    // 找教學目標
    var t = S.tree, dead = null, ws = null, outer = null;
    t.branches.forEach(function (b) {
      if (b.order < 2 || !b.parentId) return;
      var par = t.branches.get(b.parentId);
      if (!dead && b.health === 'dead' && b.length > 14 && par.order >= 1 && par.health !== 'dead') dead = b;
      if (!ws && b.flags.indexOf('waterSprout') >= 0 && b.health !== 'dead' && par.order >= 1) ws = b;
    });
    t.branches.forEach(function (b) {
      if (outer || b.order < 2 || b.health !== 'healthy' || b.length < 35 || b.leaf <= 0.5 || b.flags.indexOf('waterSprout') >= 0) return;
      if (dead && (b.id === dead.id)) return;
      if (ws && (b.id === ws.id || TR.collectSubtree(t, ws.id).indexOf(b.id) >= 0)) return;
      if (b.children.length > 3) return;
      outer = b;
    });
    S.tutorial = { step: 1, ids: { dead: dead && dead.id, ws: ws && ws.id, outer: outer && outer.id }, flash: 0 };
    try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
    resetWinterState();
    if (location.hash === '#field') route(); else location.hash = '#field';
  }
  var COACH = [null, '點兩下，把枯枝剪掉', '從基部剪，叫疏剪', '從中間剪，叫短截，切口下會冒新芽', '按「過一年」，看樹怎麼回應'];
  function tutTarget() {
    var T = S.tutorial; if (!T) return null;
    var id = T.step === 1 ? T.ids.dead : (T.step === 2 ? T.ids.ws : (T.step === 3 ? T.ids.outer : null));
    if (id == null || !S.tree.branches.has(id)) return null;
    return { id: id, t: T.step === 2 ? 0.06 : (T.step === 3 ? 0.5 : 0.35) };
  }
  function tutAdvance() {
    var T = S.tutorial; if (!T) return;
    T.step++;
    // 目標不存在就跳到下一步
    while (T.step <= 3 && !tutTarget()) T.step++;
    T.flash = 0; computeGlow(); updateAll();
  }
  function tutDone() { lsSet('oc.tutorialDone', '1'); }
  function endTutorial(toHome) {
    tutDone(); S.tutorial = null; S.tree = null; S.sv = null; S.pb = null; AU && AU.setMood('quiet');
    UI.closeCard($('card-root'));
    S.phase = 'home';
    if (toHome) { if (location.hash === '#home') route(); else location.hash = '#home'; }
  }

  // ---------- 修剪 ----------
  function leafLoss() {
    var t = S.tree, r = 0;
    t.log.forEach(function (a) { r += a.leafRemoved; });
    return t.winterLeaf0 > 0 ? r / t.winterLeaf0 : 0;
  }
  function previewLoss() {
    if (!S.selected || !S.tree) return 0;
    var t = S.tree, b = t.branches.get(S.selected.id); if (!b || t.winterLeaf0 <= 0) return 0;
    var thin = S.selected.t <= OC.P.cut.thinMaxT.value, sum = 0;
    function liveLeaf(id) { var x = t.branches.get(id); return x && x.health !== 'dead' ? x.leaf : 0; }
    if (thin) TR.collectSubtree(t, b.id).forEach(function (id) { sum += liveLeaf(id); });
    else {
      b.children.forEach(function (cid) { var c = t.branches.get(cid); if (c && c.t > S.selected.t) TR.collectSubtree(t, cid).forEach(function (id) { sum += liveLeaf(id); }); });
      if (b.health !== 'dead') sum += b.leaf * (1 - S.selected.t);
    }
    return sum / t.winterLeaf0;
  }
  function computeGlow() {
    var set = new Set();
    if (S.tutorial) { var tg = tutTarget(); if (tg && S.phase === 'winter') set.add(tg.id); }
    else if (S.tree && S.phase === 'winter') {
      if (S.difficulty === 'easy') UI.hintCandidates(S.tree).forEach(function (id) { set.add(id); });
      else if (S.difficulty === 'normal') UI.hintCandidates(S.tree).forEach(function (id) { var b = S.tree.branches.get(id); if (b && (b.flags.indexOf('dead') >= 0 || b.flags.indexOf('waterSprout') >= 0)) set.add(id); });
    }
    S.glow = set;
  }
  function afterChange() {
    var t = S.tree;
    TR.recompute(t); OC.metrics.computeLight(t);
    if (S.selected && !t.branches.has(S.selected.id)) S.selected = null;
    computeGlow(); updateAll(); save();
  }
  function selectedPoint() {
    if (!S.selected) return null;
    var thin = S.selected.t <= OC.P.cut.thinMaxT.value;
    return renderer.pointAt(S.selected.id, thin ? 0.02 : S.selected.t);
  }
  function doCut(id, tt) {
    if (S.phase !== 'winter') return;
    var sp = (S.selected && S.selected.id === id) ? selectedPoint() : null;
    var thinNow = tt <= OC.P.cut.thinMaxT.value;
    var T = S.tutorial, tg = T ? tutTarget() : null;
    var r = TR.cut(S.tree, id, tt);
    if (!r.ok) { S.msg = r.reason; toast(r.reason); updateAll(); return; }
    var partial = r.mode === 'head' ? { id: id, t: tt } : null;
    var deb = renderer.spawnDebris(r.removedIds, partial, lastTs);
    if (sp) renderer.snip(sp.x, sp.y, sp.ang + Math.PI / 2, lastTs); else renderer.shake(lastTs);
    debrisStack.push({ n: S.tree.log.length, deb: deb });
    AU && AU.snip(); setTimeout(function () { AU && AU.thud(); }, 380);
    S.selected = null; S.msg = ''; hideBubble();
    // 教學判定
    var ok = false;
    if (T && tg && tg.id === id) {
      if (T.step === 1) ok = true;
      else if (T.step === 2) { if (r.mode === 'thin') ok = true; else { TR.undo(S.tree); toast('靠近最底部點，才是疏剪'); } }
      else if (T.step === 3) { if (r.mode === 'head') ok = true; else { TR.undo(S.tree); toast('點在枝的中間，才是短截'); } }
    }
    afterChange();
    if (ok) {
      T.flash = 1; updateCoach(); var step = T.step;
      setTimeout(function () { if (S.tutorial && S.tutorial.step === step) tutAdvance(); }, 800);
    }
  }
  function doUndo() {
    if (S.phase !== 'winter' || !S.tree.log.length) return;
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
  function toast(msg) {
    var t = $('coach-text');
    var el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); $('app').appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 1800);
  }

  // ---------- 畫面更新 ----------
  function updateCoach() {
    var T = S.tutorial, c = $('coach');
    if (!T || S.phase !== 'winter' || S.screen !== 'field') { c.hidden = true; $('finger').hidden = true; return; }
    c.hidden = false;
    $('coach-text').textContent = (T.flash ? '✓ ' : '') + (T.step <= 4 ? COACH[Math.min(T.step, 4)] : '');
    if (T.flash) $('coach-text').textContent = '✓ 做得好';
  }
  function updateAll() {
    var t = S.tree; if (!t) return;
    renderer.invalidate();
    var yr = Math.min(5, t.year), hudSeason = S.pb ? SEASON_CH[Math.min(3, Math.floor(S.pb.p * 4))] : '冬';
    $('hud-year').textContent = '第 ' + yr + ' 年 · ' + hudSeason;
    var dots = $('hud-dots'); UI.clear(dots);
    for (var i = 1; i <= 5; i++) dots.appendChild(UI.h('i', { class: i < t.year ? 'done' : (i === t.year && !S.finished ? 'cur' : '') }));
    var ll = leafLoss(), pv = previewLoss();
    UI.updateRing(ll, pv, S.difficulty === 'hard');
    var fab = $('cut-fab');
    fab.hidden = !(S.selected && S.phase === 'winter');
    $('btn-undo').disabled = !t.log.length || S.phase !== 'winter';
    var adv = $('btn-advance');
    adv.disabled = S.phase !== 'winter' || (!!S.tutorial && S.tutorial.step < 4);
    adv.classList.toggle('nudge', !!S.tutorial && S.tutorial.step === 4);
    $('btn-height').setAttribute('aria-pressed', String(S.showHeight));
    $('btn-light').setAttribute('aria-pressed', String(S.overlay === 'light'));
    updateCoach();
    dirty = true;
  }
  function updateSoundBtn() {
    var st = AU.status(), b = $('btn-sound');
    UI.clear(b); b.appendChild(UI.soundIcon(st.mode));
    b.setAttribute('aria-label', '聲音：' + ({ all: '全部開', ambient: '只有環境音', mute: '靜音', custom: '自訂' }[st.mode]));
    b.setAttribute('data-mode', st.mode);
  }
  function applyPhase() {
    var scr = S.screen, ph = S.phase, f = $('screen-field');
    $('app').setAttribute('data-phase', scr === 'field' ? ph : scr);
    f.hidden = !(scr === 'field' && (ph === 'winter' || ph === 'playback'));
    var win = ph === 'winter', pb = ph === 'playback';
    $('ring').hidden = !win; $('ring-note').hidden = true; $('hud-bar').hidden = !win; $('hud-br').hidden = !win;
    $('timeline').hidden = !pb; $('counters').hidden = !pb; $('speed').hidden = !pb;
    if (!win) { $('cut-fab').hidden = true; $('bubble').hidden = true; $('coach').hidden = true; $('finger').hidden = true; }
    if (!pb) $('moment').hidden = true;
    $('topright').hidden = !(scr === 'home' || (scr === 'field' && (win || pb)) || scr === 'review');
    $('card-root').hidden = !(scr === 'field' && (ph === 'card' || ph === 'final')) || !$('card-root').firstChild;
  }

  // ---------- 繪圖狀態 ----------
  function renderState(ts) {
    var tut = S.tutorial;
    return {
      view: S.view, overlay: S.overlay, selectedId: S.selected && S.phase === 'winter' ? S.selected.id : null, hoverId: S.phase === 'winter' && S.screen === 'field' ? S.hover : null,
      cutPreview: S.selected && S.phase === 'winter' ? { id: S.selected.id, t: S.selected.t } : null, glowIds: S.screen === 'field' ? S.glow : null,
      seasonVisual: S.sv, time: ts || 0, showHeight: S.showHeight && S.phase === 'winter', basket: S.basketN, moment: S.pb && S.pb.moment ? S.pb.moment.ref : null,
      hideIds: S.hideIds, trunc: S.trunc, veil: S.veil, dim: S.phase === 'final' ? 0.18 : 0, scaleLeft: false, sp: 0
    };
  }
  function drawNow(ts) {
    if (!renderer) return;
    var tree, st = renderState(ts);
    if (S.screen === 'home') { tree = S.demo; st.glowIds = null; st.selectedId = null; st.cutPreview = null; st.hoverId = null; st.moment = null; st.basket = 6; st.noScale = true; }
    else if (S.screen === 'field' && S.tree) { tree = S.sv && S.sv.tree ? S.sv.tree : S.tree; }
    else return;
    if (!tree) return;
    renderer.draw(tree, st);
  }

  // ---------- 季節播放 ----------
  function ease(x) { return x * x * (3 - 2 * x); }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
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
      if (bb) list.push({ p: 0.38, text: '這裡光線好，花芽多', ref: { id: bb.id, t: 0.7 } });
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
    if (S.tutorial && S.tutorial.step < 4) return;
    var t = S.tree;
    S.selected = null; hideBubble(); S.msg = '';
    var prevRecs = t.history.slice();
    var base = { buds: 0, height: Math.round(TR.height(t)) };
    t.branches.forEach(function (b) { base.buds += b.buds; });
    S.retrySnapshot = TR.clone(S.winterSnapshot);
    var stages = [], rng = OC.rng(S.seed + t.year);
    var rec = OC.sim.advanceYear(t, P, rng, { onSeason: function (season, tr, rep) { stages.push({ season: season, tree: TR.clone(tr), ids: new Set((rep && rep.newShootIds) || tr.newShootIds || []) }); } });
    var autumn = stages[2].tree, summer = stages[1].tree;
    var old = summer.fruitsOnTree.filter(function (f) { return f.cohortYear === rec.year - 1; });
    var hv = {}; for (var k in autumn) hv[k] = autumn[k];
    hv.fruitsOnTree = old.concat(autumn.fruitsOnTree);
    var ids = stages[0].ids;
    S.pb = { rec: rec, stages: stages, htree: hv, ids: ids, p: 0, prevRecs: prevRecs, base: base, moments: S.tutorial ? [] : pickMoments(rec, stages, prevRecs), mi: 0, pause: 0, moment: null, elapsed: 0, speed: S.tutorial ? 'fast' : S.speed, lastNode: -1, cnt: { fruit: 0, flower: 0 }, autumnTree: autumn };
    S.phase = 'playback'; S.sv = null; S.veil = 0; lastLanded = 0; S.glow = new Set();
    AU && AU.setMood('play');
    document.querySelectorAll('#speed [data-sp]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sp') === S.pb.speed)); });
    $('cnt-fruit').querySelector('b').textContent = '0'; $('cnt-flower').querySelector('b').textContent = '0';
    applyPhase(); updateAll();
    stepPlayback(0);
  }
  function setPlaybackVisual(p) {
    var pb = S.pb, st = pb.stages, sv;
    if (p < 0.25) { var g = ease(p / 0.25); sv = { tree: st[0].tree, newIds: pb.ids, grow: g, leafOpen: g, bud: 0, ripe: 0.45, flower: 0 }; }
    else if (p < 0.5) { sv = { tree: st[1].tree, newIds: pb.ids, grow: 1, leafOpen: 1, bud: clamp((p - 0.25) / 0.2, 0, 1), ripe: 0.45 + 0.35 * ((p - 0.25) / 0.25), flower: 0 }; }
    else if (p < 0.75) { sv = { tree: pb.htree, newIds: pb.ids, grow: 1, leafOpen: 1, bud: 0, ripe: 1, harvest: clamp((p - 0.5) / 0.22, 0, 1), flower: 0, newFruit: 0 }; }
    else { sv = { tree: pb.htree, newIds: pb.ids, grow: 1, leafOpen: 1, bud: 0, ripe: 1, harvest: 1, flower: clamp((p - 0.75) / 0.2, 0, 1), newFruit: clamp((p - 0.78) / 0.2, 0, 1) }; }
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
    }
    var rs = renderer.stats, total = Math.max(1, rs.fruitDots), pbk = S.pb, rec = pbk.rec;
    var fruit = p >= 0.5 ? Math.round(rec.harvest * clamp(S.sv && S.sv.harvest >= 1 ? 1 : rs.landed / total, 0, 1)) : 0;
    var flower = p >= 0.75 ? Math.round(rec.flowers * clamp((p - 0.75) / 0.2, 0, 1)) : 0;
    if (fruit !== pbk.cnt.fruit) { pbk.cnt.fruit = fruit; var e = $('cnt-fruit'); e.querySelector('b').textContent = fruit; bump(e); }
    if (flower !== pbk.cnt.flower) { pbk.cnt.flower = flower; var e2 = $('cnt-flower'); e2.querySelector('b').textContent = flower; bump(e2); }
    if (rs.landed > lastLanded && lastTs - lastThud > 110) { lastThud = lastTs; AU && AU.thud(); }
    lastLanded = rs.landed;
  }
  function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  function stepPlayback(dt) {
    var pb = S.pb; if (!pb) return;
    if (reduce) {
      pb.elapsed += dt;
      var per = pb.speed === 'fast' ? 0.7 : (pb.speed === 'slow' ? 2.2 : 1.3), idx = Math.min(3, Math.floor(pb.elapsed / per));
      pb.p = (idx + 1) * 0.25; S.veil = Math.max(0, 0.9 * (1 - (pb.elapsed - idx * per) / 0.35));
      if (pb.elapsed >= per * 4) { S.veil = 0; return finishPlayback(); }
    } else if (pb.pause > 0) {
      pb.pause -= dt;
      if (pb.pause <= 0) { pb.moment = null; $('moment').hidden = true; }
    } else {
      pb.p = Math.min(1, pb.p + dt / DUR[pb.speed]);
      var m = pb.moments[pb.mi];
      if (m && pb.p >= m.p) { pb.mi++; pb.moment = m; pb.pause = 1.5; pb.p = m.p; var mt = $('moment'); mt.textContent = m.text; mt.hidden = false; }
      if (pb.p >= 1) return finishPlayback();
    }
    setPlaybackVisual(pb.p); updatePlaybackUI(pb.p);
    if (pb.moment) { var sp = renderer.screenOf(pb.moment.ref); if (sp) positionNear($('moment'), sp.x, sp.y - 62); }
  }
  function positionNear(el, x, y) {
    var w = el.offsetWidth || 160, W = window.innerWidth;
    el.style.left = clamp(x - w / 2, 8, W - w - 8) + 'px'; el.style.top = Math.max(110, y) + 'px';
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
    drawNow(performance.now());
    S.thumbs[rec.year] = makeThumb();
    S.basketN = Math.min(40, renderer.stats.landed || 0);
    S.sv = null; S.pb = null; lastSeasonSent = -1;
    AU && (AU.setSeason(0), AU.setMood('quiet'));
    renderer.clearFx();
    if (S.tree.year > 5) S.finished = true;
    S.winterSnapshot = TR.clone(S.tree);
    if (!S.tutorial) { saveAlbum(rec); save(); }
    computeGlow(); renderer.fitTo(S.tree, S.view === 'top');
    S.phase = S.finished && !S.tutorial ? 'card' : 'card';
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
      year: rec.year, harvest: Math.round(rec.harvest), badges: UI.buildBadges(S.tree, rec, prevRec, pb.base), note: texts.length ? UI.firstSentence(texts[0].text, 30) : '',
      metrics: rec.metrics, prevMetrics: prevM, tutorial: !!S.tutorial, nextLabel: S.tutorial ? '接下來自己來！' : (isLast ? '看五年結算' : '下一個冬天')
    };
    S.phase = 'card'; applyPhase();
    UI.yearCard($('card-root'), d, {
      next: function () {
        if (S.tutorial) { endTutorial(true); return; }
        UI.closeCard($('card-root'));
        if (isLast) { showFinal(); } else { S.phase = 'winter'; applyPhase(); updateAll(); }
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
    var review = OC.metrics.finalReview(S.tree), di = diffInfo(S.difficulty);
    var score = Math.min(100, Math.round(review.score * di.mult));
    return { review: review, score: score, title: titleOf(score), stars: score >= 80 ? 3 : (score >= 65 ? 2 : 1), di: di };
  }
  function showFinal() {
    if (!S.tree) return;
    var fd = finalData(), key = S.scenarioId + ':' + S.difficulty, best = {}, prev;
    try { best = JSON.parse(lsGet('oc.best') || '{}') || {}; } catch (e) { best = {}; }
    prev = best[key];
    var isNew = prev != null && fd.score > prev;
    if (prev == null || fd.score > prev) { best[key] = fd.score; lsSet('oc.best', JSON.stringify(best)); }
    S.final = fd;
    S.phase = 'final'; S.screen = 'field'; applyPhase();
    UI.finalCard($('card-root'), {
      scn: UI.SCN_LABEL[S.scenarioId] || S.scenarioId, diff: fd.di.label, score: fd.score, title: fd.title, stars: fd.stars, isNew: isNew, best: best[key],
      harvests: S.tree.history.map(function (r) { return r.harvest; })
    }, {
      why: function () { location.hash = '#review'; },
      image: function () { return OC.exporter.downloadResult(S.tree); },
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

  // ---------- 泡泡與互動 ----------
  var bubbleTimer = 0, hoverTimer = 0;
  function showBubble(id, x, y) {
    if (!S.tree || !S.tree.branches.has(id) || S.phase !== 'winter') return;
    var b = S.tree.branches.get(id), el = $('bubble');
    UI.fillBubble(el, UI.branchInfo(S.tree, b)); el.hidden = false; S.bubbleId = id;
    var w = el.offsetWidth, Wd = window.innerWidth;
    el.style.left = clamp(x - w / 2, 8, Wd - w - 8) + 'px'; el.style.top = Math.max(72, y - el.offsetHeight - 18) + 'px';
  }
  function hideBubble() { clearTimeout(bubbleTimer); clearTimeout(hoverTimer); S.bubbleId = null; var el = document.getElementById('bubble'); if (el) el.hidden = true; }

  function bindCanvas() {
    var cv = $('stage'), down = null;
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    cv.addEventListener('pointerdown', function (e) {
      if (S.screen !== 'field' || S.phase !== 'winter') return;
      down = { x: e.clientX, y: e.clientY, type: e.pointerType, long: false };
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        var p = pos(e);
        clearTimeout(bubbleTimer);
        bubbleTimer = setTimeout(function () {
          if (!down) return;
          var hit = renderer.hitTest(p.x, p.y, true);
          if (hit) { down.long = true; showBubble(hit.id, hit.x, hit.y); }
        }, 450);
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (S.screen !== 'field' || S.phase !== 'winter') return;
      if (down && (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 8)) clearTimeout(bubbleTimer);
      if (e.pointerType === 'touch') return;
      var p = pos(e), hit = renderer.hitTest(p.x, p.y, false), id = hit ? hit.id : null;
      if (id !== S.hover) {
        S.hover = id; cv.style.cursor = id != null ? 'pointer' : 'default'; dirty = true;
        clearTimeout(hoverTimer); if (S.bubbleId != null) hideBubble();
        if (id != null) hoverTimer = setTimeout(function () { showBubble(id, hit.x, hit.y); }, 600);
      }
    });
    cv.addEventListener('pointerleave', function () { if (S.hover != null) { S.hover = null; hideBubble(); dirty = true; } });
    cv.addEventListener('pointerup', function (e) {
      clearTimeout(bubbleTimer);
      if (!down) return;
      var moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y), touch = down.type !== 'mouse', wasLong = down.long;
      down = null;
      if (wasLong) { setTimeout(hideBubble, 1600); return; }
      if (moved > 8 || S.phase !== 'winter' || S.screen !== 'field') return;
      hideBubble();
      closeRingNote();
      var p = pos(e), hit = renderer.hitTest(p.x, p.y, touch);
      if (!hit) { if (S.selected) { S.selected = null; updateAll(); } return; }
      var thinMax = OC.P.cut.thinMaxT.value;
      if (S.selected && S.selected.id === hit.id) {
        var a = S.selected.t <= thinMax, b = hit.t <= thinMax;
        if ((a && b) || Math.abs(hit.t - S.selected.t) < 0.1) { doCut(hit.id, S.selected.t <= thinMax ? 0.05 : S.selected.t); return; }
      }
      S.selected = { id: hit.id, t: hit.t }; S.msg = '';
      updateAll();
    });
    cv.addEventListener('pointercancel', function () { down = null; clearTimeout(bubbleTimer); });
  }
  function closeRingNote() { $('ring-note').hidden = true; }

  function openMenu() {
    UI.renderMenu($('menu'), {
      close: closeMenu, soundChanged: updateSoundBtn,
      top: function () { S.view = S.view === 'top' ? 'side' : 'top'; closeMenu(); if (S.tree) renderer.fitTo(S.tree, S.view === 'top'); updateAll(); },
      restart: function () { closeMenu(); S.phase = 'home'; if (location.hash === '#home') route(); else location.hash = '#home'; }
    });
    $('menu').hidden = false;
    var f = $('menu').querySelector('.icon-btn'); if (f) f.focus();
  }
  function closeMenu() { $('menu').hidden = true; UI.clear($('menu')); }

  function bindUI() {
    $('btn-undo').addEventListener('click', doUndo);
    $('btn-advance').addEventListener('click', advance);
    $('cut-fab').addEventListener('click', function () { if (S.selected) doCut(S.selected.id, S.selected.t <= OC.P.cut.thinMaxT.value ? 0.05 : S.selected.t); });
    $('btn-height').addEventListener('click', function () { S.showHeight = !S.showHeight; updateAll(); });
    $('btn-light').addEventListener('click', function () { S.overlay = S.overlay === 'light' ? 'none' : 'light'; updateAll(); });
    $('ring').addEventListener('click', function () { var n = $('ring-note'); n.hidden = !n.hidden; });
    $('btn-menu').addEventListener('click', function () { if ($('menu').hidden) openMenu(); else closeMenu(); });
    $('btn-sound').addEventListener('click', function () { AU.cycle(); updateSoundBtn(); });
    $('menu').addEventListener('click', function (e) { if (e.target === $('menu') || (e.target.closest && e.target.closest('a.menu-row'))) closeMenu(); });
    $('coach-skip').addEventListener('click', function () { endTutorial(true); });
    document.querySelectorAll('#speed [data-sp]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!S.pb) return; S.pb.speed = b.getAttribute('data-sp'); S.speed = S.pb.speed;
        document.querySelectorAll('#speed [data-sp]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    $('btn-skip').addEventListener('click', function () { if (S.pb) finishPlayback(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (!$('menu').hidden) { closeMenu(); return; } if (S.selected) { S.selected = null; updateAll(); } }
      if (S.screen !== 'field' || S.phase !== 'winter') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); doUndo(); }
    });
    window.addEventListener('hashchange', route);
    window.addEventListener('resize', onResize);
    try { var mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { renderer.refreshColors(); dirty = true; }); } catch (e) { }
  }
  function layoutSafe() {
    var W = window.innerWidth, H = window.innerHeight, safe = { l: 0, r: 0, t: 0, b: 0 };
    if (S.screen === 'home') { if (W >= 760) safe.r = Math.min(W * 0.42, 470); else safe.b = Math.min(H * 0.56, 480); }
    else if (W >= 900) safe.r = 70;
    return safe;
  }
  var lastSafeKey = '';
  function applyLayout() {
    var sf = layoutSafe(), key = JSON.stringify(sf) + window.innerWidth + 'x' + window.innerHeight;
    if (key === lastSafeKey) return; lastSafeKey = key;
    renderer.resize(); renderer.setSafe(sf);
    var t = S.screen === 'home' ? S.demo : S.tree;
    if (t) renderer.fitTo(t, S.view === 'top');
    setTimeout(function () { renderer.warm(); }, 30);
    dirty = true;
  }
  function onResize() { lastSafeKey = ''; applyLayout(); }

  // ---------- 路由 ----------
  function route() {
    var name = (location.hash || '#home').replace('#', '');
    if (['home', 'field', 'review', 'guide', 'notes'].indexOf(name) < 0) {
      if (location.hash && location.hash !== '#home') { location.replace('#home'); return; }
      name = 'home';
    }
    if (name === 'field' && !S.tree) { var o = loadSave(); if (o) { restore(o); } else { location.replace('#home'); return; } }
    if (name === 'review' && !(S.tree && S.finished)) { location.replace(S.tree ? '#field' : '#home'); return; }
    if (S.screen !== name && (name === 'guide' || name === 'notes')) prevHash = S.screen === 'home' ? '#home' : '#' + S.screen;
    S.screen = name; hideBubble(); closeMenu();
    ['home', 'field', 'review', 'guide', 'notes'].forEach(function (n) { var el = $('screen-' + n); if (n !== 'field') el.hidden = n !== name; });
    if (name === 'home') {
      if (S.phase !== 'home') { S.phase = 'home'; }
      S.tutorial = null;
      UI.closeCard($('card-root'));
      renderHome();
      AU && (AU.setSeason(0), AU.setMood('quiet'));
    }
    if (name === 'field') {
      if (S.tutorial == null && S.finished && S.phase !== 'final' && S.phase !== 'card') S.phase = 'final';
      if (S.phase === 'home') S.phase = S.finished ? 'final' : 'winter';
      lastSafeKey = ''; applyLayout();
      if (S.phase === 'winter') { renderer.fitTo(S.tree, S.view === 'top'); computeGlow(); }
      if (S.phase === 'final' && !$('card-root').firstChild) showFinal();
    }
    if (name === 'review') showReview();
    if (name === 'guide' || name === 'notes') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (a) { a.setAttribute('href', S.tree ? '#field' : '#home'); });
      if (name === 'guide') UI.renderGuide($('guide-body'));
      if (!S.tree) { var sv = loadSave(); if (sv) { try { restore(sv); } catch (e) { } } }
      if (name === 'notes') renderNotesScreen();
      var sh = $('screen-' + name); sh.scrollTop = 0;
    }
    if (name !== 'home' && name !== 'field') { /* sheets/ review keep canvas idle */ }
    lastSafeKey = ''; applyLayout();
    applyPhase(); if (S.tree && name === 'field') updateAll();
    $('stage').style.visibility = (name === 'guide' || name === 'notes' || name === 'review') ? 'hidden' : 'visible';
    dirty = true;
  }
  function renderHome() {
    if (!S.demo) { S.demo = OC.scenarios.create('mature', 20240); TR.recompute(S.demo); OC.metrics.computeLight(S.demo); }
    var sc = null; try { sc = JSON.parse(lsGet('oc.pick') || 'null'); } catch (e) { }
    if (sc && sc.scn && OC.scenarios.find(sc.scn)) S.pick = { scn: sc.scn, diff: ['easy', 'normal', 'hard'].indexOf(sc.diff) >= 0 ? sc.diff : 'normal' };
    UI.renderHome($('screen-home'), {
      pick: S.pick, hasSave: !!loadSave(), tutorialDone: lsGet('oc.tutorialDone') === '1',
      onPick: function (p) { S.pick = { scn: p.scn, diff: p.diff }; lsSet('oc.pick', JSON.stringify(S.pick)); },
      start: function () { S.phase = 'winter'; start(S.pick.scn, null, S.pick.diff); },
      tutorial: startTutorial, resume: resume
    });
  }

  // ---------- 主迴圈 ----------
  function frame(ts) {
    requestAnimationFrame(frame);
    if (document.hidden || !renderer) return;
    var dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016; lastTs = ts;
    if (S.screen === 'guide' || S.screen === 'notes' || S.screen === 'review') return;
    if (S.pb) stepPlayback(dt);
    // 教學手指
    var f = $('finger');
    if (S.tutorial && S.phase === 'winter' && S.screen === 'field') {
      var tg = tutTarget();
      if (tg && !S.selected) { var pt = renderer.pointAt(tg.id, tg.t); if (pt) { f.hidden = false; f.style.transform = 'translate(' + (pt.x - 8) + 'px,' + (pt.y - 4) + 'px)'; } else f.hidden = true; }
      else f.hidden = true;
    } else if (!f.hidden) f.hidden = true;
    var always = S.screen === 'home' || S.pb || (S.glow && S.glow.size && S.screen === 'field') || renderer.busy || S.overlay === 'vigor';
    if (reduce && !dirty && !S.pb && !renderer.busy) return;
    if (!reduce || dirty || S.pb || renderer.busy || always) { drawNow(ts); dirty = false; }
  }

  function boot() {
    TR = OC.tree; UI = OC.ui; AU = OC.audio; $ = UI.$;
    fetch('data/rules.json').then(function (r) { return r.json(); }).then(function (data) {
      rules = data;
      P = OC.sim.params(rules); TR.setParams(P);
      OC.metrics.setRules(rules); OC.exporter.setRules(rules); OC.scenarios.init(rules.scenarios); UI.init(rules);
      renderer = OC.render.create($('stage'));
      try { S.album = JSON.parse(lsGet('oc.album') || '[]'); } catch (e) { S.album = []; }
      $('finger').appendChild(UI.handSVG());
      bindCanvas(); bindUI(); updateSoundBtn();
      if ('ResizeObserver' in window) new ResizeObserver(function () { onResize(); }).observe($('stage'));
      S.retrySnapshot = null;
      window.OCApp = { S: S, start: start, advance: advance, startTutorial: startTutorial, renderer: renderer, route: route, showFinal: showFinal, doCut: doCut, audio: AU };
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

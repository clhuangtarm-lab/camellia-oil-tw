(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var R = null; // rules
  var $ = function (id) { return document.getElementById(id); };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  function fmt(n) { return Math.round(n).toString(); }

  var METRIC_NAME = {};
  var FLAG_NAME = { waterSprout: '徒長', crossing: '交叉', inward: '內向', overlap: '重疊', dead: '枯枝', weak: '病弱', fruiting: '結果枝', tooHigh: '過高' };
  var KIND_NAME = { trunk: '主幹', scaffold: '主枝', lateral: '側枝', shoot: '枝梢', waterSprout: '徒長枝' };
  var PRIORITY = ['dead', 'waterSprout', 'crossing', 'inward', 'overlap', 'weak', 'tooHigh', 'fruiting'];
  var SEASON_NAME = { winter: '冬', spring: '春', summer: '夏', autumn: '秋' };

  function init(rules) {
    R = rules;
    rules.metrics.forEach(function (m) { METRIC_NAME[m.key] = m.name; });
  }

  // ---------- 品牌花 ----------
  function flowerSVG(size) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '-20 -20 40 40'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 5; i++) {
      var p = document.createElementNS(NS, 'ellipse');
      p.setAttribute('cx', '0'); p.setAttribute('cy', '-9'); p.setAttribute('rx', '7'); p.setAttribute('ry', '9.5');
      p.setAttribute('transform', 'rotate(' + i * 72 + ')'); p.setAttribute('fill', 'var(--petal)'); p.setAttribute('stroke', 'var(--leaf)'); p.setAttribute('stroke-width', '1.2');
      s.appendChild(p);
    }
    var c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '5'); c.setAttribute('fill', 'var(--stamen)'); s.appendChild(c);
    return s;
  }

  // ---------- 首頁 ----------
  function renderHome(el, hasSave, handlers) {
    clear(el);
    var hero = h('div', { class: 'hero' }, [
      h('div', { class: 'brand-row' }, [flowerSVG(44), h('h1', { text: '油茶五年計畫' })]),
      h('p', { class: 'lede', text: '冬天修剪，等待一年，看油茶怎麼回應。' }),
      h('p', { class: 'sub', text: '在冬季修剪期點選枝條、剪下，再推進一年，看春梢、夏季樹冠、秋季花果怎麼變化。共五個冬天，最後有五年總評。' })
    ]);
    el.appendChild(hero);
    var cards = h('div', { class: 'scn-grid', role: 'list' });
    R.scenarios.forEach(function (sc) {
      var goals = h('ul', { class: 'goals' }, sc.goals.map(function (g) { return h('li', { text: g }); }));
      var btn = h('button', { class: 'btn primary', type: 'button', text: '到園裡', 'data-scn': sc.id, 'aria-label': '到園裡：' + sc.name, onclick: function () { handlers.start(sc.id); } });
      cards.appendChild(h('article', { class: 'card scn', role: 'listitem' }, [
        h('div', { class: 'scn-age', text: '樹齡 ' + sc.age + ' 年' }),
        h('h2', { text: sc.name }),
        h('p', { class: 'muted', text: sc.desc }),
        h('div', { class: 'goal-title', text: '學習目標' }), goals, btn
      ]));
    });
    el.appendChild(cards);
    var row = h('div', { class: 'home-links' });
    if (hasSave) row.appendChild(h('button', { class: 'btn', type: 'button', text: '繼續上次的樹', onclick: handlers.resume }));
    row.appendChild(h('a', { class: 'link', href: '#guide', text: '修剪手冊' }));
    row.appendChild(h('a', { class: 'link', href: '#notes', text: '研究筆記' }));
    el.appendChild(row);
  }

  // ---------- 田間：頂列 ----------
  function updateHead(tree, S) {
    var sc = OC.scenarios.find(tree.scenarioId);
    $('fh-scenario').textContent = sc.name;
    var done = tree.year > 5;
    $('fh-year').textContent = done ? '五年完成' : '第 ' + tree.year + ' 年';
    $('fh-season').textContent = done ? '' : '· ' + SEASON_NAME[tree.season] + '（' + R.calendar.seasonMap[tree.season] + '）';
    var ht = OC.tree.height(tree), tier = OC.metrics.heightTier(ht);
    $('tree-meta').textContent = '樹高 ' + fmt(ht) + ' 公分 · ' + tier.label;
    ['view-side', 'view-top'].forEach(function (id) { $(id).setAttribute('aria-pressed', String((id === 'view-top') === (S.view === 'top'))); });
    ['ov-none', 'ov-light', 'ov-vigor'].forEach(function (id) { $(id).setAttribute('aria-pressed', String(id === 'ov-' + S.overlay)); });
    $('hint-count').textContent = hintCandidates(tree).length;
    $('btn-hints').setAttribute('aria-pressed', String(S.hints));
  }
  var CAND = ['waterSprout', 'crossing', 'inward', 'overlap', 'dead', 'weak', 'tooHigh'];
  function isCandidate(b) { if (b.order < 2) return false; for (var i = 0; i < b.flags.length; i++) if (CAND.indexOf(b.flags[i]) >= 0) return true; return false; }
  var HINT_MAX = 15;
  // 待評估枝：同一條枝序只標最靠基部的一根（先大枝再中小枝，R14），依類型優先序與葉量排序，最多 HINT_MAX 根
  function hintCandidates(tree) {
    var list = [];
    tree.branches.forEach(function (b) {
      if (!isCandidate(b)) return;
      var a = tree.branches.get(b.parentId);
      while (a) { if (isCandidate(a)) return; a = tree.branches.get(a.parentId); }
      var rank = PRIORITY.length;
      b.flags.forEach(function (f) { var i = PRIORITY.indexOf(f); if (i >= 0 && i < rank && CAND.indexOf(f) >= 0) rank = i; });
      list.push({ id: b.id, rank: rank, size: OC.tree.subtreeLeaf(tree, b.id) + b.diameter });
    });
    list.sort(function (x, y) { return x.rank - y.rank || y.size - x.size; });
    return list.slice(0, HINT_MAX).map(function (x) { return x.id; });
  }

  // ---------- 預測條 ----------
  function updatePredict(tree, leafLoss, pred) {
    var tier = OC.metrics.leafLossTier(leafLoss), pct = Math.round(leafLoss * 100);
    $('pd-loss').textContent = pct + '%';
    var fill = $('pd-fill');
    fill.style.width = Math.min(100, pct) + '%';
    fill.style.background = 'var(--' + (tier.color === 'oil' ? 'oil' : tier.color) + ')';
    $('pd-tier').textContent = tier.label;
    $('pd-tier').setAttribute('data-tier', tier.key);
    $('pd-msg').textContent = tier.message.replace('{pct}', pct);
    $('adv-tier').textContent = '活葉損失 ' + pct + '% · ' + tier.label;
    $('adv-tier').setAttribute('data-tier', tier.key);
    if (pred) {
      $('pd-density').textContent = pred.summerDensity;
      $('pd-density').setAttribute('data-d', pred.summerDensity);
      $('pd-buds').textContent = '約 ' + fmt(pred.nextBuds);
    } else {
      $('pd-density').textContent = '…';
      $('pd-buds').textContent = '…';
    }
  }

  // ---------- 枝條資訊卡 ----------
  function primaryType(b) {
    for (var i = 0; i < PRIORITY.length; i++) if (b.flags.indexOf(PRIORITY[i]) >= 0) return PRIORITY[i];
    return null;
  }
  function bar(v, max, cls) {
    return h('span', { class: 'mbar ' + (cls || ''), role: 'img', 'aria-label': Math.round(v / max * 100) + '%' }, [h('i', { style: 'width:' + Math.round(clampN(v / max, 0, 1) * 100) + '%' })]);
  }
  function clampN(x, a, b) { return x < a ? a : (x > b ? b : x); }

  function renderCard(tree, sel, handlers, msg) {
    var card = $('branch-card');
    clear(card);
    var b = sel && tree.branches.get(sel.id);
    if (!b) {
      card.classList.remove('open'); card.setAttribute('hidden', '');
      $('empty-hint').removeAttribute('hidden');
      return;
    }
    card.removeAttribute('hidden'); card.classList.add('open');
    $('empty-hint').setAttribute('hidden', '');
    var pt = primaryType(b), thin = sel.t <= OC.P.cut.thinMaxT.value;
    var bt = pt ? R.branchTypes.filter(function (x) { return x.flag === pt; })[0] : null;
    var title = bt ? bt.name : KIND_NAME[b.kind];
    var age = Math.max(0, tree.year - b.bornYear);
    var head = h('div', { class: 'card-head' }, [
      h('div', {}, [h('div', { class: 'card-kind', text: KIND_NAME[b.kind] + ' · 第 ' + b.order + ' 階' }), h('h3', { text: title })]),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '取消選取', text: '×', onclick: handlers.cancel })
    ]);
    var meta = h('dl', { class: 'meta' }, [
      h('dt', { text: '枝齡' }), h('dd', { text: age + ' 年' }),
      h('dt', { text: '長度' }), h('dd', { text: fmt(b.length) + ' 公分' }),
      h('dt', { text: '高度' }), h('dd', { text: fmt(b.p1.z) + ' 公分' }),
      h('dt', { text: '受光' }), h('dd', {}, [bar(b.light, 1, 'light'), h('span', { class: 'num', text: ' ' + Math.round(b.light * 100) })]),
      h('dt', { text: '生長勢' }), h('dd', {}, [bar(b.vigor, 1.5, 'vigor'), h('span', { class: 'num', text: ' ' + b.vigor.toFixed(2) })])
    ]);
    var chips = h('div', { class: 'chips' }, b.flags.map(function (f) { return h('span', { class: 'chip f-' + f, text: FLAG_NAME[f] }); }));
    var cons = h('details', { class: 'consider', open: window.innerWidth >= 900 ? 'open' : false }, [h('summary', { class: 'goal-title', text: '判斷考量' })]);
    var shown = 0;
    PRIORITY.forEach(function (f) {
      if (b.flags.indexOf(f) < 0 || shown >= 3) return;
      var t = R.branchTypes.filter(function (x) { return x.flag === f; })[0];
      if (!t) return;
      shown++;
      cons.appendChild(h('p', {}, [h('b', { text: t.name + '：' }), t.consider, h('span', { class: 'rule-ref', text: ' ' + t.rule })]));
    });
    if (!shown) {
      cons.appendChild(h('p', { text: b.order === 0 ? '主幹是樹的骨幹，基部不能剪；在高處短截會一併移除其上所有枝條。' : '位置與受光正常。先看看周圍是否擁擠，再決定要不要動它。' }));
    }
    var slider = h('label', { class: 'slider' }, [
      h('span', { text: '剪點位置（從基部起）' }),
      h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(sel.t * 100)), 'aria-label': '剪點位置', oninput: function (e) { handlers.setT(+e.target.value / 100); } }),
      h('output', { id: 'cut-out', text: thin ? '基部（疏剪）' : Math.round(sel.t * 100) + '%（短截）' })
    ]);
    var actions = h('div', { class: 'card-actions' }, [
      h('button', { class: 'btn warn', type: 'button', text: '疏剪（從基部）', onclick: handlers.thin }),
      h('button', { class: 'btn warn', type: 'button', text: '短截（在標記處）', onclick: handlers.head }),
      h('button', { class: 'btn', type: 'button', text: '先保留', onclick: handlers.keep }),
      h('button', { class: 'btn ghost', type: 'button', text: '取消', onclick: handlers.cancel })
    ]);
    var exp = h('p', { class: 'tiny' }, [h('b', { text: '疏剪：' }), ruleText('R22'), h('br'), h('b', { text: '短截：' }), ruleText('R23')]);
    card.appendChild(head); card.appendChild(meta); card.appendChild(chips); card.appendChild(cons); card.appendChild(slider);
    if (msg) card.appendChild(h('p', { class: 'card-msg', role: 'status', text: msg }));
    card.appendChild(actions); card.appendChild(exp);
  }
  function ruleText(id) { var r = R.rules.filter(function (x) { return x.id === id; })[0]; return r ? r.response : ''; }
  function updateCutOut(t) {
    var o = $('cut-out'); if (!o) return;
    o.textContent = t <= OC.P.cut.thinMaxT.value ? '基部（疏剪）' : Math.round(t * 100) + '%（短截）';
  }

  // ---------- 彈窗 ----------
  function modal(contentNodes, label, onClose) {
    var root = $('modal-root'); clear(root);
    var box = h('div', { class: 'modal-box card', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' }, contentNodes);
    var back = h('div', { class: 'modal-back' }, [box]);
    root.appendChild(back); root.removeAttribute('hidden');
    document.body.classList.add('modal-open');
    box.focus();
    return box;
  }
  function closeModal() {
    var root = $('modal-root'); clear(root); root.setAttribute('hidden', '');
    document.body.classList.remove('modal-open');
  }

  function stat(label, value, sub) {
    return h('div', { class: 'stat' }, [h('div', { class: 'stat-v num', text: String(value) }), h('div', { class: 'stat-l', text: label }), sub ? h('div', { class: 'stat-s', text: sub }) : null]);
  }

  function metricRows(cur, prev) {
    var wrap = h('div', { class: 'metric-rows' });
    R.metrics.forEach(function (m) {
      var v = cur[m.key], d = prev ? v - prev[m.key] : null;
      var arrow = d == null ? '' : (Math.abs(d) < 1 ? '－' : (d > 0 ? '▲' + Math.round(d) : '▼' + Math.round(-d)));
      wrap.appendChild(h('div', { class: 'mrow' }, [
        h('span', { class: 'mname', text: m.name }),
        h('span', { class: 'mtrack', role: 'img', 'aria-label': m.name + ' ' + Math.round(v) }, [h('i', { style: 'width:' + Math.round(v) + '%' })]),
        h('span', { class: 'num mval', text: fmt(v) }),
        h('span', { class: 'num mdelta ' + (d == null || Math.abs(d) < 1 ? '' : (d > 0 ? 'up' : 'down')), text: arrow })
      ]));
    });
    return wrap;
  }

  function showYear(tree, rec, prevMetrics, handlers, thumb, isLast) {
    var texts = OC.metrics.yearTexts(rec, tree.scenarioId, 3);
    var nodes = [
      h('div', { class: 'modal-head' }, [h('div', { class: 'card-kind', text: '第 ' + rec.year + ' 年　年度結果' }), h('h2', { text: '這一年，樹這樣回應' })]),
      h('div', { class: 'stats' }, [
        stat('新梢', rec.newShoots), stat('徒長枝', rec.waterSprouts), stat('開花', rec.flowers), stat('結果', rec.set), stat('採收（相對）', rec.harvest)
      ]),
      h('div', { class: 'obs' }, texts.map(function (t) { return h('p', {}, [t.text, h('span', { class: 'rule-ref', text: ' ' + t.rule })]); })),
      h('div', { class: 'goal-title', text: '十項指標（相對指數，與去年比較）' }),
      metricRows(rec.metrics, prevMetrics),
      h('p', { class: 'ex-msg err', id: 'album-warn', role: 'alert', hidden: '', text: '瀏覽器空間不足，這張照片沒有保存' }),
      h('div', { class: 'modal-actions' }, [
        h('button', { class: 'btn', type: 'button', id: 'btn-album', text: '存進相簿', onclick: function () {
          var ok = handlers.album(thumb), btn = this;
          btn.disabled = true; btn.textContent = ok ? '已存進相簿' : '沒有保存';
          var m = $('album-warn'); if (m) { m.hidden = ok; }
        } }),
        h('button', { class: 'btn primary', type: 'button', text: isLast ? '看五年總評' : '下一個冬天', onclick: isLast ? handlers.final : handlers.next })
      ])
    ];
    if (!texts.length) nodes.splice(2, 1);
    modal(nodes, '年度結果');
  }

  // 「下載結果圖」按鈕：產生中停用，失敗時在 msgId 指定的位置說明
  function imageButton(fn, msgId) {
    var btn = h('button', { class: 'btn', type: 'button', text: '下載結果圖' });
    btn.addEventListener('click', function () {
      var msg = $(msgId);
      function say(t, err) { if (!msg) return; msg.hidden = !t; msg.textContent = t || ''; msg.className = 'ex-msg' + (err ? ' err' : ''); }
      btn.disabled = true; btn.textContent = '產生中…'; say('');
      var p; try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
      p.then(function () { say('已下載結果圖'); }, function () { say('這個瀏覽器沒辦法產生圖片，請換一個瀏覽器再試。', true); })
        .then(function () { btn.disabled = false; btn.textContent = '下載結果圖'; });
    });
    return btn;
  }

  function showFinal(tree, review, handlers) {
    var sc = OC.scenarios.find(tree.scenarioId);
    var nodes = [
      h('div', { class: 'modal-head' }, [h('div', { class: 'card-kind', text: sc.name + ' · 五年總評' }), h('h2', { text: review.label })]),
      h('div', { class: 'grade-row' }, [
        h('div', { class: 'grade', 'aria-label': '等第 ' + review.grade, text: review.grade }),
        h('div', {}, [h('div', { class: 'num big', text: review.score + ' 分' }), h('div', { class: 'muted', text: '五年平均 ' + review.avg + '、最後一年 ' + review.lastScore + '（相對指數）' })])
      ]),
      h('div', { class: 'two-col' }, [
        h('div', {}, [h('div', { class: 'goal-title', text: '做得好的地方' })].concat(review.strengths.length ? review.strengths.map(function (s) { return h('p', { class: 'good', text: s.text }); }) : [h('p', { class: 'muted', text: '這五年沒有特別突出的項目。' })])),
        h('div', {}, [h('div', { class: 'goal-title', text: '可以再改進' })].concat(review.improvements.length ? review.improvements.map(function (s) { return h('p', { class: 'improve', text: s.text }); }) : [h('p', { class: 'muted', text: '沒有明顯落後的項目。' })]))
      ]),
      h('div', { class: 'goal-title', text: '五年平均指標' }), metricRows(review.avgMetrics, null),
      h('p', { class: 'tiny' }, ['相關規則：' + review.ruleRefs.join('、')]),
      h('p', { class: 'disclaimer', text: R.meta.disclaimer }),
      h('p', { class: 'ex-msg', id: 'final-img-msg', role: 'status', hidden: '' }),
      h('div', { class: 'modal-actions' }, [
        imageButton(handlers.image, 'final-img-msg'),
        h('button', { class: 'btn', type: 'button', text: '看研究筆記', onclick: function () { closeModal(); location.hash = '#notes'; } }),
        h('button', { class: 'btn', type: 'button', text: '換一棵樹', onclick: handlers.other }),
        h('button', { class: 'btn primary', type: 'button', text: '同一棵樹重新來過', onclick: handlers.again })
      ])
    ];
    modal(nodes, '五年總評');
  }

  // ---------- 研究筆記 ----------
  var notesFlash = null; // 下一次重繪時顯示的訊息 {text, err}
  function flashNotes(text, err) { notesFlash = { text: text, err: !!err }; }

  function saveBlock(tree, hd) {
    var has = !!(tree && tree.history.length), done = !!(tree && tree.year > 5);
    var sec = h('section', { class: 'card ex-block', 'aria-labelledby': 'ex-title' });
    var msg = h('p', { class: 'ex-msg', id: 'ex-msg', role: 'status', hidden: '' });
    var confirmBox = h('div', { class: 'ex-confirm', id: 'ex-confirm', hidden: '' });
    function say(t, err) { msg.hidden = !t; msg.textContent = t || ''; msg.className = 'ex-msg' + (err ? ' err' : ''); msg.setAttribute('role', err ? 'alert' : 'status'); }
    function guard(fn, okText) {
      return function () {
        confirmBox.hidden = true;
        try { fn(); say(okText); } catch (e) { say('這個瀏覽器沒辦法產生下載檔。請換一個瀏覽器再試。', true); }
      };
    }
    var bCsv = h('button', { class: 'btn', type: 'button', text: '下載表格（CSV）', onclick: guard(hd.csv, '已下載表格') });
    var bJson = h('button', { class: 'btn', type: 'button', text: '下載備份（JSON）', onclick: guard(hd.json, '已下載備份') });
    var file = h('input', { type: 'file', accept: '.json,application/json', id: 'ex-file', hidden: '', 'aria-label': '選擇備份檔' });
    var bImp = h('button', { class: 'btn', type: 'button', text: '匯入備份', onclick: function () { file.value = ''; file.click(); } });
    if (!has) { bCsv.disabled = true; bJson.disabled = true; }

    function finishImport(save) {
      var r = hd.applyImport(save);
      if (!r.ok) { confirmBox.hidden = true; say(r.error, true); return; }
      flashNotes('已匯入');
      hd.rerender();
    }
    file.addEventListener('change', function () {
      var f = file.files && file.files[0]; confirmBox.hidden = true;
      if (!f) return;
      if (f.size > 20 * 1024 * 1024) { say('檔案太大（超過 20 MB），不像是備份檔。請選擇由本頁下載的 .json 檔。', true); return; }
      var rd = new FileReader();
      rd.onerror = function () { say('讀不到這個檔案。請重新選擇一次，或確認檔案沒有被移動。', true); };
      rd.onload = function () {
        var r = hd.parseImport(String(rd.result));
        if (!r.ok) { say(r.error, true); return; }
        say('');
        if (!hd.hasCurrent()) { finishImport(r.save); return; }
        clear(confirmBox);
        confirmBox.appendChild(h('p', { text: '匯入會取代目前這棵樹的紀錄。要繼續嗎？' }));
        confirmBox.appendChild(h('div', { class: 'row' }, [
          h('button', { class: 'btn warn', type: 'button', text: '取代', onclick: function () { finishImport(r.save); } }),
          h('button', { class: 'btn', type: 'button', text: '取消', onclick: function () { confirmBox.hidden = true; say('已取消匯入'); } })
        ]));
        confirmBox.hidden = false;
        var first = confirmBox.querySelector('button'); if (first) first.focus();
      };
      rd.readAsText(f);
      file.value = ''; // 之後可再選同一個檔
    });

    var btns = [bCsv, bJson, bImp];
    if (done) btns.push(imageButton(hd.image, 'ex-msg'));
    sec.appendChild(h('h3', { id: 'ex-title', text: '保存紀錄' }));
    sec.appendChild(h('p', { class: 'muted', text: '紀錄只存在這台裝置的這個瀏覽器。換裝置或清除瀏覽資料前，先下載備份。備份不含相簿圖片。' }));
    sec.appendChild(h('div', { class: 'row ex-btns' }, btns.concat([file])));
    if (!has) sec.appendChild(h('p', { class: 'tiny', text: '推進至少一年後就能下載。' }));
    sec.appendChild(confirmBox);
    sec.appendChild(msg);
    if (notesFlash) { say(notesFlash.text, notesFlash.err); notesFlash = null; }
    return sec;
  }

  function renderNotes(el, tree, album, handlers) {
    clear(el);
    handlers = handlers || {};
    el.appendChild(h('h2', { text: '研究筆記' }));
    if (handlers.csv) el.appendChild(saveBlock(tree, handlers));
    if (!tree || !tree.history.length) {
      el.appendChild(h('p', { class: 'muted', text: '還沒有紀錄。到園裡剪一個冬天、推進一年後，這裡會出現逐年表格與折線圖。' }));
    } else {
      var head = h('tr', {}, ['年', '修剪次數', '疏剪／短截', '活葉損失', '採收（相對）', '採光', '樹勢', '採收便利'].map(function (t) { return h('th', { scope: 'col', text: t }); }));
      var body = tree.history.map(function (r) {
        return h('tr', {}, [r.year, r.thinN + r.headN, r.thinN + '／' + r.headN, Math.round(r.cutRatio * 100) + '%', r.harvest, fmt(r.metrics.light), fmt(r.metrics.vigor), fmt(r.metrics.harvestEase)].map(function (v) { return h('td', { class: 'num', text: String(v) }); }));
      });
      el.appendChild(h('div', { class: 'table-wrap' }, [h('table', { class: 'tbl' }, [h('caption', { text: OC.scenarios.find(tree.scenarioId).name + '（各項為相對指數）' }), h('thead', {}, [head]), h('tbody', {}, body)])]));
      var cv = h('canvas', { id: 'chart', class: 'chart', role: 'img', 'aria-label': '採收、採光、樹勢的五年折線圖' });
      el.appendChild(h('h3', { text: '五年變化' })); el.appendChild(cv);
      setTimeout(function () { drawChart(cv, tree); }, 0);
    }
    el.appendChild(h('h3', { text: '相簿' }));
    if (handlers.albumFull && handlers.albumFull()) el.appendChild(h('p', { class: 'ex-msg err', role: 'alert', text: '瀏覽器空間不足，這張照片沒有保存' }));
    if (!album.length) el.appendChild(h('p', { class: 'muted', text: '在年度結果視窗按「存進相簿」，最多保留 10 張。' }));
    else el.appendChild(h('div', { class: 'album' }, album.map(function (a) {
      return h('figure', {}, [h('img', { src: a.img, alt: a.label, width: '240', height: '300' }), h('figcaption', { text: a.label })]);
    })));
  }

  function drawChart(cv, tree) {
    var ctx = cv.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2), r = cv.getBoundingClientRect();
    var W = Math.round(r.width), H = Math.round(r.height);
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs = getComputedStyle(document.documentElement), v = function (k) { return cs.getPropertyValue('--' + k).trim(); };
    var L = 38, Rr = 70, T = 14, B = 28, pw = W - L - Rr, ph = H - T - B;
    var hs = tree.history, maxH = Math.max.apply(null, hs.map(function (x) { return x.harvest; }).concat([1]));
    var series = [
      { name: '採收', c: v('oil'), dash: [], vals: hs.map(function (x) { return x.harvest / maxH * 100; }) },
      { name: '採光', c: v('leaf-2'), dash: [6, 4], vals: hs.map(function (x) { return x.metrics.light; }) },
      { name: '樹勢', c: v('ink'), dash: [2, 4], vals: hs.map(function (x) { return x.metrics.vigor; }) }
    ];
    ctx.font = '11px ' + v('font-data'); ctx.textBaseline = 'middle';
    for (var g = 0; g <= 100; g += 25) {
      var y = T + ph * (1 - g / 100);
      ctx.strokeStyle = v('line'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, y + 0.5); ctx.lineTo(L + pw, y + 0.5); ctx.stroke();
      ctx.fillStyle = v('muted'); ctx.textAlign = 'right'; ctx.fillText(String(g), L - 6, y);
    }
    ctx.textAlign = 'center';
    for (var i = 0; i < 5; i++) { var x = L + pw * (i / 4); ctx.fillStyle = v('muted'); ctx.fillText('第 ' + (i + 1) + ' 年', x, T + ph + 14); }
    series.forEach(function (s) {
      ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = 2.2; ctx.setLineDash(s.dash); ctx.beginPath();
      s.vals.forEach(function (val, i2) { var x2 = L + pw * (i2 / 4), y2 = T + ph * (1 - val / 100); if (i2) ctx.lineTo(x2, y2); else ctx.moveTo(x2, y2); });
      ctx.stroke(); ctx.setLineDash([]);
      s.vals.forEach(function (val, i2) { ctx.beginPath(); ctx.arc(L + pw * (i2 / 4), T + ph * (1 - val / 100), 3.2, 0, Math.PI * 2); ctx.fill(); });
      var lv = s.vals[s.vals.length - 1];
      ctx.textAlign = 'left'; ctx.font = '12px ' + v('font-body');
      ctx.fillText(s.name, L + pw * ((s.vals.length - 1) / 4) + 9, T + ph * (1 - lv / 100));
      ctx.font = '11px ' + v('font-data');
    });
    ctx.fillStyle = v('muted'); ctx.textAlign = 'left'; ctx.fillText('採收以最高年為 100', L, 6);
  }

  // ---------- 手冊 ----------
  function renderGuide(el) {
    clear(el);
    el.appendChild(h('h2', { text: '修剪手冊' }));
    el.appendChild(h('p', { class: 'muted', text: '以下是教學用的整理，不是唯一正確答案。實際管理仍須考量地形、樹勢、品系與經營目的。' }));
    // 生育曆
    el.appendChild(h('h3', { text: '年度生育曆' }));
    var cal = h('div', { class: 'cal', role: 'table', 'aria-label': '年度生育曆' });
    var hd = h('div', { class: 'cal-row cal-head', role: 'row' }, [h('span', { class: 'cal-label', role: 'columnheader', text: '月份' })]);
    for (var m = 1; m <= 12; m++) hd.appendChild(h('span', { class: 'cal-m', role: 'columnheader', text: String(m) }));
    cal.appendChild(hd);
    R.calendar.rows.forEach(function (row) {
      var r = h('div', { class: 'cal-row', role: 'row' }, [h('span', { class: 'cal-label', role: 'rowheader', text: row.label })]);
      for (var mm = 1; mm <= 12; mm++) r.appendChild(h('span', { class: 'cal-c' + (row.months.indexOf(mm) >= 0 ? ' on k-' + row.key : ''), role: 'cell', 'aria-label': row.months.indexOf(mm) >= 0 ? row.label + ' ' + mm + ' 月' : null }));
      cal.appendChild(r);
    });
    el.appendChild(cal);
    el.appendChild(h('p', { class: 'tiny', text: R.calendar.note + '（' + R.calendar.source.join('、') + '）' }));
    // 樹形
    el.appendChild(h('h3', { text: '樹形' }));
    var forms = h('div', { class: 'forms' });
    [['open', '三主枝開心形', 'R04'], ['round', '自然圓頭形', 'R03']].forEach(function (f) {
      var c1 = h('canvas', { class: 'form-cv', 'data-type': f[0], 'data-view': 'side', role: 'img', 'aria-label': f[1] + '側視示意' });
      var c2 = h('canvas', { class: 'form-cv small', 'data-type': f[0], 'data-view': 'top', role: 'img', 'aria-label': f[1] + '俯視示意' });
      forms.appendChild(h('div', { class: 'card form' }, [h('h4', { text: f[1] }), h('div', { class: 'form-pair' }, [c1, c2]), h('p', { class: 'muted', text: ruleText(f[2]) })]));
    });
    el.appendChild(forms);
    var rows = R.techRefs.map(function (t) { return h('tr', {}, [h('th', { scope: 'row', text: t.item }), h('td', { text: t.value }), h('td', { class: 'num', text: t.source })]); });
    el.appendChild(h('div', { class: 'table-wrap' }, [h('table', { class: 'tbl' }, [h('caption', { text: '技術參考值' }), h('tbody', {}, rows)])]));
    el.appendChild(h('p', { class: 'tiny', text: R.techRefsNote }));
    // 枝條辨識
    el.appendChild(h('h3', { text: '枝條辨識' }));
    var bt = h('div', { class: 'type-grid' });
    R.branchTypes.forEach(function (t) {
      bt.appendChild(h('article', { class: 'card type' }, [
        h('div', { class: 'chip f-' + t.flag, text: t.name }),
        h('p', { text: t.desc }), h('p', { class: 'muted', text: t.consider }), h('span', { class: 'rule-ref', text: t.rule })
      ]));
    });
    el.appendChild(bt);
    // 強度與高度
    el.appendChild(h('h3', { text: '活葉面積損失的分級' }));
    el.appendChild(h('div', { class: 'tier-list' }, R.leafLossTiers.tiers.map(function (t) {
      return h('div', { class: 'tier', 'data-tier': t.key }, [h('b', { text: t.label }), h('span', { class: 'num', text: Math.round(t.min * 1000) / 10 + '%' + (t.max > 1 ? ' 以上' : ' – ' + Math.round(t.max * 1000) / 10 + '%') }), h('span', { class: 'muted', text: t.message.replace('{pct}', 'N') })]);
    })));
    el.appendChild(h('p', { class: 'tiny', text: R.leafLossTiers.note }));
    el.appendChild(h('h3', { text: '樹高與採收' }));
    el.appendChild(h('div', { class: 'tier-list' }, R.heightTiers.tiers.map(function (t, i) {
      var from = i ? R.heightTiers.tiers[i - 1].max : 0;
      return h('div', { class: 'tier' }, [h('b', { text: t.label }), h('span', { class: 'num', text: t.max > 9000 ? from + ' 公分以上' : (from ? from + '–' + t.max : '0–' + t.max) + ' 公分' })]);
    })));
    el.appendChild(h('p', { class: 'tiny', text: R.heightTiers.note }));
    // 老樹改造順序
    el.appendChild(h('h3', { text: '老樹改造順序' }));
    var steps = ['先內再外', '先下再上', '先大枝再中小枝'];
    el.appendChild(h('ol', { class: 'steps' }, steps.map(function (s) { return h('li', { text: s }); })));
    el.appendChild(h('p', { class: 'muted', text: ruleText('R14') + ' ' + ruleText('R13') }));
    setTimeout(function () {
      Array.prototype.forEach.call(el.querySelectorAll('canvas.form-cv'), function (c) { OC.render.drawForm(c, c.getAttribute('data-type'), c.getAttribute('data-view')); });
    }, 0);
  }

  OC.ui = {
    init: init, h: h, $: $, renderHome: renderHome, updateHead: updateHead, updatePredict: updatePredict, renderCard: renderCard,
    updateCutOut: updateCutOut, showYear: showYear, showFinal: showFinal, closeModal: closeModal, renderNotes: renderNotes,
    renderGuide: renderGuide, isCandidate: isCandidate, hintCandidates: hintCandidates, drawChart: drawChart
  };
})();

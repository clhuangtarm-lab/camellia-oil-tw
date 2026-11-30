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

  function ruleText(id) { var r = R.rules.filter(function (x) { return x.id === id; })[0]; return r ? r.response : ''; }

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
    el.appendChild(h('p', { class: 'tiny', text: R.calendar.note }));
    // 樹形
    el.appendChild(h('h3', { text: '樹形' }));
    var forms = h('div', { class: 'forms' });
    [['open', '三主枝開心形', 'R04'], ['round', '自然圓頭形', 'R03']].forEach(function (f) {
      var c1 = h('canvas', { class: 'form-cv', 'data-type': f[0], 'data-view': 'side', role: 'img', 'aria-label': f[1] + '側視示意' });
      var c2 = h('canvas', { class: 'form-cv small', 'data-type': f[0], 'data-view': 'top', role: 'img', 'aria-label': f[1] + '俯視示意' });
      forms.appendChild(h('div', { class: 'card form' }, [h('h4', { text: f[1] }), h('div', { class: 'form-pair' }, [c1, c2]), h('p', { class: 'muted', text: ruleText(f[2]) })]));
    });
    el.appendChild(forms);
    var rows = R.techRefs.map(function (t) { return h('tr', {}, [h('th', { scope: 'row', text: t.item }), h('td', { text: t.value })]); });
    el.appendChild(h('div', { class: 'table-wrap' }, [h('table', { class: 'tbl' }, [h('caption', { text: '技術參考值' }), h('tbody', {}, rows)])]));
    el.appendChild(h('p', { class: 'tiny', text: R.techRefsNote }));
    // 枝條辨識
    el.appendChild(h('h3', { text: '枝條辨識' }));
    var bt = h('div', { class: 'type-grid' });
    R.branchTypes.forEach(function (t) {
      bt.appendChild(h('article', { class: 'card type' }, [
        h('div', { class: 'chip f-' + t.flag, text: t.name }),
        h('p', { text: t.desc }), h('p', { class: 'muted', text: t.consider })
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


  // ================= 遊戲介面（v0.4） =================
  var SCN_LABEL = { young: '幼樹', early: '初結果', mature: '成年樹', old: '老樹' };
  var DIFF = [{ id: 'easy', label: '輕鬆', mult: 0.8 }, { id: 'normal', label: '一般', mult: 1.0 }, { id: 'hard', label: '挑戰', mult: 1.2 }];
  var NS = 'http://www.w3.org/2000/svg';
  function svg(vb, inner, cls, size) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls); if (size) { s.setAttribute('width', size); s.setAttribute('height', size); }
    s.innerHTML = inner; return s;
  }
  function treeIcon(id) {
    var o = {
      young: '<path d="M32 58V38" stroke="#7A5638" stroke-width="3" stroke-linecap="round"/><ellipse cx="25" cy="36" rx="8" ry="4.5" fill="#8FB069" transform="rotate(-25 25 36)"/><ellipse cx="39" cy="31" rx="8" ry="4.5" fill="#6C9A47" transform="rotate(25 39 31)"/><ellipse cx="32" cy="25" rx="5" ry="7" fill="#8FB069"/>',
      early: '<path d="M32 58V34" stroke="#7A5638" stroke-width="4" stroke-linecap="round"/><path d="M32 42l-9-8M32 38l9-10" stroke="#7A5638" stroke-width="2.4" stroke-linecap="round"/><circle cx="32" cy="26" r="15" fill="#4F6B3A"/><circle cx="24" cy="31" r="9" fill="#5E7F43"/><circle cx="41" cy="30" r="9" fill="#5E7F43"/><circle cx="29" cy="23" r="3" fill="#fff"/>',
      mature: '<path d="M32 59V32" stroke="#7A5638" stroke-width="5" stroke-linecap="round"/><path d="M32 44l-11-9M32 40l12-11" stroke="#7A5638" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="24" rx="23" ry="17" fill="#3A5128"/><ellipse cx="21" cy="30" rx="12" ry="9" fill="#4F6B3A"/><ellipse cx="43" cy="29" rx="12" ry="9" fill="#4F6B3A"/><circle cx="24" cy="21" r="3" fill="#fff"/><circle cx="38" cy="18" r="3" fill="#fff"/><circle cx="31" cy="28" r="2.6" fill="#E9B83A"/>',
      old: '<path d="M30 60c1-10 0-20-2-30M34 60c-1-10 1-20 3-30" stroke="#6B4A33" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M29 36l-12-12M36 34l13-14M32 30l-1-14" stroke="#6B4A33" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="16" rx="26" ry="12" fill="#2F4A24"/><ellipse cx="16" cy="26" rx="10" ry="7" fill="#3A5128"/><ellipse cx="49" cy="24" rx="10" ry="7" fill="#3A5128"/><circle cx="26" cy="12" r="2.6" fill="#fff"/><circle cx="42" cy="14" r="2.6" fill="#fff"/>'
    }[id];
    return svg('0 0 64 64', '<ellipse cx="32" cy="60" rx="22" ry="3" fill="rgba(60,70,40,.18)"/>' + o, 'tree-ico', 56);
  }
  var HAND = '<path d="M20 6c-2 0-3.5 1.4-3.5 3.2V22l-3-3c-1.3-1.2-3.3-1.1-4.4.3-1 1.2-.9 3 .3 4.1l8 8.1c1.9 1.9 4.4 3 7.1 3h5.8c4.1 0 7.4-3.3 7.4-7.4V20c0-1.7-1.300-3-3-3-.8 0-1.500.3-2 .8 0-1.700-1.400-3-3-3-.9 0-1.700.4-2.200 1-.5-1.200-1.700-2-3-2-.4 0-.8.1-1.200.2V9.200C23.500 7.400 22 6 20 6z" fill="#fff" stroke="#3A5128" stroke-width="2" stroke-linejoin="round"/>';
  function handSVG() { return svg('0 0 44 44', HAND, 'hand-ico', 44); }
  var SPK = '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>';
  function soundIcon(mode) {
    var inner = SPK;
    if (mode === 'all') inner += '<path d="M16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12" stroke="currentColor" stroke-width="1.800" fill="none" stroke-linecap="round"/><circle cx="21" cy="19.500" r="1.800" fill="currentColor"/>';
    else if (mode === 'ambient') inner += '<path d="M16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12" stroke="currentColor" stroke-width="1.800" fill="none" stroke-linecap="round"/>';
    else inner += '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    return svg('0 0 24 24', inner, 'snd-ico', 24);
  }
  var BADGE_ICO = {
    light: '<circle cx="12" cy="12" r="4.500" fill="#E9B83A"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="#E9B83A" stroke-width="2" stroke-linecap="round"/>',
    vigor: '<path d="M12 21V11" stroke="#4F6B3A" stroke-width="2.200" stroke-linecap="round"/><path d="M12 13C6 13 4 9 4 5c5 0 8 2 8 8zM12 11c0-5 3-7 8-7 0 4-2 7-8 7z" fill="#8FB069"/>',
    bud: '<ellipse cx="12" cy="11" rx="5" ry="7" fill="#F4F1DC" stroke="#7C9C58" stroke-width="1.600"/><path d="M12 18v4" stroke="#7C9C58" stroke-width="2" stroke-linecap="round"/>',
    sprout: '<path d="M12 22V8" stroke="#7A5638" stroke-width="2.500" stroke-linecap="round"/><path d="M12 9l-5-5M12 6l5-4" stroke="#7A5638" stroke-width="2" stroke-linecap="round"/>',
    height: '<path d="M7 3v18M7 5h6M7 9h4M7 13h6M7 17h4" stroke="#7A5638" stroke-width="2" stroke-linecap="round"/><path d="M18 8l-2.500 3h5zM18 16l-2.500-3h5z" fill="#4F6B3A"/>'
  };

  function renderHome(el, o) {
    clear(el);
    var pick = o.pick;
    var brand = h('div', { class: 'brand' }, [
      h('div', { class: 'brand-row' }, [flowerSVG(40), h('h1', { text: '油茶五年計畫' })]),
      h('p', { class: 'tagline', text: '冬天剪一刀，一年後見分曉。' })
    ]);
    var cards = h('div', { class: 'tree-cards', role: 'radiogroup', 'aria-label': '選一棵樹' });
    R.scenarios.forEach(function (sc) {
      var b = h('button', { type: 'button', class: 'tree-card', role: 'radio', 'data-scn': sc.id, 'aria-checked': String(pick.scn === sc.id), 'aria-label': (SCN_LABEL[sc.id] || sc.short) + '，' + sc.age + ' 年生' }, [
        treeIcon(sc.id), h('span', { class: 'tc-text' }, [h('span', { class: 'tc-name', text: SCN_LABEL[sc.id] || sc.short }), h('span', { class: 'tc-age num', text: sc.age + ' 年生' })])
      ]);
      b.addEventListener('click', function () {
        pick.scn = sc.id; o.onPick(pick);
        Array.prototype.forEach.call(cards.children, function (c) { c.setAttribute('aria-checked', String(c === b)); });
      });
      cards.appendChild(b);
    });
    var diff = h('div', { class: 'seg diff', role: 'radiogroup', 'aria-label': '難度' });
    DIFF.forEach(function (d) {
      var b = h('button', { type: 'button', role: 'radio', 'data-diff': d.id, 'aria-checked': String(pick.diff === d.id), text: d.label });
      b.addEventListener('click', function () {
        pick.diff = d.id; o.onPick(pick);
        Array.prototype.forEach.call(diff.children, function (c) { c.setAttribute('aria-checked', String(c === b)); });
      });
      diff.appendChild(b);
    });
    var panel = h('div', { class: 'panel' }, [
      h('button', { type: 'button', id: 'btn-tutorial', class: 'tut-btn', onclick: o.tutorial }, [handSVG(), h('span', { text: o.tutorialDone ? '再跟著剪一個冬天' : '第一次玩？跟著剪一個冬天' })]),
      h('div', { class: 'panel-label', text: '選一棵樹' }), cards,
      h('div', { class: 'panel-label', text: '難度' }), diff,
      h('button', { type: 'button', id: 'btn-go', class: 'go', text: '下田', onclick: o.start }),
      o.hasSave ? h('button', { type: 'button', id: 'btn-resume', class: 'linkish', text: '繼續上次的樹', onclick: o.resume }) : null
    ]);
    el.appendChild(brand); el.appendChild(panel);
    el.appendChild(h('p', { class: 'foot-line', text: '教育用相對指數，不代表實際產量與收益。' }));
  }

  // ---------- 修剪量環 ----------
  var RING_C = 2 * Math.PI * 22;
  function ringTierColor(key) { return { low: '#5E8A3A', caution: '#E9B83A', high: '#D9822B', severe: '#B5532F' }[key] || '#5E8A3A'; }
  function updateRing(loss, preview, hard) {
    var tier = OC.metrics.leafLossTier(loss + preview), pct = Math.round(loss * 100), pp = Math.round((loss + preview) * 100);
    var ring = $('ring');
    var fill = $('ring-fill'), pv = $('ring-prev');
    fill.setAttribute('stroke-dasharray', (Math.min(1, loss) * RING_C).toFixed(1) + ' ' + RING_C.toFixed(1));
    fill.setAttribute('stroke', ringTierColor(OC.metrics.leafLossTier(loss).key));
    pv.setAttribute('stroke-dasharray', (Math.min(1, preview + loss) * RING_C).toFixed(1) + ' ' + RING_C.toFixed(1));
    pv.setAttribute('stroke', ringTierColor(tier.key));
    pv.style.opacity = preview > 0.001 ? '0.45' : '0';
    $('ring-pct').textContent = hard ? '' : (preview > 0.001 ? pp : pct) + '%';
    ring.setAttribute('data-tier', tier.key);
    ring.classList.toggle('pulse', loss + preview > 0.25);
    ring.setAttribute('aria-label', '修剪量 ' + (preview > 0.001 ? pp : pct) + '%，' + tier.label);
    $('ring-note').textContent = tier.message.replace('{pct}', preview > 0.001 ? pp : pct);
  }

  // ---------- 資訊泡泡 ----------
  var TYPE_HINT = {
    waterSprout: '直立快長，容易遮光', crossing: '兩枝相碰，留一枝就好', inward: '往內長，讓內膛變悶', overlap: '和鄰枝搶同一塊空間',
    dead: '已經沒有活葉', weak: '葉少又遮蔭，長不好', fruiting: '結果的主力，先留著', tooHigh: '太高，採收要爬梯'
  };
  function branchInfo(tree, b) {
    var pt = null, i;
    for (i = 0; i < PRIORITY.length; i++) if (b.flags.indexOf(PRIORITY[i]) >= 0) { pt = PRIORITY[i]; break; }
    var bt = pt ? R.branchTypes.filter(function (x) { return x.flag === pt; })[0] : null;
    var name = bt ? bt.name : KIND_NAME[b.kind];
    var hint = pt ? TYPE_HINT[pt] : (b.order === 0 ? '樹的骨幹，基部不能剪' : (b.order === 1 ? '撐起樹冠的骨幹' : '位置正常，看周圍擠不擠'));
    return { name: name, hint: hint, type: pt || 'normal' };
  }
  function fillBubble(el, info) {
    clear(el);
    el.setAttribute('data-type', info.type);
    el.appendChild(svg('0 0 24 24', '<path d="M12 21V11" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><path d="M12 13C6 13 4 9 4 5c5 0 8 2 8 8zM12 11c0-5 3-7 8-7 0 4-2 7-8 7z" fill="currentColor"/>', 'bb-ico', 22));
    el.appendChild(h('div', {}, [h('b', { text: info.name }), h('span', { text: info.hint })]));
  }

  // ---------- 年度小卡 ----------
  function firstSentence(t, max) {
    var i = t.indexOf('。'), s = i >= 0 ? t.slice(0, i + 1) : t;
    if (s.length > max) { var j = s.lastIndexOf('，', max - 1); s = j > 4 ? s.slice(0, j) + '。' : s.slice(0, max - 1) + '…'; }
    return s;
  }
  function buildBadges(tree, rec, prevRec, base) {
    var pm = prevRec ? prevRec.metrics : tree.startMetrics, c = [];
    function add(key, label, delta, norm, goodUp) { if (!isFinite(delta) || Math.abs(norm) < 0.04) return; c.push({ key: key, label: label, dir: delta > 0 ? 'up' : 'down', good: goodUp === null ? null : (delta > 0) === goodUp, mag: Math.abs(norm) }); }
    add('light', '採光', rec.light - rec.lightPrev, (rec.light - rec.lightPrev) / 15, true);
    if (pm) add('vigor', '樹勢', rec.metrics.vigor - pm.vigor, (rec.metrics.vigor - pm.vigor) / 15, true);
    var pb = prevRec ? prevRec.newBuds : base.buds;
    add('bud', '花芽', rec.newBuds - pb, (rec.newBuds - pb) / Math.max(20, pb), true);
    if (rec.waterSprouts > 0) add('sprout', '徒長枝', rec.waterSprouts, rec.waterSprouts / 3, false);
    var ph = prevRec ? prevRec.height : base.height;
    add('height', '樹高', rec.height - ph, (rec.height - ph) / 40, null);
    c.sort(function (a, b) { return b.mag - a.mag; });
    return c.slice(0, 3);
  }
  function yearCard(root, d, hd) {
    clear(root);
    var big = h('span', { class: 'yc-num num', text: '0' });
    var badges = h('div', { class: 'yc-badges' }, d.badges.map(function (b) {
      return h('div', { class: 'badge' + (b.good === true ? ' good' : (b.good === false ? ' bad' : '')) }, [svg('0 0 24 24', BADGE_ICO[b.key], 'bd-ico', 22), h('span', { text: b.label }), h('b', { text: b.dir === 'up' ? '▲' : '▼' })]);
    }));
    var detail = h('div', { class: 'yc-detail', id: 'yc-detail', hidden: '' }, [metricRows(d.metrics, d.prevMetrics)]);
    var acts = [h('button', { type: 'button', class: 'btn primary big-btn', id: 'yc-next', text: d.nextLabel, onclick: hd.next })];
    if (!d.tutorial) {
      acts.push(h('button', { type: 'button', class: 'btn', id: 'yc-detail-btn', text: '看細節', onclick: function () { var x = $('yc-detail'); x.hidden = !x.hidden; this.textContent = x.hidden ? '看細節' : '收起'; } }));
    }
    var card = h('div', { class: 'ycard', role: 'dialog', 'aria-label': '年度小卡' }, [
      h('div', { class: 'yc-kicker', text: '第 ' + d.year + ' 年' }),
      h('div', { class: 'yc-line' }, [h('span', { text: '今年收成' }), big, h('span', { text: '顆茶果' })]),
      badges,
      d.note ? h('p', { class: 'yc-note', text: d.note }) : null,
      detail,
      h('div', { class: 'yc-actions' }, acts),
      d.tutorial ? null : h('button', { type: 'button', class: 'linkish', id: 'yc-retry', text: '重剪這個冬天', onclick: hd.retry })
    ]);
    root.appendChild(h('div', { class: 'card-back' }, [card]));
    root.hidden = false;
    var t0 = performance.now(), N = d.harvest, red = false;
    try { red = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
    if (red || N <= 0) big.textContent = String(N);
    else (function tick(now) { var p = Math.min(1, (now - t0) / 900); big.textContent = String(Math.round(N * (1 - Math.pow(1 - p, 3)))); if (p < 1 && big.isConnected) requestAnimationFrame(tick); })(t0);
    var nb = $('yc-next'); if (nb) nb.focus();
  }
  function closeCard(root) { clear(root); root.hidden = true; }

  // ---------- 五年結算 ----------
  function starSVG(on) { return svg('0 0 24 24', '<path d="M12 2.500l2.900 6 6.500.9-4.700 4.600 1.100 6.500L12 17.400 6.200 20.500l1.100-6.500L2.600 9.400 9.100 8.500z" fill="' + (on ? '#E9B83A' : 'none') + '" stroke="' + (on ? '#B8871A' : '#B9AF8E') + '" stroke-width="1.600" stroke-linejoin="round"/>', 'star' + (on ? ' on' : ''), 44); }
  function finalCard(root, d, hd) {
    clear(root);
    var stars = h('div', { class: 'fc-stars', role: 'img', 'aria-label': d.stars + ' 顆星' }, [1, 2, 3].map(function (i) { return starSVG(i <= d.stars); }));
    var mx = Math.max.apply(null, d.harvests.concat([1]));
    var bars = h('div', { class: 'fc-bars', role: 'img', 'aria-label': '五年收成' }, d.harvests.map(function (v, i) {
      return h('div', { class: 'fc-bar' }, [h('i', { style: 'height:' + Math.max(8, Math.round(v / mx * 100)) + '%' }), h('span', { class: 'num', text: String(Math.round(v)) })]);
    }));
    var msg = h('p', { class: 'ex-msg', id: 'final-img-msg', role: 'status', hidden: '' });
    var card = h('div', { class: 'fcard', role: 'dialog', 'aria-label': '五年結算' }, [
      h('div', { class: 'yc-kicker', text: d.scn + ' · ' + d.diff }),
      stars,
      h('div', { class: 'fc-score num', id: 'fc-score', text: String(d.score) }),
      h('div', { class: 'fc-title', id: 'fc-title', text: d.title }),
      d.isNew ? h('div', { class: 'fc-new', text: '新紀錄' }) : (d.best != null ? h('div', { class: 'fc-best num', text: '最佳 ' + d.best }) : null),
      bars,
      msg,
      h('div', { class: 'fc-actions' }, [
        h('button', { type: 'button', class: 'btn primary big-btn', id: 'fc-why', text: '為什麼會這樣？', onclick: hd.why }),
        imageButton(hd.image, 'final-img-msg'),
        h('button', { type: 'button', class: 'btn', id: 'fc-again', text: '同一棵樹再挑戰', onclick: hd.again }),
        h('button', { type: 'button', class: 'btn', id: 'fc-other', text: '換一棵樹', onclick: hd.other })
      ]),
      h('p', { class: 'tiny', text: '教育用相對指數，不代表實際產量與收益。' })
    ]);
    root.appendChild(h('div', { class: 'card-back' }, [card]));
    root.hidden = false;
    var w = $('fc-why'); if (w) w.focus();
  }

  // ---------- 五年回顧 ----------
  function ruleById(id) { return R.rules.filter(function (x) { return x.id === id; })[0] || null; }
  function reviewData(tree, review) {
    var years = tree.history.map(function (rec) {
      var texts = OC.metrics.yearTexts(rec, tree.scenarioId, 2);
      var did = (rec.thinN + rec.headN) ? ('疏剪 ' + rec.thinN + ' 刀、短截 ' + rec.headN + ' 刀，剪掉活葉面積 ' + Math.round(rec.cutRatio * 100) + '%。') : '這個冬天沒有修剪。';
      var rule = null;
      for (var i = 0; i < texts.length && !rule; i++) rule = ruleById(texts[i].rule);
      if (!rule) rule = ruleById(rec.headN > rec.thinN ? 'R23' : 'R22');
      return { year: rec.year, harvest: rec.harvest, did: did, resp: texts.map(function (t) { return t.text; }), learn: rule ? { title: rule.topic, text: rule.response } : null };
    });
    var next = review.improvements.slice(0, 2).map(function (x) { return x.text; });
    if (!next.length) next = ['這次沒有明顯落後的項目。換一棵樹，或調高難度再試一次。'];
    return { years: years, next: next };
  }
  function renderReview(el, d, hd) {
    clear(el);
    var detail = h('div', { class: 'rv-detail', id: 'rv-detail', 'aria-live': 'polite' });
    var cells = h('div', { class: 'rv-cells', role: 'tablist', 'aria-label': '五年時間軸' });
    function show(i) {
      Array.prototype.forEach.call(cells.children, function (c, k) { c.setAttribute('aria-selected', String(k === i)); });
      clear(detail);
      if (i >= d.years.length) {
        detail.appendChild(h('h3', { text: '下次可以試試' }));
        d.next.forEach(function (t) { detail.appendChild(h('p', { class: 'rv-p', text: t })); });
        return;
      }
      var y = d.years[i];
      detail.appendChild(h('h3', { text: '第 ' + y.year + ' 年冬，你做了什麼' }));
      detail.appendChild(h('p', { class: 'rv-p', text: y.did }));
      detail.appendChild(h('h3', { text: '隔年樹怎麼回應' }));
      (y.resp.length ? y.resp : ['樹照著自己的節奏長。']).forEach(function (t) { detail.appendChild(h('p', { class: 'rv-p', text: t })); });
      if (y.learn) detail.appendChild(h('div', { class: 'rv-learn' }, [h('div', { class: 'rv-learn-k', text: '學到的事 · ' + y.learn.title }), h('p', { text: y.learn.text })]));
    }
    d.years.forEach(function (y, i) {
      var th = d.thumbs[y.year] ? h('img', { src: d.thumbs[y.year], alt: '第 ' + y.year + ' 年的樹', width: '96', height: '120' }) : h('div', { class: 'rv-ph' }, [flowerSVG(36)]);
      var b = h('button', { type: 'button', class: 'rv-cell', role: 'tab', 'data-year': y.year, 'aria-selected': 'false' }, [th, h('span', { class: 'rv-y', text: '第 ' + y.year + ' 年' }), h('span', { class: 'rv-h num', text: y.harvest + ' 顆' })]);
      b.addEventListener('click', function () { show(i); });
      cells.appendChild(b);
    });
    var nb = h('button', { type: 'button', class: 'rv-cell rv-next', role: 'tab', 'data-year': 'next', 'aria-selected': 'false' }, [h('div', { class: 'rv-ph' }, [svg('0 0 24 24', '<path d="M12 3l2.200 5.500L20 9l-4.300 3.800L17 19l-5-3-5 3 1.300-6.200L4 9l5.800-.5z" fill="#E9B83A"/>', '', 34)]), h('span', { class: 'rv-y', text: '下次' })]);
    nb.addEventListener('click', function () { show(d.years.length); });
    cells.appendChild(nb);
    var head = h('div', { class: 'rv-head' }, [h('h2', { text: '五年回顧' }), h('p', { class: 'muted', text: d.scn })]);
    var acts = h('div', { class: 'rv-actions' }, [
      h('button', { type: 'button', class: 'btn', id: 'rv-back', text: '回到結算', onclick: hd.back }),
      h('button', { type: 'button', class: 'btn primary', id: 'rv-again', text: '同一棵樹再挑戰', onclick: hd.again }),
      h('button', { type: 'button', class: 'btn', id: 'rv-other', text: '換一棵樹', onclick: hd.other })
    ]);
    el.appendChild(h('div', { class: 'rv-wrap' }, [head, cells, detail, acts]));
    show(0);
  }

  // ---------- 選單 ----------
  function renderMenu(el, hd) {
    clear(el);
    var f = OC.audio.flags;
    function sw(label, key) {
      var b = h('button', { type: 'button', class: 'menu-row sw', role: 'switch', 'data-k': key, 'aria-checked': String(!!f[key]) }, [h('span', { text: label }), h('i', { class: 'sw-knob' })]);
      b.addEventListener('click', function () { OC.audio.setFlag(key, !f[key]); b.setAttribute('aria-checked', String(!!f[key])); hd.soundChanged(); });
      return b;
    }
    el.appendChild(h('div', { class: 'menu-box', role: 'dialog', 'aria-label': '選單' }, [
      h('div', { class: 'menu-head' }, [h('b', { text: '選單' }), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '關閉選單', text: '×', onclick: hd.close })]),
      h('a', { class: 'menu-row', href: '#guide', id: 'mn-guide', text: '修剪手冊' }),
      h('a', { class: 'menu-row', href: '#notes', id: 'mn-notes', text: '研究筆記' }),
      h('div', { class: 'menu-sec', text: '聲音' }),
      sw('背景音樂', 'music'), sw('環境音', 'ambient'), sw('音效', 'sfx'),
      h('div', { class: 'menu-sec', text: '其他' }),
      h('button', { type: 'button', class: 'menu-row', id: 'mn-top', text: '俯視看樹形', onclick: hd.top }),
      h('button', { type: 'button', class: 'menu-row', id: 'mn-restart', text: '重新開始', onclick: hd.restart }),
      h('a', { class: 'menu-row', href: '../index.html', id: 'mn-site', text: '回到好油品味' })
    ]));
  }

  OC.ui = {
    init: init, h: h, $: $, clear: clear, svg: svg, flowerSVG: flowerSVG, soundIcon: soundIcon, handSVG: handSVG, DIFF: DIFF, SCN_LABEL: SCN_LABEL,
    renderHome: renderHome, updateRing: updateRing, branchInfo: branchInfo, fillBubble: fillBubble, buildBadges: buildBadges, firstSentence: firstSentence,
    yearCard: yearCard, closeCard: closeCard, finalCard: finalCard, reviewData: reviewData, renderReview: renderReview, renderMenu: renderMenu,
    renderNotes: renderNotes, renderGuide: renderGuide, isCandidate: isCandidate, hintCandidates: hintCandidates, drawChart: drawChart
  };
})();

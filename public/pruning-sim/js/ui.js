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
  // 幼樹：從主枝候選裡找出方位最接近「各隔 120 度」的 3 根（愈長、愈健康愈優先），這 3 根建議留下
  function keepScaffolds(tree) {
    var sc = [], best = null, bs = -1e9, i, j, k;
    tree.branches.forEach(function (b) { if (b.order === 1 && b.health !== 'dead' && b.elev < 80) sc.push(b); });
    if (tree.scenarioId !== 'young' || sc.length <= 3) return sc.map(function (b) { return b.id; });
    function az(b) { return ((Math.atan2(b.p1.y - b.p0.y, b.p1.x - b.p0.x) * 180 / Math.PI) + 360) % 360; }
    for (i = 0; i < sc.length; i++) for (j = i + 1; j < sc.length; j++) for (k = j + 1; k < sc.length; k++) {
      var t = [sc[i], sc[j], sc[k]], a = t.map(az).sort(function (x, y) { return x - y; });
      var g = [a[1] - a[0], a[2] - a[1], 360 - a[2] + a[0]], dev = 0, len = 0;
      g.forEach(function (x) { dev += Math.abs(x - 120); }); t.forEach(function (b) { len += b.length; });
      var s = -dev + len * 0.15; if (s > bs) { bs = s; best = t; }
    }
    return best.map(function (b) { return b.id; });
  }
  function hintCandidates(tree) {
    var list = [], keep = keepScaffolds(tree), extra = [];
    // 主枝層級：枯掉的主枝，以及幼樹多出來的主枝（與計分的判定一致），也要能用「下一根」找到
    tree.branches.forEach(function (b) {
      if (b.order === 1 && OC.score.verdict(tree, b).verdict === 'act' && (b.health === 'dead' || keep.indexOf(b.id) < 0)) extra.push(b.id);
    });
    tree.branches.forEach(function (b) {
      if (extra.indexOf(b.id) >= 0) { list.push({ id: b.id, rank: -1, size: OC.tree.subtreeLeaf(tree, b.id) + b.diameter }); return; }
      if (!isCandidate(b)) return;
      if (extra.length) { var up = tree.branches.get(b.parentId); while (up) { if (extra.indexOf(up.id) >= 0) return; up = tree.branches.get(up.parentId); } }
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
    if (!album.length) el.appendChild(h('p', { class: 'muted', text: '每年播放結束時，會自動把那年的樹存進相簿，最多保留 10 張。' }));
    else el.appendChild(h('div', { class: 'album' }, album.map(function (a) {
      return h('figure', {}, [h('img', { src: a.img, alt: a.label, width: '240', height: '300' }), h('figcaption', { text: a.label })]);
    })));
  }

  function drawChart(cv, tree) {
    var ctx = cv.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2), r = cv.getBoundingClientRect();
    var W = Math.round(r.width), H = Math.round(r.height);
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs = getComputedStyle(document.documentElement), v = function (k) { return cs.getPropertyValue('--' + k).trim(); };
    var L = 46, Rr = 72, T = 24, B = 32, pw = W - L - Rr, ph = H - T - B;
    var hs = tree.history, maxH = Math.max.apply(null, hs.map(function (x) { return x.harvest; }).concat([1]));
    var series = [
      { name: '採收', c: v('oil'), dash: [], vals: hs.map(function (x) { return x.harvest / maxH * 100; }) },
      { name: '採光', c: v('leaf-2'), dash: [6, 4], vals: hs.map(function (x) { return x.metrics.light; }) },
      { name: '樹勢', c: v('ink'), dash: [2, 4], vals: hs.map(function (x) { return x.metrics.vigor; }) }
    ];
    ctx.font = '15px ' + v('font-data'); ctx.textBaseline = 'middle';
    for (var g = 0; g <= 100; g += 25) {
      var y = T + ph * (1 - g / 100);
      ctx.strokeStyle = v('line'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, y + 0.5); ctx.lineTo(L + pw, y + 0.5); ctx.stroke();
      ctx.fillStyle = v('muted'); ctx.textAlign = 'right'; ctx.fillText(String(g), L - 6, y);
    }
    ctx.textAlign = 'center';
    for (var i = 0; i < 5; i++) { var x = L + pw * (i / 4); ctx.fillStyle = v('muted'); ctx.fillText('第 ' + (i + 1) + ' 年', x, T + ph + 17); }
    series.forEach(function (s) {
      ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = 2.2; ctx.setLineDash(s.dash); ctx.beginPath();
      s.vals.forEach(function (val, i2) { var x2 = L + pw * (i2 / 4), y2 = T + ph * (1 - val / 100); if (i2) ctx.lineTo(x2, y2); else ctx.moveTo(x2, y2); });
      ctx.stroke(); ctx.setLineDash([]);
      s.vals.forEach(function (val, i2) { ctx.beginPath(); ctx.arc(L + pw * (i2 / 4), T + ph * (1 - val / 100), 3.2, 0, Math.PI * 2); ctx.fill(); });
      var lv = s.vals[s.vals.length - 1];
      ctx.textAlign = 'left'; ctx.font = '15px ' + v('font-body');
      ctx.fillText(s.name, L + pw * ((s.vals.length - 1) / 4) + 9, T + ph * (1 - lv / 100));
      ctx.font = '15px ' + v('font-data');
    });
    ctx.fillStyle = v('muted'); ctx.textAlign = 'left'; ctx.fillText('採收以最高年為 100', L, 8);
  }

  // ---------- 手冊（v0.5：全螢幕、分頁籤） ----------
  var GUIDE_TABS = [['play', '怎麼玩'], ['types', '枝條辨識'], ['forms', '樹形'], ['sun', '向陽與剪法'], ['cal', '生育曆'], ['old', '老樹改造'], ['ref', '技術參考值']];
  var guideTab = 'play';
  function playIcon(kind) {
    var o = {
      tap: '<path d="M8 50c12-4 22-14 30-30" stroke="#7A5638" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="38" cy="20" r="9" fill="none" stroke="#E9B83A" stroke-width="4"/><ellipse cx="46" cy="14" rx="7" ry="4" fill="#4F6B3A" transform="rotate(-30 46 14)"/><rect x="40" y="38" width="20" height="18" rx="4" fill="#FFFDF6" stroke="#7A5638" stroke-width="2"/><path d="M44 44h12M44 49h8" stroke="#7A5638" stroke-width="2" stroke-linecap="round"/>',
      cut: '<path d="M10 52l40-30" stroke="#7A5638" stroke-width="6" stroke-linecap="round"/><path d="M34 20l22 22M34 42l22-22" stroke="#4A4A44" stroke-width="3" stroke-linecap="round"/><circle cx="30" cy="31" r="3" fill="#E9B83A"/><path d="M16 14l8 8M24 14l-8 8" stroke="#B5532F" stroke-width="2.600" stroke-linecap="round"/>',
      year: '<rect x="8" y="12" width="48" height="44" rx="6" fill="#FFFDF6" stroke="#7A5638" stroke-width="2.200"/><path d="M8 24h48" stroke="#7A5638" stroke-width="2.200"/><circle cx="20" cy="38" r="5" fill="#8FB069"/><circle cx="32" cy="38" r="5" fill="#E9B83A"/><circle cx="44" cy="38" r="5" fill="#8A4B2C"/><path d="M18 8v8M46 8v8" stroke="#7A5638" stroke-width="3" stroke-linecap="round"/>',
      score: '<path d="M32 8l6.200 12.600 13.800 2-10 9.800 2.400 13.800L32 39.600 19.600 46.200 22 32.400l-10-9.800 13.800-2z" fill="#E9B83A" stroke="#B8871A" stroke-width="2.200" stroke-linejoin="round"/><path d="M18 58h28" stroke="#4F6B3A" stroke-width="4" stroke-linecap="round"/>'
    }[kind];
    return svg('0 0 64 64', o, 'play-ico', 56);
  }
  // 資料來源：手冊裡用名稱與連結呈現，不顯示內部代號
  function srcById(id) { return R.sources.filter(function (x) { return x.id === id; })[0] || null; }
  var SRC_SHORT = { S03: '農業知識入口網', S04: '良好農業規範', S06: '花蓮區農業改良場', S20: '茶業改良場', S21: '湖南省林業局', S22: '湖南省林業局', S23: '惠農網', S24: '林業試驗所' };
  function srcName(id) { return SRC_SHORT[id] || (srcById(id) || {}).publisher || ''; }
  function srcLine(ids) {
    var kids = [h('b', { text: '資料來源' })];
    ids.map(srcById).filter(Boolean).forEach(function (s) {
      kids.push(h('a', { href: s.url, target: '_blank', rel: 'noopener', text: s.title }));
    });
    return h('div', { class: 'g-src' }, kids);
  }
  var SUN_FIG = '<rect width="320" height="190" rx="12" fill="#EAF1E4"/><path d="M0 160h320v18a12 12 0 0 1-12 12H12a12 12 0 0 1-12-12z" fill="#B9CC98"/>'
    + '<circle cx="42" cy="36" r="17" fill="#F6CF5A" stroke="#B8871A" stroke-width="2"/><g stroke="#D9A520" stroke-width="4" stroke-linecap="round"><path d="M66 44l18 10M58 58l15 16"/></g>'
    + '<path d="M160 164v-50M160 128l-34-26M160 122l34-26" stroke="#7A5638" stroke-width="7" stroke-linecap="round" fill="none"/>'
    + '<ellipse cx="160" cy="78" rx="78" ry="50" fill="#4F6B3A"/><path d="M160 28a78 50 0 0 0 0 100z" fill="#C9B64A"/><ellipse cx="160" cy="92" rx="36" ry="26" fill="#22362E"/>'
    + '<g font-size="15" font-weight="700" font-family="Noto Sans TC,sans-serif" text-anchor="middle"><text x="117" y="61" fill="#3A2A10">向陽側</text><text x="203" y="61" fill="#fff">背陽側</text><text x="160" y="97" fill="#fff">內膛</text><text x="42" y="180" fill="#3A2A10">南</text><text x="280" y="180" fill="#3A2A10">北</text></g>';
  function readMore(list) {
    return h('div', { class: 'g-more' }, [h('b', { text: '延伸閱讀' })].concat(list.map(function (x) {
      return h('a', { class: 'btn', href: '../articles/' + x[0] + '.html', text: x[1] });
    })));
  }
  function renderGuide(el) {
    clear(el);
    el.appendChild(h('p', { class: 'muted g-lead', text: '以下是教學用的整理，不是唯一正確答案。實際管理仍須考量地形、樹勢、品系與經營目的。' }));
    var tabs = h('div', { class: 'g-tabs', role: 'tablist', 'aria-label': '手冊分頁' });
    var panels = {};
    function show(id) {
      guideTab = id;
      GUIDE_TABS.forEach(function (t) {
        var on = t[0] === id;
        panels[t[0]].hidden = !on;
        tabs.querySelector('[data-tab="' + t[0] + '"]').setAttribute('aria-selected', String(on));
      });
      if (id === 'forms') drawForms(panels.forms);
    }
    GUIDE_TABS.forEach(function (t) {
      tabs.appendChild(h('button', { type: 'button', class: 'g-tab', role: 'tab', 'data-tab': t[0], 'aria-selected': 'false', text: t[1], onclick: function () { show(t[0]); } }));
      panels[t[0]] = h('section', { class: 'g-panel', role: 'tabpanel', 'data-panel': t[0], hidden: '' });
    });
    el.appendChild(tabs);

    // 怎麼玩
    var play = panels.play;
    var steps = [
      ['tap', '點枝看說明', '點一下枝條，會出現說明：它是什麼枝、該不該剪、建議怎麼剪。點到好幾根時，會請你選一根。'],
      ['cut', '剪', '選好枝，按「剪」才會剪。靠近基部是疏剪，從中間是短截。剪錯了按「復原」。'],
      ['year', '過一年', '剪好了按「過一年」，看春梢、花芽、採收、開花一路發生，最後得到今年的收成。'],
      ['score', '五年評分', '五個冬天之後，依採光、樹勢、採收與樹形算出分數和頭銜，再回頭看每一年發生了什麼事。']
    ];
    play.appendChild(h('div', { class: 'play-grid' }, steps.map(function (x, i) {
      return h('article', { class: 'card play-card' }, [playIcon(x[0]), h('div', {}, [h('div', { class: 'play-n num', text: String(i + 1) }), h('h4', { text: x[1] }), h('p', { text: x[2] })])]);
    })));
    play.appendChild(h('h3', { text: '怎麼算分' }));
    play.appendChild(h('ul', { class: 'plain g-tips', id: 'g-score-tips' }, [
      h('li', { text: '每年 20 分，五年共 100 分。' }),
      h('li', { text: '剪對該處理的枝有分；剪掉可以留的枝會扣分。' }),
      h('li', { text: '夏天不太密、修剪量剛好、樹形好，樹況也有分。' })
    ]));
    play.appendChild(h('h3', { text: '手機操作小提醒' }));
    play.appendChild(h('ul', { class: 'plain g-tips', id: 'g-mobile-tips' }, [
      h('li', {}, [h('b', { text: '轉樹' }), '：按「左轉」「右轉」，或用手指左右拖曳。']),
      h('li', {}, [h('b', { text: '放大縮小' }), '：按「＋」「－」，或兩根手指撐開、捏合。']),
      h('li', {}, [h('b', { text: '剪' }), '：選好枝後按「剪」。點到別的地方只是換選一根，不會剪。']),
      h('li', {}, [h('b', { text: '剪錯了' }), '：按「復原」。剛剪完的 6 秒內，畫面下方也有「復原」。'])
    ]));
    play.appendChild(h('h3', { text: '小幫手' }));
    play.appendChild(h('ul', { class: 'plain g-tips' }, [
      h('li', {}, [h('b', { text: '› 下一根' }), '：自動轉到下一根該處理的枝，並打開說明。']),
      h('li', {}, [h('b', { text: '該處理的枝' }), '：讓該處理的枝發黃光，數字是還剩幾根。']),
      h('li', {}, [h('b', { text: '樹況條' }), '：看夏天長密了嗎、剪掉多少葉子、夏天大約會長出多少花芽。']),
      h('li', {}, [h('b', { text: '量高度' }), '：只有冬天能量，會畫出 200、250、300 公分的線。'])
    ]));
    // 枝條辨識
    var ty = panels.types;
    var cards = [];
    R.branchTypes.forEach(function (t) { cards.push({ key: t.flag, name: t.name, desc: t.desc, how: (R.branchHow || {})[t.flag] || '' }); });
    ['scaffold', 'trunk'].forEach(function (k) { var bk = R.branchKinds[k]; cards.push({ key: k, name: bk.name, desc: bk.desc, how: bk.how }); });
    ty.appendChild(h('div', { class: 'type-grid' }, cards.map(function (t) {
      return h('article', { class: 'card type-card', 'data-type': t.key }, [
        OC.icons.canvas(t.key, 64),
        h('div', { class: 'tc-body' }, [h('h4', { text: t.name }), h('p', { text: t.desc }), h('p', { class: 'muted' }, [h('b', { text: '怎麼判斷　' }), t.how])])
      ]);
    })));
    // 樹形
    var fm = panels.forms;
    fm.appendChild(h('p', { class: 'muted', text: '同一棵樹轉三個角度看。拿到新樹，先想想主枝要往哪幾個方向長。' }));
    var forms = h('div', { class: 'forms' });
    [['open', '三主枝開心形', 'R04'], ['round', '自然圓頭形', 'R03']].forEach(function (f) {
      var trio = h('div', { class: 'form-trio' }, [0, 40, 80].map(function (a) {
        return h('figure', { class: 'form-fig' }, [h('canvas', { class: 'form-cv', 'data-type': f[0], 'data-yaw': String(a), role: 'img', 'aria-label': f[1] + '，轉 ' + a + ' 度' }), h('figcaption', { class: 'tiny', text: a === 0 ? '正面' : '轉 ' + a + '°' })]);
      }));
      forms.appendChild(h('div', { class: 'card form' }, [h('h4', { text: f[1] }), trio, h('p', { class: 'muted', text: ruleText(f[2]) })]));
    });
    fm.appendChild(forms);
    fm.appendChild(srcLine(['S03', 'S04']));
    fm.appendChild(readMore([['young-tree-pruning-training', '幼木修剪：從定幹到主枝培養']]));
    function drawForms(root) { Array.prototype.forEach.call(root.querySelectorAll('canvas.form-cv'), function (c) { OC.render.drawForm3d(c, c.getAttribute('data-type'), +c.getAttribute('data-yaw')); }); }
    // 向陽與剪法
    var sp = panels.sun;
    sp.appendChild(h('h3', { text: '樹上哪裡比較亮' }));
    sp.appendChild(svg('0 0 320 190', SUN_FIG, 'sun-fig'));
    sp.appendChild(h('p', { text: '臺灣中部的太陽，一年大半時間中午偏南，樹冠南側照到的直射光比較多。樹冠外圍又比內膛亮。' }));
    sp.appendChild(h('p', { text: '湖南的油茶試驗量到，7 到 10 月上層外側的光照約 4,974–100,372 勒克斯，下層內側只有 758–12,119 勒克斯。7 月時下層內側的果也比上層外側小，到 10 月採收時差別就不明顯了。' }));
    sp.appendChild(h('p', { class: 'muted', text: '這個試驗把東西南北合在一起算，沒有單獨比較南側和北側。遊戲裡南北側和坡向差多少、受光過 45% 才長花芽，都是模擬設定，不是量測值。' }));
    sp.appendChild(h('h3', { text: '園地朝向' }));
    sp.appendChild(h('p', { text: '結果期的油茶需要充足光照。平地和緩丘陵，坡向影響不大；種在坡地，選南坡、西坡、東南坡這類向陽坡較好。幼樹比較耐陰。' }));
    sp.appendChild(h('h3', { text: '在遊戲裡怎麼看' }));
    sp.appendChild(h('ul', { class: 'plain g-tips' }, [
      h('li', {}, [h('b', { text: '光照' }), '：按下去，葉子會照亮暗上色，上方列出向陽側、背陽側、內膛各有多亮，剪完看數字變多少。']),
      h('li', {}, [h('b', { text: '點一根枝' }), '：會寫它在哪一側、受光多少，以及剪掉後內膛會變多亮。']),
      h('li', {}, [h('b', { text: '年度小卡' }), '：比較三個部位各長出多少花芽。'])
    ]));
    sp.appendChild(h('h3', { text: '各地教學怎麼剪' }));
    sp.appendChild(h('p', { class: 'muted', text: R.tutorialNote }));
    sp.appendChild(h('div', { class: 'tip-list' }, R.tutorialTips.map(function (t) {
      return h('article', { class: 'card tip' }, [h('h4', { text: t.title }), h('p', { text: t.text }), h('span', { class: 'src-in', text: t.sources.map(srcName).join('、') })]);
    })));
    sp.appendChild(srcLine(['S26', 'S25', 'S21', 'S22', 'S23', 'S24']));
    sp.appendChild(readMore([['why-prune-oil-camellia', '油茶為什麼要修剪'], ['pruning-timing-tools-sanitation', '修剪時間、工具與病蟲枝處理']]));
    // 生育曆
    var cp = panels.cal;
    var cal = h('div', { class: 'cal', role: 'table', 'aria-label': '年度生育曆' });
    var hd = h('div', { class: 'cal-row cal-head', role: 'row' }, [h('span', { class: 'cal-label', role: 'columnheader', text: '月份' })]);
    for (var m = 1; m <= 12; m++) hd.appendChild(h('span', { class: 'cal-m' + (m === new Date().getMonth() + 1 ? ' now' : ''), role: 'columnheader', text: String(m) }));
    cal.appendChild(hd);
    R.calendar.rows.forEach(function (row) {
      var r = h('div', { class: 'cal-row', role: 'row' }, [h('span', { class: 'cal-label', role: 'rowheader', text: row.label })]);
      for (var mm = 1; mm <= 12; mm++) r.appendChild(h('span', { class: 'cal-c' + (row.months.indexOf(mm) >= 0 ? ' on k-' + row.key : ''), role: 'cell', 'aria-label': row.months.indexOf(mm) >= 0 ? row.label + ' ' + mm + ' 月' : null }));
      cal.appendChild(r);
    });
    var nowM = new Date().getMonth() + 1, nowT = R.calendar.rows.filter(function (row) { return row.months.indexOf(nowM) >= 0; }).map(function (row) { return row.label; });
    cp.appendChild(h('p', { class: 'cal-now', id: 'cal-now' }, [h('b', { text: '現在 ' + nowM + ' 月　' }), nowT.length ? nowT.join('、') : '沒有列出的重點']));
    cp.appendChild(cal);
    cp.appendChild(h('p', { class: 'muted', text: R.calendar.note }));
    cp.appendChild(srcLine(R.calendar.source));
    cp.appendChild(readMore([['pruning-timing-tools-sanitation', '修剪時間、工具與病蟲枝處理']]));
    // 老樹改造
    var op = panels.old;
    op.appendChild(h('p', { class: 'muted', text: '老樹太高、內膛空，不要一次剪到位。照這個順序，分幾年慢慢來：' }));
    op.appendChild(h('ol', { class: 'steps' }, ['先內再外', '先下再上', '先大枝再中小枝'].map(function (x) { return h('li', { text: x }); })));
    op.appendChild(h('h3', { text: '要降到多高' }));
    op.appendChild(h('p', { text: ruleText('R13') }));
    op.appendChild(h('h3', { text: '剪完以後' }));
    op.appendChild(h('p', { text: '粗枝的切口附近常會冒出很多芽。春天回來選留位置好的，其餘除掉，不然樹冠很快又變密。' }));
    op.appendChild(srcLine(['S06', 'S04']));
    op.appendChild(readMore([['mature-tree-height-control', '成年樹矮化：不要一次剪太重'], ['why-prune-oil-camellia', '油茶為什麼要修剪']]));
    // 技術參考值
    var rp = panels.ref;
    var rows = R.techRefs.map(function (t) { return h('tr', {}, [h('th', { scope: 'row', text: t.item }), h('td', {}, [t.value, h('span', { class: 'src-in', text: srcName(t.source) })])]); });
    rp.appendChild(h('div', { class: 'table-wrap' }, [h('table', { class: 'tbl' }, [h('caption', { text: '技術參考值' }), h('tbody', {}, rows)])]));
    rp.appendChild(h('p', { class: 'muted', text: R.techRefsNote }));
    rp.appendChild(srcLine(['S04', 'S03', 'S06', 'S20']));
    rp.appendChild(h('h3', { text: '活葉面積損失的分級' }));
    rp.appendChild(h('div', { class: 'tier-list' }, R.leafLossTiers.tiers.map(function (t) {
      return h('div', { class: 'tier', 'data-tier': t.key }, [h('b', { text: t.label }), h('span', { class: 'num', text: Math.round(t.min * 1000) / 10 + '%' + (t.max > 1 ? ' 以上' : ' – ' + Math.round(t.max * 1000) / 10 + '%') }), h('span', { class: 'muted', text: t.message.replace(/^已剪除 \{pct\}% 活葉面積[，。]/, '') })]);
    })));
    rp.appendChild(h('p', { class: 'muted', text: R.leafLossTiers.note }));
    rp.appendChild(h('h3', { text: '樹高與採收' }));
    rp.appendChild(h('div', { class: 'tier-list' }, R.heightTiers.tiers.map(function (t, i) {
      var from = i ? R.heightTiers.tiers[i - 1].max : 0;
      return h('div', { class: 'tier' }, [h('b', { text: t.label }), h('span', { class: 'num', text: t.max > 9000 ? from + ' 公分以上' : (from ? from + '–' + t.max : '0–' + t.max) + ' 公分' })]);
    })));
    rp.appendChild(h('p', { class: 'muted', text: R.heightTiers.note }));
    GUIDE_TABS.forEach(function (t) { el.appendChild(panels[t[0]]); });
    show(guideTab);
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
    var siteSeg = h('div', { class: 'seg diff site-seg', role: 'radiogroup', 'aria-label': '園地朝向' });
    SITES.forEach(function (d) {
      var b = h('button', { type: 'button', role: 'radio', 'data-site': d.id, 'aria-checked': String((pick.site || 'flat') === d.id), text: d.label });
      b.addEventListener('click', function () {
        pick.site = d.id; o.onPick(pick);
        Array.prototype.forEach.call(siteSeg.children, function (c) { c.setAttribute('aria-checked', String(c === b)); });
      });
      siteSeg.appendChild(b);
    });
    var panel = h('div', { class: 'panel' }, [
      h('button', { type: 'button', id: 'btn-tutorial', class: 'tut-btn' + (o.tutorialDone ? ' done' : ''), onclick: o.tutorial }, [handSVG(), h('span', { text: o.tutorialDone ? '再練習一個冬天' : '第一次玩？先練習一個冬天' })]),
      h('div', { class: 'panel-label', text: '選一棵樹' }), cards,
      h('div', { class: 'opt-row' }, [h('div', { class: 'panel-label', text: '園地朝向' }), siteSeg]),
      h('div', { class: 'opt-row' }, [h('div', { class: 'panel-label', text: '難度' }), diff]),
      h('button', { type: 'button', id: 'btn-go', class: 'go', text: '下田', onclick: o.start }),
      o.tutorialDone ? null : h('div', { class: 'go-note', id: 'go-note', text: '建議先練習' }),
      o.hasSave ? h('button', { type: 'button', id: 'btn-resume', class: 'linkish', text: '繼續上次的樹', onclick: o.resume }) : null,
      h('button', { type: 'button', id: 'btn-bigtext-link', class: 'linkish big-link', text: o.big ? '字已放大。按這裡縮小' : '字太小？按這裡放大', onclick: o.toggleBig })
    ]);
    el.appendChild(brand); el.appendChild(panel);
    el.appendChild(h('p', { class: 'foot-line tiny', text: '教育用相對指數，不代表實際產量與收益。' }));
  }

  // ---------- 樹況條（v0.5） ----------
  function tierColor(key) { return { low: '#5E8A3A', caution: '#E9B83A', high: '#D9822B', severe: '#B5532F' }[key] || '#5E8A3A'; }
  var LEAF_SCALE = 0.6; // 橫條滿格代表 60%
  // 狀態一律「符號＋文字」，不只靠顏色
  var DENS_TXT = { '疏': '△ 偏疏', '剛好': '✓ 剛好', '偏密': '△ 偏密', '過密': '✕ 過密' };
  var LOSS_TXT = { low: '✓ 較少', caution: '△ 要留意', high: '△ 偏多', severe: '✕ 很多' };
  function densText(label) { return DENS_TXT[label] || ('△ ' + label); }
  function updateStateBar(v) {
    var tier = OC.metrics.leafLossTier(v.loss + v.preview), pct = Math.round(v.loss * 100), pp = Math.round((v.loss + v.preview) * 100);
    var dl = v.label, lossWord = LOSS_TXT[tier.key] || tier.label;
    $('sb-density-mark').style.left = (Math.max(0, Math.min(1.5, v.density)) / 1.5 * 100).toFixed(1) + '%';
    $('sb-density-txt').textContent = densText(dl);
    $('sb-density').setAttribute('data-lv', dl === '剛好' ? 'good' : (dl === '疏' ? 'thin' : (dl === '偏密' ? 'dense' : 'over')));
    $('sb-loss-fill').style.width = (Math.min(1, v.loss / LEAF_SCALE) * 100).toFixed(1) + '%';
    $('sb-loss-fill').style.background = tierColor(OC.metrics.leafLossTier(v.loss).key);
    $('sb-loss-prev').style.left = (Math.min(1, v.loss / LEAF_SCALE) * 100).toFixed(1) + '%';
    $('sb-loss-prev').style.width = (Math.max(0, Math.min(1, (v.loss + v.preview) / LEAF_SCALE) - Math.min(1, v.loss / LEAF_SCALE)) * 100).toFixed(1) + '%';
    $('sb-loss-prev').style.background = tierColor(tier.key);
    // 挑戰難度不顯示數字，只留符號與字；其他難度「符號 字 數字」一律顯示
    $('sb-loss-txt').textContent = v.hard ? lossWord : lossWord + ' ' + (v.preview > 0.001 ? pp : pct) + '%';
    $('sb-loss').setAttribute('data-tier', tier.key);
    $('sb-loss').setAttribute('aria-label', '剪掉的葉子 ' + (v.preview > 0.001 ? pp : pct) + '%，' + tier.label);
    $('sb-buds-txt').textContent = v.buds == null ? '—' : '約 ' + v.buds + ' 個';
    $('statebar').classList.toggle('pulse', v.loss + v.preview > 0.25);
  }

  // ---------- 枝條判定（v0.5 說明面板的資料） ----------
  function pullbackT(tree, b) {
    var z0 = b.p0.z, dz = b.p1.z - b.p0.z, lim = OC.P.height.target.value - 10;
    if (z0 >= lim || dz <= 0) return 0.05;
    var t = Math.max(0.2, Math.min(0.9, (lim - z0) / dz)), best = null;
    b.children.forEach(function (cid) { var c = tree.branches.get(cid); if (c && c.t <= t && c.t >= 0.2 && (best == null || c.t > best)) best = c.t; });
    return best != null ? Math.min(0.95, best + 0.02) : t;
  }
  function dirWord(e) { return e >= 70 ? '直立' : (e >= 45 ? '斜上' : (e >= 15 ? '斜向' : (e >= -15 ? '水平' : '下垂'))); }
  function judge(tree, b) {
    var f = b.flags, i, pt = null, typeKey, typeName, verdict, advice;
    for (i = 0; i < PRIORITY.length; i++) if (f.indexOf(PRIORITY[i]) >= 0) { pt = PRIORITY[i]; break; }
    var bt = pt ? R.branchTypes.filter(function (x) { return x.flag === pt; })[0] : null;
    if (b.order === 0) { typeKey = 'trunk'; typeName = R.branchKinds.trunk.name; }
    else if (b.order === 1 && b.health !== 'dead') { typeKey = 'scaffold'; typeName = R.branchKinds.scaffold.name; }
    else if (bt) { typeKey = pt; typeName = bt.name; }
    else if (b.kind === 'lateral') { typeKey = 'lateral'; typeName = R.branchKinds.lateral.name; }
    else if (b.kind === 'shoot' && tree.year - b.bornYear <= 1) { typeKey = 'shoot'; typeName = R.branchKinds.shoot.name; }
    else { typeKey = 'normal'; typeName = R.branchKinds.normal.name; }
    // 判定與計分共用同一個來源（OC.score.verdict），說明面板與實際得分一致
    var sv = OC.score.verdict(tree, b), advKey = sv.advice, keepRenew = !!sv.keepRenew;
    verdict = sv.verdict;
    var extraScaffold = b.order === 1 && verdict === 'act' && b.health !== 'dead';
    return { verdict: verdict, advice: advKey, keepRenew: keepRenew, extraScaffold: extraScaffold, typeKey: typeKey, typeName: typeName, bt: bt, flagKey: pt };
  }
  function isActCandidate(tree, b) { return judge(tree, b).verdict === 'act'; }
  // 還沒剪的「該處理」候選（依 hintCandidates 的順序，並排除判定為可以留的）
  function actCandidates(tree) { return hintCandidates(tree).filter(function (id) { var b = tree.branches.get(id); return b && isActCandidate(tree, b); }); }

  // 這個情境一個冬天剪多少葉算「太多」：與計分（scoring.json 的修剪量）同一條線
  function lossLimit(tree) {
    var sc = OC.scenarios.find(tree.scenarioId), mode = (sc && sc.pruneMode) || 'routine';
    return mode === 'training' ? 0.55 : (mode === 'renewal' ? 0.35 : 0.25);
  }
  function cutStats(tree, id, t) {
    var b = tree.branches.get(id); if (!b) return { branches: 0, leaf: 0, buds: 0, fruits: 0, loss: 0 };
    var thin = t <= OC.P.cut.thinMaxT.value, ids = [], TR = OC.tree, rs = {}, leaf = 0, buds = 0, fruits = 0;
    if (thin) ids = TR.collectSubtree(tree, id);
    else b.children.forEach(function (cid) { var c = tree.branches.get(cid); if (c && c.t > t) ids = ids.concat(TR.collectSubtree(tree, cid)); });
    ids.forEach(function (x) { rs[x] = 1; var r = tree.branches.get(x); if (r) { if (r.health !== 'dead') leaf += r.leaf; buds += r.buds || 0; } });
    if (!thin) { if (b.health !== 'dead') leaf += b.leaf * (1 - t); buds += (b.buds || 0) - Math.round((b.buds || 0) * t); }
    tree.fruitsOnTree.forEach(function (f) { if (rs[f.branchId]) fruits += f.count; });
    return { branches: ids.length + (thin ? 0 : 1), leaf: leaf, buds: Math.round(buds), fruits: Math.round(fruits), loss: tree.winterLeaf0 > 0 ? leaf / tree.winterLeaf0 : 0 };
  }

  // ---------- 向陽與受光 ----------
  var SITES = [{ id: 'flat', label: '平地' }, { id: 'sunny', label: '向陽坡' }, { id: 'shade', label: '背陽坡' }];
  var SIDE_NAME = { s: '向陽側', n: '背陽側', 'in': '內膛' }, SIDES = ['s', 'n', 'in'];
  function siteLabel(id) { return (SITES.filter(function (x) { return x.id === id; })[0] || SITES[0]).label; }
  function pc(v) { return Math.round(v * 100); }
  function lightWord(v) { return v < OC.P.shade.weakLight.value ? '太暗' : (v < OC.P.flowerBud.lightMin.value ? '偏暗' : (v < 0.7 ? '中等' : '明亮')); }
  function lightNote(v) { return v < OC.P.shade.weakLight.value ? '太暗，連續幾年會枯' : (v < OC.P.flowerBud.lightMin.value ? '偏暗，長不出花芽' : (v < 0.7 ? '中等，能長花芽' : '明亮，花芽較多')); }
  // 太陽（南邊）現在在畫面的哪個方向
  function sunWhere(yaw) {
    var n = ((yaw % 360) + 360) % 360;
    return ['左邊', '左前方', '你背後', '右前方', '右邊', '右後方', '樹後面', '左後方'][Math.round(n / 45) % 8];
  }
  function renderLightCard(el, tree, start, yaw) {
    clear(el);
    var now = OC.metrics.sideLight(tree), was = start ? OC.metrics.sideLight(start) : now;
    el.appendChild(h('div', { class: 'lc-top' }, [h('b', { text: tree.log.length ? '剪後受光 ▲變亮' : '各部位受光' }), h('span', { text: (tree.log.length ? '' : siteLabel(tree.site) + '・') + '太陽在' + sunWhere(yaw) })]));
    el.appendChild(h('div', { class: 'lc-cells' }, SIDES.map(function (k) {
      var v = now[k], d = v == null || was[k] == null ? 0 : pc(v) - pc(was[k]);
      return h('div', { class: 'lc-cell', 'data-side': k }, [
        h('span', { class: 'lc-name', text: SIDE_NAME[k] }),
        h('b', { class: 'lc-val num', text: v == null ? '—' : pc(v) + '%' }),
        h('span', { class: 'lc-word', text: v == null ? '沒有葉' : lightWord(v) + (d ? ' ' + (d > 0 ? '▲' : '▼') + Math.abs(d) : '') })
      ]);
    })));
    el.appendChild(h('div', { class: 'lc-legend', role: 'img', 'aria-label': '顏色說明：深藍是暗，黃色是亮；45% 以上才長花芽' }, [
      h('span', { text: '暗' }), h('i', { class: 'lc-bar' }, [h('i', { class: 'lc-tick', style: 'left:' + pc(OC.P.flowerBud.lightMin.value) + '%' })]), h('span', { text: '亮' }),
      h('span', { class: 'lc-tip', text: '│ 過 ' + pc(OC.P.flowerBud.lightMin.value) + '% 才長花芽' })
    ]));
  }
  var lightCache = { key: '', val: null };
  function cutLight(tree, b, t) {
    var key = [tree.scenarioId, tree.seed, tree.site, tree.year, tree.log.length, tree.branches.size, b.id, Math.round(t * 10)].join(':');
    if (lightCache.key !== key) { var v = null; try { v = OC.metrics.lightAfterCut(tree, b.id, t); } catch (e) { v = null; } lightCache = { key: key, val: v }; }
    return lightCache.val;
  }
  function lightInfo(tree, b, t, canCut) {
    if (b.order < 1 || b.health === 'dead') return null;
    var o = { text: SIDE_NAME[OC.metrics.sideOf(tree, b)] + '・受光 ' + pc(b.light) + '%：' + lightNote(b.light), after: '' };
    if (canCut) {
      var a = cutLight(tree, b, t), n = OC.metrics.sideLight(tree);
      if (a && a['in'] != null && n['in'] != null && pc(a['in']) - pc(n['in']) >= 1) o.after = '剪掉後，內膛受光 ' + pc(n['in']) + '% → ' + pc(a['in']) + '%';
    }
    return o;
  }

  var VERDICT_LABEL = { act: '✂ 該處理', keep: '✓ 可以留', frame: '◆ 骨架枝' };
  // 一行說明：「類型名 · 長 N cm · 方向」（選擇清單用）
  function branchLine(tree, b) { var j = judge(tree, b); return { typeKey: j.typeKey, typeName: j.typeName, text: j.typeName + ' · 長 ' + Math.round(b.length) + ' cm · ' + dirWord(b.elev) }; }
  function describeBranch(tree, b, sel, curLoss) {
    var j = judge(tree, b), thinMax = OC.P.cut.thinMaxT.value, t = sel ? sel.t : 0.05, curMode = t <= thinMax ? 'thin' : 'head';
    var adv = R.cutAdvice[j.advice === 'keep' && j.keepRenew ? 'keepRenew' : j.advice];
    if (j.extraScaffold) adv = { name: adv.name, text: b.elev >= 80 ? '中央這根直立向上，剪掉中間才透光' : keepScaffolds(tree).indexOf(b.id) >= 0 ? '這根的方位不錯，可以留；先剪其他的' : '這一關練習三主枝：留 3 根，方位錯開約 120 度', hint: adv.hint };
    var kind = R.branchKinds[j.typeKey];
    var desc = j.bt && j.typeKey === j.flagKey ? j.bt.desc : (kind ? kind.desc : '');
    var consider = j.bt && j.typeKey === j.flagKey ? j.bt.consider : (kind ? kind.consider : '');
    if (j.keepRenew) consider = '老樹內膛下半部的徒長枝，可以留養成下一代的骨架，之後再短截。';
    var st = cutStats(tree, b.id, t);
    var recT = j.advice === 'thin' ? 0.05 : (j.advice === 'pullback' ? pullbackT(tree, b) : null);
    var recMode = recT == null ? null : (recT <= thinMax ? 'thin' : 'head');
    var needSwitch = recT != null && ((j.advice === 'thin' && curMode !== 'thin') || (j.advice === 'pullback' && Math.abs(t - recT) > 0.08));
    var canCut = !(b.order === 0 && t < 0.3), reason = canCut ? '' : '主幹基部不能剪';
    return {
      id: b.id, verdict: j.verdict, verdictLabel: VERDICT_LABEL[j.verdict], typeKey: j.typeKey, typeName: j.typeName, advice: j.advice,
      adviceName: adv.name, adviceText: adv.text, adviceHint: needSwitch ? (R.cutAdvice[j.advice].hint || '') : '', recT: recT,
      meta: Math.max(1, tree.year - b.bornYear) + ' 年生 · 長 ' + Math.round(b.length) + ' cm · ' + dirWord(b.elev),
      light: lightInfo(tree, b, t, canCut), desc: desc, consider: consider, stats: st, curMode: curMode, curName: R.cutAdvice[curMode === 'thin' ? 'thin' : 'head'].name,
      modeNote: (j.advice === 'keep' || recMode === curMode) ? '' : R.cutAdvice[curMode === 'thin' ? 'thin' : 'head'].name,
      over: curLoss + st.loss > lossLimit(tree), limit: lossLimit(tree), canCut: canCut, reason: reason, hasParent: b.parentId != null
    };
  }
  function renderInfo(el, d, hd, open) {
    clear(el);
    el.setAttribute('data-verdict', d.verdict);
    var cutLabel = d.modeNote ? '✂ 剪（' + d.modeNote + '）' : '✂ 剪';
    var tags = h('div', { class: 'ip-tags' }, [
      h('span', { class: 'ip-verdict v-' + d.verdict, text: d.verdictLabel }),
      h('span', { class: 'ip-advtag', text: d.adviceName })
    ]);
    var head = h('div', { class: 'ip-head' }, [
      OC.icons.canvas(d.typeKey, 40),
      h('div', { class: 'ip-title' }, [tags, h('div', { class: 'ip-type', text: d.typeName })]),
      h('button', { type: 'button', class: 'btn ip-x', id: 'ip-x', 'aria-label': '關閉說明', onclick: hd.close }, [h('span', { class: 'ip-x-ico', 'aria-hidden': 'true', text: '×' }), h('span', { class: 'ip-x-txt', text: '關閉' })])
    ]);
    var advice = h('div', { class: 'ip-advice' }, [h('b', { text: d.adviceName }), h('span', { text: d.adviceText })]);
    if (d.adviceHint) advice.appendChild(h('button', { type: 'button', class: 'ip-hint', id: 'ip-hint', text: d.adviceHint, onclick: hd.hint }));
    var more = h('details', { class: 'ip-more', id: 'ip-more' }, [
      h('summary', { text: '剪了會怎樣 · 留下會怎樣' }),
      h('p', {}, [h('b', { text: '剪了　' }), '剪掉的葉增加約 ' + Math.max(0, Math.round(d.stats.loss * 1000) / 10) + '%，帶走花芽 ' + d.stats.buds + ' 個、小果 ' + d.stats.fruits + ' 顆' + (d.stats.fruits > 0 ? '（今年秋天會少收這些）。' : '。')]),
      d.over ? h('p', { class: 'ip-warn', text: '這一剪會讓這個冬天剪掉的葉超過 ' + Math.round(d.limit * 100) + '%。' }) : null,
      h('p', {}, [h('b', { text: '留下　' }), d.consider])
    ]);
    if (open) more.setAttribute('open', '');
    more.addEventListener('toggle', function () { hd.moreToggled(more.open); });
    var nums = h('div', { class: 'ip-nums num' }, [h('span', { text: '這一剪會帶走：' }), h('b', { text: '枝 ' + d.stats.branches + ' 根' }), h('b', { text: '小果 ' + d.stats.fruits + ' 顆' }), d.stats.buds > 0 ? h('b', { text: '花芽 ' + d.stats.buds + ' 個' }) : null]);
    var cut = h('button', { type: 'button', class: 'btn ip-cut', id: 'ip-cut', text: cutLabel, onclick: hd.cut });
    if (!d.canCut) { cut.disabled = true; }
    var parentBtn = h('button', { type: 'button', class: 'btn ip-alt', id: 'ip-parent', text: '改選母枝', onclick: hd.parent });
    var acts = h('div', { class: 'ip-acts' }, [
      cut, parentBtn,
      h('button', { type: 'button', class: 'btn ip-alt', id: 'ip-mid', text: '從中間剪', onclick: hd.mid })
    ]);
    if (!d.hasParent) parentBtn.disabled = true;
    var body = h('div', { class: 'ip-scroll' }, [
      h('div', { class: 'ip-meta', text: d.meta }),
      d.light ? h('div', { class: 'ip-light', id: 'ip-light' }, [h('span', { text: '☀ ' + d.light.text }), d.light.after ? h('b', { text: d.light.after }) : null]) : null,
      h('p', { class: 'ip-desc', text: d.desc }),
      advice,
      more,
      !d.canCut ? h('p', { class: 'ip-reason', id: 'ip-reason', text: d.reason }) : null,
      nums
    ]);
    el.appendChild(head);
    el.appendChild(body);
    // 剪鈕永遠固定在面板最下方，不隨內容捲走
    el.appendChild(h('div', { class: 'ip-foot' }, [acts, h('p', { class: 'ip-sub', text: '改選母枝：選它長出來的那根粗枝' })]));
  }

  // ---------- 選擇清單（點到多根枝時） ----------
  function renderPick(root, items, hd) {
    clear(root);
    var list = h('div', { class: 'pick-list' }, items.map(function (it, i) {
      var b = h('button', { type: 'button', class: 'pick-item', 'data-id': String(it.id), onclick: function () { hd.choose(it); } }, [
        h('span', { class: 'pick-n num', text: String(i + 1) }),
        OC.icons.canvas(it.typeKey, 32),
        h('span', { class: 'pick-txt', text: it.text })
      ]);
      return b;
    }));
    var card = h('div', { class: 'pick-card', role: 'dialog', 'aria-label': '你要選哪一根？' }, [
      h('div', { class: 'pick-h', text: '你要選哪一根？' }), list,
      h('button', { type: 'button', class: 'btn pick-cancel', id: 'pick-cancel', text: '取消', onclick: hd.cancel })
    ]);
    root.appendChild(h('div', { class: 'pick-back', onpointerdown: hd.cancel }));
    root.appendChild(card);
    root.hidden = false;
  }
  function closePick(root) { clear(root); root.hidden = true; }

  // ---------- 離開對話框 ----------
  function leaveDialog(root, hd) {
    clear(root);
    var card = h('div', { class: 'leave-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': '離開遊戲' }, [
      h('h3', { text: '要先離開嗎？' }),
      h('p', { text: '進度會存起來，下次在開場按「繼續上次的樹」就能接著玩。' }),
      h('div', { class: 'leave-acts' }, [
        h('button', { type: 'button', class: 'btn primary big-btn', id: 'leave-save', text: '存檔並回到開場', onclick: hd.save }),
        h('button', { type: 'button', class: 'btn', id: 'leave-stay', text: '繼續玩', onclick: hd.stay })
      ])
    ]);
    root.appendChild(card); root.hidden = false;
    var b = $('leave-stay'); if (b) b.focus();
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
  // 「剪下浮字／提示列」用的一句話：正分加剪法名稱，扣分只寫符號與數字（符號一定顯示，不只靠顏色）
  function ratingLine(rt, modeName) {
    if (!rt) return '';
    var sign = rt.pts >= 0 ? '+' : '−';
    return (rt.pts > 0 && modeName ? modeName + '　' : '') + sign + Math.abs(rt.pts) + ' ' + rt.label;
  }
  function cutNoteLine(n) { return n.name + '　' + (n.rating ? ratingLine(n.rating, n.modeName) : n.modeName || ''); }
  function itemText(it) {
    var mx = OC.score.cfg.cond.each;
    return it.label + ' ' + it.pts + '/' + mx + (it.value ? ' ' + it.value : '');
  }
  // 剪枝分最多只算 4 刀：還差幾根剪對的才拿滿（不要說「還有 15 根沒剪」讓人覺得剪不完）
  function needMore(dt) {
    var cfg = OC.score.cfg.year, units = (dt.good || 0) * cfg.goodUnit + (dt.ok || 0) * cfg.okUnit;
    var need = Math.min(dt.remaining || 0, Math.ceil((dt.target || 0) * cfg.goodUnit - units));
    return need > 0 && !dt.over ? need : 0;
  }
  function yearHints(pt) {
    var out = [], dt = pt.detail || {}, nm = needMore(dt);
    if (nm > 0) out.push('再剪對 ' + nm + ' 根該處理的枝，剪枝分就拿滿了');
    if (dt.over) out.push('剪太多，剪枝分打對折');
    if (dt.penalty > 0) out.push('剪掉了不該剪的枝，扣 ' + dt.penalty + ' 分');
    return out;
  }
  function yearCard(root, d, hd) {
    clear(root);
    var pt = d.points, N = pt ? pt.total : d.harvest;
    var big = h('span', { class: 'yc-num num', text: '0' });
    var badges = h('div', { class: 'yc-badges' }, d.badges.map(function (b) {
      return h('div', { class: 'badge' + (b.good === true ? ' good' : (b.good === false ? ' bad' : '')) }, [svg('0 0 24 24', BADGE_ICO[b.key], 'bd-ico', 22), h('span', { text: b.label }), h('b', { text: b.dir === 'up' ? '▲ 變多' : '▼ 變少' })]);
    }));
    var detailKids = [];
    if (d.note) detailKids.push(h('p', { class: 'yc-note', text: d.note }));
    if (pt) {
      detailKids.push(h('h4', { class: 'yc-h', text: '這個冬天的每一刀' }));
      if (d.cuts && d.cuts.length) detailKids.push(h('ul', { class: 'yc-cuts' }, d.cuts.map(function (n) { return h('li', { text: cutNoteLine(n) }); })));
      else detailKids.push(h('p', { class: 'muted', text: '這個冬天沒有修剪。' }));
    }
    detailKids.push(h('h4', { class: 'yc-h', text: '十項指標' }));
    detailKids.push(metricRows(d.metrics, d.prevMetrics));
    var detail = h('div', { class: 'yc-detail', id: 'yc-detail', hidden: '' }, detailKids);
    var acts = [h('button', { type: 'button', class: 'btn primary big-btn', id: 'yc-next', text: d.nextLabel, onclick: hd.next })];
    acts.push(h('button', { type: 'button', class: 'btn', id: 'yc-detail-btn', text: '看細節', onclick: function () { var x = $('yc-detail'); x.hidden = !x.hidden; this.textContent = x.hidden ? '看細節' : '收起'; } }));
    var top;
    if (pt) {
      top = [
        h('div', { class: 'yc-line' }, [h('span', { text: '今年' }), big, h('span', { text: '分' }), h('small', { class: 'yc-of', text: '/ ' + pt.max })]),
        h('div', { class: 'yc-sub', id: 'yc-sub', text: '剪枝 ' + pt.skill + '/' + pt.skillMax + '　樹況 ' + pt.cond + '/' + pt.condMax }),
        h('div', { class: 'yc-tags' }, pt.items.map(function (it) { return h('span', { class: 'ytag t' + (it.pts >= 4 ? 'hi' : (it.pts >= 2 ? 'mid' : 'lo')), text: itemText(it) }); })),
        yearHints(pt).length ? h('div', { class: 'yc-hints' }, yearHints(pt).map(function (t) { return h('p', { text: '△ ' + t }); })) : null,
        h('p', { class: 'yc-harvest', text: '收成 ' + d.harvest + ' 顆茶果' }),
        d.budSide ? h('div', { class: 'yc-sides', id: 'yc-sides' }, [h('b', { text: '夏天花芽' })].concat(SIDES.map(function (k) { return h('span', { text: SIDE_NAME[k] + ' ' + d.budSide[k] }); }))) : null
      ];
    } else {
      top = [h('div', { class: 'yc-line' }, [h('span', { text: '今年收成' }), big, h('span', { text: '顆茶果' })])];
    }
    var card = h('div', { class: 'ycard', role: 'dialog', 'aria-label': '年度小卡' }, [h('div', { class: 'yc-kicker', text: '第 ' + d.year + ' 年' })].concat(top, [
      badges, detail, h('div', { class: 'yc-actions' }, acts),
      d.tutorial ? null : h('button', { type: 'button', class: 'linkish', id: 'yc-retry', text: '重剪這個冬天', onclick: hd.retry })
    ]));
    root.appendChild(h('div', { class: 'card-back' }, [card]));
    root.hidden = false;
    var t0 = performance.now(), red = false;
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
    var bars;
    if (d.yearPts) bars = h('div', { class: 'fc-bars', id: 'fc-bars', role: 'img', 'aria-label': '每年得分' }, d.yearPts.map(function (y) {
      return h('div', { class: 'fc-bar' }, [h('i', { style: 'height:' + Math.max(6, Math.round(y.pts / y.max * 54)) + 'px' }), h('span', { class: 'num', text: String(y.pts) })]);
    }));
    else {
      var mx = Math.max.apply(null, d.harvests.concat([1]));
      bars = h('div', { class: 'fc-bars', id: 'fc-bars', role: 'img', 'aria-label': '五年收成' }, d.harvests.map(function (v) {
        return h('div', { class: 'fc-bar' }, [h('i', { style: 'height:' + Math.max(6, Math.round(v / mx * 54)) + 'px' }), h('span', { class: 'num', text: String(Math.round(v)) })]);
      }));
    }
    var msg = h('p', { class: 'ex-msg', id: 'final-img-msg', role: 'status', hidden: '' });
    var card = h('div', { class: 'fcard', role: 'dialog', 'aria-label': '五年結算' }, [
      h('div', { class: 'yc-kicker', text: d.scn + ' · ' + d.diff }),
      stars,
      h('div', { class: 'fc-score num', id: 'fc-score', text: String(d.score) }),
      h('div', { class: 'fc-of', text: '/ 100 分' }),
      h('div', { class: 'fc-title', id: 'fc-title', text: d.title }),
      d.isNew ? h('div', { class: 'fc-new', text: '新紀錄' }) : (d.best != null ? h('div', { class: 'fc-best num', text: '最佳 ' + d.best }) : null),
      d.yearPts ? h('div', { class: 'fc-cap', text: '每年得分（滿分 ' + d.yearPts[0].max + '）' }) : h('div', { class: 'fc-cap', text: '舊版紀錄：沿用舊算法，下方為每年收成' }),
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
      var pt = rec.points || null, tryNext = null;
      if (pt) {
        var dt = pt.detail || {};
        tryNext = needMore(dt) > 0 ? '下次再多剪對 ' + needMore(dt) + ' 根該處理的枝，剪枝分就能拿滿。' : (dt.over ? '剪太多了，剪掉的葉別超過建議的比例。' : (dt.penalty > 0 ? '有幾刀剪到不該剪的枝，下次先看說明再剪。' : '這一年處理得很好。'));
      }
      return { year: rec.year, harvest: rec.harvest, did: did, pts: pt, cuts: rec.cutNotes || null, tryNext: tryNext, resp: texts.map(function (t) { return t.text; }), learn: rule ? { title: rule.topic, text: rule.response } : null };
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
      detail.appendChild(h('h3', { text: '第 ' + y.year + ' 年　' + (y.pts ? y.pts.total + ' 分' : '— 分') }));
      detail.appendChild(h('h3', { text: '第 ' + y.year + ' 年冬，你做了什麼' }));
      detail.appendChild(h('p', { class: 'rv-p', text: y.did }));
      if (y.pts) {
        if (y.cuts && y.cuts.length) detail.appendChild(h('ul', { class: 'yc-cuts' }, y.cuts.map(function (n) { return h('li', { text: cutNoteLine(n) }); })));
        detail.appendChild(h('p', { class: 'rv-p' }, [h('b', { text: '剪枝 ' + y.pts.skill + '/' + y.pts.skillMax + '　樹況 ' + y.pts.cond + '/' + y.pts.condMax })]));
        detail.appendChild(h('div', { class: 'yc-tags' }, y.pts.items.map(function (it) { return h('span', { class: 'ytag t' + (it.pts >= 4 ? 'hi' : (it.pts >= 2 ? 'mid' : 'lo')), text: itemText(it) }); })));
      } else detail.appendChild(h('p', { class: 'muted', text: '舊版紀錄，沒有這一年的分數。' }));
      detail.appendChild(h('h3', { text: '隔年樹怎麼回應' }));
      (y.resp.length ? y.resp : ['樹照著自己的節奏長。']).forEach(function (t) { detail.appendChild(h('p', { class: 'rv-p', text: t })); });
      if (y.tryNext) detail.appendChild(h('p', { class: 'rv-p rv-try' }, [h('b', { text: '下次可以試試　' }), y.tryNext]));
      if (y.learn) detail.appendChild(h('div', { class: 'rv-learn' }, [h('div', { class: 'rv-learn-k', text: '學到的事 · ' + y.learn.title }), h('p', { text: y.learn.text })]));
    }
    d.years.forEach(function (y, i) {
      var th = d.thumbs[y.year] ? h('img', { src: d.thumbs[y.year], alt: '第 ' + y.year + ' 年的樹', width: '96', height: '120' }) : h('div', { class: 'rv-ph' }, [flowerSVG(36)]);
      var b = h('button', { type: 'button', class: 'rv-cell', role: 'tab', 'data-year': y.year, 'aria-selected': 'false' }, [th, h('span', { class: 'rv-y', text: '第 ' + y.year + ' 年' }), h('span', { class: 'rv-h num', text: y.pts ? y.pts.total + ' 分' : y.harvest + ' 顆' })]);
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
    var rows = [h('div', { class: 'menu-head' }, [h('b', { text: '選單' }), h('button', { type: 'button', class: 'btn menu-x', 'aria-label': '關閉選單', text: '關閉', onclick: hd.close })])];
    if (hd.inGame) rows.push(h('button', { type: 'button', class: 'menu-row', id: 'mn-home', text: '回到開場', onclick: hd.home }));
    rows.push(h('button', { type: 'button', class: 'menu-row', id: 'mn-tutorial', text: '再看一次教學', onclick: hd.tutorial }));
    rows.push(h('a', { class: 'menu-row', href: '#guide', id: 'mn-guide', text: '手冊' }));
    rows.push(h('a', { class: 'menu-row', href: '#notes', id: 'mn-notes', text: '研究筆記' }));
    var bigRow = h('button', { type: 'button', class: 'menu-row sw', id: 'mn-big', role: 'switch', 'data-k': 'big', 'aria-checked': String(!!hd.big()) }, [h('span', { text: '大字模式' }), h('i', { class: 'sw-knob' })]);
    bigRow.addEventListener('click', function () { hd.toggleBig(); bigRow.setAttribute('aria-checked', String(!!hd.big())); });
    rows.push(h('div', { class: 'menu-sec', text: '顯示' }));
    rows.push(bigRow);
    rows.push(h('div', { class: 'menu-sec', text: '聲音' }));
    rows.push(sw('背景音樂', 'music')); rows.push(sw('環境音', 'ambient')); rows.push(sw('音效', 'sfx'));
    rows.push(h('div', { class: 'menu-sec', text: '其他' }));
    rows.push(h('a', { class: 'menu-row', href: '../index.html', id: 'mn-site', text: '回到好油品味' }));
    el.appendChild(h('div', { class: 'menu-box', role: 'dialog', 'aria-label': '選單' }, rows));
  }

  OC.ui = {
    renderLightCard: renderLightCard, siteLabel: siteLabel,
    init: init, h: h, $: $, clear: clear, svg: svg, flowerSVG: flowerSVG, soundIcon: soundIcon, handSVG: handSVG, DIFF: DIFF, SCN_LABEL: SCN_LABEL,
    renderHome: renderHome, updateStateBar: updateStateBar, describeBranch: describeBranch, renderInfo: renderInfo, renderPick: renderPick, closePick: closePick, branchLine: branchLine, densText: densText, judge: judge, cutStats: cutStats, lossLimit: lossLimit, actCandidates: actCandidates, pullbackT: pullbackT, leaveDialog: leaveDialog, buildBadges: buildBadges, firstSentence: firstSentence,
    yearCard: yearCard, ratingLine: ratingLine, cutNoteLine: cutNoteLine, closeCard: closeCard, finalCard: finalCard, reviewData: reviewData, renderReview: renderReview, renderMenu: renderMenu,
    renderNotes: renderNotes, renderGuide: renderGuide, isCandidate: isCandidate, keepScaffolds: keepScaffolds, hintCandidates: hintCandidates, drawChart: drawChart
  };
})();

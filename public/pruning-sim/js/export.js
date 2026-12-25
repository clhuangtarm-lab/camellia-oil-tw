(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var RULES = null;

  function setRules(r) { RULES = r; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { d = d || new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function scenarioShort(id) {
    var sc = OC.scenarios && OC.scenarios.find(id);
    return sc ? sc.short : String(id || '');
  }

  // ---------- CSV ----------
  function cell(v) {
    if (v == null) return '';
    if (typeof v === 'number') return isFinite(v) ? String(v) : '';
    var s = String(v);
    if (s === 'NaN' || s === 'undefined' || s === 'null') return '';
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function num(v, digits) {
    if (typeof v !== 'number' || !isFinite(v)) return '';
    var k = Math.pow(10, digits || 0);
    return Math.round(v * k) / k;
  }
  function csvText(tree) {
    var metrics = RULES.metrics;
    var head = ['情境', '亂數種子', '年', '修剪次數', '疏剪', '短截', '活葉損失(%)', '風險分級', '新梢', '徒長枝', '開花', '結實', '採收(相對)', '樹高(公分)']
      .concat(metrics.map(function (m) { return m.name; }), ['剪枝分', '樹況分', '年度得分', '園地朝向', '向陽側花芽', '背陽側花芽', '內膛花芽']);
    var sc = OC.scenarios.find(tree.scenarioId);
    var rows = [head];
    (tree.history || []).forEach(function (r) {
      var thin = typeof r.thinN === 'number' ? r.thinN : null, headN = typeof r.headN === 'number' ? r.headN : null;
      var cut = typeof r.cutRatio === 'number' && isFinite(r.cutRatio) ? r.cutRatio : null;
      var tier = cut == null ? '' : OC.metrics.leafLossTier(cut).label;
      var row = [
        sc ? sc.name : tree.scenarioId, tree.seed, r.year,
        thin != null && headN != null ? thin + headN : '', thin, headN,
        cut == null ? '' : num(cut * 100, 1), tier,
        r.newShoots, r.waterSprouts, r.flowers, r.set, num(r.harvest, 1), r.height
      ];
      metrics.forEach(function (m) { row.push(r.metrics ? num(r.metrics[m.key], 1) : ''); });
      if (r.points) row.push(r.points.skill, r.points.cond, r.points.total); else row.push('—', '—', '—');
      row.push(OC.ui && OC.ui.siteLabel ? OC.ui.siteLabel(tree.site) : (tree.site || 'flat'));
      if (r.budSide) row.push(r.budSide.s, r.budSide.n, r.budSide['in']); else row.push('', '', '');
      rows.push(row);
    });
    return '﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
  }

  // ---------- 備份 ----------
  function backupText(saveObj) {
    return JSON.stringify({ app: 'oc-pruning-sim', format: 1, exportedAt: new Date().toISOString(), save: saveObj }, null, 1);
  }
  // 回傳 { ok:true, save } 或 { ok:false, error }
  function parseBackup(text) {
    var o;
    try { o = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) {
      return { ok: false, error: '這個檔案不是有效的 JSON，讀不出內容。請選擇由本頁「下載備份（JSON）」產生的檔案。' };
    }
    if (!o || typeof o !== 'object' || o.app !== 'oc-pruning-sim') {
      return { ok: false, error: '這不是油茶五年計畫的備份檔（缺少 app 標記）。請選擇由本頁「下載備份（JSON）」產生的 .json 檔，而不是 CSV 表格。' };
    }
    if (o.format !== 1) {
      return { ok: false, error: '備份格式為 ' + o.format + '，這個版本只能讀取格式 1。請用產生備份的同一版網頁開啟，或重新下載備份。' };
    }
    var s = o.save;
    if (!s || typeof s !== 'object') return { ok: false, error: '備份檔裡沒有存檔內容（save）。請重新下載一份備份再試。' };
    var sc = RULES.scenarios.filter(function (x) { return x.id === s.scenarioId; })[0];
    if (!sc) return { ok: false, error: '備份裡的情境「' + s.scenarioId + '」在這個版本找不到。請改用同一版網頁匯入。' };
    var t = s.tree;
    if (!t || typeof t !== 'object' || !Array.isArray(t.branches) || !t.branches.length || !Array.isArray(t.history)) {
      return { ok: false, error: '備份裡的樹資料不完整（缺少枝條或逐年紀錄）。檔案可能被編輯過或下載到一半，請重新下載備份。' };
    }
    if (t.scenarioId !== s.scenarioId) return { ok: false, error: '備份裡的情境與樹資料不一致，檔案可能被編輯過。請重新下載備份。' };
    if (typeof t.year !== 'number' || typeof t.seed !== 'number') return { ok: false, error: '備份裡的樹資料缺少年份或種子。請重新下載備份。' };
    try {
      var tree = OC.tree.fromJSON(JSON.parse(JSON.stringify(t)));
      OC.tree.recompute(tree);
      OC.metrics.computeLight(tree);
    } catch (e) {
      return { ok: false, error: '備份裡的樹資料讀不進來（' + (e && e.message ? e.message : '格式錯誤') + '）。請重新下載備份。' };
    }
    return { ok: true, save: { scenarioId: s.scenarioId, seed: typeof s.seed === 'number' ? s.seed : t.seed, tree: t, finished: !!s.finished } };
  }

  // ---------- 下載 ----------
  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); }, 1500);
  }
  function downloadCsv(tree) {
    download(new Blob([csvText(tree)], { type: 'text/csv;charset=utf-8' }), '油茶五年計畫_' + scenarioShort(tree.scenarioId) + '_' + ymd() + '.csv');
  }
  function downloadBackup(saveObj) {
    download(new Blob([backupText(saveObj)], { type: 'application/json;charset=utf-8' }), '油茶五年計畫_備份_' + ymd() + '.json');
  }

  // ---------- 結果圖 ----------
  var C = {
    bg: '#FBF7EA', paper: '#FFFDF6', green: '#4F6B3A', greenDeep: '#3A5128', oil: '#E9B83A', bark: '#7A5638', leaf: '#8FB069',
    ink: '#2A2A22', soft: '#5C5648', line: '#E5DEC4'
  };
  var SERIF = '"Noto Serif TC","Source Han Serif TC","PingFang TC","Songti TC",serif';
  var SANS = '"Noto Sans TC","Source Han Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
  var MONO = '"JetBrains Mono",Menlo,ui-monospace,monospace';
  // 供 OC.render 的離屏繪製使用的固定淺色配色（同 css :root）
  var TREE_COLORS = {
    bg: C.bg, surface: C.paper, ink: C.ink, muted: C.soft, line: C.line, leaf: C.greenDeep, 'leaf-2': C.green, shoot: C.leaf, bark: C.bark,
    oil: C.oil, 'oil-ink': C.bark, petal: '#ffffff', stamen: C.oil, fruit: C.bark, warn: '#B5532F', ok: '#5E8A3A', sky: '#F4EED9', soil: '#DCC7A4',
    'font-body': SANS, 'font-data': MONO
  };

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  var NO_LINE_START = '，。、；：！？）」』》,.;:!?)';
  // 逐字換行（中文）；回傳實際畫出的行數。超過 maxLines 時最後一行以 … 收尾。
  function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
    var lines = [], line = '', i, ch;
    text = String(text == null ? '' : text);
    for (i = 0; i < text.length; i++) {
      ch = text[i];
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      if (line && ctx.measureText(line + ch).width > maxW) {
        if (NO_LINE_START.indexOf(ch) >= 0 && line.length > 1) { lines.push(line.slice(0, -1)); line = line.slice(-1) + ch; }
        else { lines.push(line); line = ch === ' ' ? '' : ch; }
      } else line += ch;
    }
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    lines.forEach(function (l, k) { ctx.fillText(l, x, y + k * lineH); });
    return lines.length;
  }

  function loadFonts() {
    var specs = ['700 40px "Noto Serif TC"', '600 40px "Noto Serif TC"', '400 20px "Noto Sans TC"', '500 20px "Noto Sans TC"', '700 20px "Noto Sans TC"', '500 20px "JetBrains Mono"'];
    var sample = '油茶五年計畫甲乙丙丁0123456789';
    var ps = [];
    try { specs.forEach(function (f) { ps.push(document.fonts.load(f, sample).catch(function () { })); }); } catch (e) { }
    var ready = document.fonts && document.fonts.ready ? document.fonts.ready.catch(function () { }) : Promise.resolve();
    return Promise.all(ps).then(function () { return ready; });
  }

  function buildResultCanvas(tree, fin) {
    var review = OC.metrics.finalReview(tree);
    var legacy = !fin || fin.legacy;
    var sc = OC.scenarios.find(tree.scenarioId);
    var W = 1080, H = 1350, M = 60;
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var hs = tree.history || [];

    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';

    // 頂部
    ctx.fillStyle = C.greenDeep; ctx.font = '700 56px ' + SERIF;
    ctx.fillText('油茶五年計畫', M, 98);
    ctx.fillStyle = C.soft; ctx.font = '500 28px ' + SANS;
    ctx.fillText(sc ? sc.name : '', M, 146, 680);
    var pill = '第 5 年', pw;
    ctx.font = '700 28px ' + SANS; pw = ctx.measureText(pill).width + 40;
    ctx.fillStyle = C.oil; rrect(ctx, W - M - pw, 62, pw, 50, 25); ctx.fill();
    ctx.fillStyle = C.bark; ctx.textAlign = 'center'; ctx.fillText(pill, W - M - pw / 2, 97); ctx.textAlign = 'left';
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, 178); ctx.lineTo(W - M, 178); ctx.stroke();

    // 左：樹側視圖
    var tx = M, ty = 204, tw = 528, th = 576;
    var tcv = document.createElement('canvas');
    var renderer = OC.render.create(tcv, { size: { w: tw, h: th }, colors: TREE_COLORS });
    renderer.draw(tree, { view: 'side', overlay: 'none', time: 0 });
    ctx.save(); rrect(ctx, tx, ty, tw, th, 16); ctx.clip(); ctx.drawImage(tcv, tx, ty); ctx.restore();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; rrect(ctx, tx, ty, tw, th, 16); ctx.stroke();
    var ht = OC.tree.height(tree), tier = OC.metrics.heightTier(ht);
    ctx.fillStyle = C.soft; ctx.font = '400 21px ' + SANS;
    ctx.fillText('第 5 年冬　樹高 ' + Math.round(ht) + ' 公分 · ' + tier.label, tx + 4, ty + th + 32, tw - 8);

    // 右：等第與指標
    var rx = tx + tw + 32, rw = W - M - rx;
    ctx.fillStyle = C.paper; rrect(ctx, rx, ty, rw, 196, 16); ctx.fill();
    ctx.strokeStyle = C.line; rrect(ctx, rx, ty, rw, 196, 16); ctx.stroke();
    var sc100 = legacy ? review.score : fin.score, ttl = legacy ? review.grade : fin.title;
    ctx.fillStyle = C.green; ctx.textAlign = 'center';
    if (legacy) { ctx.font = '700 132px ' + SERIF; ctx.fillText(review.grade, rx + 78, ty + 140); }
    else { ctx.font = '700 54px ' + SERIF; ctx.fillText(ttl.slice(0, 2), rx + 78, ty + 90); ctx.fillText(ttl.slice(2), rx + 78, ty + 152); }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink; ctx.font = '500 50px ' + MONO;
    ctx.fillText(sc100 + ' 分', rx + 160, ty + 76, rw - 176);
    ctx.fillStyle = C.bark; ctx.font = '700 24px ' + SANS;
    wrapText(ctx, legacy ? review.label : '滿分 100 分', rx + 160, ty + 118, rw - 176, 30, 2);
    ctx.fillStyle = C.soft; ctx.font = '400 18px ' + SANS;
    ctx.fillText(legacy ? '舊版紀錄　五年平均 ' + review.avg + '　最後一年 ' + review.lastScore : '五年累計，依每一刀與年底樹況計分', rx + 160, ty + 170, rw - 176);

    var my = ty + 196 + 40;
    ctx.fillStyle = C.soft; ctx.font = '500 19px ' + SANS; ctx.fillText('五年平均指標（0–100）', rx, my);
    var rowH = 33, rowY = my + 22;
    RULES.metrics.forEach(function (m, i) {
      var v = Math.max(0, Math.min(100, review.avgMetrics[m.key] || 0)), y = rowY + i * rowH, nameW = 118, valW = 44;
      ctx.fillStyle = C.ink; ctx.font = '400 19px ' + SANS; ctx.fillText(m.name, rx, y + 20, nameW);
      var bx = rx + nameW + 8, bw = rw - nameW - valW - 16;
      ctx.fillStyle = C.line; rrect(ctx, bx, y + 7, bw, 14, 7); ctx.fill();
      if (v > 0) { ctx.fillStyle = v >= 60 ? C.green : C.leaf; rrect(ctx, bx, y + 7, Math.max(14, bw * v / 100), 14, 7); ctx.fill(); }
      ctx.fillStyle = C.ink; ctx.font = '500 19px ' + MONO; ctx.textAlign = 'right'; ctx.fillText(String(Math.round(v)), rx + rw, y + 21); ctx.textAlign = 'left';
    });

    // 五年採收量
    var cy = 884;
    ctx.fillStyle = C.greenDeep; ctx.font = '700 26px ' + SERIF; ctx.fillText(legacy ? '五年採收量（相對）' : '每年得分（滿分 20）', M, cy);
    var ch = 138, base = cy + 28 + ch, area = W - 2 * M;
    var vals = hs.slice(0, 5).map(function (r) { return legacy ? (typeof r.harvest === 'number' && isFinite(r.harvest) ? r.harvest : 0) : (r.points ? r.points.total : 0); });
    var maxV = legacy ? Math.max.apply(null, vals.concat([1])) : 20;
    var slot = area / 5, bw2 = Math.min(110, slot - 40);
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, base + 0.5); ctx.lineTo(W - M, base + 0.5); ctx.stroke();
    vals.forEach(function (v, i) {
      var bh = Math.max(4, (ch - 30) * v / maxV), x = M + slot * i + (slot - bw2) / 2;
      ctx.fillStyle = C.oil; rrect(ctx, x, base - bh, bw2, bh, 6); ctx.fill();
      ctx.fillStyle = C.bark; ctx.font = '500 20px ' + MONO; ctx.textAlign = 'center';
      ctx.fillText(String(Math.round(v * 10) / 10), x + bw2 / 2, base - bh - 8);
      ctx.fillStyle = C.soft; ctx.font = '400 19px ' + SANS; ctx.fillText('第 ' + (i + 1) + ' 年', x + bw2 / 2, base + 28);
    });
    ctx.textAlign = 'left';

    // 優點與可改進
    var by = 1100, bh2 = 128, colW = (area - 32) / 2;
    [['做得好的地方', review.strengths[0] ? review.strengths[0].text : '這五年沒有特別突出的項目。', C.green, M],
     ['可以再改進', review.improvements[0] ? review.improvements[0].text : '沒有明顯落後的項目。', C.bark, M + colW + 32]].forEach(function (b) {
      ctx.fillStyle = C.paper; rrect(ctx, b[3], by, colW, bh2, 12); ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 2; rrect(ctx, b[3], by, colW, bh2, 12); ctx.stroke();
      ctx.fillStyle = b[2]; rrect(ctx, b[3], by, 8, bh2, 4); ctx.fill();
      ctx.font = '700 20px ' + SANS; ctx.fillText(b[0], b[3] + 26, by + 34);
      ctx.fillStyle = C.ink; ctx.font = '400 19px ' + SANS;
      wrapText(ctx, b[1], b[3] + 26, by + 64, colW - 46, 27, 2);
    });

    // 底部
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, 1252); ctx.lineTo(W - M, 1252); ctx.stroke();
    ctx.fillStyle = C.soft; ctx.font = '400 15px ' + SANS;
    wrapText(ctx, RULES.meta.disclaimer, M, 1278, area, 22, 3);
    ctx.fillStyle = C.green; ctx.font = '700 18px ' + SANS; ctx.textAlign = 'right';
    ctx.fillText('好油品味國產油茶資訊網', W - M, 1334);
    ctx.textAlign = 'left';
    return cv;
  }

  function resultBlob(tree, fin) {
    return loadFonts().then(function () {
      var cv = buildResultCanvas(tree, fin);
      return new Promise(function (res, rej) {
        cv.toBlob(function (b) { b ? res(b) : rej(new Error('toBlob 失敗')); }, 'image/png');
      });
    });
  }
  function downloadResult(tree, fin) {
    return resultBlob(tree, fin).then(function (b) {
      download(b, '油茶五年計畫_結果_' + scenarioShort(tree.scenarioId) + '_' + ymd() + '.png');
    });
  }

  OC.exporter = {
    setRules: setRules, csvText: csvText, backupText: backupText, parseBackup: parseBackup, downloadCsv: downloadCsv,
    downloadBackup: downloadBackup, downloadResult: downloadResult, wrapText: wrapText, cell: cell
  };
  if (typeof module !== 'undefined') module.exports = OC.exporter;
})();

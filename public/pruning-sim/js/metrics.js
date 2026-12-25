(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var RULES = null;
  // 評分換算常數（C 層：原型假設，待校準）
  var C = {
    lightFull: 0.75, denseLeaf: 1.5, denseFull: 0.6, cvFull: 1, dev: 1, leafFull: 1.1,
    underSlope: 50, overSlope: 200, potRef: 0.8, stabCv: 0.8, stabDefault: 60,
    pestClosure: 0.6, pestWeak: 0.4, pestWeakFull: 0.3, innerFrac: 0.5, innerWeight: 2,
    densityBreaks: [0.7, 0.5, 0.35]
  };
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
  function setRules(r) { RULES = r; }
  function P() { return OC.P; }

  function computeLight(tree) {
    var p = P(), a = p.algo, V = a.voxel.value, R = a.lightRadius.value, norm = a.lightNorm.value, k = p.light.k.value, edge = a.lightEdge.value;
    var cols = new Map(), vox = new Map();
    function vkey(ix, iy) { return (ix + 2048) * 4096 + (iy + 2048); }
    var pts = [];
    tree.branches.forEach(function (b) {
      var live = b.leaf > 0 && b.health !== 'dead';
      var ps = [b.p1, { x: (b.p0.x + b.p1.x) / 2 + (b.p1.x - b.p0.x) / 4, y: (b.p0.y + b.p1.y) / 2 + (b.p1.y - b.p0.y) / 4, z: (b.p0.z + b.p1.z) / 2 + (b.p1.z - b.p0.z) / 4 }];
      var rec = { b: b, ix: Math.floor(b.p1.x / V), iy: Math.floor(b.p1.y / V), iz: Math.floor(b.p1.z / V) };
      pts.push(rec);
      if (!live) return;
      for (var i = 0; i < 2; i++) {
        var ix = Math.floor(ps[i].x / V), iy = Math.floor(ps[i].y / V), iz = Math.floor(ps[i].z / V);
        var key = vkey(ix, iy);
        var col = cols.get(key);
        if (!col) { col = {}; cols.set(key, col); }
        col[iz] = (col[iz] || 0) + b.leaf / 2;
        var vk = key + ':' + iz;
        vox.set(vk, (vox.get(vk) || 0) + b.leaf / 2);
      }
    });
    var colArr = new Map();
    cols.forEach(function (col, key) {
      var arr = Object.keys(col).map(function (z) { return [+z, col[z]]; });
      colArr.set(key, arr);
    });
    var offs = [];
    var n = Math.ceil(R / V);
    for (var dx = -n; dx <= n; dx++) for (var dy = -n; dy <= n; dy++) {
      if (Math.sqrt(dx * dx + dy * dy) * V <= R) offs.push([dx, dy]);
    }
    var crownR = 1;
    pts.forEach(function (r) {
      if (r.b.leaf > 0 && r.b.health !== 'dead') {
        var h = Math.sqrt(r.b.p1.x * r.b.p1.x + r.b.p1.y * r.b.p1.y);
        if (h > crownR) crownR = h;
      }
    });
    // 向陽：太陽在南邊（世界座標 -x），光線從南方斜照。直射光沿著往南傾斜的路徑找遮蔭，散射光看正上方。
    var sun = p.sun, tilt = Math.tan(sun.tilt.value * Math.PI / 180), share = sun.directShare.value, sideGain = sun.sideGain.value, site = siteFactor(tree), topZ = 0;
    colArr.forEach(function (arr) { for (var q = 0; q < arr.length; q++) if (arr[q][0] > topZ) topZ = arr[q][0]; });
    var maxShift = Math.ceil(topZ * tilt), R2 = (R / V) * (R / V);
    function sunShade(r) {
      var s = 0;
      for (var dx = -n - maxShift; dx <= n; dx++) for (var dy = -n; dy <= n; dy++) {
        var arr = colArr.get(vkey(r.ix + dx, r.iy + dy)); if (!arr) continue;
        for (var j = 0; j < arr.length; j++) {
          var up = arr[j][0] - r.iz; if (up < 0) continue;
          var ox = dx + up * tilt; if (ox * ox + dy * dy > R2 + 1e-6) continue;
          s += up === 0 ? arr[j][1] * 0.5 : arr[j][1];
        }
      }
      return s;
    }
    pts.forEach(function (r) {
      var S = 0;
      for (var i = 0; i < offs.length; i++) {
        var arr = colArr.get(vkey(r.ix + offs[i][0], r.iy + offs[i][1]));
        if (!arr) continue;
        for (var j = 0; j < arr.length; j++) {
          if (arr[j][0] > r.iz) S += arr[j][1];
          else if (arr[j][0] === r.iz) S += arr[j][1] * 0.5;
        }
      }
      S = (1 - share) * S + share * sunShade(r);
      if (r.b.leaf > 0 && r.b.health !== 'dead') S -= r.b.leaf * 0.5;
      if (S < 0) S = 0;
      var base = Math.exp(-k * S / norm);
      var rc = Math.sqrt(r.b.p1.x * r.b.p1.x + r.b.p1.y * r.b.p1.y);
      var toSouth = rc > 1 ? -r.b.p1.x / rc : 0; // 1＝正南、-1＝正北
      r.b.light = clamp(base * (1 + edge * rc / crownR * (1 + sideGain * toSouth)) * site, 0, 1);
    });
    var occ = 0, dense = 0;
    vox.forEach(function (v) { occ++; if (v > C.denseLeaf) dense++; });
    tree.stats = { crownR: crownR, denseFrac: occ ? dense / occ : 0 };
    return tree;
  }

  // 園地向陽程度：平地 1、向陽坡略高、背陽坡較低（模擬假設）
  function siteFactor(tree) { var s = P().sun; return tree.site === 'sunny' ? s.siteSunny.value : (tree.site === 'shade' ? s.siteShade.value : 1); }
  var topKey = null, topVal = 0;
  function topZ(tree) { // 同一棵樹、同樣枝數時沿用，避免每根枝都重算
    var k = tree.branches, n = k.size;
    if (topKey && topKey.k === k && topKey.n === n && topKey.y === tree.year && topKey.s === tree.season && topKey.l === tree.log.length) return topVal;
    topVal = OC.tree.height(tree); topKey = { k: k, n: n, y: tree.year, s: tree.season, l: tree.log.length }; return topVal;
  }
  // 一根枝在樹冠的哪一側：'in' 內膛、's' 向陽側（南半邊）、'n' 背陽側（北半邊）
  function sideOf(tree, b) {
    var R = (tree.stats && tree.stats.crownR) || 1, r = Math.sqrt(b.p1.x * b.p1.x + b.p1.y * b.p1.y);
    if (r < R * C.innerFrac && b.p1.z < topZ(tree) * 0.7) return 'in'; // 中央頂端照得到光，不算內膛
    return b.p1.x <= 0 ? 's' : 'n';
  }
  // 三個部位的平均受光（0–1，沒有枝葉時為 null）
  function sideLight(tree) {
    var o = { s: [0, 0], n: [0, 0], 'in': [0, 0] };
    leafy(tree).forEach(function (b) { var k = o[sideOf(tree, b)], w = Math.max(0.2, b.leaf); k[0] += b.light * w; k[1] += w; });
    function v(k) { return o[k][1] ? o[k][0] / o[k][1] : null; }
    return { s: v('s'), n: v('n'), 'in': v('in') };
  }

  // 剪下這一刀以後，三個部位的受光（在複本上試剪，不動原樹）
  function lightAfterCut(tree, id, t) {
    var c = OC.tree.clone(tree), r = OC.tree.cut(c, id, t); if (!r || r.ok === false) return null;
    OC.tree.recompute(c); computeLight(c); return sideLight(c);
  }

  function leafy(tree) {
    var out = [];
    tree.branches.forEach(function (b) { if (b.leaf > 0 && b.health !== 'dead' && b.order >= 2) out.push(b); });
    return out;
  }
  function meanLight(tree) {
    var R = (tree.stats && tree.stats.crownR) || 1, s = 0, w = 0;
    leafy(tree).forEach(function (b) {
      var r = Math.sqrt(b.p1.x * b.p1.x + b.p1.y * b.p1.y);
      var wt = r < R * C.innerFrac ? C.innerWeight : 1;
      s += b.light * wt; w += wt;
    });
    return w ? s / w : 1;
  }
  function innerLight(tree) {
    var R = (tree.stats && tree.stats.crownR) || 1, s = 0, n = 0;
    leafy(tree).forEach(function (b) {
      var r = Math.sqrt(b.p1.x * b.p1.x + b.p1.y * b.p1.y);
      if (r < R * C.innerFrac) { s += b.light; n++; }
    });
    return n ? s / n : null;
  }

  function scaffolds(tree) {
    var out = [];
    tree.branches.forEach(function (b) { if (b.order === 1 && b.kind === 'scaffold' && b.health !== 'dead') out.push(b); });
    return out;
  }
  function azimGapScore(list) {
    var n = list.length;
    if (n < 2) return 40;
    var az = list.map(function (b) { return b.azim; }).sort(function (x, y) { return x - y; });
    var ideal = 360 / n, dev = 0;
    for (var i = 0; i < n; i++) {
      var gap = i < n - 1 ? az[i + 1] - az[i] : az[0] + 360 - az[n - 1];
      dev += Math.abs(gap - ideal) / ideal;
    }
    return 100 * clamp(1 - dev / n * C.dev, 0, 1);
  }

  function interp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) { var a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
    }
    return pts[pts.length - 1][1];
  }
  function easeAt(z) {
    var ts = RULES.heightTiers.tiers;
    for (var i = 0; i < ts.length; i++) {
      if (z <= ts[i].max) {
        if (typeof ts[i].ease === 'number') return ts[i].ease;
        var lo = ts[i - 1].max, e = ts[i].ease;
        return e[0] + (e[1] - e[0]) * (z - lo) / (ts[i].max - lo);
      }
    }
    return ts[ts.length - 1].ease;
  }
  function leafLossTier(r) {
    var ts = RULES.leafLossTiers.tiers;
    for (var i = 0; i < ts.length; i++) if (r < ts[i].max) return ts[i];
    return ts[ts.length - 1];
  }
  function heightTier(z) {
    var ts = RULES.heightTiers.tiers;
    for (var i = 0; i < ts.length; i++) if (z <= ts[i].max) return ts[i];
    return ts[ts.length - 1];
  }

  function evaluate(tree) {
    var p = P(), sc = OC.scenarios.find(tree.scenarioId), ft = sc ? sc.formTarget : { type: 'round' };
    var m = {}, lv = leafy(tree), maxH = p.height.target.value;
    var ml = meanLight(tree);
    m.light = clamp(100 * ml / C.lightFull, 0, 100);
    m.airflow = clamp(100 * (1 - (tree.stats ? tree.stats.denseFrac : 0) / C.denseFull), 0, 100);
    // balance
    var sf = scaffolds(tree), cvScore = 40;
    if (sf.length >= 2) {
      var ls = sf.map(function (b) { return OC.tree.subtreeLeaf(tree, b.id); });
      var mean = ls.reduce(function (x, y) { return x + y; }, 0) / ls.length;
      var sd = Math.sqrt(ls.reduce(function (x, y) { return x + (y - mean) * (y - mean); }, 0) / ls.length);
      cvScore = mean > 0 ? 100 * clamp(1 - (sd / mean) / C.cvFull, 0, 1) : 0;
    }
    m.balance = 0.5 * cvScore + 0.5 * azimGapScore(sf);
    // vigor
    var total = OC.tree.totalLeaf(tree), nb = 0, healthy = 0;
    lv.forEach(function (b) { nb++; if (b.health === 'healthy') healthy++; });
    m.vigor = 100 * clamp(0.6 * clamp(total / (tree.baseLeaf * C.leafFull), 0, 1) + 0.4 * (nb ? healthy / nb : 0), 0, 1);
    // pruneIntensity
    m.pruneIntensity = interp(RULES.pruneModes[(sc && sc.pruneMode) || 'routine'].score, tree.lastCutRatio || 0);
    // fruitPotential
    var buds = 0, flowers = 0, fruits = 0, low = 0, all = 0;
    tree.branches.forEach(function (b) { buds += b.buds; });
    tree.flowersOpen.forEach(function (f) { if (tree.branches.has(f.branchId)) flowers += f.count; });
    tree.fruitsOnTree.forEach(function (f) {
      var b = tree.branches.get(f.branchId);
      if (b) { fruits += f.count; all += f.count; if (b.p1.z <= maxH) low += f.count; }
    });
    var vigAvg = nb ? lv.reduce(function (s, b) { return s + clamp(b.vigor, 0, 1); }, 0) / nb : 0;
    var raw = (buds + flowers) * ml * (0.5 + 0.5 * vigAvg);
    m.fruitPotential = clamp(100 * raw / ((tree.refs.buds || 10) * C.potRef), 0, 100);
    // stability
    // 第 1 年採收的是情境預設的初始果實，不反映玩家的管理，故從第 2 年起計
    var hs = tree.history.slice(1).map(function (h) { return h.harvest; }).filter(function (v) { return typeof v === 'number'; });
    if (hs.length < 2) m.stability = C.stabDefault;
    else {
      var hm = hs.reduce(function (x, y) { return x + y; }, 0) / hs.length;
      var hsd = Math.sqrt(hs.reduce(function (x, y) { return x + (y - hm) * (y - hm); }, 0) / hs.length);
      m.stability = hm > 0 ? clamp(100 * (1 - (hsd / hm) / C.stabCv), 0, 100) : 0;
    }
    // harvestEase：花芽、花、果依實際著生高度套 heightTiers
    var es = 0, en = 0;
    tree.branches.forEach(function (b) {
      if (b.buds > 0) { es += b.buds * easeAt(b.p1.z); en += b.buds; }
    });
    tree.flowersOpen.forEach(function (f) { var b = tree.branches.get(f.branchId); if (b) { es += f.count * easeAt(b.p1.z); en += f.count; } });
    tree.fruitsOnTree.forEach(function (f) { var b = tree.branches.get(f.branchId); if (b) { es += f.count * easeAt(b.p1.z); en += f.count; } });
    if (!en) tree.branches.forEach(function (b) { if (b.leaf > 0 && b.health !== 'dead') { es += b.leaf * easeAt(b.p1.z); en += b.leaf; } });
    m.harvestEase = en ? 100 * es / en : 100;
    // pestRisk
    var wd = 0, nl = 0;
    tree.branches.forEach(function (b) { if (b.order >= 2) { nl++; if (b.health !== 'healthy') wd++; } });
    var closure = tree.stats ? tree.stats.denseFrac : 0;
    m.pestRisk = clamp(100 - 100 * (C.pestClosure * clamp(closure / C.denseFull, 0, 1) + C.pestWeak * clamp((nl ? wd / nl : 0) / C.pestWeakFull, 0, 1)), 0, 100);
    // form
    var h = OC.tree.height(tree), scs = scaffolds(tree), n = scs.length;
    if (ft.type === 'open') {
      var nScore = 100 * clamp(1 - Math.abs(n - ft.scaffolds) / ft.scaffolds, 0, 1);
      var trunkLen = tree.branches.get(tree.rootId).length;
      var okH = scs.filter(function (b) { var hh = b.t * trunkLen; return hh >= ft.trunkMin && hh <= ft.trunkMax; }).length;
      var hScore = n ? 100 * okH / n : 0;
      m.form = (nScore + azimGapScore(scs) + hScore) / 3;
    } else {
      var lo2 = ft.scaffolds[0], hi2 = ft.scaffolds[1];
      var dn = n < lo2 ? lo2 - n : (n > hi2 ? n - hi2 : 0);
      var nSc = 100 * clamp(1 - dn / lo2, 0, 1);
      var per = 0;
      scs.forEach(function (b) { per += b.children.filter(function (c) { var cb = tree.branches.get(c); return cb.order === 2 && cb.health !== 'dead'; }).length; });
      per = n ? per / n : 0;
      var l2 = ft.lateralsPer ? ft.lateralsPer[0] : 3, h2 = ft.lateralsPer ? ft.lateralsPer[1] : 4;
      var dl = per < l2 ? l2 - per : (per > h2 ? per - h2 : 0);
      var lSc = 100 * clamp(1 - dl / h2, 0, 1);
      if (ft.maxHeight) {
        var hSc = 100 * clamp(1 - Math.max(0, h - ft.maxHeight) / ft.maxHeight, 0, 1);
        m.form = (nSc + lSc + hSc) / 3;
      } else m.form = (nSc + lSc) / 2;
    }
    Object.keys(m).forEach(function (k) { m[k] = isFinite(m[k]) ? clamp(m[k], 0, 100) : 0; });
    return m;
  }

  function score(m) {
    var s = 0, w = 0;
    RULES.metrics.forEach(function (d) { s += (m[d.key] || 0) * d.weight; w += d.weight; });
    return w ? s / w : 0;
  }

  function predict(tree) {
    var p = P();
    var c = OC.tree.clone(tree);
    var rng = OC.rng((tree.seed + tree.year + 1000) >>> 0);
    OC.sim.advanceSeason(c, p, rng);
    var cutRatio = c.lastCutRatio;
    var sp = c.cur.waterSprouts;
    OC.sim.advanceSeason(c, p, rng);
    var buds = 0;
    c.branches.forEach(function (b) { buds += b.buds; });
    var ml = meanLight(c), br = C.densityBreaks;
    var d = ml >= br[0] ? '疏' : (ml >= br[1] ? '適中' : (ml >= br[2] ? '密' : '過密'));
    var warnings = [];
    if (cutRatio > p.leafLoss.highRisk.value) {
      var r34 = RULES.rules.filter(function (x) { return x.id === 'R34'; })[0];
      warnings.push(r34 ? r34.response : '');
    }
    return { summerDensity: d, cutRatio: cutRatio, nextBuds: buds, warnings: warnings, waterSprouts: sp, meanLight: ml };
  }

  function condTerm(term, ctx) {
    term = term.trim();
    var m = /^(\w+)\s*(>=|<=|==|!=|>|<)\s*(.+)$/.exec(term);
    if (!m) return !!ctx[term];
    var l = ctx[m[1]], rv = m[3].trim();
    if (/^'.*'$/.test(rv)) rv = rv.slice(1, -1); else rv = parseFloat(rv);
    switch (m[2]) {
      case '>=': return l >= rv; case '<=': return l <= rv; case '>': return l > rv;
      case '<': return l < rv; case '==': return l == rv; default: return l != rv;
    }
  }
  function fill(text, ctx) { return text.replace(/\{(\w+)\}/g, function (_, k) { return ctx[k] != null ? ctx[k] : ''; }); }

  function yearTexts(rec, scenarioId, max) {
    var ctx = {};
    Object.keys(rec).forEach(function (k) { ctx[k] = rec[k]; });
    ctx.scenario = scenarioId;
    ctx.tooHighPct = Math.round((rec.tooHighFruitRatio || 0) * 100);
    var out = [];
    RULES.yearTexts.forEach(function (t) {
      var ok = t.when.split('&&').every(function (x) { return condTerm(x, ctx); });
      if (ok) out.push({ text: fill(t.text, ctx), rule: t.rule });
    });
    return out.slice(0, max || 3);
  }

  function finalReview(tree) {
    var hs = tree.history.filter(function (h) { return h.metrics; });
    if (!hs.length) return { grade: '丁', score: 0, summary: '', strengths: [], improvements: [], ruleRefs: [] };
    var avgScore = hs.reduce(function (s, h) { return s + score(h.metrics); }, 0) / hs.length;
    var last = hs[hs.length - 1];
    var total = 0.6 * avgScore + 0.4 * score(last.metrics);
    var avgM = {};
    RULES.metrics.forEach(function (d) { avgM[d.key] = hs.reduce(function (s, h) { return s + h.metrics[d.key]; }, 0) / hs.length; });
    var gr = RULES.grades[RULES.grades.length - 1];
    for (var i = 0; i < RULES.grades.length; i++) { if (total >= RULES.grades[i].min) { gr = RULES.grades[i]; break; } }
    var rt = RULES.reviewTexts, strengths = [], improvements = [], refs = {};
    var sKeys = Object.keys(rt.strengths).filter(function (k) { return avgM[k] >= 70; }).sort(function (a, b) { return avgM[b] - avgM[a]; }).slice(0, 3);
    var iKeys = Object.keys(rt.improvements).filter(function (k) { return avgM[k] < 60; }).sort(function (a, b) { return avgM[a] - avgM[b]; }).slice(0, 3);
    function ruleOf(k) { var d = RULES.metrics.filter(function (x) { return x.key === k; })[0]; return d ? d.rule : null; }
    sKeys.forEach(function (k) { strengths.push({ key: k, text: rt.strengths[k] }); refs[ruleOf(k)] = 1; });
    iKeys.forEach(function (k) { improvements.push({ key: k, text: rt.improvements[k] }); refs[ruleOf(k)] = 1; });
    refs.R36 = 1;
    return {
      grade: gr.grade, label: gr.label, score: Math.round(total), avg: Math.round(avgScore), lastScore: Math.round(score(last.metrics)),
      summary: gr.label, strengths: strengths, improvements: improvements, ruleRefs: Object.keys(refs).filter(Boolean), avgMetrics: avgM
    };
  }


  // v0.5：連續的夏季密度值（0–1.5，數字越大越密）與判定標籤；只讀、不影響引擎。
  // 對應 densityBreaks：平均採光 0.7／0.5／0.35 分別落在 0.8／1.05／1.25。
  var DENS_PTS = [[1.0, 0.5], [0.7, 0.8], [0.5, 1.05], [0.35, 1.25], [0, 1.5]];
  function densityValue(ml) {
    var pts = DENS_PTS;
    if (ml >= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (ml >= pts[i][0]) { var a = pts[i - 1], b = pts[i], u = (ml - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * u; }
    }
    return pts[pts.length - 1][1];
  }
  function densityLabel(d) { return d < 0.8 ? '疏' : (d <= 1.05 ? '剛好' : (d <= 1.25 ? '偏密' : '過密')); }
  function predictView(tree) {
    var p = predict(tree), d = densityValue(p.meanLight);
    return { density: d, label: densityLabel(d), nextBuds: Math.round(p.nextBuds), cutRatio: p.cutRatio, waterSprouts: p.waterSprouts, meanLight: p.meanLight };
  }

  OC.metrics = {
    siteFactor: siteFactor, sideOf: sideOf, sideLight: sideLight, lightAfterCut: lightAfterCut,
    setRules: setRules, computeLight: computeLight, evaluate: evaluate, score: score, predict: predict, predictView: predictView, densityValue: densityValue, densityLabel: densityLabel, finalReview: finalReview,
    yearTexts: yearTexts, leafLossTier: leafLossTier, heightTier: heightTier, easeAt: easeAt, interp: interp, fill: fill, meanLight: meanLight, innerLight: innerLight, C: C
  };
  if (typeof module !== 'undefined') module.exports = OC.metrics;
})();

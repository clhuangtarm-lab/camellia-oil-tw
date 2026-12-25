// 引擎層驗收測試：node tools/test.js
var fs = require('fs'), path = require('path');
var APP = path.join(__dirname, '..', 'public', 'pruning-sim');
// 以 vm 載入（repo 的 package.json 為 type:module，不能直接 require 這些 classic script）
['rng', 'tree', 'scenarios', 'sim', 'metrics', 'score'].forEach(function (f) { require('vm').runInThisContext(fs.readFileSync(path.join(APP, 'js', f + '.js'), 'utf8'), { filename: f + '.js' }); });
var OC = globalThis.OC;
var rules = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'rules.json'), 'utf8'));
var P = OC.sim.params(rules);
OC.tree.setParams(P); OC.metrics.setRules(rules); OC.scenarios.init(rules.scenarios);
var scoring = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'scoring.json'), 'utf8')); OC.score.init(scoring);
var TR = OC.tree, results = [];

function J(t) { return JSON.stringify(TR.toJSON(t)); }
function mk(id, seed) { return OC.scenarios.create(id, seed || 4242); }
function yr(t) { return OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); }
function live(t, f) { var o = []; t.branches.forEach(function (b) { if (b.health !== 'dead' && b.leaf > 0 && (!f || f(b))) o.push(b); }); return o.sort(function (a, b) { return a.id - b.id; }); }
function cutUntil(t, target, pick) {
  var guard = 0;
  while (guard++ < 500) {
    var removed = t.log.reduce(function (s, a) { return s + a.leafRemoved; }, 0) / t.winterLeaf0;
    if (removed >= target) return removed;
    var c = pick(t);
    if (!c) return removed;
    TR.cut(t, c.id, 0.05);
  }
}
function test(id, name, fn) {
  var ok = false, msg = '';
  try { var r = fn(); ok = r === true || r === undefined; if (typeof r === 'string') msg = r; } catch (e) { msg = e.stack.split('\n').slice(0, 3).join(' | '); }
  results.push({ id: id, name: name, ok: ok, msg: msg });
  console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + name + (msg ? '  -> ' + msg : ''));
}
function assert(c, m) { if (!c) throw new Error(m || 'assertion failed'); }

test('T01', '同 seed 產生相同的樹', function () {
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    assert(J(mk(id, 7)) === J(mk(id, 7)), id + ' 不一致');
    assert(J(mk(id, 7)) !== J(mk(id, 8)), id + ' 不同 seed 應不同');
  });
});

test('T02', '疏剪移除整枝與子孫，undo 完全恢復', function () {
  var t = mk('mature'), before = J(t);
  var b = live(t, function (x) { return x.order === 2 && x.children.length >= 1; })[0];
  var sub = TR.collectSubtree(t, b.id), n0 = t.branches.size;
  var r = TR.cut(t, b.id, 0.05);
  assert(r.ok && r.mode === 'thin', 'cut');
  sub.forEach(function (id) { assert(!t.branches.has(id), '子孫仍在'); });
  assert(t.branches.size === n0 - sub.length, '數量');
  TR.undo(t);
  assert(J(t) === before, 'undo 後不一致');
});

test('T03', '短截後變短、headed、下一春切口附近新梢 >= 2', function () {
  var t = mk('mature');
  var b = live(t, function (x) { return x.order >= 3 && x.length > 20; })[0], L0 = b.length;
  assert(TR.cut(t, b.id, 0.5).ok, 'cut');
  assert(b.length < L0 && b.headed, '長度或 headed');
  OC.sim.advanceSeason(t, P, OC.rng(1));
  var kids = b.children.filter(function (c) { var x = t.branches.get(c); return x.bornYear === t.year && x.t >= P.algo.headT.value[0]; });
  assert(kids.length >= 2, '新梢 ' + kids.length);
  assert(!b.headed, 'headed 應重置');
});

test('T04', '剪除枯枝：枝數減少、活葉量不變', function () {
  var t = mk('mature'), found = null;
  t.branches.forEach(function (b) { if (!found && b.health === 'dead' && TR.subtreeLeaf(t, b.id) === 0 && b.order >= 2) found = b; });
  assert(found, '無枯枝');
  var n0 = t.branches.size, l0 = TR.totalLeaf(t);
  TR.cut(t, found.id, 0.05);
  assert(t.branches.size < n0, '枝數');
  assert(Math.abs(TR.totalLeaf(t) - l0) < 1e-9, '葉量');
});

test('T05', '活葉損失 > leafLoss.highRisk → 徒長枝 >= 1；< 10% → 0', function () {
  var t = mk('mature');
  var r = cutUntil(t, P.leafLoss.highRisk.value + 0.05, function (x) { return live(x, function (b) { return b.order === 2; })[0]; });
  assert(r > P.leafLoss.highRisk.value, '修剪量未達 ' + r);
  var rep = OC.sim.advanceSeason(t, P, OC.rng(3));
  assert(rep.waterSprouts >= 1, '徒長枝 ' + rep.waterSprouts);
  var t2 = mk('mature');
  TR.cut(t2, live(t2, function (b) { return b.order >= 3; })[0].id, 0.05);
  var rep2 = OC.sim.advanceSeason(t2, P, OC.rng(3));
  assert(t2.lastCutRatio < 0.1 && rep2.waterSprouts === 0, '輕剪不應有徒長枝');
});

test('T06', '不修剪 3 年：內膛受光下降、weak/dead 增加', function () {
  var t = mk('mature');
  var l0 = OC.metrics.meanLight(t), wd0 = 0;
  t.branches.forEach(function (b) { if (b.health !== 'healthy') wd0++; });
  for (var i = 0; i < 3; i++) yr(t);
  var wd = 0; t.branches.forEach(function (b) { if (b.health !== 'healthy') wd++; });
  var l1 = OC.metrics.meanLight(t);
  assert(l1 < l0, '受光 ' + l0.toFixed(2) + ' → ' + l1.toFixed(2));
  assert(wd > wd0, 'weak/dead ' + wd0 + ' → ' + wd);
});

test('T07', '成年樹第 1 年秋：同時有採收與新花', function () {
  var t = mk('mature');
  OC.sim.advanceSeason(t, P, OC.rng(1)); OC.sim.advanceSeason(t, P, OC.rng(1));
  var r = OC.sim.advanceSeason(t, P, OC.rng(1));
  var fl = t.flowersOpen.reduce(function (s, f) { return s + f.count; }, 0);
  assert(r.harvest > 0 && fl > 0, 'harvest ' + r.harvest + ' flowers ' + fl);
});

test('T08', '花數 > 結實數', function () {
  ['early', 'mature', 'old'].forEach(function (id) {
    var t = mk(id);
    for (var i = 0; i < 5; i++) { var r = yr(t); assert(r.flowers > r.set, id + ' y' + (i + 1) + ' ' + r.flowers + '/' + r.set); }
  });
});

test('T09', '老樹分 3 年各剪約 20% 高枝 → 第 5 年 harvestEase 高於不修剪', function () {
  function run(prune) {
    var t = mk('old', 99);
    for (var y = 1; y <= 5; y++) {
      if (prune && y <= 3) {
        cutUntil(t, 0.2, function (x) {
          var c = live(x, function (b) { return b.order >= 2 && b.p1.z > P.height.target.value; });
          c.sort(function (a, b) { return b.p1.z - a.p1.z; });
          return c[0];
        });
      }
      yr(t);
    }
    return t.history[4].metrics.harvestEase;
  }
  var a = run(true), b = run(false);
  assert(a > b, 'pruned ' + a.toFixed(1) + ' vs none ' + b.toFixed(1));
  console.log('     pruned ' + a.toFixed(1) + ' vs none ' + b.toFixed(1));
});

test('T10', '重做這個冬天：同操作得到完全相同結果', function () {
  var t0 = mk('mature', 55), snap = TR.clone(t0);
  function play(base) {
    var t = TR.clone(base);
    var c = live(t, function (b) { return b.order === 2; });
    TR.cut(t, c[0].id, 0.05); TR.cut(t, c[3].id, 0.05);
    var h = live(t, function (b) { return b.order >= 3; })[2]; TR.cut(t, h.id, 0.5);
    var rec = yr(t);
    return J(t) + JSON.stringify(rec);
  }
  assert(play(snap) === play(snap), '不一致');
  assert(J(snap) === J(t0), '快照被改動');
});

test('T11', '所有情境所有指標為 0..100 有限數字，無 NaN', function () {
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    var t = mk(id, 31), rng = OC.rng(5);
    for (var y = 1; y <= 5; y++) {
      var c = live(t, function (b) { return b.order >= 2; });
      for (var k = 0; k < 4 && c.length; k++) { var b = c[rng.int(0, c.length - 1)]; if (t.branches.has(b.id)) TR.cut(t, b.id, rng.next() < 0.5 ? 0.05 : rng.range(0.2, 0.8)); }
      var pr = OC.metrics.predict(t);
      assert(isFinite(pr.nextBuds) && isFinite(pr.cutRatio), 'predict NaN');
      var rec = yr(t);
      Object.keys(rec.metrics).forEach(function (k2) { assert(isFinite(rec.metrics[k2]) && rec.metrics[k2] >= 0 && rec.metrics[k2] <= 100, id + ' ' + k2 + '=' + rec.metrics[k2]); });
      t.branches.forEach(function (bb) { ['length', 'elev', 'azim', 'diameter', 'leaf', 'vigor', 'light', 'buds'].forEach(function (f) { assert(isFinite(bb[f]), id + ' branch ' + f); }); });
    }
    var fr = OC.metrics.finalReview(t);
    assert(isFinite(fr.score) && fr.grade, 'finalReview');
  });
});

test('T12', 'sim.js 無寫死的模擬係數', function () {
  var src = fs.readFileSync(path.join(APP, 'js', 'sim.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''");
  var allowed = { 0: 1, 1: 1, 2: 1, 0.5: 1, 90: 1, 180: 1, 360: 1, 100: 1 }, bad = [];
  (src.match(/(?<![\w.$])\d+(\.\d+)?/g) || []).forEach(function (n) { if (!allowed[parseFloat(n)]) bad.push(n); });
  assert(bad.length === 0, '魔術數字: ' + bad.join(','));
});

test('T13', '剪除純枯枝後 leafLoss = 0', function () {
  var t = mk('old'), n = 0;
  t.branches.forEach(function (b) { if (b.health === 'dead' && b.order >= 2 && TR.subtreeLeaf(t, b.id) === 0 && n < 8) { n++; } });
  var cnt = 0;
  Array.from(t.branches.values()).forEach(function (b) {
    if (cnt < 8 && t.branches.has(b.id) && b.health === 'dead' && b.order >= 2 && TR.subtreeLeaf(t, b.id) === 0) { TR.cut(t, b.id, 0.05); cnt++; }
  });
  assert(cnt > 0, '無枯枝可剪');
  OC.sim.advanceSeason(t, P, OC.rng(1));
  assert(t.lastCutRatio === 0, 'leafLoss=' + t.lastCutRatio);
});

test('T14', 'leafLoss 0.6 仍可推進；renewal 的 pruneIntensity 高於 training', function () {
  var t = mk('old', 12);
  var r = cutUntil(t, 0.6, function (x) { return live(x, function (b) { return b.order >= 2; }).sort(function (a, b) { return b.leaf - a.leaf; })[0]; });
  assert(r >= 0.6, '只剪到 ' + r);
  var y0 = t.year; yr(t);
  assert(t.year === y0 + 1, '未推進');
  var m1 = t.history[0].metrics.pruneIntensity;
  var t2 = TR.clone(t); t2.scenarioId = 'young';
  var m2 = OC.metrics.evaluate(t2).pruneIntensity;
  assert(m1 > m2, 'renewal ' + m1.toFixed(1) + ' vs training ' + m2.toFixed(1));
});

test('T15', 'harvestEase 依果實著生高度', function () {
  function easeWith(lo) {
    var t = mk('old', 3);
    var cand = Array.from(t.branches.values()).filter(function (b) { return b.order >= 2 && b.health !== 'dead' && (lo ? b.p1.z < 190 : b.p1.z > 310); })[0];
    assert(cand, '找不到' + (lo ? '低' : '高') + '枝');
    t.fruitsOnTree = [{ branchId: cand.id, cohortYear: 0, count: 50 }]; t.flowersOpen = [];
    t.branches.forEach(function (b) { b.buds = 0; });
    return OC.metrics.evaluate(t).harvestEase;
  }
  var a = easeWith(true), b = easeWith(false);
  assert(a > b, 'low ' + a.toFixed(1) + ' high ' + b.toFixed(1));
});

test('T16', '枯枝底下沒有活葉或花芽；剪枯枝不帶走花芽（四種情境、五年）', function () {
  function check(t, tag) {
    t.branches.forEach(function (b) {
      if (b.health === 'dead') {
        assert(b.leaf === 0 && !(b.buds > 0), tag + ' 枯枝 ' + b.id + ' 仍有葉或花芽');
        b.children.forEach(function (cid) { assert(t.branches.get(cid).health === 'dead', tag + ' 枯枝 ' + b.id + ' 底下的枝 ' + cid + ' 還活著'); });
      }
    });
  }
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    var t = mk(id, 777);
    check(t, id + ' 初始');
    var dead = null;
    t.branches.forEach(function (b) { if (!dead && b.health === 'dead' && b.order >= 2) dead = b; });
    if (dead) {
      var sub = TR.collectSubtree(t, dead.id), buds = 0;
      sub.concat([dead.id]).forEach(function (x) { buds += t.branches.get(x).buds || 0; });
      assert(buds === 0, id + ' 剪枯枝會帶走花芽 ' + buds);
    }
    for (var y = 0; y < 5; y++) { yr(t); check(t, id + ' 第 ' + (y + 1) + ' 年'); }
  });
});

test('T17', '計分：單刀判定正確、復原會移除分數、年度分數在範圍內', function () {
  var SC = OC.score, t = mk('mature', 5);
  var dead = null, healthyFruit = null;
  t.branches.forEach(function (b) {
    if (!dead && b.order >= 2 && b.health === 'dead') dead = b;
    if (!healthyFruit && b.order >= 2 && b.health === 'healthy' && b.buds >= scoring.cut.fruitingBuds && SC.verdict(t, b).verdict === 'keep') healthyFruit = b;
  });
  assert(dead && healthyFruit, '找不到測試用的枯枝或結果枝');
  TR.cut(t, dead.id, 0.05);
  assert(t.log[t.log.length - 1].rating.kind === 'good' && t.log[t.log.length - 1].rating.pts === scoring.cut.good, '剪枯枝應為 good');
  TR.cut(t, healthyFruit.id, 0.05);
  assert(t.log[t.log.length - 1].rating.kind === 'keepFruiting', '剪結果枝應為 keepFruiting');
  TR.undo(t);
  assert(t.log.length === 1, '復原後 log 應少一筆（分數跟著移除）');
  var sc1 = null; t.branches.forEach(function (b) { if (!sc1 && b.order === 1 && b.health !== 'dead') sc1 = b; });
  TR.cut(t, sc1.id, 0.05);
  assert(t.log[t.log.length - 1].rating.kind === 'frame', '剪主枝應為 frame（骨架枝）');
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    var u = mk(id, 9), tot = 0, mx = 0;
    for (var y = 0; y < 5; y++) { var r = yr(u); assert(r.points, id + ' 缺少年度分數'); assert(r.points.total >= 0 && r.points.total <= r.points.max, id + ' 年度分數超出範圍'); tot += r.points.total; mx += r.points.max; }
    assert(mx === 100, id + ' 五年滿分應為 100，實際 ' + mx);
    assert(SC.total(u).score === tot, id + ' 總分不一致');
  });
});

test('T18', '計分：認真剪明顯高於不修剪與亂剪（成年樹、初結果期、老樹）', function () {
  var SC = OC.score;
  function acts(t) {
    var out = [];
    t.branches.forEach(function (b) {
      if (b.order < 1) return; var v = SC.verdict(t, b); if (v.verdict !== 'act') return;
      var a = t.branches.get(b.parentId), skip = false;
      while (a) { if (a.order >= 1 && SC.verdict(t, a).verdict === 'act') { skip = true; break; } a = t.branches.get(a.parentId); }
      if (!skip) out.push({ b: b, v: v });
    });
    return out.sort(function (x, y) { return (x.b.health === 'dead' ? 0 : 1) - (y.b.health === 'dead' ? 0 : 1) || y.b.length - x.b.length; });
  }
  function run(id, seed, mode) {
    var t = mk(id, seed); TR.recompute(t); OC.metrics.computeLight(t);
    for (var y = 0; y < 5; y++) {
      t.winterLeaf0 = TR.totalLeaf(t);
      if (mode === 'good') {
        var cap = id === 'old' ? 0.25 : 0.12;
        for (var n = 0; n < 12; n++) {
          var list = acts(t), pick = null, loss = t.log.reduce(function (s, a) { return s + a.leafRemoved; }, 0) / (t.winterLeaf0 || 1);
          for (var i = 0; i < list.length; i++) if (loss + (list[i].b.leaf || 0) / (t.winterLeaf0 || 1) <= cap) { pick = list[i]; break; }
          if (!pick) break;
          var b = pick.b, dz = b.p1.z - b.p0.z, lim = P.height.target.value - 10;
          TR.cut(t, b.id, pick.v.advice === 'pullback' ? (b.p0.z >= lim || dz <= 0 ? 0.05 : Math.max(0.2, Math.min(0.9, (lim - b.p0.z) / dz))) : 0.05);
        }
      } else if (mode === 'wrong') {
        var cand = []; t.branches.forEach(function (b) { if (b.order >= 2 && SC.verdict(t, b).verdict === 'keep' && b.leaf > 0.5) cand.push(b); });
        cand.sort(function (x, y) { return (y.buds || 0) - (x.buds || 0); });
        for (var k = 0; k < 4 && k < cand.length; k++) if (t.branches.get(cand[k].id)) TR.cut(t, cand[k].id, 0.05);
      }
      TR.recompute(t); OC.metrics.computeLight(t);
      OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); TR.recompute(t); OC.metrics.computeLight(t);
    }
    return SC.total(t).score;
  }
  ['early', 'mature', 'old'].forEach(function (id) {
    var g = 0, n = 0, w = 0, seeds = [11, 22, 33, 44];
    seeds.forEach(function (sd) { g += run(id, sd, 'good'); n += run(id, sd, 'none'); w += run(id, sd, 'wrong'); });
    g /= seeds.length; n /= seeds.length; w /= seeds.length;
    assert(g - n >= 25, id + '：認真剪 ' + g.toFixed(0) + ' 與不修剪 ' + n.toFixed(0) + ' 差距不到 25 分');
    assert(g - w >= 25, id + '：認真剪 ' + g.toFixed(0) + ' 與亂剪 ' + w.toFixed(0) + ' 差距不到 25 分');
    assert(g >= 55, id + '：認真剪只有 ' + g.toFixed(0) + ' 分');
  });
});

test('T19', '向陽：太陽在南邊，南側比北側亮；坡向與修剪會改變受光；花芽分部位加總相符', function () {
  // 兩根條件完全相同的枝，一南一北，中間隔著主幹上的葉團
  var t = TR.create({ scenarioId: 'mature', seed: 1, age: 12 });
  var trunk = TR.addBranch(t, null, { length: 80, elev: 90, azim: 0, diameter: 6, leaf: 0 }); t.rootId = trunk.id;
  TR.addBranch(t, trunk.id, { t: 1, length: 40, elev: 90, azim: 0, diameter: 3, leaf: 12 });
  var south = TR.addBranch(t, trunk.id, { t: 0.9, length: 35, elev: 20, azim: 180, diameter: 2, leaf: 3 });
  var north = TR.addBranch(t, trunk.id, { t: 0.9, length: 35, elev: 20, azim: 0, diameter: 2, leaf: 3 });
  TR.recompute(t); OC.metrics.computeLight(t);
  assert(south.light > north.light + 0.05, '南 ' + south.light.toFixed(2) + ' 北 ' + north.light.toFixed(2));
  assert(OC.metrics.sideOf(t, south) === 's' && OC.metrics.sideOf(t, north) === 'n', '部位名稱');
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    var m = {}; ['flat', 'sunny', 'shade'].forEach(function (site) { var x = OC.scenarios.create(id, 5, site); TR.recompute(x); OC.metrics.computeLight(x); m[site] = OC.metrics.meanLight(x); });
    assert(m.sunny > m.flat && m.flat > m.shade, id + ' 坡向順序 ' + JSON.stringify(m));
    var y = OC.scenarios.create(id, 5), before = JSON.stringify(TR.toJSON(y));
    var c = null; y.branches.forEach(function (b) { if (!c && b.order === 2 && b.health !== 'dead') c = b; });
    if (c) assert(OC.metrics.lightAfterCut(y, c.id, 0.05), id + ' 試剪');
    assert(JSON.stringify(TR.toJSON(y)) === before, id + ' 試剪不可以改到原樹');
    var r = OC.sim.advanceYear(y, P, OC.rng(9)); assert(r.budSide.s + r.budSide.n + r.budSide['in'] === r.newBuds, id + ' 花芽加總');
  });
});

var failed = results.filter(function (r) { return !r.ok; });
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);

// 數值平衡檢查：不修剪 vs 正常修剪（每年只處理「該處理的枝」，活葉損失 ≤ 12.5%）的五年收成
var fs = require('fs'), path = require('path'), vm = require('vm');
var APP = path.join(__dirname, '..', 'public', 'pruning-sim');
['rng', 'tree', 'scenarios', 'sim', 'metrics'].forEach(function (f) { vm.runInThisContext(fs.readFileSync(path.join(APP, 'js', f + '.js'), 'utf8'), { filename: f + '.js' }); });
var OC = globalThis.OC, rules = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'rules.json'), 'utf8'));
var P = OC.sim.params(rules); OC.tree.setParams(P); OC.metrics.setRules(rules); OC.scenarios.init(rules.scenarios);
var TR = OC.tree, CAND = ['dead', 'waterSprout', 'crossing', 'inward', 'overlap', 'weak'];

function candidates(t) {
  var out = [];
  t.branches.forEach(function (b) {
    if (b.order < 2 || !b.flags.some(function (f) { return CAND.indexOf(f) >= 0; })) return;
    var a = t.branches.get(b.parentId), skip = false;
    while (a) { if (a.order >= 2 && a.flags.some(function (f) { return CAND.indexOf(f) >= 0; })) { skip = true; break; } a = t.branches.get(a.parentId); }
    if (!skip) out.push(b);
  });
  // 枯枝優先，其次徒長與內向
  var rank = function (b) { return b.health === 'dead' ? 0 : b.flags.indexOf('waterSprout') >= 0 ? 1 : b.flags.indexOf('inward') >= 0 ? 2 : 3; };
  return out.sort(function (x, y) { return rank(x) - rank(y) || y.length - x.length; });
}
function play(id, prune, seed) {
  var t = OC.scenarios.create(id, seed), res = [];
  TR.recompute(t); OC.metrics.computeLight(t);
  for (var y = 0; y < 5; y++) {
    if (prune) {
      t.winterLeaf0 = t.winterLeaf0 || TR.totalLeaf(t);
      var guard = 0, list = candidates(t);
      for (var i = 0; i < list.length && guard < 12; i++, guard++) {
        var b = t.branches.get(list[i].id); if (!b) continue;
        var loss = t.log.reduce(function (s, a) { return s + a.leafRemoved; }, 0) / (t.winterLeaf0 || 1);
        if (loss > 0.11) break;
        TR.cut(t, b.id, 0.05);
      }
      TR.recompute(t); OC.metrics.computeLight(t);
    }
    var r = OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); res.push(r.harvest);
    TR.recompute(t); OC.metrics.computeLight(t);
    if (typeof t.winterLeaf0 !== 'undefined') t.winterLeaf0 = TR.totalLeaf(t);
  }
  return res;
}
['early', 'mature', 'old'].forEach(function (id) {
  var seeds = [11, 22, 33, 44, 55], sumN = [0, 0, 0, 0, 0], sumP = [0, 0, 0, 0, 0];
  seeds.forEach(function (sd) { var n = play(id, false, sd), p = play(id, true, sd); for (var i = 0; i < 5; i++) { sumN[i] += n[i]; sumP[i] += p[i]; } });
  console.log(id.padEnd(7), '不修剪', sumN.map(function (v) { return Math.round(v / seeds.length); }).join(' '), ' | 正常修剪', sumP.map(function (v) { return Math.round(v / seeds.length); }).join(' '));
});

// 五年總評分數：不修剪 vs 正常修剪
function finalScore(id, prune, seed) {
  var t = OC.scenarios.create(id, seed); TR.recompute(t); OC.metrics.computeLight(t);
  for (var y = 0; y < 5; y++) {
    if (prune) {
      t.winterLeaf0 = TR.totalLeaf(t);
      var list = candidates(t), n = 0;
      for (var i = 0; i < list.length && n < 12; i++, n++) {
        var b = t.branches.get(list[i].id); if (!b) continue;
        var loss = t.log.reduce(function (s, a) { return s + a.leafRemoved; }, 0) / (t.winterLeaf0 || 1);
        if (loss > 0.11) break;
        TR.cut(t, b.id, 0.05);
      }
      TR.recompute(t); OC.metrics.computeLight(t);
    }
    OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); TR.recompute(t); OC.metrics.computeLight(t);
  }
  var r = OC.metrics.finalReview(t); return r.score;
}
console.log('\n五年總評分數（5 個種子平均）');
['young', 'early', 'mature', 'old'].forEach(function (id) {
  var sn = 0, sp = 0; [11, 22, 33, 44, 55].forEach(function (sd) { sn += finalScore(id, false, sd); sp += finalScore(id, true, sd); });
  console.log(id.padEnd(7), '不修剪', Math.round(sn / 5), ' | 正常修剪', Math.round(sp / 5));
});

// 數值平衡檢查：四種玩法在四種情境的五年遊戲總分（100 分制）與收成
//   不修剪｜認真剪（只處理「該處理的枝」、採建議剪法、活葉損失 ≤ 12%）｜亂剪（專剪好枝）｜剪太重（每年損失 40% 以上）
// 用法：node pruning-sim/balance.cjs        （加 -v 看年度細項）
var fs = require('fs'), path = require('path'), vm = require('vm');
var APP = path.join(__dirname, '..', 'public', 'pruning-sim');
['rng', 'tree', 'scenarios', 'sim', 'metrics', 'score'].forEach(function (f) { vm.runInThisContext(fs.readFileSync(path.join(APP, 'js', f + '.js'), 'utf8'), { filename: f + '.js' }); });
var OC = globalThis.OC, rules = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'rules.json'), 'utf8'));
var P = OC.sim.params(rules); OC.tree.setParams(P); OC.metrics.setRules(rules); OC.scenarios.init(rules.scenarios);
OC.score.init(JSON.parse(fs.readFileSync(path.join(APP, 'data', 'scoring.json'), 'utf8')));
var TR = OC.tree, SC = OC.score, VERBOSE = process.argv.indexOf('-v') >= 0;

function acts(t) { // 該處理的最上層枝，枯枝與徒長枝優先
  var out = [];
  t.branches.forEach(function (b) {
    if (b.order < 1) return;
    var v = SC.verdict(t, b); if (v.verdict !== 'act') return;
    var a = t.branches.get(b.parentId), skip = false;
    while (a) { if (a.order >= 1 && SC.verdict(t, a).verdict === 'act') { skip = true; break; } a = t.branches.get(a.parentId); }
    if (!skip) out.push({ b: b, v: v });
  });
  var rank = function (x) { return x.b.health === 'dead' ? 0 : x.b.flags.indexOf('waterSprout') >= 0 ? 1 : x.b.flags.indexOf('inward') >= 0 ? 2 : 3; };
  return out.sort(function (x, y) { return rank(x) - rank(y) || y.b.length - x.b.length; });
}
function pullbackT(t, b) {
  var dz = b.p1.z - b.p0.z, lim = P.height.target.value - 10;
  if (b.p0.z >= lim || dz <= 0) return 0.05;
  return Math.max(0.2, Math.min(0.9, (lim - b.p0.z) / dz));
}
function lossNow(t) { return t.log.reduce(function (s, a) { return s + a.leafRemoved; }, 0) / (t.winterLeaf0 || 1); }

function winter(t, strategy, rng) {
  t.winterLeaf0 = TR.totalLeaf(t);
  if (strategy === 'neglect') return;
  if (strategy === 'good') {
    for (var n = 0; n < 12; n++) {
      var list = acts(t); if (!list.length) break;
      var pick = null;
      for (var i = 0; i < list.length; i++) { if (lossNow(t) + (list[i].b.leaf || 0) / (t.winterLeaf0 || 1) <= (t.scenarioId === 'old' ? 0.25 : 0.12)) { pick = list[i]; break; } }
      if (!pick) break;
      TR.cut(t, pick.b.id, pick.v.advice === 'pullback' ? pullbackT(t, pick.b) : 0.05);
    }
  } else if (strategy === 'wrong') { // 專剪「可以留」的好枝：結果枝與健康枝
    var cand = []; t.branches.forEach(function (b) { if (b.order >= 2 && SC.verdict(t, b).verdict === 'keep' && b.leaf > 0.5) cand.push(b); });
    cand.sort(function (x, y) { return (y.buds || 0) - (x.buds || 0); });
    for (var k = 0; k < 4 && k < cand.length; k++) if (t.branches.get(cand[k].id)) TR.cut(t, cand[k].id, 0.05);
  } else if (strategy === 'heavy') { // 每年剪到超過各情境的合理上限（幼樹 80%、老樹 60%、其他 45%），不管好壞
    var goal = { young: 0.8, early: 0.45, mature: 0.45, old: 0.6 }[t.scenarioId], all = []; t.branches.forEach(function (b) { if (b.order >= 1 && b.health !== 'dead') all.push(b); });
    all.sort(function (x, y) { return y.leaf - x.leaf; });
    for (var m = 0; m < all.length && lossNow(t) < goal; m++) if (t.branches.get(all[m].id)) TR.cut(t, all[m].id, 0.05);
  }
  TR.recompute(t); OC.metrics.computeLight(t);
}
function play(id, strategy, seed) {
  var t = OC.scenarios.create(id, seed); TR.recompute(t); OC.metrics.computeLight(t);
  var per = [], harvest = [];
  for (var y = 0; y < 5; y++) {
    winter(t, strategy);
    var r = OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year));
    per.push(r.points); harvest.push(r.harvest);
    TR.recompute(t); OC.metrics.computeLight(t);
  }
  return { total: SC.total(t).score, per: per, harvest: harvest };
}

var SEEDS = [11, 22, 33, 44, 55, 66, 77, 88];
var NAMES = { neglect: '不修剪', good: '認真剪', wrong: '亂剪', heavy: '剪太重' };
console.log('五年遊戲總分（100 分制，' + SEEDS.length + ' 個種子平均）');
['young', 'early', 'mature', 'old'].forEach(function (id) {
  var line = id.padEnd(7);
  ['neglect', 'good', 'wrong', 'heavy'].forEach(function (st) {
    var sum = 0, hv = 0; SEEDS.forEach(function (sd) { var r = play(id, st, sd); sum += r.total; hv += r.harvest[4]; });
    line += '  ' + NAMES[st] + ' ' + String(Math.round(sum / SEEDS.length)).padStart(3) + '（收成 ' + Math.round(hv / SEEDS.length) + '）';
  });
  console.log(line);
});
if (VERBOSE) {
  console.log('\n年度細項（種子 11，成年樹）');
  ['neglect', 'good'].forEach(function (st) {
    var r = play('mature', st, 11);
    console.log(NAMES[st], r.per.map(function (p) { return p.skill + '+' + p.cond + '=' + p.total + '[' + p.items.map(function (i) { return i.pts; }).join('') + ']'; }).join('  '));
  });
}

if (process.argv.indexOf('-m') >= 0) { // 各玩法第 5 年的指標平均，用來挑計分用的指標
  var keys = ['light', 'airflow', 'balance', 'vigor', 'pruneIntensity', 'fruitPotential', 'stability', 'harvestEase', 'pestRisk', 'form'];
  console.log('\n第 5 年各項指標平均（' + keys.map(function (k) { return k.slice(0, 6); }).join(' ') + '）');
  ['young', 'early', 'mature', 'old'].forEach(function (id) {
    ['neglect', 'good', 'wrong', 'heavy'].forEach(function (st) {
      var sum = keys.map(function () { return 0; });
      SEEDS.forEach(function (sd) {
        var t = OC.scenarios.create(id, sd); TR.recompute(t); OC.metrics.computeLight(t);
        for (var y = 0; y < 5; y++) { winter(t, st); OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); TR.recompute(t); OC.metrics.computeLight(t); }
        var m = t.history[4].metrics; keys.forEach(function (k, i) { sum[i] += m[k]; });
      });
      console.log(id.padEnd(7), NAMES[st].padEnd(4), sum.map(function (v) { return String(Math.round(v / SEEDS.length)).padStart(6); }).join(' '));
    });
  });
}

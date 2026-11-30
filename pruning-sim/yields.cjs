// 各情境不修剪 5 年的採收量（檢查初始果實是否與穩定期相近）
var fs = require('fs'), path = require('path');
var APP = path.join(__dirname, '..', 'public', 'pruning-sim');
// 以 vm 載入（repo 的 package.json 為 type:module，不能直接 require 這些 classic script）
['rng', 'tree', 'scenarios', 'sim', 'metrics'].forEach(function (f) { require('vm').runInThisContext(fs.readFileSync(path.join(APP, 'js', f + '.js'), 'utf8'), { filename: f + '.js' }); });
var OC = globalThis.OC, rules = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'rules.json'), 'utf8'));
var P = OC.sim.params(rules); OC.tree.setParams(P); OC.metrics.setRules(rules); OC.scenarios.init(rules.scenarios);
['young', 'early', 'mature', 'old'].forEach(function (id) {
  var t = OC.scenarios.create(id, 4242), out = [];
  OC.tree.recompute(t);
  for (var y = 0; y < 5; y++) { var r = OC.sim.advanceYear(t, P, OC.rng(t.seed + t.year)); out.push(r.harvest + '/' + r.flowers); }
  console.log(id, out.join('  '));
});

/* 遊戲計分（引擎層，不碰 DOM）
 * 每年 20 分 = 剪枝分（最多 8）＋ 樹況分（最多 12），五年共 100 分。
 * 規則與數字全部在 data/scoring.json，專家可直接調整。
 */
(function () {
  var OC = (typeof window !== 'undefined' ? window : globalThis).OC = (typeof window !== 'undefined' ? window : globalThis).OC || {};
  var S = null, ACT_FLAGS = ['dead', 'waterSprout', 'crossing', 'inward', 'overlap', 'weak'];

  function init(cfg) { S = cfg; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function isAnc(tree, aId, bId) { var x = tree.branches.get(bId); while (x && x.parentId != null) { if (x.parentId === aId) return true; x = tree.branches.get(x.parentId); } return false; }

  // 兩根交叉時，較強的一根可以留（與介面的判定一致）
  function crossingStronger(tree, b) {
    var lost = false;
    tree.branches.forEach(function (o) {
      if (lost || o.id === b.id || o.order < 2 || o.flags.indexOf('crossing') < 0) return;
      if (isAnc(tree, o.id, b.id) || isAnc(tree, b.id, o.id) || o.parentId === b.parentId) return;
      if (OC.tree.segDist(b.p0, b.p1, o.p0, o.p1) >= 6) return;
      if (o.leaf > b.leaf || (o.leaf === b.leaf && (o.light > b.light || (o.light === b.light && o.id < b.id)))) lost = true;
    });
    return !lost;
  }
  // 老樹內膛下半部的徒長枝，可以留養成下一代骨架
  function innerLowerSprout(tree, b) {
    if (tree.scenarioId !== 'old' || b.flags.indexOf('waterSprout') < 0) return false;
    var r = Math.sqrt(b.p0.x * b.p0.x + b.p0.y * b.p0.y), ht = OC.tree.height(tree);
    return r < 45 && b.p0.z < ht * 0.6;
  }
  function liveScaffolds(tree) { var n = 0; tree.branches.forEach(function (b) { if (b.order === 1 && b.health !== 'dead') n++; }); return n; }

  // 這根枝該不該處理：'act' 該處理（advice: thin 疏剪／pullback 回縮）、'keep' 可以留、'frame' 骨架枝
  function verdict(tree, b) {
    var f = b.flags;
    if (b.order === 0) return { verdict: 'frame', advice: 'keep' };
    if (b.order === 1) {
      if (b.health === 'dead') return { verdict: 'act', advice: 'thin' };
      if (tree.scenarioId === 'young' && S && liveScaffolds(tree) > S.young.scaffoldTarget) return { verdict: 'act', advice: 'thin' };
      return { verdict: 'frame', advice: 'keep' };
    }
    var acts = ACT_FLAGS.filter(function (x) { return f.indexOf(x) >= 0; });
    if (acts.indexOf('crossing') >= 0 && crossingStronger(tree, b)) acts = acts.filter(function (x) { return x !== 'crossing'; });
    if (acts.length && innerLowerSprout(tree, b) && acts.every(function (x) { return x === 'waterSprout'; })) return { verdict: 'keep', advice: 'keep', keepRenew: true };
    if (acts.length) return { verdict: 'act', advice: 'thin' };
    if (f.indexOf('tooHigh') >= 0) return { verdict: 'act', advice: 'pullback' };
    return { verdict: 'keep', advice: 'keep' };
  }

  // 剪下當下（還沒移除前）替這一刀打分，結果存在 log 的 rating
  function rateCut(tree, b, thin) {
    if (!S) return null;
    var v = verdict(tree, b), c = S.cut, r;
    if (v.verdict === 'act') {
      var match = v.advice === 'thin' ? thin : !thin;
      r = match ? { kind: 'good', pts: c.good } : { kind: 'ok', pts: c.ok };
    } else if (v.verdict === 'frame') {
      r = { kind: 'frame', pts: c.frame };
    } else {
      r = (b.buds >= c.fruitingBuds || b.flags.indexOf('fruiting') >= 0) ? { kind: 'keepFruiting', pts: c.keepFruiting } : { kind: 'keepHealthy', pts: c.keepHealthy };
    }
    r.label = c.label[r.kind];
    return r;
  }

  // 還留在樹上、該處理的「最上層」枝數
  function remainingActs(tree) {
    var n = 0;
    tree.branches.forEach(function (b) {
      if (b.order < 1 || verdict(tree, b).verdict !== 'act') return;
      var a = tree.branches.get(b.parentId), skip = false;
      while (a) { if (a.order >= 1 && verdict(tree, a).verdict === 'act') { skip = true; break; } a = tree.branches.get(a.parentId); }
      if (!skip) n++;
    });
    return n;
  }

  // 冬天結束（過一年之前）算剪枝分
  function winterSkill(tree) {
    if (!S) return null;
    var good = 0, ok = 0, penalty = 0, cuts = [];
    tree.log.forEach(function (a) {
      if (!a.rating) return;
      cuts.push({ kind: a.rating.kind, pts: a.rating.pts });
      if (a.rating.kind === 'good') good++; else if (a.rating.kind === 'ok') ok++; else penalty += -a.rating.pts;
    });
    var rem = remainingActs(tree), y = S.year;
    var target = Math.min(y.targetCap, good + ok + rem);
    var units = good * y.goodUnit + ok * y.okUnit;
    var base = target === 0 ? y.skillMax : y.skillMax * Math.min(1, units / (target * y.goodUnit));
    var skill = clamp(Math.round(base - penalty), 0, y.skillMax);
    return { skill: skill, max: y.skillMax, good: good, ok: ok, penalty: penalty, remaining: rem, target: target, cuts: cuts };
  }

  function lossNow(tree) { return tree.cur && tree.cur.cutRatio ? tree.cur.cutRatio : 0; }
  // 依情境的修剪方式（幼樹整枝／一般修剪／老樹更新）看剪掉的活葉比例
  function pruneTier(tree) {
    var sc = OC.scenarios.find(tree.scenarioId), mode = (sc && sc.pruneMode) || 'routine', tiers = S.cond.prune.tiers[mode] || S.cond.prune.tiers.routine, l = lossNow(tree);
    for (var i = 0; i < tiers.length; i++) if (l <= tiers[i][0]) return tiers[i][1];
    return 0;
  }
  function pts(metrics, d) { return Math.round(S.cond.each * clamp((metrics[d.metric] - d.lo) / (d.hi - d.lo), 0, 1)); }

  // 年底算樹況分
  function yearPoints(tree, skillRec, metrics) {
    if (!S) return null;
    var dv = OC.metrics.densityValue(OC.metrics.meanLight(tree)), lab = OC.metrics.densityLabel(dv);
    var goal = S.cond.goal[tree.scenarioId] || S.cond.goal.mature;
    var noCut = skillRec.target > 0 && skillRec.good + skillRec.ok === 0; // 有該處理的枝卻一刀沒剪
    var items = [
      { key: 'density', label: '夏天密度', value: lab, pts: S.cond.density[lab] },
      { key: 'prune', label: S.cond.prune.label, pts: noCut ? 0 : pruneTier(tree), loss: lossNow(tree) },
      { key: 'goal', label: goal.label, pts: pts(metrics, goal) }
    ];
    var cond = items.reduce(function (s, x) { return s + x.pts; }, 0);
    // 剪太多：修剪量落到 0 分（而且有剪）時，當年剪枝分打對折
    var over = !noCut && lossNow(tree) > 0 && items[1].pts === 0;
    if (over) { skillRec = JSON.parse(JSON.stringify(skillRec)); skillRec.skill = Math.round(skillRec.skill * S.year.overCutSkillFactor); skillRec.over = true; }
    return { skill: skillRec.skill, skillMax: skillRec.max, detail: skillRec, cond: cond, condMax: S.cond.each * items.length, items: items, total: skillRec.skill + cond, max: skillRec.max + S.cond.each * items.length };
  }

  function total(tree) { var s = 0, m = 0; tree.history.forEach(function (h) { if (h.points) { s += h.points.total; m += h.points.max; } }); return { score: s, max: m }; }
  function titleFor(score) { for (var i = 0; i < S.titles.length; i++) if (score >= S.titles[i].min) return S.titles[i]; return S.titles[S.titles.length - 1]; }

  OC.score = { init: init, verdict: verdict, rateCut: rateCut, winterSkill: winterSkill, yearPoints: yearPoints, total: total, titleFor: titleFor, remainingActs: remainingActs, get cfg() { return S; } };
  if (typeof module !== 'undefined') module.exports = OC.score;
})();

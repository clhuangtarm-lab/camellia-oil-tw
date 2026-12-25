(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var D2R = Math.PI / 180; // 角度換算（幾何常數）

  // 將 rules.json 的 parameters 與 algo 展開為 P.<group>.<key>.value
  function params(rules) {
    var P = {};
    [rules.parameters, rules.algo || {}].forEach(function (src) {
      Object.keys(src).forEach(function (k) {
        var parts = k.split('.'), o = P;
        for (var i = 0; i < parts.length - 1; i++) { o[parts[i]] = o[parts[i]] || {}; o = o[parts[i]]; }
        o[parts[parts.length - 1]] = src[k];
      });
    });
    return P;
  }

  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
  function ids(tree) { return Array.from(tree.branches.keys()).sort(function (a, b) { return a - b; }); }
  function A(P) { return P.algo; }

  function vigorOf(P, elev, factor) {
    var a = A(P);
    return clamp((a.vigorBase.value + a.vigorElev.value * elev / 90) * factor, 0, a.vigorMax.value);
  }

  function addShoot(tree, P, rng, parent, o) {
    var a = A(P), len;
    if (o.len != null) len = o.len;
    else {
      var jit = a.lenJitter.value;
      len = P.shoot.baseLen.value * o.vigor * (a.lenLightBase.value + a.lenLightGain.value * parent.light) * rng.range(jit[0], jit[1]);
    }
    var order = o.order != null ? o.order : (parent.order >= a.shootOrder.value ? parent.order + 1 : a.shootOrder.value);
    var kind = o.kind || (order <= 2 ? 'lateral' : 'shoot');
    var b = OC.tree.addBranch(tree, parent.id, {
      order: order, t: o.t, length: len, elev: o.elev, azim: ((o.azim % 360) + 360) % 360,
      diameter: Math.max(a.minDia.value, parent.diameter * a.diaRatio.value),
      bornYear: tree.year, kind: kind, leaf: len / a.leafLen.value, vigor: o.vigor, light: parent.light
    });
    return b;
  }

  function spring(tree, P, rng) {
    var a = A(P), tr = OC.tree;
    tr.setParams(P);
    tr.recompute(tree);
    OC.metrics.computeLight(tree);
    var removed = 0, i, j;
    var head = 0, thin = 0;
    for (i = 0; i < tree.log.length; i++) {
      removed += tree.log[i].leafRemoved;
      if (tree.log[i].mode === 'head') head++; else thin++;
    }
    var cutRatio = tree.winterLeaf0 > 0 ? removed / tree.winterLeaf0 : 0;
    var heavy = cutRatio > P.leafLoss.highRisk.value;
    var severe = cutRatio >= P.leafLoss.severe.value;
    tree.lastCutRatio = cutRatio; tree.heavy = heavy; tree.severe = severe;
    tree.cur = { cutRatio: cutRatio, heavy: heavy, severe: severe, headN: head, thinN: thin, newShoots: 0, waterSprouts: 0 };
    var treeFactor = severe ? a.severeVigor.value : (heavy ? P.vigor.heavyPruneBoost.value : 1);

    var all = ids(tree), b;
    for (i = 0; i < all.length; i++) {
      b = tree.branches.get(all[i]);
      var f = treeFactor * (b.health === 'weak' ? a.weakVigor.value : 1);
      b.vigor = b.kind === 'waterSprout' ? clamp(a.waterVigor.value * treeFactor, 0, a.vigorMax.value) : vigorOf(P, b.elev, f);
    }

    var newIds = [], sprouts = [];
    for (i = 0; i < all.length; i++) {
      b = tree.branches.get(all[i]);
      if (!b || b.health === 'dead' || b.order < 1) continue;
      var age = tree.year - b.bornYear;
      if (b.headed) {
        var n = Math.round(rng.range(P.shoot.afterHeading.value - a.headSpread.value, P.shoot.afterHeading.value + a.headSpread.value));
        for (j = 0; j < n; j++) {
          var nb = addShoot(tree, P, rng, b, {
            t: rng.range(a.headT.value[0], a.headT.value[1]),
            elev: b.elev + rng.range(-a.headElev.value, a.headElev.value),
            azim: b.azim + rng.range(-a.headAzim.value, a.headAzim.value),
            vigor: vigorOf(P, b.elev, treeFactor)
          });
          nb.vigor = vigorOf(P, nb.elev, treeFactor);
          newIds.push(nb.id);
        }
        b.headed = false;
        continue;
      }
      var hasTerminal = false;
      for (j = 0; j < b.children.length; j++) {
        if (tree.branches.get(b.children[j]).t > a.terminalT.value) { hasTerminal = true; break; }
      }
      var lightF = clamp(b.light / a.lightSat.value, 0, 1);
      var vigF = clamp(b.vigor, 0, 1);
      if (!hasTerminal && b.length > 0) {
        if (rng.next() < P.shoot.terminalProb.value * vigF * lightF) {
          var te = b.elev + rng.range(-a.termElev.value, a.termElev.value) - a.droop.value;
          var nt = addShoot(tree, P, rng, b, { t: 1, elev: clamp(te, -a.minElev.value, 90), azim: b.azim + rng.range(-a.termAzim.value, a.termAzim.value), vigor: b.vigor });
          nt.vigor = vigorOf(P, nt.elev, treeFactor);
          newIds.push(nt.id);
        }
      }
      if (b.order >= 2 && b.light >= a.lateralLight.value && age <= a.lateralMaxAge.value && b.children.length < a.maxKids.value &&
        rng.next() < P.shoot.lateralProb.value) {
        var side = rng.next() < 0.5 ? -1 : 1;
        var la = a.lateralAzim.value, le = a.lateralElev.value, lt = a.lateralT.value;
        var nl = addShoot(tree, P, rng, b, {
          t: rng.range(lt[0], lt[1]), elev: clamp(b.elev + rng.range(le[0], le[1]), -a.minElev.value, 90),
          azim: b.azim + side * rng.range(la[0], la[1]), vigor: b.vigor
        });
        nl.vigor = vigorOf(P, nl.elev, treeFactor);
        newIds.push(nl.id);
      }
    }
    var shootCount = newIds.length;

    // 徒長枝
    var nSprout = 0;
    if (cutRatio > P.leafLoss.highRisk.value) {
      var scale = Math.min(a.scaleMax.value, tree.winterLeaf0 / a.scaleRefLeaf.value);
      nSprout = Math.ceil((cutRatio - P.leafLoss.highRisk.value) * P.waterSprout.perExcess.value * scale);
    }
    if (head >= P.prune.headingManyCount.value) nSprout += rng.int(a.manyExtra.value[0], a.manyExtra.value[1]);
    if (nSprout > 0) {
      // 候選：大切口附近的 order 1-2 枝；沒有則取任一 order 1-2 活枝
      var cand = [];
      tree.log.forEach(function (act) {
        var cur = act.mode === 'head' ? tree.branches.get(act.branchId) : tree.branches.get(act.parentId);
        while (cur && (cur.order > 2 || cur.health === 'dead')) cur = cur.parentId != null ? tree.branches.get(cur.parentId) : null;
        if (cur && cur.order >= 1) cand.push(cur.id);
      });
      if (!cand.length) {
        tree.branches.forEach(function (x) { if (x.order >= 1 && x.order <= 2 && x.health !== 'dead' && x.length > 0) cand.push(x.id); });
      }
      for (j = 0; j < nSprout && cand.length; j++) {
        var host = tree.branches.get(rng.pick(cand));
        var se = a.sproutElev.value, st = a.sproutT.value;
        var ns = addShoot(tree, P, rng, host, {
          t: rng.range(st[0], st[1]), elev: rng.range(se[0], se[1]), azim: rng.range(0, 360),
          vigor: a.waterVigor.value * treeFactor, len: P.waterSprout.len.value * rng.range(a.sproutLenJitter.value[0], a.sproutLenJitter.value[1]),
          kind: 'waterSprout', order: Math.max(2, host.order + 1)
        });
        sprouts.push(ns.id);
        newIds.push(ns.id);
      }
    }
    tree.newShootIds = newIds;
    tree.cur.newShoots = shootCount;
    tree.cur.waterSprouts = sprouts.length;
    tree.season = 'spring';
    tr.recompute(tree);
    return { season: 'spring', newShoots: shootCount, waterSprouts: sprouts.length, newShootIds: newIds, cutRatio: cutRatio, heavy: heavy };
  }

  function liveFruitCount(tree, cohort) {
    var s = 0;
    tree.fruitsOnTree.forEach(function (f) { if (f.cohortYear === cohort && tree.branches.has(f.branchId)) s += f.count; });
    return s;
  }

  function summer(tree, P, rng) {
    var a = A(P), tr = OC.tree;
    tr.setParams(P);
    tree.branches.forEach(function (b) {
      if (b.bornYear === tree.year && b.order >= 1) {
        b.length *= 1 + P.shoot.summerGrowth.value * (b.kind === 'waterSprout' ? a.waterGrowth.value : 1);
        b.leaf = b.length / a.leafLen.value * (b.health === 'weak' ? a.weakLeaf.value : 1);
      }
    });
    tr.recompute(tree);
    OC.metrics.computeLight(tree);

    var leaf = tr.totalLeaf(tree);
    var hanging = liveFruitCount(tree, tree.year - 1);
    var load = leaf > 0 ? hanging / leaf : 0;
    var loadFactor = clamp(1 - (load - P.load.balance.value) * P.load.penalty.value, a.loadMin.value, 1);
    var budMul = tree.heavy ? P.flowerBud.heavyPruneFactor.value : 1;
    var vr = a.budVigor.value, newBuds = 0, budSide = { s: 0, n: 0, 'in': 0 };
    var all = ids(tree), i, b;
    for (i = 0; i < all.length; i++) {
      b = tree.branches.get(all[i]);
      if (b.bornYear === tree.year && b.kind !== 'waterSprout' && b.kind !== 'trunk' && b.health !== 'dead' &&
        b.light >= P.flowerBud.lightMin.value && b.vigor >= vr[0] && b.vigor <= vr[1]) {
        var nb = Math.round(P.flowerBud.perShoot.value * b.light * loadFactor * budMul);
        b.buds += nb; newBuds += nb; budSide[OC.metrics.sideOf(tree, b)] += nb;
      }
    }
    // 遮蔭
    var deadNew = 0;
    for (i = 0; i < all.length; i++) {
      b = tree.branches.get(all[i]);
      if (b.order < 2 || b.health === 'dead') continue;
      if (b.leaf <= 0 && b.health !== 'weak') continue;
      if (b.light < P.shade.weakLight.value) {
        b.shadeYears++;
        if (b.shadeYears >= P.shade.deadYears.value) {
          // 從枝梢開始枯：底下的小枝都枯了，這一根才會枯（枯枝底下不會留下活枝）；還有活枝時先維持病弱
          var kidsAlive = b.children.some(function (cid) { var c = tree.branches.get(cid); return c && c.health !== 'dead'; });
          if (!kidsAlive) deadNew += tr.killSubtree(tree, b.id);
          else if (b.health === 'healthy') { b.health = 'weak'; b.leaf *= a.weakLeaf.value; }
        }
        else if (b.shadeYears >= a.weakYears.value && b.health === 'healthy') { b.health = 'weak'; b.leaf *= a.weakLeaf.value; }
      } else {
        b.shadeYears = 0;
        if (b.health === 'weak') { b.health = 'healthy'; b.leaf = Math.min(b.leaf / a.weakLeaf.value, b.length / a.leafLen.value); }
      }
    }
    tree.season = 'summer';
    tree.cur.deadNew = deadNew; tree.cur.loadFactor = loadFactor; tree.cur.newBuds = newBuds; tree.cur.budSide = budSide;
    tr.recompute(tree);
    return { season: 'summer', newBuds: newBuds, deadNew: deadNew, loadFactor: loadFactor };
  }

  function autumn(tree, P, rng) {
    var a = A(P), tr = OC.tree;
    tr.setParams(P);
    var maxH = P.height.target.value, year = tree.year;
    // 採收
    var harvest = 0, reach = 0, keep = [];
    tree.fruitsOnTree.forEach(function (f) {
      var br = tree.branches.get(f.branchId);
      if (f.cohortYear === year - 1) {
        if (br) { harvest += f.count; if (br.p1.z <= maxH) reach += f.count; }
      } else if (f.cohortYear >= year) keep.push(f);
    });
    tree.fruitsOnTree = keep;
    var hanging = harvest;
    var leaf = tr.totalLeaf(tree);
    // 開花
    var flowers = [], flowerTotal = 0, all = ids(tree), i, b;
    for (i = 0; i < all.length; i++) {
      b = tree.branches.get(all[i]);
      if (b.buds > 0 && b.health !== 'dead') { flowers.push({ branchId: b.id, count: b.buds }); flowerTotal += b.buds; }
      b.buds = 0;
    }
    tree.flowersOpen = flowers;
    // 結實
    var rf = flowerTotal > 0 ? clamp(leaf / (flowerTotal * P.load.leafPerFruit.value), a.loadMin.value, 1) : 1;
    var setTotal = 0, high = 0;
    for (i = 0; i < flowers.length; i++) {
      var raw = flowers[i].count * P.pollination.rate.value * rf;
      var c = Math.floor(raw);
      if (rng.next() < raw - c) c++;
      if (c > 0) {
        tree.fruitsOnTree.push({ branchId: flowers[i].branchId, cohortYear: year, count: c });
        setTotal += c;
        if (tree.branches.get(flowers[i].branchId).p1.z > maxH) high += c;
      }
    }
    // 加粗
    var subLeaf = {};
    var order = all.slice().sort(function (x, y) { return tree.branches.get(y).order - tree.branches.get(x).order; });
    order.forEach(function (id) {
      var br = tree.branches.get(id);
      subLeaf[id] = (subLeaf[id] || 0) + br.leaf;
      if (br.parentId != null) subLeaf[br.parentId] = (subLeaf[br.parentId] || 0) + subLeaf[id];
    });
    all.forEach(function (id) {
      var br = tree.branches.get(id);
      br.diameter += a.girthRate.value * Math.min(1, subLeaf[id] / a.girthRef.value);
    });
    tree.season = 'autumn';
    tree.cur.harvest = harvest; tree.cur.harvestReach = harvest > 0 ? reach / harvest : 1;
    tree.cur.flowers = flowerTotal; tree.cur.set = setTotal;
    tree.cur.tooHighFruitRatio = setTotal > 0 ? high / setTotal : 0;
    tree.cur.bigYear = leaf > 0 && (hanging / leaf) > P.load.balance.value;
    tr.recompute(tree);
    return { season: 'autumn', harvest: harvest, flowers: flowerTotal, set: setTotal, harvestReach: tree.cur.harvestReach };
  }

  function advanceSeason(tree, P, rng) {
    if (tree.season === 'winter') return spring(tree, P, rng);
    if (tree.season === 'spring') return summer(tree, P, rng);
    if (tree.season === 'summer') return autumn(tree, P, rng);
    return null;
  }

  function advanceYear(tree, P, rng, opts) {
    var a = A(P), tr = OC.tree;
    opts = opts || {};
    var stages = [];
    var skill = OC.score ? OC.score.winterSkill(tree) : null; // 剪枝分：趁冬天的修剪紀錄還在時先算
    var r1 = advanceSeason(tree, P, rng); if (opts.onSeason) opts.onSeason('spring', tree, r1);
    var r2 = advanceSeason(tree, P, rng); if (opts.onSeason) opts.onSeason('summer', tree, r2);
    var r3 = advanceSeason(tree, P, rng); if (opts.onSeason) opts.onSeason('autumn', tree, r3);
    var cur = tree.cur;
    var rec = {
      year: tree.year, cutRatio: cur.cutRatio, leafLoss: cur.cutRatio, leafLossPct: Math.round(cur.cutRatio * 100), heavy: cur.heavy, severe: cur.severe, headN: cur.headN, thinN: cur.thinN,
      newShoots: cur.newShoots, waterSprouts: cur.waterSprouts, flowers: cur.flowers, set: cur.set,
      harvest: cur.harvest, harvestReach: cur.harvestReach, deadNew: cur.deadNew || 0,
      tooHighFruitRatio: cur.tooHighFruitRatio, bigYear: cur.bigYear, newBuds: cur.newBuds, budSide: cur.budSide || null, site: tree.site || 'flat',
      actions: tree.log.map(function (x) { return { mode: x.mode, branchId: x.branchId, t: x.t, leafRemoved: x.leafRemoved }; })
    };
    // 老枝葉量遞減
    tree.branches.forEach(function (b) {
      if (b.order >= 2 && tree.year - b.bornYear >= a.leafAge.value) b.leaf *= a.leafDecay.value;
    });
    tr.recompute(tree);
    OC.metrics.computeLight(tree);
    tree.history.push(rec);
    var prev = tree.history.length > 1 ? tree.history[tree.history.length - 2].metrics : tree.startMetrics;
    rec.metrics = OC.metrics.evaluate(tree);
    rec.lightPrev = prev ? Math.round(prev.light) : Math.round(rec.metrics.light);
    rec.light = Math.round(rec.metrics.light);
    rec.lightDelta = rec.light - rec.lightPrev;
    rec.leafTotal = tr.totalLeaf(tree);
    rec.height = Math.round(tr.height(tree));
    rec.score = OC.metrics.score(rec.metrics);
    if (skill) rec.points = OC.score.yearPoints(tree, skill, rec.metrics);
    tree.log = [];
    tree.season = 'winter';
    tree.year += 1; tree.age += 1;
    tree.winterLeaf0 = rec.leafTotal;
    tree.cur = {};
    return rec;
  }

  OC.sim = { params: params, advanceSeason: advanceSeason, advanceYear: advanceYear };
  if (typeof module !== 'undefined') module.exports = OC.sim;
})();

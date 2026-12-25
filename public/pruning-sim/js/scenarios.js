(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var D2R = Math.PI / 180;
  var DATA = [];

  function init(scenarios) { DATA = scenarios; }
  function find(id) { for (var i = 0; i < DATA.length; i++) if (DATA[i].id === id) return DATA[i]; return null; }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

  function create(id, seed, site) {
    var sc = find(id);
    if (!sc) throw new Error('unknown scenario ' + id);
    var g = sc.gen, TR = OC.tree;
    var r = OC.rng((seed * 2654435761 + hash(id)) >>> 0);
    function rr(a) { return r.range(a[0], a[1]); }
    function ri(a) { return r.int(a[0], a[1]); }
    var tree = TR.create({ scenarioId: id, seed: seed, site: site, species: sc.species, age: sc.age });
    var age = sc.age;
    var trunk = TR.addBranch(tree, null, {
      kind: 'trunk', order: 0, t: 0, length: g.trunkLen, elev: 90, azim: 0, diameter: g.trunkDia,
      bornYear: -age, leaf: 0, vigor: 1
    });

    if (id === 'young') {
      TR.addBranch(tree, trunk.id, { kind: 'shoot', order: 1, t: 1, length: g.height - g.trunkLen, elev: 90, azim: 0, diameter: 1, bornYear: 0, leaf: (g.height - g.trunkLen) / 15, vigor: 1 });
      var n = ri(g.scaffoldCandidates), base = r.range(0, 360);
      for (var i = 0; i < n; i++) {
        var h = rr(g.candidateHeight), len = rr(g.candidateLen);
        var cand = TR.addBranch(tree, trunk.id, {
          kind: 'scaffold', order: 1, t: h / g.trunkLen, length: len, elev: rr(g.candidateElev),
          azim: base + i * 360 / n + r.range(-40, 40), diameter: 0.9, bornYear: -r.int(0, 1), leaf: len / 15 * 0.9, vigor: 1
        });
        var m = ri(g.lateralsPerScaffold);
        for (var j = 0; j < m; j++) {
          var ll = len * r.range(0.3, 0.5);
          TR.addBranch(tree, cand.id, {
            kind: 'lateral', order: 2, t: r.range(0.5, 0.9), length: ll, elev: clamp(cand.elev + r.range(-15, 25), 10, 85),
            azim: cand.azim + (r.next() < 0.5 ? -1 : 1) * r.range(30, 70), diameter: 0.5, bornYear: 0, leaf: ll / 15, vigor: 1
          });
        }
      }
    } else {
      var ns = ri(g.scaffolds), b0 = r.range(0, 360), scaffolds = [], laterals = [], sprouts = [];
      var sage = Math.max(3, age - 2);
      for (var s = 0; s < ns; s++) {
        var sl = rr(g.scaffoldLen);
        var sc1 = TR.addBranch(tree, trunk.id, {
          kind: 'scaffold', order: 1, t: r.range(0.72, 1), length: sl, elev: rr(g.scaffoldElev),
          azim: b0 + s * 360 / ns + r.range(-25, 25), diameter: g.trunkDia * 0.55, bornYear: -sage,
          leaf: sl / 15 * 0.1, vigor: 1
        });
        scaffolds.push(sc1);
        var m2 = ri(g.lateralsPerScaffold);
        for (var q = 0; q < m2; q++) {
          var side = q % 2 ? -1 : 1;
          var tl = 0.2 + 0.75 * (q + r.range(0.1, 0.9)) / m2;
          var ll2 = r.range(30, 75) * (0.6 + 0.4 * (1 - tl) + 0.3);
          var az = sc1.azim + side * r.range(35, 80);
          if (r.next() < g.inwardRatio) az = sc1.azim + 180 + r.range(-40, 40);
          var lat = TR.addBranch(tree, sc1.id, {
            kind: 'lateral', order: 2, t: Math.min(0.97, tl), length: ll2, elev: clamp(sc1.elev + r.range(-25, 20), -10, 85),
            azim: az, diameter: sc1.diameter * 0.5, bornYear: -r.int(2, Math.max(2, age - 3)), leaf: ll2 / 15 * 0.25, vigor: 1
          });
          laterals.push(lat);
        }
      }
      for (var w = 0; w < (g.waterSprouts || 0); w++) {
        var host = r.pick(scaffolds), wl = r.range(55, 90);
        sprouts.push(TR.addBranch(tree, host.id, {
          kind: 'waterSprout', order: 2, t: r.range(0.2, 0.55), length: wl, elev: r.range(78, 88), azim: r.range(0, 360),
          diameter: 0.9, bornYear: -r.int(0, 1), leaf: wl / 15 * 0.9, vigor: 1.3
        }));
      }
      TR.recompute(tree);
      // 交叉枝
      for (var cp = 0; cp < (g.crossingPairs || 0); cp++) {
        var sa = r.int(0, ns - 1), sb = (sa + 1) % ns;
        var la = laterals.filter(function (x) { return x.parentId === scaffolds[sa].id; });
        var lb = laterals.filter(function (x) { return x.parentId === scaffolds[sb].id; });
        if (!la.length || !lb.length) continue;
        var A = r.pick(la), B = r.pick(lb);
        var mid = { x: (A.p0.x + A.p1.x) / 2, y: (A.p0.y + A.p1.y) / 2, z: (A.p0.z + A.p1.z) / 2 };
        var dx = mid.x - B.p0.x, dy = mid.y - B.p0.y, dz = mid.z - B.p0.z, hd = Math.sqrt(dx * dx + dy * dy);
        B.azim = (Math.atan2(dy, dx) / D2R + 360) % 360;
        B.elev = clamp(Math.atan2(dz, hd) / D2R, -10, 85);
        B.length = Math.min(120, Math.sqrt(dx * dx + dy * dy + dz * dz) * 1.3);
        B.leaf = B.length / 15 * 0.25;
        TR.recompute(tree);
      }
      // 枝梢
      var shootList = [];
      laterals.forEach(function (lat2) {
        var bare = g.leafOnlyAbove && lat2.p1.z < g.leafOnlyAbove;
        if (bare) { lat2.leaf = 0; return; }
        var k = ri(g.shootsPerLateral);
        for (var e = 0; e < k; e++) {
          var term = e === 0;
          var t2 = term ? 1 : r.range(0.3, 0.95);
          var p0z = lat2.p0.z + t2 * (lat2.p1.z - lat2.p0.z);
          if (g.leafOnlyAbove && p0z < g.leafOnlyAbove) continue;
          var sl2 = r.range(14, 32);
          var sh = TR.addBranch(tree, lat2.id, {
            kind: 'shoot', order: 3, t: t2, length: sl2,
            elev: clamp(lat2.elev + (term ? r.range(-10, 15) : r.range(-30, 45)), -20, 88),
            azim: lat2.azim + (term ? r.range(-15, 15) : r.range(-55, 55)), diameter: 0.5, bornYear: r.next() < 0.55 ? 0 : -1,
            leaf: sl2 / 15, vigor: 1
          });
          shootList.push(sh);
        }
      });
      // 枯枝
      var cands = laterals.concat(shootList);
      var deadPick = [];
      cands.forEach(function (c) {
        if (r.next() < (g.deadRatio || 0)) deadPick.push(c.id);
      });
      deadPick.forEach(function (cid) { TR.killSubtree(tree, cid); }); // 枯枝底下的小枝也一起枯死
      TR.recompute(tree);
      // 初始果實與花芽
      var live = shootList.filter(function (x) { return x.health !== 'dead' && x.leaf > 0; });
      var hmax = 1;
      live.forEach(function (x) { if (x.p1.z > hmax) hmax = x.p1.z; });
      function pickShoot() {
        for (var tries = 0; tries < 30; tries++) {
          var c = r.pick(live), w2 = id === 'old' ? Math.pow(c.p1.z / hmax, 2) : 0.3 + 0.7 * (c.p1.z / hmax);
          if (r.next() < w2) return c;
        }
        return r.pick(live);
      }
      var fb = {};
      if (live.length) {
        for (var f = 0; f < g.initialFruits; f++) { var cf = pickShoot(); fb[cf.id] = (fb[cf.id] || 0) + 1; }
        Object.keys(fb).sort(function (x, y) { return x - y; }).forEach(function (k) {
          tree.fruitsOnTree.push({ branchId: +k, cohortYear: 0, count: fb[k] });
        });
        for (var bd = 0; bd < g.initialBuds; bd++) { pickShoot().buds += 1; }
      }
    }

    TR.recompute(tree);
    OC.metrics.computeLight(tree);
    if (id === 'mature' || id === 'old') {
      tree.branches.forEach(function (b) {
        if (b.order >= 2 && b.leaf > 0 && b.health === 'healthy' && b.light < OC.P.shade.weakLight.value) {
          if (id === 'old') {
            b.shadeYears = 1; b.health = 'weak'; b.leaf *= OC.P.algo.weakLeaf.value; }
        }
      });
      TR.recompute(tree);
      OC.metrics.computeLight(tree);
    }
    tree.baseLeaf = TR.totalLeaf(tree);
    tree.winterLeaf0 = tree.baseLeaf;
    tree.refs = { buds: g.initialBuds || 10, fruits: g.initialFruits || 0, height: g.height, viewHeight: g.viewHeight };
    tree.startMetrics = OC.metrics.evaluate(tree);
    return tree;
  }

  OC.scenarios = { init: init, create: create, find: find, list: function () { return DATA; } };
  if (typeof module !== 'undefined') module.exports = OC.scenarios;
})();

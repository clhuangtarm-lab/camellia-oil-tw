(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var D2R = Math.PI / 180;
  var P = null; // 參數，由 setParams 注入

  function setParams(p) { P = p; OC.P = p; }
  function pv(path, dflt) {
    if (!P) return dflt;
    var parts = path.split('.'), o = P;
    for (var i = 0; i < parts.length; i++) { o = o && o[parts[i]]; }
    return (o && o.value !== undefined) ? o.value : dflt;
  }

  function create(meta) {
    return {
      scenarioId: meta.scenarioId, seed: meta.seed, site: meta.site || 'flat', species: meta.species || 'large',
      age: meta.age || 1, year: 1, season: 'winter',
      branches: new Map(), rootId: null, nextId: 1,
      fruitsOnTree: [], flowersOpen: [], history: [], log: [],
      winterLeaf0: 0, baseLeaf: 0, refs: { buds: 10 }, lastCutRatio: 0, heavy: false,
      newShootIds: [], cur: {}, startMetrics: null
    };
  }

  function addBranch(tree, parentId, props) {
    var parent = parentId != null ? tree.branches.get(parentId) : null;
    var b = {
      id: tree.nextId++, parentId: parentId == null ? null : parentId, children: [],
      order: parent ? parent.order + 1 : 0, t: 0, length: 10, elev: 45, azim: 0, diameter: 0.5,
      bornYear: 0, kind: 'shoot', health: 'healthy', leaf: 0, vigor: 1, buds: 0,
      headed: false, shadeYears: 0, p0: { x: 0, y: 0, z: 0 }, p1: { x: 0, y: 0, z: 0 },
      light: 1, flags: []
    };
    for (var k in props) { if (Object.prototype.hasOwnProperty.call(props, k)) b[k] = props[k]; }
    tree.branches.set(b.id, b);
    if (parent) parent.children.push(b.id);
    else tree.rootId = b.id;
    return b;
  }

  function dirOf(b) {
    var e = b.elev * D2R, a = b.azim * D2R;
    return { x: Math.cos(e) * Math.cos(a), y: Math.cos(e) * Math.sin(a), z: Math.sin(e) };
  }

  function recompute(tree) {
    var root = tree.branches.get(tree.rootId);
    if (!root) return;
    var stack = [root.id];
    while (stack.length) {
      var b = tree.branches.get(stack.pop());
      var par = b.parentId != null ? tree.branches.get(b.parentId) : null;
      if (par) {
        b.p0 = {
          x: par.p0.x + b.t * (par.p1.x - par.p0.x),
          y: par.p0.y + b.t * (par.p1.y - par.p0.y),
          z: par.p0.z + b.t * (par.p1.z - par.p0.z)
        };
      } else b.p0 = { x: 0, y: 0, z: 0 };
      var d = dirOf(b);
      b.p1 = { x: b.p0.x + d.x * b.length, y: b.p0.y + d.y * b.length, z: b.p0.z + d.z * b.length };
      for (var i = 0; i < b.children.length; i++) stack.push(b.children[i]);
    }
    classify(tree);
  }

  function sub3(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function dot3(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

  // 3D 線段最短距離
  function segDist(p1, q1, p2, q2) {
    var d1 = sub3(q1, p1), d2 = sub3(q2, p2), r = sub3(p1, p2);
    var a = dot3(d1, d1), e = dot3(d2, d2), f = dot3(d2, r);
    var s, t, EPS = 1e-9;
    if (a <= EPS && e <= EPS) return Math.sqrt(dot3(r, r));
    if (a <= EPS) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
    else {
      var c = dot3(d1, r);
      if (e <= EPS) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else {
        var b = dot3(d1, d2), den = a * e - b * b;
        s = den > EPS ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
        else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
      }
    }
    var cx = p1.x + d1.x * s - (p2.x + d2.x * t), cy = p1.y + d1.y * s - (p2.y + d2.y * t), cz = p1.z + d1.z * s - (p2.z + d2.z * t);
    return Math.sqrt(cx * cx + cy * cy + cz * cz);
  }

  function isAncestor(tree, aId, bId) { // a 是 b 的祖先？
    var cur = tree.branches.get(bId);
    while (cur && cur.parentId != null) {
      if (cur.parentId === aId) return true;
      cur = tree.branches.get(cur.parentId);
    }
    return false;
  }

  function classify(tree) {
    var maxH = pv('height.target', 250), minLen = pv('waterSprout.minLen', 40);
    var fruitBy = {}, i, k;
    for (i = 0; i < tree.fruitsOnTree.length; i++) fruitBy[tree.fruitsOnTree[i].branchId] = 1;
    for (i = 0; i < tree.flowersOpen.length; i++) fruitBy[tree.flowersOpen[i].branchId] = 1;
    var list = [];
    tree.branches.forEach(function (b) {
      var f = [];
      if (b.health === 'dead') f.push('dead');
      else if (b.health === 'weak') f.push('weak');
      var age = tree.year - b.bornYear;
      if (b.kind === 'waterSprout' || (b.order >= 2 && b.elev >= 70 && b.length >= minLen && age <= 2 && b.kind !== 'scaffold' && b.kind !== 'trunk')) f.push('waterSprout');
      if (b.order >= 1 && b.p1.z > maxH && b.health !== 'dead') f.push('tooHigh');
      if (b.order >= 2) {
        var hx = b.p1.x - b.p0.x, hy = b.p1.y - b.p0.y, rx = b.p0.x, ry = b.p0.y;
        var hl = Math.sqrt(hx * hx + hy * hy), rl = Math.sqrt(rx * rx + ry * ry);
        if (hl > 3 && rl > 10) {
          var cosv = (hx * rx + hy * ry) / (hl * rl);
          if (Math.acos(Math.max(-1, Math.min(1, cosv))) / D2R > 110) f.push('inward');
        }
      }
      if ((b.buds > 0 || fruitBy[b.id]) && b.health !== 'dead') f.push('fruiting');
      b.flags = f;
      if (b.order >= 2 && b.length > 0) list.push(b);
    });

    // 空間格網：交叉與重疊
    var CELL = 24, grid = new Map();
    function key(x, y, z) { return (Math.floor(x / CELL) + 512) + ',' + (Math.floor(y / CELL) + 512) + ',' + (Math.floor(z / CELL) + 512); }
    var samples = new Map();
    list.forEach(function (b) {
      var n = Math.max(1, Math.ceil(b.length / 10)), pts = [];
      for (var s = 0; s <= n; s++) {
        var u = s / n;
        var p = { x: b.p0.x + (b.p1.x - b.p0.x) * u, y: b.p0.y + (b.p1.y - b.p0.y) * u, z: b.p0.z + (b.p1.z - b.p0.z) * u };
        pts.push(p);
        var kk = key(p.x, p.y, p.z), arr = grid.get(kk);
        if (!arr) { arr = []; grid.set(kk, arr); }
        if (arr[arr.length - 1] !== b.id) arr.push(b.id);
      }
      samples.set(b.id, pts);
    });
    var crossSet = {}, overlapSet = {};
    list.forEach(function (a) {
      var cand = {}, pts = samples.get(a.id);
      for (var s = 0; s < pts.length; s++) {
        var cx = Math.floor(pts[s].x / CELL) + 512, cy = Math.floor(pts[s].y / CELL) + 512, cz = Math.floor(pts[s].z / CELL) + 512;
        for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) for (var dz = -1; dz <= 1; dz++) {
          var arr = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
          if (arr) for (var q = 0; q < arr.length; q++) if (arr[q] > a.id) cand[arr[q]] = 1;
        }
      }
      for (var idk in cand) {
        var b = tree.branches.get(+idk);
        if (a.parentId === b.id || b.parentId === a.id || a.parentId === b.parentId) continue;
        if (isAncestor(tree, a.id, b.id) || isAncestor(tree, b.id, a.id)) continue;
        if (a.health === 'dead' && b.health === 'dead') continue;
        if (segDist(a.p0, a.p1, b.p0, b.p1) < 6) { crossSet[a.id] = 1; crossSet[b.id] = 1; continue; }
        // 重疊
        var ad = Math.abs(((a.azim - b.azim) % 360 + 540) % 360 - 180);
        var azDiff = ad;
        var ma = (a.p0.z + a.p1.z) / 2, mb = (b.p0.z + b.p1.z) / 2;
        if (azDiff < 15 && Math.abs(ma - mb) < 20) {
          var da = dirOf(a), db = dirOf(b);
          var ang = Math.acos(Math.max(-1, Math.min(1, dot3(da, db)))) / D2R;
          if (ang < 20 && segDist(a.p0, a.p1, b.p0, b.p1) < 25) {
            var weaker = (a.leaf < b.leaf || (a.leaf === b.leaf && a.light <= b.light)) ? a : b;
            overlapSet[weaker.id] = 1;
          }
        }
      }
    });
    for (k in crossSet) tree.branches.get(+k).flags.push('crossing');
    for (k in overlapSet) tree.branches.get(+k).flags.push('overlap');
  }

  // 枝枯死時，連同底下整串一起枯死（枯枝上不會還有活葉與花芽）。回傳新增的枯死枝數
  function killSubtree(tree, id) {
    var n = 0;
    collectSubtree(tree, id).concat([id]).forEach(function (x) {
      var b = tree.branches.get(x);
      if (b && b.health !== 'dead') { b.health = 'dead'; b.leaf = 0; b.buds = 0; n++; }
    });
    return n;
  }
  function collectSubtree(tree, id) {
    var out = [], stack = [id];
    while (stack.length) {
      var b = tree.branches.get(stack.pop());
      if (!b) continue;
      out.push(b.id);
      for (var i = 0; i < b.children.length; i++) stack.push(b.children[i]);
    }
    return out;
  }
  function subtreeLeaf(tree, id) {
    var ids = collectSubtree(tree, id), s = 0;
    for (var i = 0; i < ids.length; i++) s += tree.branches.get(ids[i]).leaf;
    return s;
  }
  function totalLeaf(tree) {
    var s = 0;
    tree.branches.forEach(function (b) { s += b.leaf; });
    return s;
  }
  function deepB(b) {
    var c = {};
    for (var k in b) c[k] = b[k];
    c.children = b.children.slice(); c.flags = b.flags.slice();
    c.p0 = { x: b.p0.x, y: b.p0.y, z: b.p0.z }; c.p1 = { x: b.p1.x, y: b.p1.y, z: b.p1.z };
    return c;
  }
  function sortChildren(tree, b) { b.children.sort(function (x, y) { return x - y; }); }

  function cut(tree, branchId, t) {
    var b = tree.branches.get(branchId);
    if (!b) return { ok: false, reason: '找不到這根枝條。' };
    var thinMax = pv('cut.thinMaxT', 0.12);
    if (b.order === 0 && t < 0.3) return { ok: false, reason: '主幹基部不能剪。' };
    var thin = t <= thinMax;
    if (!thin && t >= 0.97) return { ok: false, reason: '剪點太靠近枝端，沒有可以剪掉的部分。' };
    var act = { type: 'cut', mode: thin ? 'thin' : 'head', branchId: branchId, t: t, removed: [], prev: null, leafRemoved: 0, fruits: [], flowers: [], parentId: b.parentId, year: tree.year };
    act.rating = OC.score ? OC.score.rateCut(tree, b, thin) : null; // 剪下前先替這一刀打分（復原時隨 log 一起移除）
    var removeIds = [];
    if (thin) {
      removeIds = collectSubtree(tree, branchId);
    } else {
      act.prev = { length: b.length, headed: b.headed, leaf: b.leaf, buds: b.buds };
      for (var i = 0; i < b.children.length; i++) {
        var c = tree.branches.get(b.children[i]);
        if (c.t > t) removeIds = removeIds.concat(collectSubtree(tree, c.id));
      }
    }
    var leafRemoved = 0, rs = {};
    removeIds.forEach(function (id) { rs[id] = 1; });
    removeIds.forEach(function (id) { var r = tree.branches.get(id); if (r.health !== 'dead') leafRemoved += r.leaf; act.removed.push(deepB(r)); });
    if (!thin) {
      if (b.health !== 'dead') leafRemoved += b.leaf * (1 - t);
      b.leaf = b.leaf * t; b.length = b.length * t; b.headed = true;
      b.buds = Math.round(b.buds * t);
      b.children = b.children.filter(function (cid) { return !rs[cid]; });
    } else {
      var par = tree.branches.get(b.parentId);
      if (par) par.children = par.children.filter(function (cid) { return cid !== branchId; });
    }
    removeIds.forEach(function (id) { tree.branches.delete(id); });
    act.fruits = tree.fruitsOnTree.filter(function (f) { return rs[f.branchId]; }).map(function (f) { return { branchId: f.branchId, cohortYear: f.cohortYear, count: f.count }; });
    act.flowers = tree.flowersOpen.filter(function (f) { return rs[f.branchId]; }).map(function (f) { return { branchId: f.branchId, count: f.count }; });
    tree.fruitsOnTree = tree.fruitsOnTree.filter(function (f) { return !rs[f.branchId]; });
    tree.flowersOpen = tree.flowersOpen.filter(function (f) { return !rs[f.branchId]; });
    act.leafRemoved = leafRemoved;
    act.removedCount = removeIds.length;
    tree.log.push(act);
    recompute(tree);
    return { ok: true, mode: act.mode, removedIds: removeIds, leafRemoved: leafRemoved };
  }

  function undo(tree) {
    var act = tree.log.pop();
    if (!act) return false;
    var b = tree.branches.get(act.branchId);
    if (act.mode === 'head' && act.prev && b) {
      b.length = act.prev.length; b.headed = act.prev.headed; b.leaf = act.prev.leaf; b.buds = act.prev.buds;
    }
    act.removed.forEach(function (r) { tree.branches.set(r.id, deepB(r)); });
    // 還原父子關係
    act.removed.forEach(function (r) {
      var p = tree.branches.get(r.parentId);
      if (p && p.children.indexOf(r.id) < 0) { p.children.push(r.id); sortChildren(tree, p); }
    });
    var arr = Array.from(tree.branches.entries()).sort(function (x, y) { return x[0] - y[0]; });
    tree.branches = new Map(arr);
    act.fruits.forEach(function (f) { tree.fruitsOnTree.push(f); });
    act.flowers.forEach(function (f) { tree.flowersOpen.push(f); });
    tree.fruitsOnTree.sort(function (x, y) { return (x.branchId - y.branchId) || (x.cohortYear - y.cohortYear); });
    tree.flowersOpen.sort(function (x, y) { return x.branchId - y.branchId; });
    recompute(tree);
    return true;
  }

  function clone(tree) {
    var t = {};
    for (var k in tree) t[k] = tree[k];
    t.branches = new Map();
    tree.branches.forEach(function (b, id) { t.branches.set(id, deepB(b)); });
    t.fruitsOnTree = tree.fruitsOnTree.map(function (f) { return { branchId: f.branchId, cohortYear: f.cohortYear, count: f.count }; });
    t.flowersOpen = tree.flowersOpen.map(function (f) { return { branchId: f.branchId, count: f.count }; });
    t.history = JSON.parse(JSON.stringify(tree.history));
    t.log = JSON.parse(JSON.stringify(tree.log));
    t.refs = JSON.parse(JSON.stringify(tree.refs));
    t.cur = JSON.parse(JSON.stringify(tree.cur || {}));
    t.newShootIds = (tree.newShootIds || []).slice();
    t.startMetrics = tree.startMetrics ? JSON.parse(JSON.stringify(tree.startMetrics)) : null;
    return t;
  }

  // 序列化（Map 轉陣列，依 id 排序）
  function toJSON(tree) {
    var o = {};
    for (var k in tree) o[k] = tree[k];
    o.branches = Array.from(tree.branches.values()).sort(function (a, b) { return a.id - b.id; });
    return JSON.parse(JSON.stringify(o));
  }
  function fromJSON(o) {
    var t = {};
    for (var k in o) t[k] = o[k];
    t.branches = new Map();
    o.branches.forEach(function (b) { t.branches.set(b.id, b); });
    return t;
  }

  OC.tree = {
    setParams: setParams, create: create, addBranch: addBranch, recompute: recompute, classify: classify,
    cut: cut, undo: undo, clone: clone, subtreeLeaf: subtreeLeaf, totalLeaf: totalLeaf, collectSubtree: collectSubtree, killSubtree: killSubtree,
    toJSON: toJSON, fromJSON: fromJSON, dirOf: dirOf, segDist: segDist,
    height: function (tree) { var h = 0; tree.branches.forEach(function (b) { if (b.p1.z > h) h = b.p1.z; }); return h; }
  };
  if (typeof module !== 'undefined') module.exports = OC.tree;
})();

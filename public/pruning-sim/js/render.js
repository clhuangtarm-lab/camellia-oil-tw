(function () {
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var TAU = Math.PI * 2;

  function hash(a, b) {
    var h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
  function hex2rgb(h) {
    h = (h || '#000').trim();
    if (h[0] === '#') {
      if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
      return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
    }
    var m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(h);
    return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
  }
  function mix(a, b, t) {
    var A = hex2rgb(a), B = hex2rgb(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var W = 300, H = 300, dpr = 1, col = {}, segs = [], lastView = null;
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    function refreshColors() {
      if (opts.colors) { col = {}; Object.keys(opts.colors).forEach(function (k) { col[k] = opts.colors[k]; }); return; }
      var cs = getComputedStyle(document.documentElement);
      ['bg', 'surface', 'ink', 'muted', 'line', 'leaf', 'leaf-2', 'shoot', 'bark', 'oil', 'oil-ink', 'petal', 'stamen', 'fruit', 'warn', 'ok', 'sky', 'soil', 'font-body', 'font-data'].forEach(function (k) {
        col[k] = cs.getPropertyValue('--' + k).trim();
      });
    }
    function resize() {
      if (opts.size) { // 離屏繪製（匯出結果圖）：固定尺寸與配色，不讀 DOM
        dpr = 1; W = opts.size.w; H = opts.size.h; canvas.width = W; canvas.height = H; refreshColors(); return;
      }
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      var r = canvas.getBoundingClientRect();
      W = Math.max(100, Math.round(r.width)); H = Math.max(100, Math.round(r.height));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      refreshColors();
    }

    function draw(tree, st) {
      st = st || {};
      if (!col.bg) refreshColors();
      var P = OC.P, sc = OC.scenarios.find(tree.scenarioId);
      var top = st.view === 'top', overlay = st.overlay || 'none';
      var sv = st.seasonVisual || null, anim = sv ? sv.anim : 1;
      var newSet = sv && sv.newIds ? sv.newIds : null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // ---- 投影與縮放 ----
      var left = top ? 12 : 46, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, hMax = 0;
      tree.branches.forEach(function (b) {
        var pts = [b.p1];
        for (var i = 0; i < pts.length; i++) {
          var px = top ? pts[i].x : pts[i].x + 0.28 * pts[i].y, py = top ? pts[i].y : 0;
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (top) { if (py < minY) minY = py; if (py > maxY) maxY = py; }
          if (pts[i].z > hMax) hMax = pts[i].z;
        }
      });
      if (minX > maxX) { minX = -50; maxX = 50; minY = -50; maxY = 50; }
      var s, cx, cy, gy;
      if (top) {
        var ext = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY), 60) + 25;
        s = Math.min(W - left * 2, H - 24) / 2 / ext;
        cx = W / 2; cy = H / 2; gy = H;
      } else {
        var viewH = Math.max(hMax * 1.18, Math.min(hMax * 1.5, sc ? sc.gen.viewHeight : 300, 320));
        var hs = H * 0.9 / viewH;
        var ws = (W - left - 16) / (maxX - minX + 70);
        s = Math.min(hs, ws);
        gy = H * 0.96;
        cx = left + (W - left) / 2 - (minX + maxX) / 2 * s;
        cy = gy;
      }
      function pj(p) {
        return top ? { x: cx + p.x * s, y: cy - p.y * s } : { x: cx + (p.x + 0.28 * p.y) * s, y: gy - (p.z + 0.12 * p.y) * s };
      }
      lastView = { top: top, s: s };

      // ---- 背景 ----
      ctx.fillStyle = col.sky; ctx.fillRect(0, 0, W, H);
      if (!top) {
        ctx.fillStyle = col.soil; ctx.fillRect(0, gy, W, H - gy);
        ctx.strokeStyle = col.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke();
        drawRuler(P, s, gy);
      } else {
        // 俯視：同心圈 + 120 度參考線
        ctx.strokeStyle = col.line; ctx.lineWidth = 1;
        for (var rr = 100; rr <= 400; rr += 100) { ctx.beginPath(); ctx.arc(cx, cy, rr * s, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = col.muted; ctx.font = '11px ' + col['font-data'];
        ctx.fillText('1 m', cx + 100 * s + 3, cy - 3);
        if (sc && sc.formTarget.type === 'open') {
          var first = null;
          tree.branches.forEach(function (b) { if (b.order === 1 && b.kind === 'scaffold' && first === null) first = b.azim; });
          ctx.setLineDash([3, 5]); ctx.strokeStyle = col.oil; ctx.globalAlpha = 0.7;
          for (var k = 0; k < 3; k++) {
            var a = ((first || 0) + k * 120) * Math.PI / 180;
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * ext * s, cy - Math.sin(a) * ext * s); ctx.stroke();
          }
          ctx.setLineDash([]); ctx.globalAlpha = 1;
        }
        ctx.fillStyle = col.muted; ctx.font = '12px ' + col['font-body'];
        ctx.fillText('俯視　上方為北', 10, 18);
      }

      // ---- 準備枝條 ----
      var list = [];
      tree.branches.forEach(function (b) { list.push(b); });
      if (top) list.sort(function (a, b) { return a.p1.z - b.p1.z; });
      else list.sort(function (a, b) { return (b.p0.y + b.p1.y) - (a.p0.y + a.p1.y); });
      segs = [];
      var winter = tree.season === 'winter';
      var scr = {};
      list.forEach(function (b) {
        var f = 1;
        if (newSet && newSet.has(b.id)) f = sv.season === 'spring' ? anim : (sv.season === 'summer' ? 0.7 + 0.3 * anim : 1);
        var a0 = pj(b.p0), a1 = pj({ x: b.p0.x + (b.p1.x - b.p0.x) * f, y: b.p0.y + (b.p1.y - b.p0.y) * f, z: b.p0.z + (b.p1.z - b.p0.z) * f });
        scr[b.id] = { a0: a0, a1: a1, f: f };
        if (f > 0.02) segs.push({ id: b.id, x0: a0.x, y0: a0.y, x1: a1.x, y1: a1.y, order: b.order });
      });
      function isYoung(b) { return (tree.year - b.bornYear) <= (winter ? 1 : 0) && b.order >= 1; }

      // ---- 枝幹 ----
      list.forEach(function (b) {
        var sg = scr[b.id]; if (sg.f <= 0.02) return;
        var w0 = Math.max(1.6, b.diameter * s * (top ? 0.6 : 1)), w1 = Math.max(1.2, w0 * (b.order === 0 ? 0.72 : 0.78));
        var dx = sg.a1.x - sg.a0.x, dy = sg.a1.y - sg.a0.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / L, ny = dx / L;
        var color;
        if (b.health === 'dead') color = mix(col.muted, col.sky, 0.55);
        else if (b.health === 'weak') color = mix(col.bark, col.muted, 0.55);
        else if (isYoung(b) && b.order >= 2) color = mix(col.shoot, col.bark, winter ? 0.45 : 0.1);
        else color = col.bark;
        if (b.health === 'dead') {
          ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.4, w1); ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(sg.a0.x, sg.a0.y); ctx.lineTo(sg.a1.x, sg.a1.y); ctx.stroke(); ctx.setLineDash([]);
          return;
        }
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(sg.a0.x + nx * w0 / 2, sg.a0.y + ny * w0 / 2);
        ctx.lineTo(sg.a1.x + nx * w1 / 2, sg.a1.y + ny * w1 / 2);
        ctx.lineTo(sg.a1.x - nx * w1 / 2, sg.a1.y - ny * w1 / 2);
        ctx.lineTo(sg.a0.x - nx * w0 / 2, sg.a0.y - ny * w0 / 2);
        ctx.closePath(); ctx.fill();
        if (w1 > 2.2) { ctx.beginPath(); ctx.arc(sg.a1.x, sg.a1.y, w1 / 2, 0, TAU); ctx.fill(); }
        if (b.order === 0) { // 樹皮淡線
          ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(sg.a0.x + nx * w0 * 0.15, sg.a0.y + ny * w0 * 0.15); ctx.lineTo(sg.a1.x + nx * w1 * 0.15, sg.a1.y + ny * w1 * 0.15); ctx.stroke();
        }
      });

      // ---- 葉 ----
      var Lpx = clamp(5.8 * s, 6, 17);
      var lightA = '#1f3a5c', lightB = '#e8b53c';
      list.forEach(function (b) {
        if (b.leaf <= 0 || b.health === 'dead') return;
        var sg = scr[b.id], f = sg.f; if (f <= 0.02) return;
        var lf = b.leaf * (newSet && newSet.has(b.id) && sv.season === 'spring' ? anim : 1);
        var dx = sg.a1.x - sg.a0.x, dy = sg.a1.y - sg.a0.y;
        var baseA, baseB;
        if (overlay === 'light') { baseA = mix(lightA, lightB, b.light); baseB = mix(lightA, lightB, clamp(b.light + 0.12, 0, 1)); }
        else if (b.health === 'weak') { baseA = mix(col.leaf, col.muted, 0.5); baseB = mix(col['leaf-2'], col.muted, 0.5); }
        else { baseA = col.leaf; baseB = col['leaf-2']; }
        // 葉團陰影
        var rad = Math.sqrt(lf) * s * (top ? 2.8 : 3.4);
        if (rad > 1.5) {
          ctx.globalAlpha = top ? 0.3 : 0.3; ctx.fillStyle = overlay === 'light' ? baseA : col.leaf;
          ctx.beginPath(); ctx.arc(sg.a0.x + dx * 0.7, sg.a0.y + dy * 0.7, rad, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
        }
        if (top) return;
        var n = Math.min(54, Math.ceil(lf * 7));
        var spread = Lpx * 1.15;
        ctx.fillStyle = baseA; ctx.beginPath();
        var hl = [];
        var i;
        for (i = 0; i < n; i += 2) leafPath(b.id, i, sg, dx, dy, spread, Lpx, hl);
        ctx.fill();
        ctx.fillStyle = baseB; ctx.beginPath();
        for (i = 1; i < n; i += 2) leafPath(b.id, i, sg, dx, dy, spread, Lpx, hl);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.beginPath();
        for (i = 0; i < hl.length; i += 4) { ctx.moveTo(hl[i], hl[i + 1]); ctx.lineTo(hl[i + 2], hl[i + 3]); }
        ctx.stroke();
      });

      // ---- 生長勢疊圖 ----
      if (overlay === 'vigor') {
        var tt = (st.time || 0) * 0.03;
        ctx.lineCap = 'round';
        list.forEach(function (b) {
          if (b.health === 'dead' || b.order < 1) return;
          var sg = scr[b.id];
          ctx.setLineDash([5, 7]); ctx.lineDashOffset = reduce ? 0 : -tt * (0.3 + b.vigor);
          ctx.strokeStyle = mix(col['oil-ink'], col.oil, clamp(b.vigor / 1.3, 0, 1));
          ctx.globalAlpha = 0.45 + 0.5 * clamp(b.vigor / 1.3, 0, 1);
          ctx.lineWidth = 1.5 + 2 * clamp(b.vigor, 0, 1.4);
          ctx.beginPath(); ctx.moveTo(sg.a0.x, sg.a0.y); ctx.lineTo(sg.a1.x, sg.a1.y); ctx.stroke();
        });
        ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      }

      // ---- 花芽、花、果 ----
      var fr = clamp(2.3 * s, 2.6, 6);
      list.forEach(function (b) {
        if (b.buds > 0 && b.health !== 'dead') {
          var sg = scr[b.id], n = Math.min(b.buds, 4);
          ctx.fillStyle = mix(col.petal, col.shoot, 0.35);
          for (var i = 0; i < n; i++) {
            var u = 0.6 + 0.4 * hash(b.id, i + 50), ox = (hash(b.id, i + 60) - 0.5) * 8, oy = (hash(b.id, i + 70) - 0.5) * 8;
            ctx.beginPath(); ctx.arc(sg.a0.x + (sg.a1.x - sg.a0.x) * u + ox, sg.a0.y + (sg.a1.y - sg.a0.y) * u + oy, 2.2, 0, TAU); ctx.fill();
          }
        }
      });
      var fa = sv && sv.season === 'autumn' ? anim : 1;
      tree.fruitsOnTree.forEach(function (f) {
        var b = tree.branches.get(f.branchId); if (!b) return;
        var sg = scr[b.id];
        var rip = tree.season === 'winter' ? 0.4 : (tree.season === 'spring' ? 0.45 : (tree.season === 'summer' ? 0.7 : (f.cohortYear === tree.year - 1 ? 1 : 0.2)));
        var alpha = (tree.season === 'autumn' && f.cohortYear === tree.year - 1) ? 1 - 0.0 * fa : (tree.season === 'autumn' ? fa : 1);
        if (sv && sv.season === 'autumn' && f.cohortYear === tree.year - 1) alpha = 1 - anim; // 採收：舊果逐漸消失
        if (alpha <= 0.02) return;
        var n = Math.min(f.count, 2);
        for (var i = 0; i < n; i++) {
          var u = 0.45 + 0.55 * hash(b.id, i + 10), ox = (hash(b.id, i + 20) - 0.5) * 12, oy = 3 + hash(b.id, i + 30) * 7;
          var x = sg.a0.x + (sg.a1.x - sg.a0.x) * u + ox, y = sg.a0.y + (sg.a1.y - sg.a0.y) * u + oy;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = mix('#7fa24a', col.fruit, rip);
          ctx.beginPath(); ctx.arc(x, y, fr, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.arc(x - fr * 0.25, y - fr * 0.25, fr * 0.55, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      });
      if (tree.season === 'autumn' || tree.season === 'winter') {
        tree.flowersOpen.forEach(function (f) {
          var b = tree.branches.get(f.branchId); if (!b) return;
          var sg = scr[b.id], n = Math.min(f.count, 3);
          for (var i = 0; i < n; i++) {
            var u = 0.55 + 0.45 * hash(b.id, i + 1), ox = (hash(b.id, i + 2) - 0.5) * 16, oy = (hash(b.id, i + 3) - 0.5) * 12;
            var x = sg.a0.x + (sg.a1.x - sg.a0.x) * u + ox, y = sg.a0.y + (sg.a1.y - sg.a0.y) * u + oy;
            flower(x, y, fr * 1.15 * (sv && sv.season === 'autumn' ? anim : 1), hash(b.id, i + 4) * TAU);
          }
        });
      }

      // ---- 提示枝（橘紅虛線外框，待評估，不代表必須剪除）----
      if (st.hintIds && st.hintIds.size) {
        ctx.setLineDash([6, 5]); ctx.strokeStyle = col.warn; ctx.lineCap = 'butt'; ctx.globalAlpha = 0.9;
        st.hintIds.forEach(function (id) {
          var b = tree.branches.get(id), sg = scr[id]; if (!b || !sg) return;
          var w = Math.max(2, b.diameter * s) + 5, dx = sg.a1.x - sg.a0.x, dy = sg.a1.y - sg.a0.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
          var nx = -dy / L * w / 2, ny = dx / L * w / 2;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(sg.a0.x + nx, sg.a0.y + ny); ctx.lineTo(sg.a1.x + nx, sg.a1.y + ny);
          ctx.moveTo(sg.a0.x - nx, sg.a0.y - ny); ctx.lineTo(sg.a1.x - nx, sg.a1.y - ny); ctx.stroke();
        });
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      // ---- hover / 選取 ----
      function strokeBranch(id, w, color, alpha) {
        var sg = scr[id]; if (!sg) return;
        ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sg.a0.x, sg.a0.y); ctx.lineTo(sg.a1.x, sg.a1.y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      }
      if (st.hoverId != null && st.hoverId !== st.selectedId && tree.branches.has(st.hoverId)) {
        strokeBranch(st.hoverId, Math.max(3, tree.branches.get(st.hoverId).diameter * s + 4), col.oil, 0.45);
      }
      if (st.selectedId != null && tree.branches.has(st.selectedId)) {
        var sb = tree.branches.get(st.selectedId);
        strokeBranch(st.selectedId, Math.max(3, sb.diameter * s) + 6, col.oil, 0.6);
        var cp = st.cutPreview;
        if (cp && cp.id === st.selectedId) {
          var thin = cp.t <= P.cut.thinMaxT.value, t = thin ? 0 : cp.t;
          // 將被移除的部分
          var sgm = scr[sb.id];
          ctx.lineCap = 'round';
          var rx0 = sgm.a0.x + (sgm.a1.x - sgm.a0.x) * t, ry0 = sgm.a0.y + (sgm.a1.y - sgm.a0.y) * t;
          ctx.globalAlpha = 0.6; ctx.strokeStyle = col.warn; ctx.lineWidth = Math.max(3, sb.diameter * s) + 3;
          ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(sgm.a1.x, sgm.a1.y); ctx.stroke();
          sb.children.forEach(function (cid) {
            var c = tree.branches.get(cid);
            if (thin || c.t > cp.t) {
              OC.tree.collectSubtree(tree, cid).forEach(function (id2) {
                var b2 = tree.branches.get(id2), s2 = scr[id2]; if (!s2) return;
                ctx.lineWidth = Math.max(2.5, b2.diameter * s + 2);
                ctx.beginPath(); ctx.moveTo(s2.a0.x, s2.a0.y); ctx.lineTo(s2.a1.x, s2.a1.y); ctx.stroke();
              });
            }
          });
          ctx.globalAlpha = 1; ctx.lineCap = 'butt';
          // 剪刀標記
          var ang = Math.atan2(sgm.a1.y - sgm.a0.y, sgm.a1.x - sgm.a0.x);
          var mx = sgm.a0.x + (sgm.a1.x - sgm.a0.x) * (thin ? 0.02 : cp.t), my = sgm.a0.y + (sgm.a1.y - sgm.a0.y) * (thin ? 0.02 : cp.t);
          var ca = thin ? ang + Math.PI / 2 : ang + Math.PI / 2 + 0.6, ll = 13;
          ctx.strokeStyle = col.ink; ctx.lineWidth = 4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(mx - Math.cos(ca) * ll, my - Math.sin(ca) * ll); ctx.lineTo(mx + Math.cos(ca) * ll, my + Math.sin(ca) * ll); ctx.stroke();
          ctx.strokeStyle = col.warn; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(mx - Math.cos(ca) * ll, my - Math.sin(ca) * ll); ctx.lineTo(mx + Math.cos(ca) * ll, my + Math.sin(ca) * ll); ctx.stroke();
          ctx.fillStyle = col.surface; ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(mx, my, 3.5, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.lineCap = 'butt';
        }
      }
    }

    function leafPath(id, i, sg, dx, dy, spread, Lpx, hl) {
      var u = 0.3 + 0.7 * hash(id, i * 3 + 1), ang = hash(id, i * 3 + 2) * TAU, r = Math.sqrt(hash(id, i * 3 + 3)) * spread;
      var x = sg.a0.x + dx * u + Math.cos(ang) * r, y = sg.a0.y + dy * u + Math.sin(ang) * r * 0.85;
      var rot = hash(id, i * 3 + 4) * Math.PI;
      var rx = Lpx * 0.5, ry = Lpx * 0.3, c = Math.cos(rot), s2 = Math.sin(rot);
      ctx.moveTo(x + rx * c, y + rx * s2);
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
      hl.push(x - rx * 0.7 * c, y - rx * 0.7 * s2, x + rx * 0.7 * c, y + rx * 0.7 * s2);
    }

    function flower(x, y, r, rot) {
      var i;
      ctx.fillStyle = col.petal; ctx.strokeStyle = 'rgba(80,80,60,0.45)'; ctx.lineWidth = 0.8;
      for (i = 0; i < 5; i++) {
        var a = rot + i * TAU / 5;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.62, r * 0.46, a, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = col.stamen;
      ctx.beginPath(); ctx.arc(x, y, r * 0.38, 0, TAU); ctx.fill();
      ctx.fillStyle = col['oil-ink'];
      for (i = 0; i < 5; i++) { var b = i * TAU / 5 + rot; ctx.fillRect(x + Math.cos(b) * r * 0.25 - 0.5, y + Math.sin(b) * r * 0.25 - 0.5, 1, 1); }
    }

    function drawRuler(P, s, gy) {
      var i, y;
      ctx.font = '11px ' + col['font-data']; ctx.textBaseline = 'middle';
      // 建議管理高度帶
      var yE = gy - P.height.easy.value * s, yT = gy - P.height.target.value * s, yD = gy - P.height.difficult.value * s;
      ctx.fillStyle = col.oil; ctx.globalAlpha = 0.1; ctx.fillRect(40, yT, W - 40, yE - yT); ctx.globalAlpha = 1;
      ctx.strokeStyle = col.muted; ctx.fillStyle = col.muted; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(40.5, gy); ctx.lineTo(40.5, gy - 420 * s); ctx.stroke();
      for (i = 0; i <= 450; i += 50) {
        y = gy - i * s; if (y < 4) break;
        ctx.beginPath(); ctx.moveTo(40, y + 0.5); ctx.lineTo(i % 100 === 0 ? 30 : 35, y + 0.5); ctx.stroke();
        if (i % 100 === 0 && i > 0) { ctx.textAlign = 'right'; ctx.fillText(i / 100 + ' m', 27, y); }
      }
      ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
      [[yE, col.ok, P.height.easy.value + ' 人工採收便利'], [yT, col.oil, P.height.target.value + ' 建議管理高度上緣', col['oil-ink']], [yD, col.warn, P.height.difficult.value + ' 建議評估矮化']].forEach(function (L) {
        ctx.strokeStyle = L[1]; ctx.beginPath(); ctx.moveTo(44, L[0] + 0.5); ctx.lineTo(W, L[0] + 0.5); ctx.stroke();
        ctx.fillStyle = L[3] || L[1]; ctx.textAlign = 'right'; ctx.font = '11px ' + col['font-body'];
        ctx.fillText(L[2], W - 6, L[0] - 7);
      });
      ctx.setLineDash([]); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    function hitTest(x, y, touch) {
      var lim = touch ? 18 : 12, best = null, bd = 1e9;
      for (var i = 0; i < segs.length; i++) {
        var sg = segs[i], dx = sg.x1 - sg.x0, dy = sg.y1 - sg.y0, l2 = dx * dx + dy * dy;
        var t = l2 > 0 ? clamp(((x - sg.x0) * dx + (y - sg.y0) * dy) / l2, 0, 1) : 0;
        var px = sg.x0 + dx * t, py = sg.y0 + dy * t, d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
        if (d <= lim) {
          var score = d - sg.order * 0.6;
          if (score < bd) { bd = score; best = { id: sg.id, t: t, dist: d }; }
        }
      }
      return best;
    }

    resize();
    return { draw: draw, hitTest: hitTest, resize: resize, refreshColors: refreshColors, get size() { return { w: W, h: H }; }, get view() { return lastView; }, get segs() { return segs; } };
  }

  // 手冊用：畫樹形示意（開心形／自然圓頭形），type: 'open' | 'round'，side/top
  function drawForm(canvas, type, view) {
    var ctx = canvas.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = canvas.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs = getComputedStyle(document.documentElement);
    function v(k) { return cs.getPropertyValue('--' + k).trim(); }
    ctx.fillStyle = v('sky'); ctx.fillRect(0, 0, W, H);
    var cx = W / 2, gy = H - 18, n = type === 'open' ? 3 : 4;
    var s = Math.min(W / 300, H / 230);
    if (view === 'top') {
      var cy = H / 2;
      ctx.strokeStyle = v('line'); ctx.beginPath(); ctx.arc(cx, cy, 90 * s, 0, TAU); ctx.stroke();
      for (var i = 0; i < n; i++) {
        var a = -Math.PI / 2 + i * TAU / n;
        ctx.strokeStyle = v('bark'); ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * 85 * s, cy + Math.sin(a) * 85 * s); ctx.stroke();
        ctx.fillStyle = v('leaf'); ctx.globalAlpha = 0.5;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 62 * s, cy + Math.sin(a) * 62 * s, 22 * s, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = v('bark'); ctx.beginPath(); ctx.arc(cx, cy, 6, 0, TAU); ctx.fill();
      if (type === 'open') { ctx.fillStyle = v('oil-ink'); ctx.font = '12px ' + v('font-body'); ctx.textAlign = 'center'; ctx.fillText('約 120°', cx + 24 * s, cy - 6); }
      return;
    }
    ctx.fillStyle = v('soil'); ctx.fillRect(0, gy, W, H - gy);
    ctx.strokeStyle = v('bark'); ctx.lineCap = 'round'; ctx.lineWidth = 7;
    var th = 50 * s;
    ctx.beginPath(); ctx.moveTo(cx, gy); ctx.lineTo(cx, gy - th); ctx.stroke();
    var arms = type === 'open' ? [-1, 0.0001, 1] : [-1, -0.45, 0.45, 1];
    arms.forEach(function (d, i) {
      var ex = cx + d * (type === 'open' ? 85 : 80) * s, ey = gy - th - (type === 'open' ? 100 - Math.abs(d) * 20 : 110 - Math.abs(d) * 25) * s;
      if (type === 'open' && d > -0.5 && d < 0.5) return;
      ctx.lineWidth = 4; ctx.strokeStyle = v('bark');
      ctx.beginPath(); ctx.moveTo(cx, gy - th); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillStyle = v('leaf'); ctx.globalAlpha = 0.85;
      for (var k = 0; k < 14; k++) {
        var u = 0.35 + 0.65 * (k / 14), px = cx + (ex - cx) * u + Math.sin(k * 7 + i) * 14 * s, py = gy - th + (ey - gy + th) * u + Math.cos(k * 5 + i) * 10 * s;
        ctx.beginPath(); ctx.ellipse(px, py, 8 * s, 4 * s, k, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    if (type === 'open') {
      ctx.fillStyle = v('leaf'); ctx.globalAlpha = 0.85;
      [-1, 1].forEach(function (d) {
        var ex = cx + d * 85 * s, ey = gy - th - 100 * s;
        for (var k = 0; k < 10; k++) { ctx.beginPath(); ctx.ellipse(ex + Math.sin(k * 3) * 16 * s, ey + Math.cos(k * 2) * 12 * s, 8 * s, 4 * s, k, 0, TAU); ctx.fill(); }
      });
      ctx.globalAlpha = 1;
      // 第三主枝（後方，淡色）
      ctx.strokeStyle = v('muted'); ctx.lineWidth = 3; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, gy - th); ctx.lineTo(cx + 10 * s, gy - th - 85 * s); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  OC.render = { create: create, drawForm: drawForm };
})();

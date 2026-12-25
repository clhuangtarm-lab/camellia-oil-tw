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
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function hex(h) {
    h = (h || '#000').trim();
    if (h[0] === '#') {
      if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
      return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
    }
    var m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(h);
    return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
  }
  var HC = {};
  function rgb(c) { if (typeof c !== 'string') return c; return HC[c] || (HC[c] = hex(c)); }
  function mixA(a, b, t) { a = rgb(a); b = rgb(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(a, al) { return al == null ? 'rgb(' + (a[0] | 0) + ',' + (a[1] | 0) + ',' + (a[2] | 0) + ')' : 'rgba(' + (a[0] | 0) + ',' + (a[1] | 0) + ',' + (a[2] | 0) + ',' + al + ')'; }
  function mix(a, b, t) { return css(mixA(a, b, t)); }
  // 四季調色盤（冬、春、夏、秋）
  function pal(arr, sp) { var i = Math.floor(sp) % 4, f = sp - Math.floor(sp); return mixA(arr[i], arr[(i + 1) % 4], f); }
  var SKY_T = ['#C9D3D6', '#BFD9E6', '#9CC8E3', '#D9C9A8'], SKY_B = ['#E9ECE6', '#F1F5EA', '#EEF4E4', '#F5EBD3'];
  var MT_FAR = ['#B9C8C6', '#A9C8B8', '#9DBFB0', '#C2B999'], MT_NEAR = ['#8FA9A0', '#7FA98A', '#6F9A78', '#9E9468'];
  var GRASS_A = ['#97B27C', '#9CC070', '#7FAE5C', '#B3A75E'], GRASS_B = ['#82A068', '#86AE5C', '#6B9A4A', '#9C9150'];
  var BACKT = ['#4F7A4A', '#63964A', '#3F7A3A', '#5E7A3A'];
  var LEAF_D = ['#33502E', '#4C7A33', '#2B4724', '#3A5128'], LEAF_L = ['#4A6A42', '#6C9A47', '#3F6B33', '#566F38'];
  var SUN_HALO = ['#FFFBEA', '#FFF8D6', '#FFF6CC', '#FFE2AA'], SUN_TAN = Math.tan(24 * Math.PI / 180);
  // 光照疊圖色階：暗藍 → 青綠 → 亮黃（明度單調上升，不靠紅綠分辨），與畫面上的圖例相同
  function lightCol(v) { var u = clamp(v, 0, 1); return u < 0.45 ? mixA('#16273F', '#3F7D78', u / 0.45) : mixA('#3F7D78', '#F7D25C', (u - 0.45) / 0.55); }
  var CLOUD = ['#F4F5F2', '#FFFFFF', '#FFFFFF', '#FFF6E2'];
  var MIST = [0.45, 0.26, 0.04, 0.16];

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var W = 300, H = 300, dpr = 1, col = {}, geo = new Map(), segs = [], lastView = null, fitState = null, safe = { l: 0, r: 0, t: 0, b: 0 };
    var treeCv = null, tctx = null, treeKey = '', treeBase = '', treeAt = 0, lastGeo = null, cacheGen = 0, bgCache = {}, bgKey = '', debris = [], parts = [], snips = [], shakeUntil = 0, shakeStart = 0, lastT = 0, stats = { landed: 0, fruitDots: 0 };
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
    function fpx(n) { return Math.round(n * ((OC.fs || 16) / 16)); }
    var lay = { gy: 0, hor: 0 }, projFn = null, heightY = null;

    function refreshColors() {
      if (opts.colors) { col = {}; Object.keys(opts.colors).forEach(function (k) { col[k] = opts.colors[k]; }); return; }
      var cs = getComputedStyle(document.documentElement);
      ['bg', 'surface', 'ink', 'muted', 'line', 'leaf', 'leaf-2', 'shoot', 'bark', 'oil', 'oil-ink', 'petal', 'stamen', 'fruit', 'warn', 'ok', 'sky', 'soil', 'font-body', 'font-data'].forEach(function (k) {
        col[k] = cs.getPropertyValue('--' + k).trim();
      });
    }
    function resize() {
      if (opts.size) { dpr = 1; W = opts.size.w; H = opts.size.h; canvas.width = W; canvas.height = H; refreshColors(); bgKey = ''; fitState = null; return; }
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = canvas.getBoundingClientRect();
      W = Math.max(100, Math.round(r.width)); H = Math.max(100, Math.round(r.height));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      refreshColors(); bgKey = ''; fitState = null; spr = {}; treeKey = '';
    }
    function setSafe(s) { safe = { l: s.l || 0, r: s.r || 0, t: s.t || 0, b: s.b || 0 }; fitState = null; bgKey = ''; }

    // ---------- 背景（四個季節關鍵影格快取） ----------
    function layout() {
      var gm = Math.max(W < 600 ? 132 : 100, H * 0.12, safe.b);
      lay.gy = H - gm; lay.hor = H * 0.47;
    }
    function ridge(seed, n, base, amp, rough) {
      var pts = [], i, ph = hash(seed, 1) * 10;
      for (i = 0; i <= n; i++) {
        var x = i / n;
        var y = Math.sin(x * 5.1 + ph) * 0.5 + Math.sin(x * 11.3 + ph * 2.3) * 0.28 + Math.sin(x * 23 + ph * 3.1) * rough;
        pts.push([x, base - y * amp]);
      }
      return pts;
    }
    function fillRidge(c, pts, bottom, colr) {
      c.fillStyle = colr; c.beginPath(); c.moveTo(0, bottom);
      for (var i = 0; i < pts.length; i++) c.lineTo(pts[i][0] * W, pts[i][1]);
      c.lineTo(W, bottom); c.closePath(); c.fill();
    }
    function buildBg(k) {
      var cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      var gy = lay.gy, hor = lay.hor;
      var g = c.createLinearGradient(0, 0, 0, hor + 20); g.addColorStop(0, SKY_T[k]); g.addColorStop(1, SKY_B[k]);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      // 遠山 2 層
      var far = ridge(11, 60, hor - H * 0.06, H * 0.085, 0.05), near = ridge(29, 60, hor + H * 0.03, H * 0.075, 0.07);
      fillRidge(c, far, H, MT_FAR[k]);
      var mg = c.createLinearGradient(0, hor - H * 0.12, 0, hor + H * 0.04);
      mg.addColorStop(0, 'rgba(255,255,255,' + (0.3 * MIST[k] + 0.05) + ')'); mg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = mg; c.fillRect(0, hor - H * 0.12, W, H * 0.16);
      fillRidge(c, near, H, MT_NEAR[k]);
      // 薄霧
      var mist = c.createLinearGradient(0, hor - H * 0.02, 0, hor + H * 0.12);
      mist.addColorStop(0, 'rgba(255,255,255,0)'); mist.addColorStop(0.5, 'rgba(250,252,250,' + MIST[k] + ')'); mist.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = mist; c.fillRect(0, hor - H * 0.02, W, H * 0.14);
      // 梯田：帶狀草地 + 梯田邊
      var topY = hor + H * 0.07, bands = 4, i, x;
      var edges = [];
      for (i = 0; i <= bands; i++) {
        var u = i / bands; edges.push(topY + (gy - topY + 18) * Math.pow(u, 1.5));
      }
      for (i = 0; i < bands; i++) {
        var y0 = edges[i], y1 = i === bands - 1 ? H : edges[i + 1];
        var ph = hash(i, 5) * 6, amp = 4 + i * 2.4, fq = 2.2 + hash(i, 6) * 1.5;
        c.beginPath(); c.moveTo(0, y1 + 40);
        for (x = 0; x <= W + 16; x += 16) c.lineTo(x, y0 + Math.sin(x / W * fq * TAU / 2 + ph) * amp);
        c.lineTo(W, y1 + 40); c.closePath();
        var bg2 = c.createLinearGradient(0, y0 - amp, 0, y1);
        bg2.addColorStop(0, css(mixA(GRASS_A[k], '#FFFFFF', 0.1))); bg2.addColorStop(1, css(mixA(GRASS_B[k], GRASS_A[k], i / bands * 0.5)));
        c.fillStyle = bg2; c.fill();
        // 梯田邊緣
        c.strokeStyle = css(mixA(GRASS_B[k], '#2A3A20', 0.35), 0.55); c.lineWidth = 2.2; c.beginPath();
        for (x = 0; x <= W + 16; x += 16) { var yy = y0 + Math.sin(x / W * fq * TAU / 2 + ph) * amp; if (x) c.lineTo(x, yy); else c.moveTo(x, yy); }
        c.stroke();
        c.strokeStyle = css(mixA(GRASS_A[k], '#FFFFFF', 0.35), 0.5); c.lineWidth = 1.2; c.beginPath();
        for (x = 0; x <= W + 16; x += 16) { var y2 = y0 - 2 + Math.sin(x / W * fq * TAU / 2 + ph) * amp; if (x) c.lineTo(x, y2); else c.moveTo(x, y2); }
        c.stroke();
        // 後排油茶樹剪影（前兩條梯田上）
        if (i === 0 || i === 1 || i === 2) {
          var sz = H * (0.032 + i * 0.016), step = sz * 2.7, n = Math.ceil(W / step) + 1;
          for (var q = 0; q < n; q++) {
            var bx = q * step + hash(i * 40 + q, 3) * step * 0.5 - 10, by = y0 + Math.sin(bx / W * fq * TAU / 2 + ph) * amp + 4 + i;
            var r = sz * (0.85 + hash(i * 40 + q, 4) * 0.35);
            c.fillStyle = 'rgba(0,0,0,0.12)'; c.beginPath(); c.ellipse(bx, by + 2, r * 1.0, r * 0.22, 0, 0, TAU); c.fill();
            c.fillStyle = css(mixA(BACKT[k], '#1E3320', 0.25 + i * 0.05)); c.fillRect(bx - 1.5, by - r * 0.5, 3, r * 0.6);
            c.fillStyle = css(mixA(BACKT[k], '#1E3320', 0.2 - i * 0.04)); c.beginPath(); c.ellipse(bx, by - r * 0.95, r * 0.95, r * 0.8, 0, 0, TAU); c.fill();
            c.fillStyle = css(mixA(BACKT[k], '#FFFFFF', 0.18)); c.beginPath(); c.ellipse(bx - r * 0.2, by - r * 1.15, r * 0.6, r * 0.42, -0.3, 0, TAU); c.fill();
            if (k === 0 || k === 3) { // 冬：白花點點
              c.fillStyle = 'rgba(255,255,255,0.85)';
              for (var f = 0; f < 6; f++) { c.beginPath(); c.arc(bx + (hash(q * 9 + f, i) - 0.5) * r * 1.5, by - r * 0.95 + (hash(q * 9 + f, i + 7) - 0.5) * r * 1.2, k === 0 ? 1.7 : 1, 0, TAU); c.fill(); }
            }
          }
        }
      }
      // 前景草地（樹所在的地面）
      var fg = c.createLinearGradient(0, gy - 30, 0, H);
      fg.addColorStop(0, css(mixA(GRASS_A[k], '#FFFFFF', 0.04))); fg.addColorStop(1, css(mixA(GRASS_B[k], '#2A3A20', 0.25)));
      c.fillStyle = fg; c.beginPath(); c.moveTo(0, gy + 6);
      for (x = 0; x <= W + 20; x += 20) c.lineTo(x, gy - 10 + Math.sin(x / W * 5 + 1) * 6);
      c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
      // 草叢
      c.strokeStyle = css(mixA(GRASS_B[k], '#2A3A20', 0.3), 0.7); c.lineWidth = 1.4; c.lineCap = 'round';
      for (i = 0; i < W / 9; i++) {
        var tx = hash(i, 91) * W, ty = gy + 4 + hash(i, 92) * (H - gy - 6);
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx - 3, ty - 7); c.moveTo(tx, ty); c.lineTo(tx + 1, ty - 9); c.moveTo(tx, ty); c.lineTo(tx + 4, ty - 6); c.stroke();
      }
      c.lineCap = 'butt';
      // 秋：落果
      if (k === 3) {
        for (i = 0; i < 16; i++) {
          var fx = W * (0.12 + hash(i, 71) * 0.76), fy = gy + 8 + hash(i, 72) * (H - gy - 14);
          c.fillStyle = '#7A4A2A'; c.beginPath(); c.arc(fx, fy, 4.2, 0, TAU); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.arc(fx - 1.2, fy - 1.4, 1.4, 0, TAU); c.fill();
        }
      }
      // 春：小野花；冬：落花
      if (k === 1 || k === 0) {
        for (i = 0; i < 26; i++) {
          var px = W * hash(i, 81), py = gy + 4 + hash(i, 82) * (H - gy);
          c.fillStyle = k === 1 ? (i % 3 ? '#FFFFFF' : '#F5D86A') : 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(px, py, k === 1 ? 1.8 : 2.2, 0, TAU); c.fill();
        }
      }
      return cv;
    }
    function ensureBg() {
      var key = W + 'x' + H + ':' + dpr + ':' + safe.b;
      if (key === bgKey) return;
      bgKey = key; bgCache = {}; layout();
    }
    function bgFor(k) { return bgCache[k] || (bgCache[k] = buildBg(k)); }

    // ---------- 幾何 ----------
    function quad(g, u) {
      var v = 1 - u;
      return [v * v * g.a0x + 2 * v * u * g.cx + u * u * g.a1x, v * v * g.a0y + 2 * v * u * g.cy + u * u * g.a1y];
    }
    function polyFor(pts, w0, w1) {
      var n = pts.length / 2, L = [], R = [], i;
      for (i = 0; i < n; i++) {
        var i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
        var dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1], l = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / l, ny = dx / l, w = (w0 + (w1 - w0) * (n > 1 ? i / (n - 1) : 0)) / 2;
        L.push(pts[i * 2] + nx * w, pts[i * 2 + 1] + ny * w); R.push(pts[i * 2] - nx * w, pts[i * 2 + 1] - ny * w);
      }
      var out = L;
      for (i = n - 1; i >= 0; i--) out.push(R[i * 2], R[i * 2 + 1]);
      return out;
    }

    function fitCompute(tree, top) {
      var sc = OC.scenarios.find(tree.scenarioId), minX = 1e9, maxX = -1e9, hMax = 1, minY = 1e9, maxY = -1e9, rMax = 30;
      tree.branches.forEach(function (b) {
        var px = top ? b.p1.x : b.p1.x + 0.28 * b.p1.y;
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (top) { if (b.p1.y < minY) minY = b.p1.y; if (b.p1.y > maxY) maxY = b.p1.y; }
        if (b.p1.z > hMax) hMax = b.p1.z;
        var rr = Math.sqrt(b.p1.x * b.p1.x + b.p1.y * b.p1.y); if (rr > rMax) rMax = rr;
      });
      if (minX > maxX) { minX = -50; maxX = 50; }
      var availW = W - safe.l - safe.r, availH = lay.gy - 78 - safe.t;
      if (top) {
        var ext = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY), 60) + 25;
        return { top: true, s: Math.min(availW, H - 90) / 2 / ext, cx: safe.l + availW / 2, cy: H / 2, gy: lay.gy, ext: ext };
      }
      var vh = Math.max(hMax * 1.05, (sc ? sc.gen.viewHeight : 300) * 0.45);
      var s = Math.min(0.72 * H / vh, availH / (hMax * 1.04), availW / (rMax * 1.9 + (W < 600 ? 55 : 90)));
      return { top: false, s: s, cx: safe.l + availW / 2, gy: lay.gy, fy: lay.gy - hMax * 0.5 * s, rMax: rMax, hMax: hMax };
    }
    function fitTo(tree, top) { ensureBg(); fitState = fitCompute(tree, !!top); return fitState; }

    function shade(color, amt, darkc) { return css(mixA(color, darkc || '#16240F', amt)); }


    var tidMap = typeof WeakMap !== 'undefined' ? new WeakMap() : null, tidN = 0;
    function tid(o) { if (!o) return 0; var v = tidMap.get(o); if (!v) { v = ++tidN; tidMap.set(o, v); } return v; }
    function fr0size(s) { return clamp(2.5 * s, 5, 9.5); }
    function drawDrops(tree, sv, ghost, fr) {
      var harv = sv.harvest, landed = 0, total = 0, bx = basketPos();
      tree.fruitsOnTree.forEach(function (f0) {
        if (f0.cohortYear !== tree.year - 1) return;
        var b = tree.branches.get(f0.branchId); if (!b) return;
        var g = geo.get(b.id); if (!g || g.hidden) return;
        var n = Math.min(f0.count, 2);
        for (var i = 0; i < n; i++) {
          total++;
          var key = hash(b.id, i + 90), q = clamp((harv - key * 0.6) / 0.4, 0, 1);
          if (q >= 1) { landed++; continue; }
          var u = 0.45 + 0.55 * hash(b.id, i + 10), qp = quad(g, u * g.uMax), ox = (hash(b.id, i + 20) - 0.5) * 12, oy = 3 + hash(b.id, i + 30) * 7;
          var x = qp[0] + ox, y = qp[1] + oy;
          if (q > 0) { x = x + (bx.x + (hash(b.id, i + 91) - 0.5) * 30 - x) * q; y = y + (bx.y - 6 - y) * q * q; }
          ctx.globalAlpha = ghost && ghost.has(b.id) ? 0.35 : 1; fruitDot(x, y, fr, sv.ripe != null ? sv.ripe : 1); ctx.globalAlpha = 1;
        }
      });
      stats.fruitDots = total; stats.landed = landed;
    }

    // ---------- 主繪圖 ----------
    function draw(tree, st) {
      st = st || {};
      if (!col.bg) refreshColors();
      var P = OC.P, sc = OC.scenarios.find(tree.scenarioId);
      var top = st.view === 'top', overlay = st.overlay || 'none';
      var sv = st.seasonVisual || null;
      var sp = sv && sv.sp != null ? sv.sp : (st.sp || 0);
      var now = st.time || 0, dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016; lastT = now;
      if (reduce) dt = 0;
      ensureBg();
      if (!fitState || fitState.top !== top) fitState = fitCompute(tree, top);
      var F = fitState, gy = lay.gy;
      // 攝影機：yaw（度）、zoom、平移（螢幕像素）。以樹冠中心為縮放焦點。
      var cam = st.camera || {}, yawR = (cam.yaw || 0) * Math.PI / 180, cyw = Math.cos(yawR), syw = Math.sin(yawR);
      var Z = cam.zoom || 1, PX = cam.px || 0, PY = cam.py || 0, fx0 = F.cx, fy0 = F.fy != null ? F.fy : gy;
      var s = F.s * Z;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var shk = 0;
      if (!reduce && now < shakeUntil) { shk = 2 * (1 - (now - shakeStart) / (shakeUntil - shakeStart)); }
      ctx.save();
      if (shk > 0) ctx.translate((Math.random() - 0.5) * 2 * shk, (Math.random() - 0.5) * 2 * shk);

      // 背景
      if (top) {
        ctx.fillStyle = '#F4EED9'; ctx.fillRect(-4, -4, W + 8, H + 8);
        ctx.strokeStyle = 'rgba(122,86,56,0.25)'; ctx.lineWidth = 1;
        for (var rr = 100; rr <= 400; rr += 100) { ctx.beginPath(); ctx.arc(F.cx, F.cy, rr * s, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = col.muted; ctx.font = '12px ' + col['font-body']; ctx.fillText('俯視　左方為南', 14, 24);
      } else {
        var k0 = Math.floor(sp) % 4, f0 = sp - Math.floor(sp);
        ctx.drawImage(bgFor(k0), 0, 0, W, H);
        if (f0 > 0.003) { ctx.globalAlpha = f0; ctx.drawImage(bgFor((k0 + 1) % 4), 0, 0, W, H); ctx.globalAlpha = 1; }
        if (overlay === 'light') { ctx.fillStyle = 'rgba(28,40,24,0.38)'; ctx.fillRect(0, 0, W, H); }
        // 太陽：固定在南邊（世界座標 -x），樹轉它也跟著轉；轉到背後就看不到
        var sunBack = -syw, sunA = clamp((sunBack + 0.45) / 0.35, 0, 1);
        if (sunA > 0.01) {
          var sunX = clamp(F.cx - cyw * W * 0.42, safe.l + 40, W - safe.r - (W < 600 ? 10 : 50)), sunY = Math.max(H * 0.15, safe.t + (W >= 900 ? 26 : (overlay === 'light' ? 132 : 40))), sunR = W < 600 ? 19 : 27;
          var halo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.32);
          halo.addColorStop(0, css(pal(SUN_HALO, sp), 0.85 * sunA)); halo.addColorStop(1, css(pal(SUN_HALO, sp), 0));
          ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = sunA; ctx.fillStyle = '#F6CF5A'; ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#FFF3C4'; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1;
        }
        // 雲
        var cc = css(pal(CLOUD, sp), 0.8);
        for (var ci = 0; ci < 3; ci++) {
          var spd = 5 + ci * 3.2, base = hash(ci, 55) * (W + 300), cxp = reduce ? base : (base + now / 1000 * spd);
          var x = ((cxp % (W + 360)) + (W + 360)) % (W + 360) - 180, y = H * (0.07 + ci * 0.075) + hash(ci, 56) * 12, sz = (0.7 + hash(ci, 57) * 0.5) * Math.min(1, W / 700 + 0.35);
          ctx.fillStyle = cc;
          [[0, 0, 70, 20], [-46, 7, 48, 15], [48, 8, 52, 16], [14, -12, 40, 17], [-18, -8, 36, 15]].forEach(function (e) {
            ctx.beginPath(); ctx.ellipse(x + e[0] * sz, y + e[1] * sz, e[2] * sz, e[3] * sz, 0, 0, TAU); ctx.fill();
          });
        }
      }

      function pj(p) {
        if (top) return { x: F.cx + p.x * s, y: F.cy - p.y * s };
        var xr = p.x * cyw - p.y * syw, yr = p.x * syw + p.y * cyw;
        var bx = F.cx + (xr + 0.28 * yr) * F.s, by = F.gy - (p.z + 0.12 * yr) * F.s;
        return { x: (bx - fx0) * Z + fx0 + PX, y: (by - fy0) * Z + fy0 + PY };
      }
      projFn = pj;
      var base0 = pj({ x: 0, y: 0, z: 0 });
      lastView = { top: top, s: s, gy: gy, cx: base0.x };
      if (!top) { // 樹影：隨 yaw 改形（依樹冠在視線方向上的寬度）
        var sMin = 1e9, sMax = -1e9;
        tree.branches.forEach(function (b) { if (b.order < 1 || b.health === 'dead') return; var xr2 = b.p1.x * cyw - b.p1.y * syw; if (xr2 < sMin) sMin = xr2; if (xr2 > sMax) sMax = xr2; });
        if (sMin > sMax) { sMin = -60; sMax = 60; }
        var sw = Math.max(30, (sMax - sMin) / 2 * 0.95), scx = (sMax + sMin) / 2;
        // 影子往北邊（背陽側）偏
        var shB = pj({ x: (F.hMax || 100) * 0.5 * SUN_TAN, y: 0, z: 0 });
        ctx.fillStyle = 'rgba(40,50,30,0.2)'; ctx.beginPath(); ctx.ellipse(shB.x + scx * s, shB.y + 4, sw * s, 9 * Math.max(0.8, s * 0.35) * (0.8 + 0.2 * Math.abs(cyw)), 0, 0, TAU); ctx.fill();
      }

      if (!top && overlay === 'light') drawBeams(pj, F, now);

      // ---- 建立枝條幾何 ----
      var winter = tree.season === 'winter';
      var newSet = sv && sv.newIds ? sv.newIds : null, grow = sv && sv.grow != null ? sv.grow : 1;
      var hide = st.hideIds || null, trunc = st.trunc || null;
      geo = new Map(); segs = [];
      var order = [], stack = [tree.rootId];
      while (stack.length) {
        var bid = stack.pop(), b = tree.branches.get(bid); if (!b) continue;
        order.push(b);
        for (var ci2 = 0; ci2 < b.children.length; ci2++) stack.push(b.children[ci2]);
      }
      var curveK = top ? 0 : 1;
      order.forEach(function (b) {
        var par = b.parentId != null ? geo.get(b.parentId) : null;
        var f = 1;
        if (newSet && newSet.has(b.id)) f = sv.grow;
        var A0 = pj(b.p0), A1 = pj({ x: b.p0.x + (b.p1.x - b.p0.x) * f, y: b.p0.y + (b.p1.y - b.p0.y) * f, z: b.p0.z + (b.p1.z - b.p0.z) * f });
        var g = { id: b.id, b: b, f: f, a0x: A0.x, a0y: A0.y, a1x: A1.x, a1y: A1.y };
        if (par && b.t != null) { var q = quad(par, b.t); g.a0x = q[0]; g.a0y = q[1]; }
        var dx = g.a1x - g.a0x, dy = g.a1y - g.a0y, L = Math.sqrt(dx * dx + dy * dy) || 1;
        var off = (hash(b.id, 7) - 0.5) * (b.order === 0 ? 0.05 : 0.2) * L * curveK;
        g.cx = (g.a0x + g.a1x) / 2 - dy / L * off; g.cy = (g.a0y + g.a1y) / 2 + dx / L * off;
        g.len = L; g.w0 = Math.max(1.8, b.diameter * s * (top ? 0.6 : 1.0)); g.w1 = Math.max(1.2, g.w0 * (b.order === 0 ? 0.68 : 0.72));
        g.uMax = trunc && trunc[b.id] != null ? trunc[b.id] : 1;
        var n = clamp(Math.ceil(L / 9), 2, 11), pts = [], i;
        for (i = 0; i <= n; i++) { var qq = quad(g, g.uMax * i / n); pts.push(qq[0], qq[1]); }
        g.pts = pts;
        g.hidden = !!(hide && hide.has(b.id)) || f <= 0.02;
        geo.set(b.id, g);
      });
      var list = order.slice();
      function depthOf(b) { return (b.p0.x + b.p1.x) * syw + (b.p0.y + b.p1.y) * cyw; }
      if (top) list.sort(function (a, b) { return a.p1.z - b.p1.z; });
      else list.sort(function (a, b) { return depthOf(b) - depthOf(a); });
      var Rf = Math.max(60, F.rMax || 120);
      order.forEach(function (b) { geo.get(b.id).fade = 1 - 0.08 * clamp((depthOf(b) / 2 + Rf) / (2 * Rf), 0, 1); });

      // 修剪預覽的「將被移除」集合
      var ghost = null, cp = st.cutPreview, ghostPartial = null;
      if (cp && tree.branches.has(cp.id)) {
        ghost = new Set(); var sb0 = tree.branches.get(cp.id);
        var thin0 = cp.t <= P.cut.thinMaxT.value;
        if (thin0) OC.tree.collectSubtree(tree, cp.id).forEach(function (i2) { ghost.add(i2); });
        else {
          ghostPartial = { id: cp.id, t: cp.t };
          sb0.children.forEach(function (cid) { var c = tree.branches.get(cid); if (c && c.t > cp.t) OC.tree.collectSubtree(tree, cid).forEach(function (i2) { ghost.add(i2); }); });
        }
      }

      function isYoung(b) { return (tree.year - b.bornYear) <= (winter ? 1 : 0) && b.order >= 1; }
      var barkDark = '#5A3F29', barkLight = '#9A7550', barkTop = '#A98A62';
      // 命中測試用的曲線段：每個畫面都重建
      list.forEach(function (b) {
        var g = geo.get(b.id); if (g.hidden) return;
        segs.push({ id: b.id, x0: g.a0x, y0: g.a0y, x1: g.a1x, y1: g.a1y, mx: g.pts[Math.floor(g.pts.length / 4) * 2], my: g.pts[Math.floor(g.pts.length / 4) * 2 + 1], order: b.order, pts: g.pts });
      });
      // ---- 樹層快取：枝、葉、花、果畫在離屏畫布，狀態沒變就直接貼上 ----
      var main = ctx, qz = function (x) { return x == null ? 'n' : Math.round(x * 150); };
      var ckey = [tid(tree), tree.year, tree.season, top ? 1 : 0, overlay, W, H, dpr, tid(F), cacheGen, Math.round((cam.yaw || 0) * 8), Math.round(Z * 200), Math.round(PX), Math.round(PY),
        sv ? [qz(sv.sp), qz(sv.grow), qz(sv.leafOpen), qz(sv.bud), qz(sv.ripe), qz(sv.flower), qz(sv.newFruit), sv.harvest != null ? 1 : 0, tid(sv.newIds || tree)].join(',') : '-',
        cp ? cp.id + ':' + Math.round(cp.t * 50) : '', hide ? hide.size : 0, trunc ? Object.keys(trunc).join('.') : '', overlay === 'vigor' ? (now | 0) : ''].join('|');
      var baseKey = [tid(tree), W, H, dpr, cacheGen, top ? 1 : 0, overlay, Math.round((cam.yaw || 0) * 8), Math.round(Z * 200), Math.round(PX), Math.round(PY)].join('|');
      var hitC = !!treeCv && (ckey === treeKey || (!!sv && baseKey === treeBase && now - treeAt < 50 && now >= treeAt));
      if (hitC && lastGeo) lastGeo.forEach(function (o, id) { var g = geo.get(id); if (g) { g.col = o.col; g.leaves = o.leaves; g.lc = o.lc; g.lsize = o.lsize; } });
      if (!hitC) {
        if (!treeCv || treeCv.width !== canvas.width || treeCv.height !== canvas.height) { treeCv = document.createElement('canvas'); treeCv.width = canvas.width; treeCv.height = canvas.height; tctx = treeCv.getContext('2d'); }
        tctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.clearRect(0, 0, W, H); ctx = tctx;
      // ---- 枝幹 ----
      list.forEach(function (b) {
        var g = geo.get(b.id); if (g.hidden) return;
        var alpha = (ghost && ghost.has(b.id) ? 0.35 : 1) * g.fade;
        var color;
        if (b.health === 'dead') color = css(mixA('#8C8575', '#C9C2AE', 0.4));
        else if (b.health === 'weak') color = css(mixA(barkLight, '#8A8470', 0.5));
        else {
          var tt = clamp(b.order / 3.2, 0, 1);
          var base = mixA(barkDark, barkLight, tt);
          if (isYoung(b) && b.order >= 2) base = mixA('#8FB069', base, sv && newSet && newSet.has(b.id) ? 0.2 + 0.5 * clamp((sp - 1.2) / 1.5, 0, 1) : (winter ? 0.55 : 0.3));
          color = css(base);
        }
        g.col = color;
        g.poly = polyFor(g.pts, g.w0, g.w1);
        if (b.health === 'dead' && b.order >= 2) {
          ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.6, g.w1); ctx.setLineDash([5, 3]);
          ctx.beginPath(); for (var i = 0; i < g.pts.length; i += 2) { if (i) ctx.lineTo(g.pts[i], g.pts[i + 1]); else ctx.moveTo(g.pts[i], g.pts[i + 1]); }
          ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        } else {
          ctx.globalAlpha = alpha;
          if (b.order <= 1 && g.len > 30) {
            var gr = ctx.createLinearGradient(g.a0x, g.a0y, g.a1x, g.a1y);
            gr.addColorStop(0, css(mixA(barkDark, '#2E1F12', 0.15))); gr.addColorStop(1, css(mixA(barkLight, barkTop, b.order === 0 ? 0.2 : 0.7)));
            ctx.fillStyle = gr;
          } else ctx.fillStyle = color;
          drawPoly(g.poly);
          if (b.order <= 1 && g.w0 > 5) { // 樹皮高光與紋路
            ctx.strokeStyle = 'rgba(255,235,200,0.18)'; ctx.lineWidth = 1.2; ctx.beginPath();
            for (var j = 0; j < g.pts.length; j += 2) { var pxk = g.pts[j] - g.w0 * 0.18 * (1 - j / g.pts.length), pyk = g.pts[j + 1]; if (j) ctx.lineTo(pxk, pyk); else ctx.moveTo(pxk, pyk); }
            ctx.stroke();
            ctx.strokeStyle = 'rgba(30,18,8,0.2)'; ctx.beginPath();
            for (var j2 = 0; j2 < g.pts.length; j2 += 2) { var pxm = g.pts[j2] + g.w0 * 0.2 * (1 - j2 / g.pts.length), pym = g.pts[j2 + 1]; if (j2) ctx.lineTo(pxm, pym); else ctx.moveTo(pxm, pym); }
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      });

      // ---- 葉 ----
      var Lpx = clamp(6.8 * s, 8.5, 20);
      var shadeAmt = 0.15 + 0.38 * sstep(1.4, 2.2, sp) * (1 - sstep(2.9, 3.6, sp));
      var cD = pal(LEAF_D, sp), cL = pal(LEAF_L, sp);
      var Rs = Math.max(30, (tree.stats && tree.stats.crownR) || 60);
      var items = [];
      if (!top) {
        list.forEach(function (b) {
          var g = geo.get(b.id);
          g.leaves = null;
          if (b.leaf <= 0 || b.health === 'dead' || g.hidden) return;
          var isNew = newSet && newSet.has(b.id);
          var open = isNew ? clamp(sv.leafOpen != null ? sv.leafOpen : sv.grow, 0, 1) : 1;
          var lf = b.leaf * (isNew ? Math.max(0.05, open) : 1);
          var n = Math.min(90, Math.ceil(lf * 21)); if (n < 1) return;
          var A, B;
          if (overlay === 'light') { A = lightCol(b.light); B = lightCol(b.light + 0.08); }
          else {
            // 背光處較暗；向陽側的葉子帶暖色、背陽側偏冷
            var dk = clamp((1 - b.light) * (shadeAmt * 1.15 + 0.22), 0, 0.62), so = clamp(-b.p1.x / Rs, -1, 1);
            A = mixA(cD, '#16240F', dk); B = mixA(cL, '#16240F', dk * 0.8);
            if (so > 0) { A = mixA(A, '#E3BE4E', 0.34 * so * b.light); B = mixA(B, '#F3DC86', 0.42 * so * b.light); }
            else { A = mixA(A, '#1B3A33', -0.36 * so); B = mixA(B, '#2A4A40', -0.36 * so); }
            if (b.health === 'weak') { A = mixA(A, '#8A8470', 0.45); B = mixA(B, '#8A8470', 0.45); }
            var fresh = isNew ? 1 - clamp((sp - 1.0) / 1.4, 0, 1) : 0;
            if (fresh > 0) { A = mixA(A, '#8FB069', 0.55 * fresh); B = mixA(B, '#B6D58C', 0.6 * fresh); }
          }
          items.push({ g: g, b: b, n: n, A: A, B: B, lf: lf, isNew: isNew, open: open });
        });
        // 葉團底層（讓樹冠有量感）
        items.forEach(function (it) {
          if (it.lf < 3) return;
          var g = it.g, rad = clamp(Math.sqrt(it.lf) * s * 4.2, 4, 90), q = quad(g, 0.8 * g.uMax);
          ctx.globalAlpha = (ghost && ghost.has(it.b.id) ? 0.35 : 1) * 0.32 * g.fade;
          ctx.fillStyle = css(mixA(it.A, '#10200C', 0.1)); ctx.beginPath(); ctx.arc(q[0], q[1], rad, 0, TAU); ctx.fill();
        });
        ctx.globalAlpha = 1;
        items.forEach(function (it) {
          var g = it.g, b = it.b, n = it.n;
          var alpha = (ghost && ghost.has(b.id) ? 0.35 : 1) * g.fade;
          var size = Lpx * (it.isNew ? 0.45 + 0.55 * it.open : 1);
          var spread = Lpx * 1.25;
          var lv = [], i, u, ang, r;
          for (i = 0; i < n; i++) {
            u = 0.25 + 0.75 * hash(b.id, i * 3 + 1); ang = hash(b.id, i * 3 + 2) * TAU; r = Math.sqrt(hash(b.id, i * 3 + 3)) * spread;
            var qp = quad(g, u * g.uMax);
            lv.push(qp[0] + Math.cos(ang) * r, qp[1] + Math.sin(ang) * r * 0.85, hash(b.id, i * 3 + 4) * Math.PI, u);
          }
          g.leaves = lv; g.lc = [css(it.A), css(it.B)]; g.lsize = size;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = g.lc[0]; ctx.beginPath();
          for (i = 0; i < n; i += 2) leafP(lv[i * 4], lv[i * 4 + 1], lv[i * 4 + 2], size);
          ctx.fill();
          ctx.fillStyle = g.lc[1]; ctx.beginPath();
          for (i = 1; i < n; i += 2) leafP(lv[i * 4], lv[i * 4 + 1], lv[i * 4 + 2], size);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.26)'; ctx.lineWidth = 1; ctx.beginPath();
          for (i = 0; i < n; i += 3) { var cr = Math.cos(lv[i * 4 + 2]), sr = Math.sin(lv[i * 4 + 2]), hl = size * 0.32; ctx.moveTo(lv[i * 4] - cr * hl - sr, lv[i * 4 + 1] - sr * hl + cr); ctx.lineTo(lv[i * 4] + cr * hl - sr, lv[i * 4 + 1] + sr * hl + cr); }
          ctx.stroke();
          ctx.globalAlpha = 1;
        });
      } else list.forEach(function (b) { // 俯視：葉團
        var g = geo.get(b.id); if (b.leaf <= 0 || b.health === 'dead' || g.hidden) return;
        var rad = Math.sqrt(b.leaf) * s * 2.8; if (rad < 1.5) return;
        ctx.globalAlpha = 0.3; ctx.fillStyle = overlay === 'light' ? css(lightCol(b.light)) : '#3A5128';
        ctx.beginPath(); ctx.arc(g.a0x + (g.a1x - g.a0x) * 0.7, g.a0y + (g.a1y - g.a0y) * 0.7, rad, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      });

      // ---- 生長勢疊圖 ----
      if (overlay === 'vigor') {
        ctx.lineCap = 'round';
        list.forEach(function (b) {
          var g = geo.get(b.id); if (b.health === 'dead' || b.order < 1 || g.hidden) return;
          ctx.setLineDash([5, 7]); ctx.lineDashOffset = reduce ? 0 : -now * 0.03 * (0.3 + b.vigor);
          ctx.strokeStyle = mix(col['oil-ink'], col.oil, clamp(b.vigor / 1.3, 0, 1)); ctx.globalAlpha = 0.45 + 0.5 * clamp(b.vigor / 1.3, 0, 1);
          ctx.lineWidth = 1.5 + 2 * clamp(b.vigor, 0, 1.4); strokePts(g.pts);
        });
        ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      }

      // ---- 花芽、花、果 ----
      var fr = clamp(2.5 * s, 5, 9.5);
      var budA = sv && sv.bud != null ? sv.bud : 1;
      var stage = tree.season;
      if (!top && overlay !== 'light') { // 看光照時先不畫花果，才看得到葉子的亮暗
        // 花苞
        var flowerFromBuds = winter && !tree.flowersOpen.length;
        var bloom = sv && sv.flower != null ? sv.flower : 1;
        list.forEach(function (b) {
          if (!(b.buds > 0) || b.health === 'dead') return;
          var g = geo.get(b.id); if (g.hidden) return;
          var n = Math.min(b.buds, 4), alpha = ghost && ghost.has(b.id) ? 0.35 : 1;
          for (var i = 0; i < n; i++) {
            var u = 0.55 + 0.45 * hash(b.id, i + 50), qp = quad(g, u * g.uMax), ox = (hash(b.id, i + 60) - 0.5) * 14, oy = (hash(b.id, i + 70) - 0.5) * 12;
            ctx.globalAlpha = alpha * (flowerFromBuds ? 1 : budA);
            if (flowerFromBuds) flower(qp[0] + ox, qp[1] + oy, fr * 1.25, hash(b.id, i + 4) * TAU);
            else {
              ctx.fillStyle = '#EAF0D2'; ctx.strokeStyle = '#7C9C58'; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.ellipse(qp[0] + ox, qp[1] + oy, 3, 4.4, 0.4, 0, TAU); ctx.fill(); ctx.stroke();
              ctx.fillStyle = '#8FB069'; ctx.beginPath(); ctx.arc(qp[0] + ox - 0.5, qp[1] + oy + 3.6, 1.8, 0, TAU); ctx.fill();
            }
            ctx.globalAlpha = 1;
          }
        });
        // 果
        var harv = sv && sv.harvest != null ? sv.harvest : -1, landed = 0, dropN = 0;
        var bx = basketPos();
        tree.fruitsOnTree.forEach(function (fr0) {
          var b = tree.branches.get(fr0.branchId); if (!b) return;
          var g = geo.get(b.id); if (!g || g.hidden) return;
          var old = fr0.cohortYear === tree.year - 1;
          // 成熟度只來自 OC.season.RIPE／visualAt，播放與冬天靜態畫面共用同一條曲線
          var RP = OC.season.RIPE, rip = RP.winter;
          if (sv && sv.ripe != null) rip = old ? sv.ripe : RP.newFruit;
          var n = Math.min(fr0.count, 2), alpha0 = ghost && ghost.has(b.id) ? 0.35 : 1;
          for (var i = 0; i < n; i++) {
            var u = 0.45 + 0.55 * hash(b.id, i + 10), qp = quad(g, u * g.uMax), ox = (hash(b.id, i + 20) - 0.5) * 12, oy = 3 + hash(b.id, i + 30) * 7;
            var x = qp[0] + ox, y = qp[1] + oy, size = fr, a = alpha0;
            if (sv && sv.newFruit != null && !old) { a *= sv.newFruit; size = fr * (0.5 + 0.5 * sv.newFruit); }
            if (old && harv >= 0) continue;
            if (a <= 0.02) continue;
            ctx.globalAlpha = a; fruitDot(x, y, size, rip); ctx.globalAlpha = 1;
          }
        });
        // 花
        if (tree.season === 'autumn' || winter || (sv && sv.flower != null && sv.flower > 0.01)) {
          tree.flowersOpen.forEach(function (f) {
            var b = tree.branches.get(f.branchId); if (!b) return;
            var g = geo.get(b.id); if (!g || g.hidden) return;
            var n = Math.min(f.count, 4), alpha = ghost && ghost.has(b.id) ? 0.35 : 1;
            var k2 = sv && sv.flower != null ? sv.flower : 1;
            if (k2 <= 0.01) return;
            for (var i = 0; i < n; i++) {
              var u = 0.5 + 0.5 * hash(b.id, i + 1), qp = quad(g, u * g.uMax), ox = (hash(b.id, i + 2) - 0.5) * 18, oy = (hash(b.id, i + 3) - 0.5) * 14;
              ctx.globalAlpha = alpha * Math.min(1, k2 * 1.5);
              flower(qp[0] + ox, qp[1] + oy, fr * 1.3 * (0.4 + 0.6 * k2), hash(b.id, i + 4) * TAU);
              ctx.globalAlpha = 1;
            }
          });
        }
      }

        ctx = main; treeKey = ckey; treeBase = baseKey; treeAt = now;
        lastGeo = new Map(); geo.forEach(function (g, id) { lastGeo.set(id, { col: g.col, leaves: g.leaves, lc: g.lc, lsize: g.lsize }); });
      }
      ctx.drawImage(treeCv, 0, 0, W, H);
      if (!top && sv && sv.harvest != null && sv.harvest >= 0) drawDrops(tree, sv, ghost, fr0size(s));

      // ---- 提示光暈（輕鬆／教學）----
      if (st.glowIds && st.glowIds.size) {
        var pulse = reduce ? 0.55 : 0.5 + 0.5 * Math.sin(now / 340);
        ctx.lineCap = 'round';
        st.glowIds.forEach(function (id) {
          var g = geo.get(id); if (!g || g.hidden) return;
          ctx.strokeStyle = 'rgba(233,184,58,' + (0.14 + 0.18 * pulse) + ')'; ctx.lineWidth = g.w0 + 9 + 4 * pulse; strokePts(g.pts);
          ctx.strokeStyle = 'rgba(255,226,130,' + (0.3 + 0.3 * pulse) + ')'; ctx.lineWidth = g.w0 + 2.5; strokePts(g.pts);
        });
        // 不只靠顏色：每根提示枝旁畫一個茶油黃底、深色描邊的小圓點（色盲也看得到）
        st.glowIds.forEach(function (id) {
          var g = geo.get(id); if (!g || g.hidden) return;
          var m = quad(g, 0.55), m0 = quad(g, 0.5), m1 = quad(g, 0.6), an = Math.atan2(m1[1] - m0[1], m1[0] - m0[0]);
          var nx = -Math.sin(an), ny = Math.cos(an); if (ny > 0) { nx = -nx; ny = -ny; }
          var off = Math.max(12, g.w0 * 0.5 + 11), cx0 = m[0] + nx * off, cy0 = m[1] + ny * off;
          ctx.beginPath(); ctx.arc(cx0, cy0, 8, 0, TAU); ctx.fillStyle = '#E9B83A'; ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = '#3A2A10'; ctx.stroke();
        });
        ctx.lineCap = 'butt';
      }

      // ---- hover / 選取 ----
      if (st.hoverId != null && st.hoverId !== st.selectedId && geo.has(st.hoverId)) {
        var gh = geo.get(st.hoverId); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(233,184,58,0.5)'; ctx.lineWidth = Math.max(4, gh.w0 + 5); strokePts(gh.pts); ctx.lineCap = 'butt';
      }
      var selPt = null;
      if (st.selectedId != null && geo.has(st.selectedId) && !top) {
        var gs = geo.get(st.selectedId);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(3, gs.w0) + 10; strokePts(gs.pts);
        ctx.strokeStyle = '#E9B83A'; ctx.lineWidth = Math.max(3, gs.w0) + 5; strokePts(gs.pts);
        if (cp && cp.id === st.selectedId) {
          var thin = cp.t <= P.cut.thinMaxT.value, tt2 = thin ? 0 : cp.t;
          // 將被移除的枝段半透明蓋白，並以虛線標出
          var sub = subPts(gs, tt2);
          ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(122,86,56,0.9)'; ctx.lineWidth = 2; strokePts(sub); ctx.setLineDash([]);
          selPt = quad(gs, thin ? 0.02 : cp.t);
          var q0 = quad(gs, Math.max(0, (thin ? 0.02 : cp.t) - 0.02)), q1 = quad(gs, Math.min(1, (thin ? 0.02 : cp.t) + 0.02));
          var ang = Math.atan2(q1[1] - q0[1], q1[0] - q0[0]), ca = ang + Math.PI / 2 + (thin ? 0 : 0.5), ll = Math.max(14, gs.w0 * 0.8 + 10);
          var ux = Math.cos(ca), uy = Math.sin(ca);
          ctx.strokeStyle = 'rgba(40,30,20,0.85)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(selPt[0] - ux * ll, selPt[1] - uy * ll); ctx.lineTo(selPt[0] + ux * ll, selPt[1] + uy * ll); ctx.stroke();
          ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.4; ctx.stroke();
          scissors(selPt[0] + ux * (ll + 16), selPt[1] + uy * (ll + 16), ca + Math.PI, 0.5);
        }
        ctx.lineCap = 'butt';
      }

      // ---- 方位：向陽側（南）、背陽側（北） ----
      if (!top && !st.noScale && !st.showHeight) drawSides(tree, pj, st.sidePad || 0);

      // ---- 選擇清單的編號記號 ----
      if (st.pickMarks && st.pickMarks.length && !top) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var placed = [], rr = fpx(17);
        st.pickMarks.forEach(function (pm) {
          var g = geo.get(pm.id); if (!g || g.hidden) return;
          var q = quad(g, pm.t), x = q[0], y = q[1], k = 0, clash = function () { return placed.some(function (o) { return Math.abs(o[0] - x) < rr * 2 + 2 && Math.abs(o[1] - y) < rr * 2 + 2; }); };
          // 幾根枝重疊時，編號記號沿螺旋稍微錯開，才看得到每一個
          while (clash() && k < 24) { k++; var an = k * 2.4, rd = rr * (1.2 + 0.35 * k); x = q[0] + Math.cos(an) * rd; y = q[1] + Math.sin(an) * rd; }
          placed.push([x, y]);
          if (k) { ctx.strokeStyle = 'rgba(122,86,56,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(x, y); ctx.stroke(); }
          ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fillStyle = '#FFFDF6'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#7A5638'; ctx.stroke();
          ctx.fillStyle = '#3A2A10'; ctx.font = '700 ' + fpx(18) + 'px ' + (col['font-body'] || 'sans-serif'); ctx.fillText(String(pm.n), x, y + 1);
        });
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }

      // ---- 量高度 ----
      if (st.showHeight && !top) drawHeights(P, tree, pj);

      // ---- 採收籃 ----
      if (!top) drawBasket(st, sv, F);

      // ---- 重點時刻圈 ----
      if (st.moment) {
        var mp = momentPt(st.moment, pj);
        if (mp) {
          var pr = reduce ? 1 : 0.5 + 0.5 * Math.sin(now / 220);
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(mp.x, mp.y, 42 + 4 * pr, 0, TAU); ctx.stroke();
          ctx.strokeStyle = '#E9B83A'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(mp.x, mp.y, 42 + 4 * pr, 0, TAU); ctx.stroke();
        }
      }

      // ---- 掉落枝段、粒子、剪刀 ----
      stepEffects(dt, now, gy);

      // ---- 比例尺 ----
      if (!top && !st.noScale) {
        var len = 50 * s, sx0 = 18, sy0 = W < 600 ? gy - 16 : (st.noScale ? H - 28 : H - 160);
        ctx.strokeStyle = 'rgba(70,52,30,0.85)'; ctx.fillStyle = 'rgba(70,52,30,0.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx0 + len, sy0); ctx.moveTo(sx0, sy0 - 4); ctx.lineTo(sx0, sy0 + 4); ctx.moveTo(sx0 + len, sy0 - 4); ctx.lineTo(sx0 + len, sy0 + 4); ctx.stroke();
        ctx.font = '600 ' + fpx(15) + 'px ' + (col['font-data'] || 'monospace'); ctx.textAlign = 'center'; ctx.fillText('50 cm', sx0 + len / 2, sy0 - 8); ctx.textAlign = 'left';
      }
      ctx.restore();
      if (st.veil > 0.01) { ctx.fillStyle = 'rgba(251,247,234,' + clamp(st.veil, 0, 1) * 0.85 + ')'; ctx.fillRect(0, 0, W, H); }
      if (st.dim > 0) { ctx.fillStyle = 'rgba(30,40,24,' + st.dim + ')'; ctx.fillRect(0, 0, W, H); }
    }

    // 光照疊圖的光線：從南邊斜照到樹冠
    function drawBeams(pj, F, now) {
      var hz = F.hMax || 200, R = Math.max(50, Math.min(F.rMax || 100, 220)), L = hz * 0.42 + 45, i;
      ctx.lineCap = 'round';
      for (i = -2; i <= 2; i++) {
        var ex = i * R * 0.42, ez = hz * (1.04 - 0.1 * Math.abs(i)), a = pj({ x: ex - L * SUN_TAN * 1.5, y: 0, z: ez + L }), b = pj({ x: ex, y: 0, z: ez });
        var g = ctx.createLinearGradient(a.x, a.y, b.x, b.y); g.addColorStop(0, 'rgba(255,222,120,0)'); g.addColorStop(1, 'rgba(255,222,120,0.75)');
        ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        var an = Math.atan2(b.y - a.y, b.x - a.x); ctx.fillStyle = 'rgba(255,222,120,0.9)';
        ctx.beginPath(); ctx.moveTo(b.x + Math.cos(an) * 10, b.y + Math.sin(an) * 10); ctx.lineTo(b.x + Math.cos(an + 2.3) * 10, b.y + Math.sin(an + 2.3) * 10); ctx.lineTo(b.x + Math.cos(an - 2.3) * 10, b.y + Math.sin(an - 2.3) * 10); ctx.closePath(); ctx.fill();
      }
      ctx.lineCap = 'butt';
    }
    // 樹腳兩側的方位牌，跟著樹轉
    function drawSides(tree, pj, pad) {
      var R = Math.max(45, ((tree.stats && tree.stats.crownR) || 60) * 0.8), c = pj({ x: 0, y: 0, z: 0 }), fs = fpx(15);
      ctx.font = '700 ' + fs + 'px ' + (col['font-body'] || 'sans-serif'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      [[-1, '向陽側（南）', '#FFF1BF', '#B8871A', '#3A2A10'], [1, '背陽側（北）', '#E3EAE0', '#5E7468', '#22332B']].forEach(function (d) {
        var p = pj({ x: d[0] * R, y: 0, z: 0 }), w = ctx.measureText(d[1]).width + 18, hh = fs + 11;
        // 手機窄：牌子貼著畫面內緣，兩塊牌子不重疊
        var dx = p.x - c.x, x = c.x + (Math.abs(dx) < w * 0.56 ? (dx < 0 ? -1 : 1) * w * 0.56 : dx), y = c.y - (W < 600 ? 56 : 40) + (W < 600 ? Math.min(2, (p.y - c.y) * 1.4) : (p.y - c.y) * 1.4);
        x = clamp(x, w / 2 + 6, W - Math.max(safe.r, pad) - w / 2 - 4);
        if (y < 0 || y > H) return;
        ctx.fillStyle = d[2]; ctx.strokeStyle = d[3]; ctx.lineWidth = 2; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x - w / 2, y - hh / 2, w, hh, 8); else ctx.rect(x - w / 2, y - hh / 2, w, hh);
        ctx.fill(); ctx.stroke(); ctx.fillStyle = d[4]; ctx.fillText(d[1], x, y + 1);
      });
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    function drawPoly(p) {
      ctx.beginPath(); ctx.moveTo(p[0], p[1]);
      for (var i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.closePath(); ctx.fill();
    }
    function strokePts(pts) {
      ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
      for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.stroke();
    }
    function subPts(g, t) {
      var out = [], n = Math.max(2, Math.ceil(g.len * (1 - t) / 9));
      for (var i = 0; i <= n; i++) { var q = quad(g, t + (g.uMax - t) * i / n); out.push(q[0], q[1]); }
      return out;
    }
    function leafP(x, y, rot, L) {
      var c = Math.cos(rot), s2 = Math.sin(rot), hx = c * L * 0.5, hy = s2 * L * 0.5, d = L * 0.36;
      ctx.moveTo(x - hx, y - hy);
      ctx.quadraticCurveTo(x - s2 * d, y + c * d, x + hx, y + hy);
      ctx.quadraticCurveTo(x + s2 * d, y - c * d, x - hx, y - hy);
    }
    var spr = {};
    function sprite(key, size, fn) {
      var c = spr[key]; if (c) return c;
      c = document.createElement('canvas'); c.width = Math.ceil(size * dpr); c.height = Math.ceil(size * dpr);
      var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); var o = ctx; ctx = x; fn(size / 2); ctx = o; c._s = size; spr[key] = c; return c;
    }
    function flower(x, y, r, rot) {
      var rr = Math.max(3, Math.round(r * 2) / 2), v = Math.floor(((rot % TAU) / TAU) * 3), size = Math.ceil(rr * 2.9) + 2;
      var c = sprite('F' + rr + ':' + v + ':' + dpr, size, function (h) { flowerPath(h, h, rr, v * 0.7); });
      ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
    }
    function flowerPath(x, y, r, rot) {
      var i;
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = 'rgba(90,80,50,0.45)'; ctx.lineWidth = 0.8;
      for (i = 0; i < 5; i++) {
        var a = rot + i * TAU / 5;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.62, r * 0.46, a, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#E9B83A'; ctx.beginPath(); ctx.arc(x, y, r * 0.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#9A6A1E';
      for (i = 0; i < 6; i++) { var b2 = i * TAU / 6 + rot; ctx.fillRect(x + Math.cos(b2) * r * 0.26 - 0.6, y + Math.sin(b2) * r * 0.26 - 0.6, 1.2, 1.2); }
    }
    function fruitDot(x, y, r, rip) {
      var rr = Math.max(3, Math.round(r * 2) / 2), rp = Math.round(clamp(rip, 0, 1) * 10), size = Math.ceil(rr * 2) + 4;
      var c = sprite('U' + rr + ':' + rp + ':' + dpr, size, function (h) { fruitPath(h, h, rr, rp / 10); });
      ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
    }
    function fruitPath(x, y, r, rip) {
      var c = mixA('#7FA24A', '#8A4B2C', clamp(rip, 0, 1));
      ctx.fillStyle = css(c); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = css(mixA(c, '#000000', 0.35)); ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.55, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
    }
    function scissors(x, y, ang, open) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.lineCap = 'round';
      [open, -open].forEach(function (a) {
        ctx.save(); ctx.rotate(a);
        ctx.strokeStyle = '#4A4A44'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(26, 0); ctx.stroke();
        ctx.strokeStyle = '#E8E6DC'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.strokeStyle = '#B5532F'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-11, 0, 5, 0, TAU); ctx.stroke();
        ctx.restore();
      });
      ctx.fillStyle = '#4A4A44'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill();
      ctx.restore(); ctx.lineCap = 'butt';
    }

    function basketPos() {
      var F = fitState || { cx: W / 2 };
      var u = clamp(W / 1000, 0.62, 1.1);
      var off = W < 600 ? 92 : 165 * u;
      return { x: clamp(F.cx - off, 60, W - 60), y: lay.gy + (H - lay.gy) * (W < 600 ? 0.2 : 0.42), u: u };
    }
    function drawBasket(st, sv, F) {
      var bp = basketPos(), u = bp.u, w = 78 * u, h = 44 * u, x = bp.x, y = bp.y;
      var n = st.basket != null ? st.basket : 0;
      if (sv && sv.harvest != null && sv.harvest >= 0) n = stats.landed;
      n = Math.min(n, 40);
      ctx.fillStyle = 'rgba(40,50,30,0.2)'; ctx.beginPath(); ctx.ellipse(x, y + h * 0.5, w * 0.62, 8 * u, 0, 0, TAU); ctx.fill();
      // 內側
      ctx.fillStyle = '#6E5230'; ctx.beginPath(); ctx.ellipse(x, y - h * 0.35, w * 0.5, 10 * u, 0, 0, TAU); ctx.fill();
      // 果
      for (var i = 0; i < n; i++) {
        var row = Math.floor(i / 7), colI = i % 7;
        var fx = x + (colI - 3) * 8 * u + (row % 2 ? 4 * u : 0) + (hash(i, 3) - 0.5) * 3, fy = y - h * 0.35 - row * 6 * u + (hash(i, 4) - 0.5) * 3 + 2;
        fruitDot(fx, fy, 6.2 * u, 1);
      }
      // 籃身（梯形 + 編紋）
      ctx.save();
      ctx.beginPath(); ctx.moveTo(x - w * 0.5, y - h * 0.35); ctx.lineTo(x + w * 0.5, y - h * 0.35); ctx.lineTo(x + w * 0.38, y + h * 0.4);
      ctx.quadraticCurveTo(x, y + h * 0.58, x - w * 0.38, y + h * 0.4); ctx.closePath();
      var bg = ctx.createLinearGradient(x - w * 0.5, 0, x + w * 0.5, 0); bg.addColorStop(0, '#B38A4C'); bg.addColorStop(0.5, '#D2AD6C'); bg.addColorStop(1, '#A57E43');
      ctx.fillStyle = bg; ctx.fill(); ctx.clip();
      ctx.strokeStyle = 'rgba(90,60,25,0.45)'; ctx.lineWidth = 1.2;
      for (var k = -8; k < 10; k++) {
        ctx.beginPath(); ctx.moveTo(x - w * 0.5 + k * 9 * u, y - h * 0.4); ctx.lineTo(x - w * 0.5 + k * 9 * u + h, y + h * 0.6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - w * 0.5 + k * 9 * u + h, y - h * 0.4); ctx.lineTo(x - w * 0.5 + k * 9 * u, y + h * 0.6); ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = '#7A5638'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - h * 0.35, w * 0.5, 10 * u, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = '#8F6A3F'; ctx.beginPath(); ctx.ellipse(x, y - h * 0.35, w * 0.5, 10 * u, 0, Math.PI, TAU); ctx.stroke();
    }
    function momentPt(m, pj) {
      if (m.id != null) { var g = geo.get(m.id); if (!g) return null; var q = quad(g, 0.55); return { x: q[0], y: q[1] }; }
      if (m.pos) return pj(m.pos);
      return null;
    }
    function capsule(x, y, w, h, fillc, strokec) {
      var r = h / 2; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
      ctx.fillStyle = fillc; ctx.fill(); if (strokec) { ctx.strokeStyle = strokec; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    function drawHeights(P, tree, pj) {
      var z = [P.height.easy.value, P.height.target.value, P.height.difficult.value];
      var yE = pj({ x: 0, y: 0, z: z[0] }).y, yT = pj({ x: 0, y: 0, z: z[1] }).y, yD = pj({ x: 0, y: 0, z: z[2] }).y, yG = pj({ x: 0, y: 0, z: 0 }).y;
      heightY = { y200: yE, y250: yT, y300: yD, y320: pj({ x: 0, y: 0, z: 320 }).y, ground: yG };
      ctx.fillStyle = 'rgba(233,184,58,0.16)'; ctx.fillRect(0, yT, W, yE - yT);
      var labels = ['200 公分 建議株高', '250 公分 老樹先降到這', '300 公分 考慮矮化'], cols = ['#3F6A22', '#8A6210', '#9A3F1E'], ys = [yE, yT, yD];
      ctx.setLineDash([8, 5]); ctx.lineWidth = 2;
      var above = [];
      var capH = fpx(28);
      for (var i = 0; i < 3; i++) {
        if (ys[i] < 112) { above.push(z[i]); continue; } // 落在頂部工具列下方或畫面外：改用箭頭標示
        ctx.setLineDash([8, 5]); ctx.strokeStyle = cols[i]; ctx.beginPath(); ctx.moveTo(0, ys[i]); ctx.lineTo(W, ys[i]); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '700 ' + fpx(15) + 'px ' + (col['font-body'] || 'sans-serif');
        var tw = ctx.measureText(labels[i]).width + 20;
        var lxh = W < 900 ? 8 : W - tw - 8; // 手機右側有縮放鈕，標籤改放左邊
        capsule(lxh, ys[i] - capH / 2, tw, capH, '#FBF7EA', cols[i]);
        ctx.fillStyle = '#2A2A22'; ctx.textBaseline = 'middle'; ctx.fillText(labels[i], lxh + 10, ys[i] + 1); ctx.textBaseline = 'alphabetic';
      }
      if (above.length) {
        var at = '↑ ' + above.join('、') + ' 公分在更上方';
        ctx.font = '700 ' + fpx(15) + 'px ' + (col['font-body'] || 'sans-serif');
        var aw = ctx.measureText(at).width + 20;
        var aY = 120; // 避開已畫的線標籤
        for (var k = 0; k < 3; k++) { if (ys[k] >= 112 && aY < ys[k] + capH / 2 + 2 && aY + capH > ys[k] - capH / 2) aY = ys[k] + capH / 2 + 6; }
        var axh = W < 900 ? 8 : W - aw - 8; if (W < 900) aY = Math.max(aY, 178);
        capsule(axh, aY, aw, capH, '#FBF7EA', '#8A6210');
        ctx.fillStyle = '#2A2A22'; ctx.textBaseline = 'middle'; ctx.fillText(at, axh + 10, aY + capH / 2 + 1); ctx.textBaseline = 'alphabetic';
      }
      // 樹高：樹頂標籤與到地面的細虛線尺
      var top = null; tree.branches.forEach(function (b) { if (b.health !== 'dead' && (!top || b.p1.z > top.p1.z)) top = b; });
      if (top) {
        var tp = pj(top.p1), gp = pj({ x: top.p1.x, y: top.p1.y, z: 0 });
        ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(42,42,34,0.7)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(tp.x, tp.y); ctx.lineTo(gp.x, gp.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(tp.x - 6, tp.y); ctx.lineTo(tp.x + 6, tp.y); ctx.stroke();
        var lt = '樹高 ' + Math.round(top.p1.z) + ' 公分'; ctx.font = '700 ' + fpx(16) + 'px ' + (col['font-body'] || 'sans-serif');
        var lw = ctx.measureText(lt).width + 22, lh = fpx(30), lx = clamp(tp.x - lw / 2, 6, W - lw - 6), ly = Math.max(6, tp.y - lh - 10);
        capsule(lx, ly, lw, lh, '#FBF7EA', '#7A5638');
        ctx.fillStyle = '#2A2A22'; ctx.textBaseline = 'middle'; ctx.fillText(lt, lx + 11, ly + lh / 2 + 1); ctx.textBaseline = 'alphabetic';
      }
    }

    // ---------- 特效：掉落、粒子、剪刀 ----------
    function pieceFrom(g, tFrom) {
      var pts = tFrom > 0.001 ? subPts(g, tFrom) : g.pts.slice();
      var lv = null;
      if (g.leaves) { lv = []; for (var i = 0; i < g.leaves.length; i += 4) if (g.leaves[i + 3] >= tFrom) lv.push(g.leaves[i], g.leaves[i + 1], g.leaves[i + 2], g.leaves[i + 3]); }
      return { poly: polyFor(pts, g.w1 + (g.w0 - g.w1) * (1 - tFrom), g.w1), col: g.col || '#7A5638', leaves: lv, lc: g.lc || ['#3A5128', '#4F6B3A'], lsize: g.lsize || 10, dead: g.b && g.b.health === 'dead' };
    }
    // 在樹結構變更前（或同一個 tick 內，下一次 draw 之前）呼叫：以上一個畫面的幾何建立掉落物
    function spawnDebris(ids, partial, now) {
      var pcs = [], px = 0, py = 0, minX = 1e9, maxX = -1e9;
      ids.forEach(function (id) { var g = geo.get(id); if (g && !g.hidden) pcs.push(pieceFrom(g, 0)); });
      if (partial) { var gp = geo.get(partial.id); if (gp) pcs.push(pieceFrom(gp, partial.t)); }
      var pg = partial ? geo.get(partial.id) : (ids.length ? geo.get(ids[0]) : null);
      if (pg) { var q = partial ? quad(pg, partial.t) : [pg.a0x, pg.a0y]; px = q[0]; py = q[1]; }
      if (!pcs.length) return null;
      var d = { pieces: pcs, px: px, py: py, vx: (hash(Math.floor(px), Math.floor(py)) - 0.5) * 90, vy: -70, w: (hash(Math.floor(py), 3) < 0.5 ? -1 : 1) * (1.6 + hash(Math.floor(px), 9) * 1.6), t: 0, dur: 0.8, mode: 'fall', done: false };
      if (!reduce) {
        debris.push(d);
        pcs.forEach(function (pc) {
          if (!pc.leaves) return;
          for (var i = 0; i < pc.leaves.length && i < 120; i += 4 * 3) {
            parts.push({ x: pc.leaves[i], y: pc.leaves[i + 1], vx: (hash(i, 5) - 0.5) * 160, vy: -40 - hash(i, 6) * 90, rot: pc.leaves[i + 2], vr: (hash(i, 7) - 0.5) * 8, life: 0, max: 0.9 + hash(i, 8) * 0.5, col: pc.lc[i % 2], size: pc.lsize });
          }
        });
        if (parts.length > 160) parts.splice(0, parts.length - 160);
      }
      return d;
    }
    function spawnReverse(d) {
      if (reduce || !d) return null;
      var r = { pieces: d.pieces, px: d.px, py: d.py, vx: d.vx, vy: d.vy, w: d.w, t: 0, dur: 0.4, mode: 'back', done: false, T0: d.dur };
      debris.push(r); return r;
    }
    function snip(x, y, ang, now) { if (reduce) return; snips.push({ x: x, y: y, ang: ang, t: 0 }); shakeStart = now || lastT; shakeUntil = shakeStart + 130; }
    function stepEffects(dt, now, gy) {
      var i, d;
      for (i = debris.length - 1; i >= 0; i--) {
        d = debris[i]; d.t += dt;
        var prog = clamp(d.t / d.dur, 0, 1), tt = d.mode === 'fall' ? d.t : (d.T0 || 0.8) * (1 - (1 - Math.pow(1 - prog, 2)));
        if (d.mode === 'back') tt = (d.T0 || 0.8) * (1 - prog * prog * (3 - 2 * prog));
        var dx = d.vx * tt, dy = d.vy * tt + 0.5 * 1500 * tt * tt, rot = d.w * tt;
        var alpha = d.mode === 'fall' ? 1 - sstep(0.5, 0.8, d.t) : 1;
        if (d.mode === 'fall' && d.py + dy > gy + 40) { dy = gy + 40 - d.py; }
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(d.px + dx, d.py + dy); ctx.rotate(rot); ctx.translate(-d.px, -d.py);
        d.pieces.forEach(function (pc) {
          ctx.fillStyle = pc.col; drawPoly(pc.poly);
          if (pc.leaves) {
            ctx.fillStyle = pc.lc[0]; ctx.beginPath();
            for (var k = 0; k < pc.leaves.length; k += 8) leafP(pc.leaves[k], pc.leaves[k + 1], pc.leaves[k + 2], pc.lsize);
            ctx.fill(); ctx.fillStyle = pc.lc[1]; ctx.beginPath();
            for (var k2 = 4; k2 < pc.leaves.length; k2 += 8) leafP(pc.leaves[k2], pc.leaves[k2 + 1], pc.leaves[k2 + 2], pc.lsize);
            ctx.fill();
          }
        });
        ctx.restore();
        if (d.t >= d.dur) debris.splice(i, 1);
      }
      for (i = parts.length - 1; i >= 0; i--) {
        var p = parts[i]; p.life += dt; p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.life >= p.max) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = 1 - sstep(0.5, 1, p.life / p.max); ctx.fillStyle = p.col; ctx.beginPath(); leafP(p.x, p.y, p.rot, p.size * 0.9); ctx.fill(); ctx.globalAlpha = 1;
      }
      for (i = snips.length - 1; i >= 0; i--) {
        var sn = snips[i]; sn.t += dt;
        if (sn.t > 0.3) { snips.splice(i, 1); continue; }
        var open = sn.t < 0.12 ? 0.55 * (1 - sn.t / 0.12) : 0;
        ctx.globalAlpha = 1 - sstep(0.18, 0.3, sn.t); scissors(sn.x, sn.y, sn.ang, 0.04 + open); ctx.globalAlpha = 1;
      }
    }

    // ---------- 命中測試（沿實際繪製的曲線） ----------
    // 觸控半徑 32px、滑鼠 14px（v0.6）。scan 回傳每根枝離點最近的位置
    function scan(x, y, lim) {
      var per = new Map();
      for (var i = 0; i < segs.length; i++) {
        var sg = segs[i], pts = sg.pts, n = pts.length / 2 - 1;
        for (var j = 0; j < n; j++) {
          var ax = pts[j * 2], ay = pts[j * 2 + 1], bx = pts[j * 2 + 2], by = pts[j * 2 + 3], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
          var tl = l2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
          var px = ax + dx * tl, py = ay + dy * tl, d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
          if (d <= lim) {
            var cur = per.get(sg.id);
            if (!cur || d < cur.dist) { var g = geo.get(sg.id); per.set(sg.id, { id: sg.id, t: clamp((j + tl) / n * (g ? g.uMax : 1), 0, 1), dist: d, x: px, y: py, order: sg.order }); }
          }
        }
      }
      return per;
    }
    function hitTest(x, y, touch) {
      var per = scan(x, y, touch ? 32 : 14), best = null, bd = 1e9;
      per.forEach(function (c) { var score = c.dist - c.order * 0.6; if (score < bd) { bd = score; best = c; } });
      return best;
    }
    // 範圍內所有不同的枝，離點近的在前
    function hitCandidates(x, y, touch) {
      var out = []; scan(x, y, touch ? 32 : 14).forEach(function (c) { out.push(c); });
      out.sort(function (p, q) { return p.dist - q.dist; });
      return out;
    }
    function pointAt(id, t) {
      var g = geo.get(id); if (!g) return null;
      var q = quad(g, t), q0 = quad(g, Math.max(0, t - 0.03)), q1 = quad(g, Math.min(1, t + 0.03));
      return { x: q[0], y: q[1], ang: Math.atan2(q1[1] - q0[1], q1[0] - q0[0]) };
    }
    function screenOf(m) {
      if (m.id != null) return pointAt(m.id, m.t != null ? m.t : 0.55);
      if (m.pos && projFn) return projFn(m.pos);
      return null;
    }

    resize();
    return {
      invalidate: function () { cacheGen++; }, draw: draw, warm: function () { ensureBg(); for (var k = 0; k < 4; k++) bgFor(k); }, hitTest: hitTest, hitCandidates: hitCandidates, resize: resize, refreshColors: refreshColors, setSafe: setSafe, fitTo: fitTo,
      project: function (p) { return projFn ? projFn(p) : null; },
      // 讓 z 公分的高度線落在畫面上緣 topMargin 之下所需的縮放（以樹冠中心為焦點、無平移）
      heightZoom: function (z, topMargin) { var F = fitState; if (!F || F.top) return 1; var fy = F.fy != null ? F.fy : F.gy, den = fy - F.gy + z * F.s; return den > 0 ? (fy - topMargin) / den : 99; },
      get fit() { return fitState; }, get heightY() { return heightY; }, pointAt: pointAt, screenOf: screenOf,
      spawnDebris: spawnDebris, spawnReverse: spawnReverse, snip: snip, shake: function (now) { if (!reduce) { shakeStart = now; shakeUntil = now + 130; } },
      get size() { return { w: W, h: H }; }, get view() { return lastView; }, get segs() { return segs; }, get stats() { return stats; }, get busy() { return debris.length > 0 || parts.length > 0 || snips.length > 0; }, clearFx: function () { debris.length = 0; parts.length = 0; snips.length = 0; }
    };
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
      if (type === 'open') { ctx.fillStyle = v('oil-ink'); ctx.font = '15px ' + v('font-body'); ctx.textAlign = 'center'; ctx.fillText('約 120°', cx + 24 * s, cy - 6); }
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

  // 手冊用（v0.5）：樹形的 3D 示意，yawDeg 為旋轉角度（側視，不用俯視）。type: 'open' | 'round'
  function drawForm3d(canvas, type, yawDeg) {
    var ctx = canvas.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = canvas.getBoundingClientRect(), W = Math.max(60, Math.round(r.width)), H = Math.max(60, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs0 = getComputedStyle(document.documentElement);
    function v(k) { return cs0.getPropertyValue('--' + k).trim(); }
    ctx.fillStyle = v('sky'); ctx.fillRect(0, 0, W, H);
    var gy = H - 22, cx = W / 2, k = Math.min(W / 270, H / 188);
    ctx.fillStyle = v('soil'); ctx.fillRect(0, gy, W, H - gy);
    var a = (yawDeg || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    function pr(x, y, z) { var xr = x * ca - y * sa, yr = x * sa + y * ca; return { x: cx + (xr + 0.28 * yr) * k, y: gy - (z + 0.12 * yr) * k, d: yr }; }
    var n = type === 'open' ? 3 : 4, th = 48, arms = [], i;
    for (i = 0; i < n; i++) {
      var az = (type === 'open' ? 90 : 45) + i * 360 / n, el = (type === 'open' ? 40 : 60) * Math.PI / 180, L = type === 'open' ? 100 : 88, azr = az * Math.PI / 180;
      arms.push({ az: azr, el: el, L: L, x1: Math.cos(el) * Math.cos(azr) * L, y1: Math.cos(el) * Math.sin(azr) * L, z1: th + Math.sin(el) * L });
    }
    arms.sort(function (p, q) { return q.y1 * ca + q.x1 * sa - (p.y1 * ca + p.x1 * sa); });
    var b0 = pr(0, 0, 0), b1 = pr(0, 0, th);
    ctx.fillStyle = 'rgba(40,50,30,0.16)'; ctx.beginPath(); ctx.ellipse(cx, gy + 4, 62 * k * 0.8, 6, 0, 0, TAU); ctx.fill();
    ctx.lineCap = 'round'; ctx.strokeStyle = v('bark'); ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
    arms.forEach(function (m) {
      var e = pr(m.x1, m.y1, m.z1);
      ctx.strokeStyle = v('bark'); ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(e.x, e.y); ctx.stroke();
      var alpha = 1 - 0.08 * Math.max(0, Math.min(1, (m.y1 * ca + m.x1 * sa + 90) / 180));
      ctx.globalAlpha = alpha; ctx.fillStyle = v('leaf');
      for (var q = 0; q < 14; q++) {
        var u = 0.3 + 0.7 * q / 13, p = pr(m.x1 * u + Math.sin(q * 7) * 8, m.y1 * u + Math.cos(q * 5) * 8, th + (m.z1 - th) * u + Math.cos(q * 3) * 5);
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 8.5 * k, 4.4 * k, q * 0.9, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    ctx.fillStyle = v('muted'); ctx.font = '15px ' + v('font-body'); ctx.textAlign = 'left';
    if (type === 'open' && !yawDeg) ctx.fillText('三主枝約 120°', 8, 20);
  }

  OC.render = { create: create, drawForm: drawForm, drawForm3d: drawForm3d };
})();

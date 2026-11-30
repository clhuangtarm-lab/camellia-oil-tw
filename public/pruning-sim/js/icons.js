(function () {
  // 枝條類型示意圖：以 canvas 畫 64×64 的扁平圖示（茶籽棕枝、油茶綠葉、茶油黃標示目標枝）。
  // OC.icons.draw(ctx, type, size)：在目前位置 (0,0) 起畫 size×size；OC.icons.canvas(type, size) 回傳畫好的 canvas。
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var TAU = Math.PI * 2;
  var BARK = '#7A5638', BARK_L = '#9A7550', LEAF = '#4F6B3A', LEAF_L = '#8FB069', YOLK = '#E9B83A', GREY = '#9A9484', GREY_L = '#C9C2AE', BG = '#F4EED9', INK = '#3A2A10';

  var c; // 目前的 context（畫在 64×64 座標）

  function stroke(pts, w, color, cap) {
    c.strokeStyle = color; c.lineWidth = w; c.lineCap = cap || 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    if (pts.length === 4) c.lineTo(pts[2], pts[3]);
    else if (pts.length === 6) c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else c.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    c.stroke();
  }
  function halo(pts, w) { stroke(pts, w + 7, 'rgba(233,184,58,0.45)'); stroke(pts, w + 3.5, YOLK); }
  function leaf(x, y, rot, len, color) {
    var co = Math.cos(rot), si = Math.sin(rot), hx = co * len / 2, hy = si * len / 2, d = len * 0.36;
    c.fillStyle = color; c.beginPath(); c.moveTo(x - hx, y - hy);
    c.quadraticCurveTo(x - si * d, y + co * d, x + hx, y + hy); c.quadraticCurveTo(x + si * d, y - co * d, x - hx, y - hy); c.fill();
  }
  function leaves(list, len, color) { list.forEach(function (l, i) { leaf(l[0], l[1], l[2], len, i % 2 ? (color || LEAF_L) : (color ? color : LEAF)); }); }
  function ground() { c.fillStyle = 'rgba(122,86,56,0.22)'; c.beginPath(); c.ellipse(32, 58, 22, 3.2, 0, 0, TAU); c.fill(); }
  function dot(x, y, r, color) { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function arrow(x0, y0, x1, y1, color, w) {
    var a = Math.atan2(y1 - y0, x1 - x0);
    stroke([x0, y0, x1, y1], w || 2.2, color);
    c.fillStyle = color; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - Math.cos(a - 0.5) * 6.5, y1 - Math.sin(a - 0.5) * 6.5); c.lineTo(x1 - Math.cos(a + 0.5) * 6.5, y1 - Math.sin(a + 0.5) * 6.5); c.closePath(); c.fill();
  }
  function flower(x, y, r) {
    c.fillStyle = '#FFFFFF'; c.strokeStyle = 'rgba(90,80,50,0.5)'; c.lineWidth = 0.9;
    for (var i = 0; i < 5; i++) { var a = i * TAU / 5 - 0.3; c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.6, r * 0.45, a, 0, TAU); c.fill(); c.stroke(); }
    dot(x, y, r * 0.38, YOLK);
  }
  function fruit(x, y, r) { dot(x, y, r, '#8A4B2C'); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x - r * 0.22, y - r * 0.22, r * 0.55, Math.PI * 1.05, Math.PI * 1.6); c.stroke(); }

  var ICONS = {
    trunk: function () {
      ground();
      stroke([32, 57, 32, 24], 11, BARK); stroke([30, 56, 30, 28], 2, 'rgba(255,235,200,0.25)');
      stroke([32, 26, 22, 14], 5, BARK); stroke([32, 26, 43, 12], 5, BARK);
      leaves([[18, 11, -0.6], [24, 8, 0.4], [40, 8, -0.4], [46, 12, 0.7]], 11);
      halo([32, 57, 32, 38], 11); stroke([32, 57, 32, 38], 11, BARK);
    },
    scaffold: function () {
      ground();
      stroke([32, 58, 32, 40], 9, BARK);
      halo([32, 42, 14, 18], 5); halo([32, 42, 50, 18], 5);
      stroke([32, 42, 14, 18], 5, BARK); stroke([32, 42, 50, 18], 5, BARK); stroke([32, 42, 32, 10], 5, BARK_L);
      leaves([[11, 14, -0.5], [17, 12, 0.5], [47, 12, -0.5], [53, 15, 0.6], [29, 6, 0.2], [36, 7, -0.3]], 11);
    },
    lateral: function () {
      stroke([4, 52, 26, 40, 58, 20], 8, BARK); stroke([4, 51, 26, 39, 58, 19], 1.6, 'rgba(255,235,200,0.25)');
      halo([30, 38, 40, 48, 54, 46], 4); stroke([30, 38, 40, 48, 54, 46], 4, BARK_L);
      leaves([[44, 49, 0.3], [50, 43, -0.6], [56, 47, 0.7], [49, 52, 1.1], [58, 40, -1]], 11);
      leaves([[48, 16, 0.5], [55, 12, -0.4]], 10);
    },
    shoot: function () {
      stroke([4, 54, 24, 44, 40, 32], 6, BARK);
      halo([40, 32, 48, 22, 54, 10], 3.2); stroke([40, 32, 48, 22, 54, 10], 3.2, '#8FB069');
      leaves([[50, 20, -0.8], [46, 26, 0.9], [53, 14, 0.9], [57, 9, -0.6], [52, 29, -0.3], [44, 33, 0.3]], 11, LEAF_L);
      leaf(54, 6, -1.2, 9, '#B6D58C');
    },
    normal: function () { ICONS.lateral(); },
    waterSprout: function () {
      stroke([4, 52, 18, 50, 34, 44], 8, BARK);
      halo([24, 47, 24, 28, 28, 6], 3.4); stroke([24, 47, 24, 28, 28, 6], 3.4, BARK_L);
      leaves([[28, 9, -0.7], [24, 12, 0.8], [30, 4, 0.3]], 11);
      stroke([34, 44, 46, 38, 58, 30], 5, BARK); leaves([[52, 30, -0.5], [58, 27, 0.4]], 10);
      arrow(46, 24, 46, 8, '#7A5638', 2.4);
    },
    crossing: function () {
      stroke([6, 52, 56, 12], 5.5, BARK);
      halo([6, 14, 56, 52], 5.5); stroke([6, 14, 56, 52], 5.5, BARK_L);
      leaves([[10, 49, 0.6], [53, 14, 0.3], [58, 10, -0.5], [10, 17, -0.5], [54, 50, 0.3]], 11);
      c.strokeStyle = YOLK; c.lineWidth = 2.2; c.beginPath(); c.arc(31, 32, 7, 0, TAU); c.stroke();
    },
    inward: function () {
      c.setLineDash([3, 3]); c.strokeStyle = LEAF; c.lineWidth = 1.8; c.beginPath(); c.arc(32, 32, 25, 0, TAU); c.stroke(); c.setLineDash([]);
      leaves([[10, 24, 0.4], [54, 24, -0.4], [14, 48, -0.6], [50, 48, 0.6], [32, 8, 1.5]], 11);
      dot(32, 34, 5, BARK);
      stroke([54, 34, 46, 38], 3, BARK_L); stroke([14, 36, 20, 38], 3, BARK_L);
      halo([9, 14, 20, 22, 29, 28], 3.6); stroke([9, 14, 20, 22, 29, 28], 3.6, BARK_L);
      arrow(22, 23, 29, 28, INK, 2);
    },
    overlap: function () {
      stroke([4, 14, 4, 52], 8, BARK);
      stroke([6, 24, 32, 18, 58, 14], 5, BARK);
      halo([6, 42, 32, 36, 58, 32], 5); stroke([6, 42, 32, 36, 58, 32], 5, BARK_L);
      leaves([[52, 12, -0.3], [58, 17, 0.5], [46, 14, -0.7]], 11);
      leaves([[52, 33, -0.3], [57, 38, 0.5], [46, 36, -0.7], [50, 28, -0.9]], 11);
      c.strokeStyle = INK; c.lineWidth = 1.6; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(30, 21); c.lineTo(30, 34); c.stroke(); c.setLineDash([]);
    },
    dead: function () {
      stroke([4, 50, 28, 42, 54, 20], 6, GREY);
      c.setLineDash([4, 3]); stroke([30, 39, 40, 48], 3.2, GREY); stroke([40, 31, 44, 14], 3, GREY); stroke([22, 44, 18, 54], 3, GREY); c.setLineDash([]);
      stroke([4, 50, 28, 42, 54, 20], 1.6, 'rgba(255,255,255,0.35)');
      c.strokeStyle = '#7C7666'; c.lineWidth = 2.2;
      [[48, 36], [14, 38], [52, 46]].forEach(function (p) { c.beginPath(); c.moveTo(p[0] - 3.5, p[1] - 3.5); c.lineTo(p[0] + 3.5, p[1] + 3.5); c.moveTo(p[0] + 3.5, p[1] - 3.5); c.lineTo(p[0] - 3.5, p[1] + 3.5); c.stroke(); });
      c.strokeStyle = 'rgba(154,148,132,0.8)'; c.lineWidth = 1.6; c.setLineDash([2, 3]); c.beginPath(); c.arc(32, 32, 26, 0.2, 1.1); c.stroke(); c.setLineDash([]);
      leaf(34, 56, 0.3, 8, GREY_L); leaf(24, 58, -0.4, 7, GREY_L);
    },
    weak: function () {
      c.fillStyle = 'rgba(60,70,60,0.14)'; c.fillRect(2, 2, 60, 24);
      stroke([4, 28, 24, 26, 40, 40], 3.6, '#B3A58A'); stroke([40, 40, 48, 48, 52, 56], 2.4, '#B3A58A');
      leaves([[22, 31, 0.9], [30, 34, 1.2], [38, 41, 1.0], [47, 49, 1.3]], 9, '#D9D08A');
      stroke([22, 30, 20, 40], 2, '#B3A58A'); leaf(20, 43, 1.5, 8, '#D9D08A');
      c.strokeStyle = 'rgba(90,100,90,0.5)'; c.lineWidth = 1.4; for (var i = 0; i < 4; i++) { c.beginPath(); c.moveTo(8 + i * 14, 6); c.lineTo(4 + i * 14, 22); c.stroke(); }
    },
    fruiting: function () {
      stroke([4, 52, 26, 44, 56, 24], 6.5, BARK);
      leaves([[20, 40, -0.3], [28, 36, 0.8], [36, 31, -0.5], [44, 27, 0.9], [52, 22, -0.6], [14, 46, 0.4]], 12);
      flower(40, 16, 9); fruit(26, 29, 6.2); fruit(46, 38, 5.8);
      halo([20, 46, 38, 36, 56, 24], 6.5); stroke([20, 46, 38, 36, 56, 24], 6.5, BARK);
      leaves([[30, 38, 0.5], [48, 28, -0.4]], 11);
      flower(40, 16, 9); fruit(26, 29, 6.2); fruit(46, 38, 5.8);
    },
    tooHigh: function () {
      c.setLineDash([5, 4]); c.strokeStyle = '#B8741A'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(2, 22); c.lineTo(62, 22); c.stroke(); c.setLineDash([]);
      stroke([32, 60, 32, 36], 8, BARK); stroke([32, 40, 20, 26], 5, BARK);
      halo([32, 44, 40, 24, 46, 4], 4.2); stroke([32, 44, 40, 24, 46, 4], 4.2, BARK_L);
      leaves([[46, 8, -0.4], [42, 14, 0.8], [50, 6, 0.6], [18, 22, -0.5], [14, 28, 0.6]], 11);
      arrow(56, 46, 56, 30, '#B8741A', 2.4);
      c.fillStyle = '#B8741A'; c.font = '700 9px sans-serif'; c.fillText('250', 3, 18);
    }
  };
  ICONS.main = ICONS.scaffold;

  function draw(ctx, type, size) {
    var f = ICONS[type] || ICONS.normal, k = (size || 64) / 64;
    ctx.save(); ctx.scale(k, k); c = ctx;
    ctx.fillStyle = BG; ctx.beginPath();
    var r = 10, w = 64; ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, w, r); ctx.arcTo(w, w, 0, w, r); ctx.arcTo(0, w, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.closePath(); ctx.fill();
    ctx.clip();
    try { f(); } finally { ctx.restore(); }
  }
  function canvas(type, size) {
    size = size || 64;
    var cv = document.createElement('canvas'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr); cv.style.width = size + 'px'; cv.style.height = size + 'px';
    cv.setAttribute('role', 'img'); cv.setAttribute('data-icon', type);
    var x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); draw(x, type, size);
    return cv;
  }
  OC.icons = { draw: draw, canvas: canvas, types: Object.keys(ICONS) };
})();

/* 季節播放的呈現曲線（只管畫面，不碰模擬引擎）
 * 油茶的順序：夏天花芽分化 → 秋冬開花 → 授粉後結出小果 → 隔年果實慢慢長大 → 再隔年秋天成熟採收。
 * 所以秋天樹上同時有「去年結的果」（成熟採收）和「今年開的花」。
 * visualAt(p) 是純函式（p 為 0–1 的年度進度），播放與測試共用。
 */
(function () {
  var OC = (typeof window !== 'undefined' ? window : globalThis).OC = (typeof window !== 'undefined' ? window : globalThis).OC || {};
  // 果實成熟度：全站（播放、冬天靜態畫面、結果圖）共用，絕不下降
  var RIPE = { winter: 0.2, newFruit: 0.2, springEnd: 0.4, summerEnd: 0.8, harvest: 1.0 };
  // 年度進度分段
  var T = { springEnd: 0.25, summerEnd: 0.5, harvest0: 0.5, harvest1: 0.72, ripeFull: 0.6, bloom0: 0.72, bloom1: 0.88, fruit0: 0.88, fruit1: 1, fade1: 0.12 };

  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function ease(x) { return x * x * (3 - 2 * x); }
  function lerp(a, b, k) { return a + (b - a) * k; }

  // 舊果（去年秋天結的果）在年度進度 p 的成熟度
  function ripeAt(p) {
    if (p < T.springEnd) return lerp(RIPE.winter, RIPE.springEnd, p / T.springEnd);
    if (p < T.summerEnd) return lerp(RIPE.springEnd, RIPE.summerEnd, (p - T.springEnd) / (T.summerEnd - T.springEnd));
    return lerp(RIPE.summerEnd, RIPE.harvest, clamp((p - T.harvest0) / (T.ripeFull - T.harvest0), 0, 1));
  }
  function visualAt(p) {
    p = clamp(p, 0, 1);
    var g = p < T.springEnd ? ease(p / T.springEnd) : 1;
    var flower;
    if (p <= T.fade1) flower = 1 - p / T.fade1;                       // 春初：花慢慢凋落
    else if (p < T.bloom0) flower = 0;
    else flower = clamp((p - T.bloom0) / (T.bloom1 - T.bloom0), 0, 1); // 秋末：花從無到全開
    return {
      p: p, grow: g, leafOpen: g,
      bud: p < T.summerEnd ? clamp((p - T.springEnd) / 0.2, 0, 1) : 0,
      ripe: ripeAt(p),
      flower: flower,
      newFruit: p <= T.fruit0 ? 0 : clamp((p - T.fruit0) / (T.fruit1 - T.fruit0), 0, 1), // 花全開之後才冒出新果
      harvest: p >= T.harvest0 ? clamp((p - T.harvest0) / (T.harvest1 - T.harvest0), 0, 1) : null
    };
  }
  OC.season = { RIPE: RIPE, T: T, visualAt: visualAt, ripeAt: ripeAt };
  if (typeof module !== 'undefined') module.exports = OC.season;
})();

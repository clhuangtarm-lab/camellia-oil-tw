(function () {
  // 環境音、背景音樂與效果音：全部以 WebAudio 即時合成，不載入音檔。
  var G = (typeof window !== 'undefined' ? window : globalThis);
  var OC = G.OC = G.OC || {};
  var VOL = { master: 0.8, music: 0.25, amb: 0.35, sfx: 0.6 };
  var flags = { music: true, ambient: true, sfx: true };
  var ctx = null, nodes = null, started = false, hidden = false, mood = 'quiet';
  var weights = [1, 0, 0, 0], sp = 0, timers = {}, melIdx = 4, padStep = 0, pendingFinal = null;
  var SCALE = [0, 2, 4, 7, 9]; // D 宮五聲：D E F# A B
  var BASE = 62; // D4

  function lsGet(k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { G.localStorage.setItem(k, v); } catch (e) { } }
  function isMobile() {
    try { if (G.matchMedia('(pointer:coarse)').matches) return true; } catch (e) { }
    return /Mobi|Android|iPhone|iPad/i.test((G.navigator && G.navigator.userAgent) || '');
  }
  (function init() {
    var raw = lsGet('oc.sound');
    if (raw) { try { var o = JSON.parse(raw); flags.music = !!o.music; flags.ambient = !!o.ambient; flags.sfx = !!o.sfx; return; } catch (e) { } }
  })();
  function persist() { lsSet('oc.sound', JSON.stringify(flags)); }
  function anyOn() { return flags.music || flags.ambient || flags.sfx; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function noteMidi(i) { var o = Math.floor(i / 5), d = ((i % 5) + 5) % 5; return BASE - 12 + SCALE[d] + 12 * o + 0; }

  function setT(param, v, tau) { try { param.setTargetAtTime(v, ctx.currentTime, tau || 0.3); } catch (e) { } }
  function applyGains() {
    if (!nodes) return;
    nodes.targetMaster = (anyOn() && !hidden) ? VOL.master : 0;
    setT(nodes.master.gain, nodes.targetMaster, flagsFirst ? 0.7 : 0.25);
    setT(nodes.music.gain, flags.music ? VOL.music : 0, 0.4);
    setT(nodes.amb.gain, flags.ambient ? VOL.amb : 0, 0.4);
    setT(nodes.sfx.gain, flags.sfx ? VOL.sfx : 0, 0.1);
  }
  var flagsFirst = true;

  function pinkBuffer(sec) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    }
    return b;
  }
  function noiseSrc() { var s = ctx.createBufferSource(); s.buffer = nodes.noise; s.loop = true; s.start(0, Math.random() * 3); return s; }
  function impulse(sec) {
    var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = b.getChannelData(c); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    return b;
  }
  function osc(type, f, dest, t0) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(t0 || ctx.currentTime); return o; }

  function build() {
    var C = G.AudioContext || G.webkitAudioContext; if (!C) return false;
    ctx = new C();
    nodes = { targetMaster: 0 };
    nodes.master = ctx.createGain(); nodes.master.gain.value = 0; nodes.master.connect(ctx.destination);
    nodes.music = ctx.createGain(); nodes.amb = ctx.createGain(); nodes.sfx = ctx.createGain();
    nodes.music.gain.value = 0; nodes.amb.gain.value = 0; nodes.sfx.gain.value = 0;
    nodes.music.connect(nodes.master); nodes.amb.connect(nodes.master); nodes.sfx.connect(nodes.master);
    nodes.noise = pinkBuffer(4);
    // 季節聲道
    nodes.ch = [0, 1, 2, 3].map(function () { var g = ctx.createGain(); g.gain.value = 0; g.connect(nodes.amb); return g; });
    // 冬：山風
    (function () {
      var s = noiseSrc(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 0.7;
      var lfo = osc('sine', 0.07, ctx.createGain()); var lg = ctx.createGain(); lg.gain.value = 200; lfo.disconnect(); lfo.connect(lg); lg.connect(f.frequency);
      var vg = ctx.createGain(); vg.gain.value = 0.9; var l2 = ctx.createOscillator(); l2.frequency.value = 0.11; var l2g = ctx.createGain(); l2g.gain.value = 0.35; l2.connect(l2g); l2g.connect(vg.gain); l2.start();
      s.connect(f); f.connect(vg); vg.connect(nodes.ch[0]);
      // 秋：較輕的風
      var f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 420; var wg = ctx.createGain(); wg.gain.value = 0.4;
      s.connect(f2); f2.connect(wg); wg.connect(nodes.ch[3]);
    })();
    // 夏：蟬聲
    (function () {
      var s = noiseSrc(), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5000; bp.Q.value = 1.4;
      var am = ctx.createGain(); am.gain.value = 0.5; var sq = ctx.createOscillator(); sq.type = 'square'; sq.frequency.value = 42;
      var sg = ctx.createGain(); sg.gain.value = 0.5; sq.connect(sg); sg.connect(am.gain); sq.start();
      var swell = ctx.createGain(); swell.gain.value = 0.15; nodes.cicada = swell;
      s.connect(bp); bp.connect(am); am.connect(swell); swell.connect(nodes.ch[2]);
    })();
    // 殘響
    nodes.verb = ctx.createConvolver(); nodes.verb.buffer = impulse(1.8);
    nodes.verbOut = ctx.createGain(); nodes.verbOut.gain.value = 0.4; nodes.verb.connect(nodes.verbOut); nodes.verbOut.connect(nodes.music);
    return true;
  }

  // ---- 環境音排程 ----
  function bird() {
    if (!ctx || ctx.state !== 'running' || weights[1] < 0.15) return;
    var t = ctx.currentTime, n = 2 + Math.floor(Math.random() * 4), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = rnd(-0.8, 0.8);
    pan.connect(nodes.ch[1]);
    var f0 = rnd(2500, 4200);
    for (var i = 0; i < n; i++) {
      var d = rnd(0.03, 0.12), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; var a = f0 * rnd(0.85, 1.2), b = Math.min(5000, a * rnd(0.8, 1.35));
      o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + d * 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(pan); o.start(t); o.stop(t + d + 0.02);
      t += d + rnd(0.02, 0.07);
    }
  }
  function cicadaWave() {
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime, g = nodes.cicada.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.55, t, 1.6); g.setTargetAtTime(0.1, t + 4.5, 2.2);
  }
  function cricket() {
    if (!ctx || ctx.state !== 'running' || weights[3] < 0.15) return;
    var t = ctx.currentTime, n = 3 + Math.floor(Math.random() * 2), f = rnd(3000, 3900);
    for (var k = 0; k < 2; k++) for (var i = 0; i < n; i++) {
      var o = ctx.createOscillator(), g = ctx.createGain(), s = t + k * 0.55 + i * 0.07;
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.16, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.05);
      o.connect(g); g.connect(nodes.ch[3]); o.start(s); o.stop(s + 0.07);
    }
  }
  function loop(name, fn, a, b) {
    clearTimeout(timers[name]);
    (function again() { timers[name] = setTimeout(function () { try { fn(); } catch (e) { } again(); }, rnd(a, b) * 1000); })();
  }

  // ---- 音樂 ----
  function pluck(idx, when, vel, dur) {
    var t = when || ctx.currentTime, f = mtof(noteMidi(idx) + 12);
    var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 2;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.5);
    var gg = ctx.createGain(); gg.gain.value = 0.25; o2.connect(gg); gg.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel || 0.3, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + (dur || 1.3));
    o.connect(g); g.connect(lp); lp.connect(nodes.music); lp.connect(nodes.verb);
    o.start(t); o2.start(t); o.stop(t + (dur || 1.3) + 0.1); o2.stop(t + (dur || 1.3) + 0.1);
  }
  var CHORDS = [[0, 2, 4], [0, 3, 4], [1, 2, 4], [0, 2, 3], [1, 3, 4], [0, 1, 3]];
  function padChord() {
    if (!ctx || ctx.state !== 'running') return;
    var ch = CHORDS[padStep++ % CHORDS.length], t = ctx.currentTime, dur = rnd(8, 12);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; lp.connect(nodes.music);
    ch.forEach(function (d, i) {
      var f = mtof(noteMidi(d + 5 * (i === 2 ? 1 : 0)) - 0);
      [['triangle', 0.09], ['sine', 0.12]].forEach(function (ty) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = ty[0]; o.frequency.value = f * (ty[0] === 'sine' ? 1 : 1.002);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(ty[1], t + 2); g.gain.setValueAtTime(ty[1], t + dur - 1); g.gain.linearRampToValueAtTime(0, t + dur + 4);
        o.connect(g); g.connect(lp); o.start(t); o.stop(t + dur + 4.2);
      });
    });
  }
  function melodyTick() {
    if (!ctx || ctx.state !== 'running') return;
    var rest = mood === 'quiet' ? 0.38 : 0.15;
    if (Math.random() > rest) {
      var r = Math.random(), st = r < 0.7 ? (Math.random() < 0.5 ? -1 : 1) : (Math.random() < 0.5 ? -2 : 2);
      melIdx = Math.max(2, Math.min(11, melIdx + st));
      pluck(melIdx, null, mood === 'quiet' ? 0.2 : 0.28);
    }
  }
  function melodyLoop() {
    clearTimeout(timers.mel);
    (function again() {
      timers.mel = setTimeout(function () { try { melodyTick(); } catch (e) { } again(); }, (mood === 'quiet' ? rnd(2.4, 4) : rnd(1.5, 2.8)) * 1000);
    })();
  }

  function startAll() {
    if (started) return; started = true;
    loop('bird', bird, 3, 9); loop('cicada', cicadaWave, 8, 15); loop('cricket', cricket, 1.2, 3.2);
    loop('pad', padChord, 8, 12); padChord(); melodyLoop();
    setSeason(sp, true);
  }

  function unlock() {
    try {
      if (!ctx) { if (!build()) return false; }
      if (ctx.state === 'suspended' && !hidden) ctx.resume();
      applyGains();
      if (!started) startAll();
      if (flagsFirst) { flagsFirst = false; }
      return true;
    } catch (e) { return false; }
  }

  function setSeason(p, force) {
    sp = ((p % 4) + 4) % 4;
    var i = Math.floor(sp), f = sp - i, w = [0, 0, 0, 0];
    w[i] = 1 - f; w[(i + 1) % 4] += f;
    weights = w;
    if (!nodes) return;
    for (var k = 0; k < 4; k++) setT(nodes.ch[k].gain, w[k], 1.0);
    if (force) for (k = 0; k < 4; k++) nodes.ch[k].gain.value = w[k];
  }
  function setMood(m) { mood = m === 'play' ? 'play' : 'quiet'; }

  // ---- 效果音 ----
  function sfxOK() { return ctx && started && ctx.state === 'running' && flags.sfx; }
  function snip() {
    if (!sfxOK()) return;
    var t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = nodes.noise;
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    s.connect(hp); hp.connect(g); g.connect(nodes.sfx); s.start(t, Math.random() * 2, 0.09);
    var o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.04);
    og.gain.setValueAtTime(0.25, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.05); o.connect(og); og.connect(nodes.sfx); o.start(t); o.stop(t + 0.06);
  }
  function thud() {
    if (!sfxOK()) return;
    var t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.14);
    g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(nodes.sfx); o.start(t); o.stop(t + 0.2);
  }
  function ding() {
    if (!sfxOK()) return;
    var t = ctx.currentTime;
    [1318.5, 1975.5].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(i ? 0.18 : 0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1);
      o.connect(g); g.connect(nodes.sfx); o.start(t); o.stop(t + 1.05);
    });
  }

  // ---- 短句 ----
  function phraseCard() {
    if (!ctx || !started || ctx.state !== 'running' || !flags.music) return;
    var t = ctx.currentTime + 0.05;
    [4, 6, 8].forEach(function (d, i) { pluck(d, t + i * 0.28, 0.3, 1.6); });
  }
  function phraseFinal(title) {
    if (!ctx || !started || ctx.state !== 'running' || !flags.music) return;
    var t = ctx.currentTime + 0.1, bar = 1.6, bright = title === '油茶職人' || title === '修剪好手';
    var seq = bright
      ? [[4, 0], [6, 0.4], [8, 0.8], [6, 1.2], [5, 1.6], [7, 2.0], [9, 2.4], [10, 2.8], [8, 3.2], [9, 3.8], [11, 4.4]]
      : [[7, 0], [6, 0.8], [5, 1.6], [6, 2.4], [4, 3.2], [3, 4.0], [4, 4.8], [2, 5.6]];
    seq.forEach(function (n) { pluck(n[0], t + n[1] * (bright ? 1 : 1), bright ? 0.32 : 0.26, 2.2); });
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; lp.connect(nodes.music);
    [2, 4, 5].forEach(function (d) {
      var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = mtof(noteMidi(d));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 1.5); g.gain.setValueAtTime(0.1, t + bar * 3); g.gain.linearRampToValueAtTime(0, t + bar * 4 + 2);
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + bar * 4 + 2.2);
    });
  }

  // ---- 控制 ----
  function modeOf() { return flags.music && flags.ambient ? 'all' : (!flags.music && !anyOn() ? 'mute' : (flags.ambient && !flags.music ? 'ambient' : (anyOn() ? 'custom' : 'mute'))); }
  function cycle() {
    var m = modeOf();
    if (m === 'all') { flags.music = false; flags.ambient = true; flags.sfx = true; }
    else if (m === 'ambient') { flags.music = false; flags.ambient = false; flags.sfx = false; }
    else { flags.music = true; flags.ambient = true; flags.sfx = true; }
    persist(); applyGains(); return modeOf();
  }
  function setFlag(k, v) { if (k in flags) { flags[k] = !!v; persist(); applyGains(); } }
  function status() {
    return { music: flags.music, ambient: flags.ambient, sfx: flags.sfx, mode: modeOf(), master: nodes ? nodes.targetMaster : (anyOn() ? VOL.master : 0), masterNow: nodes ? nodes.master.gain.value : 0, state: ctx ? ctx.state : 'none', weights: weights.slice(), mood: mood };
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      hidden = document.hidden;
      if (!ctx) return;
      if (hidden) {
        nodes.targetMaster = 0; setT(nodes.master.gain, 0, 0.6);
        clearTimeout(timers.susp); timers.susp = setTimeout(function () { if (hidden) { try { ctx.suspend(); } catch (e) { } } }, 2100);
      } else {
        clearTimeout(timers.susp);
        try { ctx.resume(); } catch (e) { }
        applyGains();
      }
    });
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { unlock(); }, { capture: true, once: true, passive: true }); });
    try { unlock(); if (ctx && ctx.state === 'suspended') { var pr = ctx.resume(); if (pr && pr.then) pr.then(function () { applyGains(); }, function () { }); } } catch (e) { }
  }

  OC.audio = { unlock: unlock, setSeason: setSeason, setMood: setMood, snip: snip, thud: thud, ding: ding, phraseCard: phraseCard, phraseFinal: phraseFinal, cycle: cycle, setFlag: setFlag, status: status, flags: flags };
})();

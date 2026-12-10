/* The alarm tone: a rising, upbeat bell fanfare that clearly says "time to get up" without being a harsh beep.
   It is rendered once into a sample buffer (nothing is synthesised in real time, so it cannot crackle), then looped.
   Structure: 32 bars at 120 BPM (64 s). Bars 0-15 build up (bells, then a bass pulse and ticks); bars 16-31 are the full
   sound and are the part that loops. Every bar is an ascending arpeggio, so it always sounds like it is climbing.
   The tail of the last bar is folded onto the start of the loop so the repeat is seamless. ES5, plain functions, testable in Node. */
(function (root) {
  'use strict';
  var SR = 16000, BPM = 120, BEAT = 60 / BPM, BAR = 4 * BEAT, BARS = 32, LOOP_BAR = 16, PEAK = 0.4;
  var CH = [[60, 64, 67, 72, 76, 79, 84, 88], [55, 59, 62, 67, 71, 74, 79, 83], [57, 60, 64, 69, 72, 76, 81, 84], [53, 57, 60, 65, 69, 72, 77, 81]];
  var PROG = [0, 1, 2, 3, 0, 1, 3, 1];   // C  G  Am  F  C  G  F  G
  var ROOT = [48, 55, 57, 53];
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function start(sr) {
    var n = Math.round(BARS * BAR * sr);
    return { sr: sr, n: n, buf: new Float32Array(n), loopStart: Math.round(LOOP_BAR * BAR * sr), seed: 22222 };
  }
  function put(st, idx, v) {           // add a sample; anything past the end folds back onto the start of the loop
    if (idx >= st.n) idx = st.loopStart + (idx - st.n);
    if (idx < st.n) st.buf[idx] += v;
  }
  /* decaying stack of partials (a bell / mallet). Attack 10 ms, exponential decay with time constant tau. */
  function note(st, t, f, amp, tau, parts) {
    var sr = st.sr, p, fr, w, c, cur, prev, nxt, i, e, a, start0 = Math.round(t * sr), len = Math.min(Math.round(tau * 7 * sr), sr * 3),
        dec = Math.exp(-1 / (tau * sr)), att = Math.round(0.010 * sr), A;
    for (p = 0; p < parts.length; p++) {
      fr = f * parts[p][0]; if (fr >= sr * 0.42) continue;
      w = 2 * Math.PI * fr / sr; c = 2 * Math.cos(w); cur = 0; prev = -Math.sin(w); e = 1; A = amp * parts[p][1];
      for (i = 0; i < len; i++) {
        a = i < att ? i / att : 1;
        put(st, start0 + i, A * a * e * cur);
        nxt = c * cur - prev; prev = cur; cur = nxt; e *= dec;
        if (e < 0.003) break;
      }
    }
  }
  /* held tone with a slow swell in and out (pad) */
  function sustain(st, t, f, amp, dur, att, rel) {
    var sr = st.sr, w = 2 * Math.PI * f / sr, c = 2 * Math.cos(w), cur = 0, prev = -Math.sin(w), nxt, i, s0 = Math.round(t * sr),
        len = Math.round((dur + rel) * sr), na = Math.round(att * sr), nr = Math.round(rel * sr), g;
    for (i = 0; i < len; i++) {
      g = Math.min(1, i / na, (len - i) / nr); g = g * g * (3 - 2 * g);
      put(st, s0 + i, amp * g * cur);
      nxt = c * cur - prev; prev = cur; cur = nxt;
    }
  }
  function tick(st, t, amp) {           // a soft, short "tss"
    var sr = st.sr, i, len = Math.round(0.035 * sr), s0 = Math.round(t * sr), x, last = 0, e = 1, dec = Math.exp(-1 / (0.007 * sr)), att = Math.round(0.008 * sr), a;
    for (i = 0; i < len; i++) {
      st.seed = (st.seed * 1664525 + 1013904223) >>> 0;
      x = st.seed / 4294967296 - 0.5;
      a = i < att ? i / att : 1;
      put(st, s0 + i, amp * a * e * (x - last)); last = x; e *= dec;
    }
  }
  var BELL = [[1, 1], [2, 0.32], [3, 0.1]];
  function bar(st, b) {
    var sec = Math.floor(b / 8), ci = PROG[b % 8], t0 = b * BAR, k, j, t, gain = [0.8, 0.9, 1, 1.1][sec], ladder = CH[ci], r = ROOT[ci], v;
    for (k = 0; k < 8; k++) {
      t = t0 + k * BEAT / 2; v = (0.55 + 0.45 * k / 7) * gain;
      note(st, t, hz(ladder[k]), 0.2 * v, 0.24, BELL);
      if (sec >= 2) note(st, t, hz(ladder[k] + 12), 0.07 * v, 0.2, BELL);
    }
    if (sec >= 1) {
      for (j = 0; j < 4; j++) note(st, t0 + j * BEAT, hz(r), 0.2, 0.26, [[1, 1], [2, 0.25]]);
      for (j = 0; j < 4; j++) tick(st, t0 + (2 * j + 1) * BEAT / 2, 0.035);
    }
    if (sec >= 2) {
      for (j = 0; j < 3; j++) {
        sustain(st, t0, hz(ladder[j]) * 0.9975, 0.07, BAR - 0.4, 0.5, 0.5);
        sustain(st, t0, hz(ladder[j]) * 1.0025, 0.07, BAR - 0.4, 0.5, 0.5);
      }
    }
    if (sec === 3) { note(st, t0, hz(ladder[3] + 12), 0.16, 0.5, BELL); note(st, t0 + 2 * BEAT, hz(ladder[4] + 12), 0.14, 0.5, BELL); }
  }
  function finish(st) {
    var i, pk = 0, a, g, k = 1.25, kn = Math.tanh(k);
    for (i = 0; i < st.n; i++) { a = Math.abs(st.buf[i]); if (a > pk) pk = a; }
    g = pk > 0 ? 1 / pk : 1;
    for (i = 0; i < st.n; i++) st.buf[i] = PEAK * Math.tanh(k * st.buf[i] * g) / kn; // very gentle soft clip: a little more average loudness, peak stays PEAK
    return { data: st.buf, sampleRate: st.sr, loopStart: st.loopStart / st.sr, loopEnd: st.n / st.sr, seconds: st.n / st.sr };
  }
  function render(sr) {                 // all at once (about half a second on a phone): used as the last resort
    var st = start(sr || SR), b;
    for (b = 0; b < BARS; b++) bar(st, b);
    return finish(st);
  }
  function renderAsync(sr, done) {      // one bar at a time with pauses, so the page never stalls (the sound is already playing)
    var st = start(sr || SR), b = 0;
    function step() {
      try { bar(st, b++); } catch (e) { return done(null); }
      if (b < BARS) setTimeout(step, 40); else done(finish(st));
    }
    setTimeout(step, 0);
  }

  /* ---- player: loops the rendered buffer through a gentle master chain (see CLAUDE.md audio rules) ---- */
  function Player() { this.ctx = null; this.src = null; this.gain = null; this.on = false; }
  Player.prototype.start = function (res, from, to, rampSec) {
    var AC = root.AudioContext || root.webkitAudioContext, ctx, buf, src, hp, shelf, comp, g, now;
    if (!AC || !res || this.on) return false;
    try {
      try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { ctx = new AC(); }
      buf = ctx.createBuffer(1, res.data.length, res.sampleRate);
      if (buf.copyToChannel) buf.copyToChannel(res.data, 0); else buf.getChannelData(0).set(res.data);
      src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = res.loopStart; src.loopEnd = res.loopEnd;
      hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
      shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 5500; shelf.gain.value = -4;
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 3; comp.attack.value = 0.03; comp.release.value = 0.25;
      g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(hp); hp.connect(shelf); shelf.connect(comp); comp.connect(g); g.connect(ctx.destination);
      now = ctx.currentTime + 0.05;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(Math.min(0.7, from), now + 0.6);           // soft entry
      g.gain.exponentialRampToValueAtTime(Math.min(0.7, to), now + 0.6 + rampSec);   // then it builds to full
      src.start(now);
      this.ctx = ctx; this.src = src; this.gain = g; this.on = true;
      return true;
    } catch (e) { try { ctx && ctx.close(); } catch (e2) {} return false; }
  };
  Player.prototype.stop = function () {
    var c = this.ctx, g = this.gain;
    if (!this.on) return;
    this.on = false; this.ctx = null; this.gain = null; this.src = null;
    try { var now = c.currentTime; g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35); } catch (e) {}
    setTimeout(function () { try { c.close(); } catch (e) {} }, 600);
  };

  root.SW_ALARM = { render: render, renderAsync: renderAsync, Player: Player, SR: SR, BARS: BARS, LOOP_BAR: LOOP_BAR, BAR: BAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SW_ALARM;
})(typeof window !== 'undefined' ? window : this);

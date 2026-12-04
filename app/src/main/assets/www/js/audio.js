/* Soft Wake audio: synthesised tunes + birds (Web Audio), and radio streaming.
   ES5. Crackle rules: every voice starts and ends at gain 0 (short attack, ramped release),
   no node is stopped while audible, master changes use smoothed automation, loops are generated
   continuously (no loop seam). Generators take (ctx, out, t, ...) so tests can render them offline. */
(function (root) {
  'use strict';
  var AC = root.AudioContext || root.webkitAudioContext;

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  var noiseOn = true; // tests switch noise voices off so the click scan covers the tonal voices cleanly

  var noiseCache = null; // {ctx, buf}
  function noiseBuffer(ctx) {
    if (noiseCache && noiseCache.ctx === ctx) return noiseCache.buf;
    var len = Math.floor(ctx.sampleRate), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0), i;
    for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache = { ctx: ctx, buf: buf };
    return buf;
  }

  /* Gain envelope: 0 -> peak (atk) -> exponential decay over dur -> linear to 0 (tail). Returns end time. */
  function decayEnv(g, t, atk, peak, dur, tail) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(Math.max(peak * 0.002, 0.00001), t + atk + dur);
    g.gain.linearRampToValueAtTime(0, t + atk + dur + tail);
    return t + atk + dur + tail;
  }
  /* Sustained envelope (pads): 0 -> peak (atk) hold -> 0 (rel). */
  function padEnv(g, t, atk, peak, hold, rel) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + atk + hold);
    g.gain.linearRampToValueAtTime(0, t + atk + hold + rel);
    return t + atk + hold + rel;
  }

  function osc(ctx, type, f, t0, t1) {
    var o = ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    o.start(t0); o.stop(t1 + 0.02);
    return o;
  }

  /* ---- instruments ---- */
  function pluck(ctx, out, t, midi, peak, dur) { // ukulele / nylon guitar-ish
    var f = mtof(midi), g = ctx.createGain(), lp = ctx.createBiquadFilter(), end = decayEnv(g, t, 0.004, peak, dur, 0.03);
    lp.type = 'lowpass'; lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    var o1 = osc(ctx, 'triangle', f, t, end), o2 = osc(ctx, 'sine', f * 2, t, end), g2 = ctx.createGain();
    g2.gain.value = 0.35;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
  }
  function marimba(ctx, out, t, midi, peak) {
    var f = mtof(midi), g = ctx.createGain(), end = decayEnv(g, t, 0.003, peak, 0.55, 0.03);
    var o1 = osc(ctx, 'sine', f, t, end), o2 = osc(ctx, 'sine', f * 4, t, end), g2 = ctx.createGain();
    g2.gain.value = 0.12;
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
  }
  function shaker(ctx, out, t, peak) {
    if (!noiseOn) return;
    var src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuffer(ctx);
    bp.type = 'bandpass'; bp.frequency.value = 6500; bp.Q.value = 0.9;
    var end = decayEnv(g, t, 0.006, peak, 0.05, 0.02);
    src.start(t, Math.random() * 0.5, end - t + 0.02);
    src.connect(bp); bp.connect(g); g.connect(out);
  }
  function hat(ctx, out, t, peak) {
    if (!noiseOn) return;
    var src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuffer(ctx);
    hp.type = 'highpass'; hp.frequency.value = 8000;
    var end = decayEnv(g, t, 0.004, peak, 0.04, 0.02);
    src.start(t, Math.random() * 0.5, end - t + 0.02);
    src.connect(hp); hp.connect(g); g.connect(out);
  }
  function kick(ctx, out, t, peak) {
    var g = ctx.createGain(), end = decayEnv(g, t, 0.006, peak, 0.18, 0.04);
    var o = osc(ctx, 'sine', 110, t, end);
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    o.connect(g); g.connect(out);
  }
  function bass(ctx, out, t, midi, peak, dur) {
    var g = ctx.createGain(), end = decayEnv(g, t, 0.01, peak, dur, 0.04);
    osc(ctx, 'sine', mtof(midi), t, end).connect(g); g.connect(out);
  }
  function pad(ctx, out, t, notes, peak, hold) {
    var lp = ctx.createBiquadFilter(), g = ctx.createGain(), i, d, o, end;
    lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.5;
    end = padEnv(g, t, 0.9, peak, hold, 1.3);
    var dets = [-7, 0, 7];
    for (i = 0; i < notes.length; i++) {
      for (d = 0; d < dets.length; d++) {
        o = osc(ctx, 'sawtooth', mtof(notes[i]), t, end);
        o.detune.value = dets[d];
        var og = ctx.createGain(); og.gain.value = 1 / (notes.length * dets.length);
        o.connect(og); og.connect(lp);
      }
    }
    lp.connect(g); g.connect(out);
  }
  function synthPluck(ctx, out, t, midi, peak) {
    var g = ctx.createGain(), lp = ctx.createBiquadFilter(), end = decayEnv(g, t, 0.005, peak, 0.28, 0.03);
    lp.type = 'lowpass'; lp.Q.value = 1;
    lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
    var o = osc(ctx, 'sawtooth', mtof(midi), t, end);
    o.connect(lp); lp.connect(g); g.connect(out);
  }
  function lead(ctx, out, t, midi, peak, dur) {
    var g = ctx.createGain(), end = decayEnv(g, t, 0.02, peak, dur, 0.05);
    var o = osc(ctx, 'triangle', mtof(midi), t, end);
    o.connect(g); g.connect(out);
  }
  function piano(ctx, out, t, midi, peak, dur) {
    var f = mtof(midi), g = ctx.createGain(), end = decayEnv(g, t, 0.006, peak, dur, 0.05), i, o, og, amps = [1, 0.32, 0.1];
    for (i = 0; i < 3; i++) {
      o = osc(ctx, 'sine', f * (i + 1), t, end);
      og = ctx.createGain(); og.gain.value = amps[i];
      o.connect(og); og.connect(g);
    }
    g.connect(out);
  }
  function bell(ctx, out, t, midi, peak) {
    var f = mtof(midi), g = ctx.createGain(), end = decayEnv(g, t, 0.004, peak, 1.3, 0.05), i, o, og, ratios = [1, 2.76, 5.4], amps = [1, 0.22, 0.08];
    for (i = 0; i < 3; i++) {
      o = osc(ctx, 'sine', f * ratios[i], t, end);
      og = ctx.createGain(); og.gain.value = amps[i];
      o.connect(og); og.connect(g);
    }
    g.connect(out);
  }

  /* ---- tunes: each gives bpm + genBar(ctx,out,t,barIdx) for one 4/4 bar ---- */
  function spb(bpm) { return 60 / bpm; }

  var ACOUSTIC = (function () {
    var bpm = 100, b = spb(bpm);
    var chords = [[48, 52, 55, 60], [47, 50, 55, 59], [45, 52, 57, 60], [41, 48, 53, 57]];
    var pat = [0, 2, 1, 3, 2, 3, 1, 2];
    var mel = [
      [[0, 76], [1, 79], [2, 81], [3, 79]], [[0, 79], [1, 83], [2, 81], [3, 79]],
      [[0, 76], [1.5, 79], [2, 81], [3, 84]], [[0, 81], [1, 79], [2, 77], [3, 76]],
      [[0, 79], [1, 84], [2, 83], [3, 79]], [[0, 86], [1, 83], [2, 79], [3, 83]],
      [[0, 81], [1, 84], [2, 88], [3, 84]], [[0, 84], [1, 81], [2, 77], [3, 79]]
    ];
    return {
      bpm: bpm, name: 'Acoustic',
      genBar: function (ctx, out, t, idx) {
        var c = chords[idx % 4], i, m = mel[idx % 8];
        for (i = 0; i < 8; i++) pluck(ctx, out, t + i * b / 2, c[pat[i]] + 12, 0.11, 0.9);
        pluck(ctx, out, t, c[0] - 12, 0.13, 1.2);
        for (i = 0; i < m.length; i++) marimba(ctx, out, t + m[i][0] * b, m[i][1], 0.1);
        for (i = 0; i < 8; i++) shaker(ctx, out, t + i * b / 2 + (i % 2 ? 0 : 0), i % 2 ? 0.05 : 0.025);
      }
    };
  })();

  var SYNTH = (function () {
    var bpm = 108, b = spb(bpm);
    var chords = [[55, 59, 62, 67], [57, 62, 66, 69], [55, 59, 64, 67], [55, 60, 64, 67]];
    var roots = [43, 50, 52, 48];
    var mel = [
      [[0, 74], [1.5, 79], [3, 78]], [[0, 81], [1.5, 78], [3, 74]], [[0, 76], [1.5, 79], [3, 83]], [[0, 84], [1, 83], [2, 79], [3, 76]],
      [[0, 79], [1.5, 83], [3, 86]], [[0, 81], [1.5, 85], [3, 86]], [[0, 83], [1.5, 86], [3, 88]], [[0, 88], [1, 86], [2, 83], [3, 79]]
    ];
    var arp = [0, 1, 2, 3, 2, 1, 2, 3];
    return {
      bpm: bpm, name: 'Soft synth pop',
      genBar: function (ctx, out, t, idx) {
        var c = chords[idx % 4], i, m = mel[idx % 8];
        pad(ctx, out, t, c, 0.16, 4 * b - 1.2);
        for (i = 0; i < 8; i++) synthPluck(ctx, out, t + i * b / 2, c[arp[i]] + 12, 0.055);
        bass(ctx, out, t, roots[idx % 4], 0.16, b * 1.6);
        bass(ctx, out, t + 2 * b, roots[idx % 4], 0.13, b * 1.6);
        kick(ctx, out, t, 0.2); kick(ctx, out, t + 2 * b, 0.16);
        for (i = 0; i < 4; i++) hat(ctx, out, t + i * b + b / 2, 0.035);
        for (i = 0; i < m.length; i++) lead(ctx, out, t + m[i][0] * b, m[i][1], idx >= 4 ? 0.085 : 0.06, b * 1.4);
      }
    };
  })();

  var PIANO = (function () {
    var bpm = 88, b = spb(bpm);
    var lh = [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]];
    var rh = [
      [[0, 72], [1, 74], [2, 76], [3, 79]], [[0, 72], [1, 76], [2, 79], [3, 81]],
      [[0, 77], [1, 79], [2, 81], [3, 84]], [[0, 79], [1, 83], [2, 86], [3, 83]]
    ];
    return {
      bpm: bpm, name: 'Piano & bells',
      genBar: function (ctx, out, t, idx) {
        var l = lh[idx % 4], r = rh[idx % 4], i, hi = idx % 8 >= 4;
        piano(ctx, out, t, l[0], 0.14, 1.6);
        piano(ctx, out, t + b, l[1], 0.08, 1.2);
        piano(ctx, out, t + 2 * b, l[2], 0.09, 1.2);
        piano(ctx, out, t + 3 * b, l[1], 0.07, 1.0);
        for (i = 0; i < r.length; i++) {
          piano(ctx, out, t + r[i][0] * b, r[i][1], 0.1, 1.1);
          if (hi || i === 0 || i === 2) bell(ctx, out, t + r[i][0] * b + (hi ? b / 2 : 0), r[i][1] + 12, hi ? 0.05 : 0.035);
        }
        if (hi) bell(ctx, out, t + 3.5 * b, r[3][1] + 19, 0.035);
      }
    };
  })();

  var TUNES = { acoustic: ACOUSTIC, synth: SYNTH, piano: PIANO };
  var TUNE_IDS = ['acoustic', 'synth', 'piano'];

  /* ---- birds ---- */
  function chirp(ctx, out, t, f0, f1, dur, peak, pan, trillHz) {
    var o = ctx.createOscillator(), g = ctx.createGain(), node = g, p;
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var att = Math.min(0.012, dur * 0.25);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
    if (trillHz) {
      var am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      am.gain.value = 0.5; lfo.frequency.value = trillHz; lg.gain.value = 0.5;
      lfo.start(t); lfo.stop(t + dur + 0.02);
      lfo.connect(lg); lg.connect(am.gain);
      o.connect(am); am.connect(g);
    } else {
      o.connect(g);
    }
    if (ctx.createStereoPanner) {
      p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out);
    } else {
      g.connect(out);
    }
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var SPECIES = [
    function tweet(ctx, out, t, pan) {
      var n = 2 + Math.floor(Math.random() * 2), f = rnd(3000, 3800), i;
      for (i = 0; i < n; i++) chirp(ctx, out, t + i * 0.14, f, f * 1.28, 0.09, 0.11, pan);
      return n * 0.14 + 0.1;
    },
    function whistle(ctx, out, t, pan) {
      var f = rnd(1900, 2400);
      chirp(ctx, out, t, f, f * 0.88, 0.26, 0.12, pan);
      chirp(ctx, out, t + 0.34, f * 0.78, f * 0.70, 0.32, 0.12, pan);
      return 0.7;
    },
    function warble(ctx, out, t, pan) {
      var n = 6 + Math.floor(Math.random() * 4), i, tt = t, f, d;
      for (i = 0; i < n; i++) {
        f = rnd(2600, 4400); d = rnd(0.05, 0.085);
        chirp(ctx, out, tt, f, f * rnd(0.85, 1.2), d, 0.09, pan);
        tt += d + 0.05;
      }
      return tt - t;
    },
    function trill(ctx, out, t, pan) {
      var f = rnd(3200, 3800);
      chirp(ctx, out, t, f, f * 1.08, 0.85, 0.1, pan, rnd(22, 30));
      return 0.9;
    },
    function feebee(ctx, out, t, pan) {
      var f = rnd(3000, 3400);
      chirp(ctx, out, t, f, f * 0.99, 0.36, 0.11, pan);
      chirp(ctx, out, t + 0.5, f * 0.86, f * 0.85, 0.48, 0.11, pan);
      return 1.0;
    }
  ];
  /* One bird phrase at t; returns seconds until the next phrase may begin (nicely spaced). */
  function birdPhrase(ctx, out, t) {
    var pan = rnd(-0.8, 0.8), s = Math.floor(Math.random() * SPECIES.length), d = SPECIES[s](ctx, out, t, pan);
    if (Math.random() < 0.3) { // a second bird answers from elsewhere
      var s2 = Math.floor(Math.random() * SPECIES.length);
      SPECIES[s2](ctx, out, t + d + rnd(0.3, 1.0), -pan);
    }
    return d + rnd(1.4, 5.5);
  }

  /* ---- generators registry (used by Engine and tests) ---- */
  function buildBus(ctx, dest) {
    var master = ctx.createGain(), lp = ctx.createBiquadFilter(), comp = ctx.createDynamicsCompressor();
    master.gain.value = 0.0005;
    lp.type = 'lowpass'; lp.frequency.value = 9500;
    comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    var bus = ctx.createGain(); bus.gain.value = 0.9;
    bus.connect(lp); lp.connect(comp); comp.connect(master); master.connect(dest);
    return { bus: bus, master: master };
  }

  /* Render N seconds of a source into an existing graph (offline tests). */
  function renderInto(ctx, out, kind, seconds) {
    var t = 0.05, idx = 0, tune;
    if (kind === 'birds') {
      while (t < seconds) t += birdPhrase(ctx, out, t);
      return;
    }
    tune = TUNES[kind];
    while (t < seconds) { tune.genBar(ctx, out, t, idx++); t += 4 * spb(tune.bpm); }
  }

  /* ---- realtime engine ---- */
  function Engine() {
    this.ctx = null; this.nodes = null; this.timer = null; this.kind = null; this.level = 0.01;
    this.next = 0; this.idx = 0; this.tune = null;
  }
  Engine.prototype.start = function (kind, level) {
    var self = this;
    if (!AC) return false;
    this.stop(true);
    /* 'playback' = big output buffers. The default low-latency buffer underruns on busy phones, which is audible as crackle. */
    try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { this.ctx = new AC(); }
    if (this.ctx.resume) this.ctx.resume();
    this.g = { from: Math.max(level, MIN_GAIN), to: Math.max(level, MIN_GAIN), t0: 0, t1: 0 }; this.auto = false;
    this.nodes = buildBus(this.ctx, this.ctx.destination);
    this.kind = kind;
    this.idx = 0;
    this.tune = TUNES[kind] || null;
    this.next = this.ctx.currentTime + 0.2;
    this.master = this.nodes.master.gain;
    this.master.setValueAtTime(Math.max(level, MIN_GAIN), this.ctx.currentTime);
    this.level = level;
    function pump() {
      var c = self.ctx;
      if (!c) return;
      while (self.next < c.currentTime + 4) { // long look-ahead: survives the WebView throttling JS timers
        if (self.kind === 'birds') {
          self.next += birdPhrase(c, self.nodes.bus, self.next);
        } else {
          self.tune.genBar(c, self.nodes.bus, self.next, self.idx++);
          self.next += 4 * spb(self.tune.bpm);
        }
      }
    }
    pump();
    this.timer = setInterval(pump, 250);
    return true;
  };
  /* Gain automation helpers. Every change starts from the gain actually reached (tracked in g), so there is never a jump,
     and uses ramps rather than restarting setTarget curves (cancel + re-target every tick made the level zipper). */
  var MIN_GAIN = 0.0005;
  function glideNow(g, now) {
    if (now >= g.t1 || g.t1 <= g.t0) return g.to;
    if (now <= g.t0) return g.from;
    return g.from * Math.pow(g.to / g.from, (now - g.t0) / (g.t1 - g.t0));
  }
  function glideTo(param, g, now, target, dur) {
    var cur = glideNow(g, now);
    target = Math.max(target, MIN_GAIN);
    param.cancelScheduledValues(now);
    param.setValueAtTime(cur, now);
    param.exponentialRampToValueAtTime(target, now + dur);
    g.from = cur; g.to = target; g.t0 = now; g.t1 = now + dur;
  }
  /* Immediate-ish change (0.6 s smooth). Ignored while a long automatic ramp is running unless force. */
  Engine.prototype.setLevel = function (v, force) {
    this.level = v;
    if (!this.ctx || (this.auto && !force)) return;
    if (force) this.auto = false;
    glideTo(this.master, this.g, this.ctx.currentTime, v, 0.6);
  };
  /* Schedule the whole soft-wake ramp on the audio thread: level now -> 1 over `seconds`. It keeps rising smoothly even if
     the page's timers are throttled (screen change, doze), so there is no catch-up jump afterwards. */
  Engine.prototype.rampTo = function (level, seconds) {
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    level = Math.max(level, MIN_GAIN);
    this.master.cancelScheduledValues(now);
    this.master.setValueAtTime(level, now);
    if (seconds > 0.2 && level < 1) {
      this.master.exponentialRampToValueAtTime(1, now + seconds);
      this.g = { from: level, to: 1, t0: now, t1: now + seconds };
      this.auto = true;
    } else {
      this.g = { from: level, to: level, t0: now, t1: now };
      this.auto = false;
    }
  };
  Engine.prototype.stop = function (immediate) {
    var c = this.ctx, self = this;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (!c) return;
    this.ctx = null;
    if (immediate) { try { c.close(); } catch (e) {} return; }
    try {
      var now = c.currentTime, cur = glideNow(this.g, now);
      this.master.cancelScheduledValues(now);
      this.master.setValueAtTime(cur, now);
      this.master.linearRampToValueAtTime(0, now + 0.4); // fade out, then tear down
    } catch (e) {}
    setTimeout(function () { try { c.close(); } catch (e) {} }, 700);
  };

  /* ---- radio ---- */
  function StationPlayer() { this.el = null; this.timer = null; this.level = 1; this.cb = null; }
  /* onState('playing' | 'failed' | 'dropped') */
  StationPlayer.prototype.play = function (station, level, onState) {
    var self = this, idx = 0, started = false, deadline = Date.now() + 9000; // whole attempt capped: a hung network must not mean silence
    this.stop();
    this.level = level;
    function fail() {
      clearTimeout(self.timer);
      if (self.el) { self.el.onerror = null; self.el.pause(); self.el.removeAttribute('src'); self.el = null; }
      if (started) { onState('dropped'); return; }
      idx++;
      if (idx < station.urls.length && Date.now() < deadline - 500) tryUrl(); else onState('failed');
    }
    function tryUrl() {
      var el = new root.Audio();
      self.el = el;
      el.volume = self.level;
      el.preload = 'none';
      el.onplaying = function () { started = true; clearTimeout(self.timer); onState('playing'); };
      el.onerror = fail;
      el.onstalled = function () {};
      el.onended = fail;
      el.src = station.urls[idx];
      var p = el.play();
      if (p && p.catch) p.catch(function () { /* error event / timeout handles it */ });
      clearTimeout(self.timer);
      self.timer = setTimeout(function () { if (!started) fail(); }, Math.max(500, Math.min(4000, deadline - Date.now())));
    }
    tryUrl();
  };
  StationPlayer.prototype.setLevel = function (v) { this.level = v; if (this.el) this.el.volume = Math.max(0, Math.min(1, v)); };
  StationPlayer.prototype.stop = function () {
    clearTimeout(this.timer);
    if (this.el) { this.el.onerror = null; this.el.onended = null; this.el.pause(); this.el.removeAttribute('src'); try { this.el.load(); } catch (e) {} this.el = null; }
  };

  /* ---- real bird calls (pre-recorded songbirds, so no synthesis artefacts) ----
     Each "call" is a short random snippet (8 to 15 s, faded in and out) cut from a single-species recording. It never starts
     at the very beginning of a file, so spoken introductions are skipped. Calls come one at a time, separated by a quiet break
     of about Settings.birdGap seconds (random 0.5x to 1.5x), and now and then a second bird joins in. Each call has its own
     volume, all scaled by the ramped level. A file never repeats back to back.
     only = list of URLs to use instead of all downloaded files; once = play a single call and stop (preview).
     onState('playing') once a call is audible, 'failed' if none will load. */
  function RealBirds() { this.els = []; this.level = 1; this.files = []; this.stopped = true; this.timer = null; this.timer2 = null; this.watch = null; this.last = ''; }
  RealBirds.prototype.available = function () { return !!(root.SW_BIRD_FILES && root.SW_BIRD_FILES.length); };
  RealBirds.prototype.play = function (level, onState, only, once) {
    var self = this, started = false, errors = 0;
    this.stop();
    this.stopped = false; this.level = level;
    this.files = (only || root.SW_BIRD_FILES || []).slice();
    if (!this.files.length) { onState('failed'); return; }
    function pick() {
      var f, tries = 0;
      do { f = self.files[Math.floor(Math.random() * self.files.length)]; tries++; } while (f === self.last && self.files.length > 1 && tries < 8);
      self.last = f; return f;
    }
    function gapSec() {
      var g = 8;
      try { var v = root.SW && root.SW.getSettings().birdGap; if (typeof v === 'number' && v >= 0) g = v; } catch (e) {}
      return Math.max(0.5, g * (0.5 + Math.random()));
    }
    function call(isExtra) {
      if (self.stopped) return;
      var el = new root.Audio(), fn = pick(), gain = 0.6 + Math.random() * 0.4, want = 8 + Math.random() * 7, start = 0, dur = want, fin = false, iv = null;
      var len = root.SW_BIRD_LEN && root.SW_BIRD_LEN[fn];
      function plan(total) { // choose where in the file to take the snippet from
        if (!(total > 0)) { start = 0; dur = want; return; }
        dur = Math.min(want, total);
        start = total > dur + 5 ? 4 + Math.random() * (total - dur - 5) : 0;
      }
      plan(len);
      el._gain = gain; el._env = 0; el._stop = function () { clearInterval(iv); };
      self.els.push(el);
      el.volume = 0;
      function vol() { el.volume = Math.max(0, Math.min(1, self.level * el._gain * el._env)); }
      function finish(failed) {
        if (fin) return; fin = true;
        clearInterval(iv);
        var k = self.els.indexOf(el); if (k >= 0) self.els.splice(k, 1);
        el.onended = el.onerror = el.onplaying = el.onloadedmetadata = null;
        try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {}
        if (failed) {
          errors++;
          if (errors >= Math.min(self.files.length, 4) && !started) { self.stop(); onState('failed'); return; }
        }
        if (!isExtra && !once && !self.stopped) schedule(failed ? 0.3 : undefined);
      }
      el.onloadedmetadata = function () { // real length known: re-plan, then jump to the snippet
        if (!len && el.duration && isFinite(el.duration)) plan(el.duration);
        try { if (start > 0) el.currentTime = start; } catch (e) {}
      };
      el.onplaying = function () {
        clearTimeout(self.watch);
        if (!started) { started = true; onState('playing'); }
        errors = 0;
        if (iv) return;
        iv = setInterval(function () {
          var t = (el.currentTime || 0) - start;
          if (t < 0) t = 0;
          el._env = Math.max(0, Math.min(1, t / 1.5, (dur - t) / 1.5));
          vol();
          if (t >= dur) finish(false);
        }, 100);
      };
      el.onended = function () { finish(false); };
      el.onerror = function () { finish(true); };
      el.src = /^[a-z]+:/i.test(fn) ? fn : 'audio/birds/' + fn; // full file:// URL when downloaded
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
      if (!isExtra && !once && Math.random() < 0.25) self.timer2 = setTimeout(function () { call(true); }, 1000 + Math.random() * 3000); // a second bird joins
    }
    function schedule(sec) {
      clearTimeout(self.timer);
      self.timer = setTimeout(function () { call(false); }, (sec === undefined ? gapSec() : sec) * 1000);
    }
    call(false);
    this.watch = setTimeout(function () { if (!started && !self.stopped) { self.stop(); onState('failed'); } }, 8000);
  };
  RealBirds.prototype.setLevel = function (v) {
    this.level = v;
    for (var k = 0; k < this.els.length; k++) this.els[k].volume = Math.max(0, Math.min(1, v * (this.els[k]._gain || 1) * (this.els[k]._env || 0)));
  };
  RealBirds.prototype.stop = function () {
    this.stopped = true; clearTimeout(this.timer); clearTimeout(this.timer2); clearTimeout(this.watch);
    var els = this.els; this.els = [];
    for (var k = 0; k < els.length; k++) { var el = els[k]; if (el._stop) el._stop(); el.onerror = null; el.onended = null; el.onplaying = null; el.onloadedmetadata = null; try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {} }
  };

  root.SW_AUDIO = {
    Engine: Engine, StationPlayer: StationPlayer, RealBirds: RealBirds, glideTo: glideTo, glideNow: glideNow, MIN_GAIN: MIN_GAIN, StationPlayer: StationPlayer, TUNES: TUNES, TUNE_IDS: TUNE_IDS,
    birdPhrase: birdPhrase, buildBus: buildBus, renderInto: renderInto, mtof: mtof, supported: !!AC,
    setNoise: function (on) { noiseOn = !!on; },
    inst: { pluck: pluck, marimba: marimba, shaker: shaker, hat: hat, kick: kick, bass: bass, pad: pad, synthPluck: synthPluck, lead: lead, piano: piano, bell: bell }
  };
})(typeof window !== 'undefined' ? window : this);

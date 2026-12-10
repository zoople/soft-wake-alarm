/* Soft Wake core: settings, alarms, schedule, ramp maths. ES5 only (must run on iOS 9 Safari). */
(function (root) {
  'use strict';

  var APP_VERSION = '0.11.0'; // keep in sync with versionName in app/build.gradle
  var MIN = 60000;

  var DEFAULTS = {
    rampMin: 10,          // minutes of soft wake before the alarm time
    sound: 'birds',       // 'birds' | 'realbirds' | 'station' | 'tunes' | 'random'
    gradient: ['#1b2a4e', '#b0587f', '#ffd27f'], // wake-screen background when no image is chosen (2 or 3 colours)
    torch: false,         // ramp the phone's torch up with the wake-up (Android only)
    birdsOff: [],         // downloaded bird calls the user switched off (file names)
    birdsNoAuto: false,   // true after Delete: don't re-download automatically
    alarmMusic: 35,       // % (0 to 100) of the music volume control while the alarm tone plays: lower = quieter music under the alarm
    shiftVol: 100,        // % volume slider on the Shift screen (remembered)
    birdGap: 8,           // average seconds of quiet between real bird calls (1 to 60)
    briMin: 0,            // screen brightness at 0% of the ramp (fraction of the screen's range, 0.01 to 1)
    briMax: 1,            // screen brightness at 100%
    torchMin: 1,          // torch level at 0% of the ramp (hardware level; 0 = off)
    torchMax: 0,          // torch level at 100% (hardware level; 0 = the phone's maximum)
    showStats: true,      // show the Volume / Brightness / Torch bars on the wake screen
    stationId: 'indiepop',
    tune: 'random',       // 'random' | 'acoustic' | 'synth' | 'piano'
    snoozeMin: 10,
    shiftMaxMin: 60,
    quoteSec: 30,
    quoteSize: 28,
    quoteColor: '#ffffff',
    quoteHighlight: false,
    quoteHighlightColor: '#ffffff',
    quoteHighlightOpacity: 0.85
  };

  var store = {
    get: function (k, dflt) {
      try {
        var v = root.localStorage.getItem(k);
        return v === null ? dflt : JSON.parse(v);
      } catch (e) { return dflt; }
    },
    set: function (k, v) {
      try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
    },
    raw: function (k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
    setRaw: function (k, v) { try { root.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { root.localStorage.removeItem(k); } catch (e) {} }
  };

  function getSettings() {
    var s = store.get('sw.settings', {}), out = {}, k;
    for (k in DEFAULTS) { if (DEFAULTS.hasOwnProperty(k)) out[k] = s.hasOwnProperty(k) ? s[k] : DEFAULTS[k]; }
    return out;
  }
  /* CSS for the wake-screen gradient from 2-3 hex colours; falls back to the default if anything is invalid. */
  function gradientCss(cols) {
    var ok = [], i, d = DEFAULTS.gradient;
    if (cols && cols.length) for (i = 0; i < cols.length && ok.length < 3; i++) if (/^#[0-9a-fA-F]{6}$/.test(cols[i] || '')) ok.push(cols[i]);
    if (ok.length < 2) ok = d.slice();
    return ok.length === 2 ? 'linear-gradient(180deg, ' + ok[0] + ' 0%, ' + ok[1] + ' 100%)'
      : 'linear-gradient(180deg, ' + ok[0] + ' 0%, ' + ok[1] + ' 50%, ' + ok[2] + ' 100%)';
  }
  function clockText(ms) {
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function saveSettings(s) { return store.set('sw.settings', s); }

  /* ---- alarms ----
     {id, type:'repeat'|'once', time:'HH:MM', days:[0..6] (0=Sun, repeat only),
      date:'YYYY-MM-DD' (once only), enabled:bool} */
  function defaultAlarms() {
    return [{ id: 'repeat', type: 'repeat', time: '07:00', days: [1, 2, 3, 4, 5], enabled: true }];
  }
  function getAlarms() {
    var a = store.get('sw.alarms', null);
    if (!a || !a.length) a = defaultAlarms();
    var hasRepeat = false, i;
    for (i = 0; i < a.length; i++) { if (a[i].id === 'repeat') hasRepeat = true; }
    if (!hasRepeat) a.unshift(defaultAlarms()[0]); // the repeating alarm is always there
    return a;
  }
  function saveAlarms(a) { return store.set('sw.alarms', a); }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function atTime(day, hhmm) { // day: Date at local midnight
    var p = hhmm.split(':');
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), +p[0], +p[1], 0, 0).getTime();
  }

  /* All alarm-time occurrences (ms) of one alarm in [now, now + horizonDays]. */
  function occurrences(alarm, now, horizonDays) {
    var out = [], i, day, t;
    if (!alarm.enabled) return out;
    if (alarm.type === 'once') {
      var p = alarm.date.split('-');
      t = atTime(new Date(+p[0], +p[1] - 1, +p[2]), alarm.time);
      if (t > now) out.push(t);
      return out;
    }
    var base = new Date(now);
    for (i = -1; i <= horizonDays; i++) {
      day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      if (alarm.days.indexOf(day.getDay()) === -1) continue;
      t = atTime(day, alarm.time);
      if (t > now) out.push(t);
    }
    return out;
  }

  function firedKey(id, alarmAt) { return id + '@' + alarmAt; }
  function getFired() { return store.get('sw.fired', []); }
  function markFired(id, alarmAt) {
    var f = getFired(), k = firedKey(id, alarmAt);
    if (f.indexOf(k) === -1) f.push(k);
    store.set('sw.fired', f.slice(-40));
  }

  /* Upcoming wake entries, soonest first. t = when the wake screen opens. */
  function buildSchedule(now, opts) {
    opts = opts || {};
    var s = opts.settings || getSettings();
    var alarms = opts.alarms || getAlarms();
    var fired = opts.fired || getFired();
    var horizon = opts.horizonDays || 14;
    var ramp = s.rampMin * MIN;
    var list = [], i, j, occ, at, start;
    for (i = 0; i < alarms.length; i++) {
      occ = occurrences(alarms[i], now, horizon);
      for (j = 0; j < occ.length; j++) {
        at = occ[j];
        if (fired.indexOf(firedKey(alarms[i].id, at)) !== -1) continue;
        start = at - ramp;
        list.push({ t: Math.max(start, now + 5000), start: start, end: at, hard: false, id: alarms[i].id });
      }
    }
    var extras = store.get('sw.snooze', []), keep = [];
    for (i = 0; i < extras.length; i++) {
      if (extras[i].end >= now) { list.push(extras[i]); keep.push(extras[i]); }
    }
    if (!opts.dry) store.set('sw.snooze', keep);
    list.sort(function (a, b) { return a.t - b.t; });
    return list.slice(0, 40);
  }

  function addSnooze(now, minutes) {
    var t = now + minutes * MIN;
    var x = store.get('sw.snooze', []);
    x.push({ t: t, start: t, end: t, hard: true, id: 'snooze' });
    store.set('sw.snooze', x);
    return t;
  }

  /* Push the schedule to the native layer (no-op in a plain browser). */
  function pushSchedule() {
    var list = buildSchedule(Date.now());
    try { if (root.Native && root.Native.setSchedule) root.Native.setSchedule(JSON.stringify(list)); } catch (e) {}
    return list;
  }

  /* Delete one-off alarms that have already passed. */
  function pruneAlarms(now) {
    var a = getAlarms(), keep = [], i, p, t;
    for (i = 0; i < a.length; i++) {
      if (a[i].type === 'once') {
        p = a[i].date.split('-');
        t = atTime(new Date(+p[0], +p[1] - 1, +p[2]), a[i].time);
        if (t <= now) continue;
      }
      keep.push(a[i]);
    }
    if (keep.length !== a.length) saveAlarms(keep);
    return keep;
  }

  function deleteAlarm(id) {
    if (id === 'repeat') return false;
    var a = getAlarms(), keep = [], i;
    for (i = 0; i < a.length; i++) { if (a[i].id !== id) keep.push(a[i]); }
    saveAlarms(keep);
    return true;
  }

  /* ---- ramp ---- */
  function rampFraction(now, start, end, hard) {
    if (hard) return 1;
    if (end <= start) return 1;
    var f = (now - start) / (end - start);
    return f < 0 ? 0 : (f > 1 ? 1 : f);
  }
  /* Perceptual curve: equal dB per minute (the ear hears loudness logarithmically), from VOL_MIN (about -66 dB, barely
     there) at f=0 to exactly 1 at f=1. audio.js schedules this same curve on the audio thread (exponential ramp). */
  var VOL_MIN = 0.0005;
  function volumeFor(f) { return f <= 0 ? VOL_MIN : (f >= 1 ? 1 : VOL_MIN * Math.pow(1 / VOL_MIN, f)); }
  /* lo/hi = what the user chose as 0% and 100% brightness (default 0 and 1 = the whole range). */
  function brightnessFor(f, lo, hi) {
    if (lo === undefined || lo === null) lo = 0;
    if (hi === undefined || hi === null) hi = 1;
    lo = Math.max(0, Math.min(1, lo)); hi = Math.max(lo, Math.min(1, hi));
    var g = f < 0 ? 0 : (f > 1 ? 1 : f);
    return Math.max(0.01, lo + g * (hi - lo)); // 0.01 = the lowest the screen goes without switching off
  }
  /* torch hardware level for ramp fraction f. lo/hi = levels the user chose for 0% and 100% (hi 0 = phone's maximum). */
  function torchLevelFor(f, lo, hi, max) {
    lo = Math.max(0, Math.min(max, Math.round(lo || 0)));
    hi = (!hi || hi > max) ? max : Math.max(lo, Math.round(hi));
    var g = f < 0 ? 0 : (f > 1 ? 1 : f);
    return Math.max(0, Math.min(max, Math.round(lo + g * (hi - lo))));
  }

  /* ---- snooze code ---- */
  function makeCode() {
    var out = '', i, n, buf;
    try {
      buf = new Uint8Array(8);
      root.crypto.getRandomValues(buf);
      for (i = 0; i < 8; i++) out += (buf[i] % 10);
    } catch (e) {
      for (i = 0; i < 8; i++) { n = Math.floor(Math.random() * 10); out += n; }
    }
    return out;
  }
  function codeMatches(code, typed) { return typeof typed === 'string' && typed.replace(/\s+/g, '') === code; }

  var SW = {
    VERSION: APP_VERSION, MIN: MIN, DEFAULTS: DEFAULTS, store: store,
    getSettings: getSettings, saveSettings: saveSettings, gradientCss: gradientCss, clockText: clockText,
    getAlarms: getAlarms, saveAlarms: saveAlarms, deleteAlarm: deleteAlarm, pruneAlarms: pruneAlarms,
    occurrences: occurrences, buildSchedule: buildSchedule, pushSchedule: pushSchedule,
    markFired: markFired, addSnooze: addSnooze,
    rampFraction: rampFraction, volumeFor: volumeFor, VOL_MIN: VOL_MIN, brightnessFor: brightnessFor, torchLevelFor: torchLevelFor,
    makeCode: makeCode, codeMatches: codeMatches, dateStr: dateStr, pad: pad
  };
  root.SW = SW;
  if (typeof module !== 'undefined' && module.exports) module.exports = SW;
})(typeof window !== 'undefined' ? window : this);

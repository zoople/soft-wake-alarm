/* Soft Wake core: settings, alarms, schedule, ramp maths. ES5 only (must run on iOS 9 Safari). */
(function (root) {
  'use strict';

  var APP_VERSION = '0.2.0'; // keep in sync with versionName in app/build.gradle
  var MIN = 60000;

  var DEFAULTS = {
    rampMin: 10,          // minutes of soft wake before the alarm time
    sound: 'birds',       // 'birds' | 'station' | 'tunes'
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
  /* Perceptual curve: slow start, max at 1. Floor keeps the very first sound audible-but-faint. */
  function volumeFor(f) { return f <= 0 ? 0.01 : 0.01 + 0.99 * f * f; }
  function brightnessFor(f) { return f < 0.01 ? 0.01 : (f > 1 ? 1 : f); }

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
    getSettings: getSettings, saveSettings: saveSettings,
    getAlarms: getAlarms, saveAlarms: saveAlarms, deleteAlarm: deleteAlarm, pruneAlarms: pruneAlarms,
    occurrences: occurrences, buildSchedule: buildSchedule, pushSchedule: pushSchedule,
    markFired: markFired, addSnooze: addSnooze,
    rampFraction: rampFraction, volumeFor: volumeFor, brightnessFor: brightnessFor,
    makeCode: makeCode, codeMatches: codeMatches, dateStr: dateStr, pad: pad
  };
  root.SW = SW;
  if (typeof module !== 'undefined' && module.exports) module.exports = SW;
})(typeof window !== 'undefined' ? window : this);

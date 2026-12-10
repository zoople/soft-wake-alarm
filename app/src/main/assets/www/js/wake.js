/* Wake screen logic: ramp, quotes, Shift (stations + Ready for the day), Snooze (8-digit code). ES5. */
(function (root) {
  'use strict';
  var doc = root.document;
  function $(id) { return doc.getElementById(id); }
  var Native = root.Native && root.Native.isNative ? root.Native : null;
  var S = SW.getSettings();

  /* ---- launch info: {start,end,hard,id} from the native layer, or ?start=&end=&hard= in a browser ---- */
  function parseLaunch() {
    var o = null, q, i, kv, p = {};
    try { if (Native) { var s = Native.launch(); if (s) o = JSON.parse(s); } } catch (e) {}
    if (o) return o;
    q = (root.location.search || '').replace(/^\?/, '').split('&');
    for (i = 0; i < q.length; i++) { kv = q[i].split('='); if (kv[0]) p[kv[0]] = decodeURIComponent(kv[1] || ''); }
    var now = Date.now();
    return {
      start: p.start ? +p.start : now,
      end: p.end ? +p.end : now + 60000,
      hard: p.hard === '1',
      id: p.id || 'test'
    };
  }
  var L = parseLaunch();

  var state = {
    ended: null, shift: false, shiftTimer: null, level: 0, sound: null, station: null,
    stationState: null, codeOpen: false, code: '', launch: L,
    duck: 1, vol: 1, alarmOn: false, alarmTries: 0, t0: Date.now()
  };
  var engine = new SW_AUDIO.Engine();
  var radio = new SW_AUDIO.StationPlayer();
  var birdsReal = new SW_AUDIO.RealBirds();
  var alarmPlayer = root.SW_ALARM ? new SW_ALARM.Player() : null, alarmRes = null;
  /* the alarm tone is drawn into a buffer a little after the page opens, one bar at a time, so nothing stalls */
  if (root.SW_ALARM) setTimeout(function () { SW_ALARM.renderAsync(SW_ALARM.SR, function (r) { alarmRes = r; }); }, 2500);

  /* ---- bookkeeping: mark this occurrence fired, drop a one-off alarm, queue the following ones ---- */
  (function bookkeeping() {
    if (L.id && L.id !== 'test' && L.id !== 'snooze') {
      SW.markFired(L.id, L.end);
      var alarms = SW.getAlarms(), i;
      for (i = 0; i < alarms.length; i++) {
        if (alarms[i].id === L.id && alarms[i].type === 'once') SW.deleteAlarm(L.id);
      }
    }
    SW.pushSchedule();
  })();

  /* ---- image + quotes ---- */
  var img = $('img'), dataUrl = SW.store.raw('sw.image');
  if (dataUrl) { img.style.backgroundImage = 'url("' + dataUrl + '")'; } else { img.className = 'default'; img.style.backgroundImage = SW.gradientCss(S.gradient); }

  var quoteEl = $('quote'), qtext = $('qtext'), qauthor = $('qauthor');
  quoteEl.style.fontSize = S.quoteSize + 'px';
  quoteEl.style.color = S.quoteColor;
  if (S.quoteHighlight) {
    quoteEl.className = 'hl';
    var hc = S.quoteHighlightColor || '#ffffff', r = parseInt(hc.substr(1, 2), 16), g = parseInt(hc.substr(3, 2), 16), b = parseInt(hc.substr(5, 2), 16);
    quoteEl.style.background = 'rgba(' + r + ',' + g + ',' + b + ',' + S.quoteHighlightOpacity + ')';
  }
  var quotes = SW.store.get('sw.quotes', null);
  if (!quotes || !quotes.length) quotes = root.SW_QUOTES;
  var order = [], pos = 0;
  function reshuffle() {
    var i, j, t;
    order = [];
    for (i = 0; i < quotes.length; i++) order.push(i);
    for (i = order.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = order[i]; order[i] = order[j]; order[j] = t; }
    pos = 0;
  }
  function setQuote(q) {
    qtext.textContent = '“' + q[0] + '”';
    qauthor.textContent = q[1] && q[1] !== 'Anonymous' ? '— ' + q[1] : '';
    quoteEl.className = S.quoteHighlight ? 'hl' : '';
  }
  function showQuote(first) {
    if (pos >= order.length) reshuffle();
    var q = quotes[order[pos++]];
    if (first === true) { setQuote(q); return; } // first quote appears at once
    quoteEl.className = (S.quoteHighlight ? 'hl ' : '') + 'hide';
    setTimeout(function () { setQuote(q); }, 700); // fade out, swap, fade in
  }
  reshuffle();
  showQuote(true);
  var quoteTimer = setInterval(showQuote, Math.max(5, S.quoteSec) * 1000);

  /* ---- sound ---- */
  function pickTune() {
    var t = S.tune;
    if (!SW_AUDIO.TUNES[t]) t = SW_AUDIO.TUNE_IDS[Math.floor(Math.random() * SW_AUDIO.TUNE_IDS.length)];
    return t;
  }
  function startEngine(kind) {
    state.sound = kind;
    if (!engine.start(kind, state.level || SW.VOL_MIN)) { state.sound = 'none'; return; }
    if (!state.shift && !L.hard) engine.rampTo(state.level || SW.VOL_MIN, (L.end - Date.now()) / 1000); // whole ramp scheduled in the audio graph
  }
  function findStation(id) {
    var i;
    for (i = 0; i < root.SW_STATIONS.length; i++) if (root.SW_STATIONS[i].id === id) return root.SW_STATIONS[i];
    return null;
  }
  function startRealBirds() {
    state.sound = 'realbirds';
    birdsReal.play(state.level || SW.VOL_MIN, function (st) {
      if (st === 'failed' && !state.ended) { birdsReal.stop(); if (!engine.ctx) startEngine('birds'); } // no calls / unreadable: synth birds
    });
  }
  function resolveSound() {
    var s = S.sound, pool;
    if (s !== 'random') return s;
    pool = ['birds', 'tunes'];
    if (birdsReal.available()) pool.push('realbirds');
    if (root.navigator.onLine !== false && findStation(S.stationId)) pool.push('station');
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function startAlarmSound() {
    var kind = resolveSound();
    state.picked = kind;
    if (kind === 'station') {
      var st = findStation(S.stationId);
      if (st && root.navigator.onLine !== false) {
        state.sound = 'station:' + st.id;
        radio.play(st, state.level || SW.VOL_MIN, function (s) {
          state.stationState = s;
          if (s === 'failed' || s === 'dropped') { radio.stop(); if (!state.ended && !state.station && !engine.ctx) startEngine(pickTune()); }
        });
        return;
      }
      startEngine(pickTune()); // unreachable: fall back to the generated tunes
      return;
    }
    if (kind === 'realbirds') { startRealBirds(); return; }
    startEngine(kind === 'birds' ? 'birds' : pickTune());
  }

  /* ---- ramp ---- */
  var torchMax = (S.torch && Native && Native.torchLevels) ? Native.torchLevels() : 0; // 0 = off / no torch on this phone
  var dim = $('dim');
  /* Output level for the music/radio/birds: ramp level x duck while the alarm tone plays x the Shift volume slider. */
  function pctLevel(p) { p = Math.max(0, Math.min(100, p)); return (p / 100) * (p / 100); } // squared: finer control at the quiet end
  state.vol = pctLevel(typeof S.shiftVol === 'number' ? S.shiftVol : 100);
  function out(v) { return v * state.duck * (state.shift ? state.vol : 1); }
  function applyLevels() {
    var v = SW.volumeFor(state.shift ? 1 : SW.rampFraction(Date.now(), L.start, L.end, L.hard));
    radio.setLevel(out(v)); birdsReal.setLevel(out(v));
    if (engine.ctx && (state.shift || L.hard || state.alarmOn)) engine.setLevel(out(v), true);
  }
  function tick() {
    if (state.ended) return;
    var f = state.shift ? 1 : SW.rampFraction(Date.now(), L.start, L.end, L.hard);
    var v = SW.volumeFor(f), br = SW.brightnessFor(f, S.briMin, S.briMax);
    state.level = v; state.brightness = br;
    if (Native) { Native.setBrightness(br); } else { dim.style.opacity = String(1 - br); }
    if (state.shift || L.hard) engine.setLevel(out(v), true); // ordinary ramp runs on the audio thread (see rampTo below)
    radio.setLevel(out(v));
    $('mVol').style.width = Math.round(f * 100) + '%'; $('mVolT').textContent = Math.round(f * 100) + '%';
    $('mBri').style.width = Math.round(br * 100) + '%'; $('mBriT').textContent = Math.round(br * 100) + '%';
    /* torch: ramps with the screen brightness. In radio mode (Shift) the person is awake, so it goes off. */
    if (torchMax > 0) {
      var tl;
      if (state.shift) tl = Native.setTorchLevel ? Native.setTorchLevel(0) : Native.setTorch(0);
      else if (torchMax > 1 && Native.setTorchLevel) tl = Native.setTorchLevel(SW.torchLevelFor(f, S.torchMin, S.torchMax, torchMax));
      else tl = Native.setTorch(f);
      $('mTorRow').hidden = false;
      if (torchMax > 1) { $('mTor').style.width = Math.round(tl / torchMax * 100) + '%'; $('mTorT').textContent = Math.round(tl / torchMax * 100) + '%'; }
      else { $('mTor').style.width = tl ? '100%' : '0%'; $('mTorT').textContent = tl ? 'On' : 'Off'; }
    }
    var hideM = S.showStats === false || f >= 1 || state.shift; $('meters').hidden = hideM; doc.body.className = (hideM ? 'nometers' : '') + (torchMax > 0 ? ' torch' : '') + (state.alarmOn || state.shift ? ' timeup' : ''); // optional; not needed once at 100% or in radio mode
    birdsReal.setLevel(out(v));
    $('volMain').hidden = !(state.shift && $('ovShift').hidden);
    if (f >= 1 && !state.shift && !state.alarmOn) startAlarm();
    if (state.alarmOn) $('timeUp').textContent = '\u23F0 ' + SW.clockText(Date.now()) + ' \u00B7 Time to get up';
  }
  /* At the alarm time a rising alarm tone starts on top of whatever is playing (music ducks) and keeps going until Shift is tapped. */
  function startAlarm() {
    if (state.alarmOn || state.ended || !alarmPlayer || state.alarmTries >= 6) return;
    if (!alarmRes) {
      if (Date.now() - state.t0 < 7000) return; // still drawing it; try again on the next tick
      try { alarmRes = SW_ALARM.render(SW_ALARM.SR); } catch (e) { state.alarmTries = 99; return; }
    }
    state.alarmTries++;
    if (!alarmPlayer.start(alarmRes, 0.2, 0.65, 45)) return;
    state.alarmOn = true; state.duck = pctLevel(typeof S.alarmMusic === 'number' ? S.alarmMusic : 35);
    if (engine.ctx) engine.setLevel(state.duck, true);
    radio.setLevel(state.duck); birdsReal.setLevel(state.duck);
    $('timeUp').hidden = false;
  }
  function stopAlarm() {
    if (alarmPlayer) alarmPlayer.stop();
    if (!state.alarmOn) return;
    state.alarmOn = false; state.duck = 1;
    $('timeUp').hidden = true;
    if (engine.ctx) engine.setLevel(out(1), true);
  }
  if (Native) Native.maxVolume();
  state.level = SW.volumeFor(SW.rampFraction(Date.now(), L.start, L.end, L.hard));
  tick();
  startAlarmSound();
  var rampTimer = setInterval(tick, 500);

  /* ---- ending ---- */
  function stopAll() {
    clearInterval(rampTimer); clearInterval(quoteTimer); clearTimeout(state.shiftTimer);
    engine.stop(); radio.stop(); birdsReal.stop(); if (alarmPlayer) alarmPlayer.stop();
    if (torchMax > 0) Native.setTorch(0);
  }
  function finish(kind, text) {
    if (state.ended) return;
    state.ended = kind;
    stopAll();
    $('ovShift').hidden = true; $('ovCode').hidden = true;
    $('endText').textContent = text;
    $('ovEnd').hidden = false;
    if (Native) { setTimeout(function () { Native.finish(); }, 600); }
  }

  /* ---- Shift ---- */
  function showOffAt() { var el = $('offAt'); el.textContent = 'Turns off at ' + SW.clockText(state.offAt); el.hidden = false; }
  function openShift() {
    stopAlarm(); // you are up: the alarm tone stops, the music carries on
    if (!state.shift) { // the 1-hour countdown starts on first Shift
      state.shift = true;
      state.shiftTimer = setTimeout(function () { finish('shift-timeout', 'Good morning'); }, S.shiftMaxMin * 60000);
      state.offAt = Date.now() + S.shiftMaxMin * 60000;
      showOffAt();
      tick();
    }
    $('shiftMsg').textContent = '';
    $('ovShift').hidden = false;
    applyLevels();
    layoutStations();
  }
  var list = $('stationList'), buttons = {};
  /* Choose the grid (columns x rows) that makes the biggest tiles for the space available, so every station is visible
     with no scrolling in portrait or landscape. A last row that is not full gets its final tile stretched across it. */
  function layoutStations() {
    var el = $('stationList'), n = el.children.length, W = el.clientWidth, H = el.clientHeight, gap = 8, c, r, tw, th, best = null, sc, k;
    if (!n || W < 40 || H < 40) return;
    for (c = 1; c <= n; c++) {
      r = Math.ceil(n / c); tw = (W - (c - 1) * gap) / c; th = (H - (r - 1) * gap) / r;
      sc = Math.min(tw, th * 1.25) + (tw * th) / 1e6;
      if (!best || sc > best.sc) best = { sc: sc, c: c, r: r, t: Math.min(tw, th) };
    }
    el.style.gridTemplateColumns = 'repeat(' + best.c + ', minmax(0, 1fr))';
    el.style.gridTemplateRows = 'repeat(' + best.r + ', minmax(0, 1fr))';
    el.style.setProperty('--t', Math.floor(best.t) + 'px');
    for (k = 0; k < n; k++) el.children[k].style.gridColumn = '';
    if (best.c * best.r > n) el.children[n - 1].style.gridColumn = 'span ' + (best.c * best.r - n + 1);
  }
  root.addEventListener('resize', function () { if (!$('ovShift').hidden) layoutStations(); });
  (function buildStations() {
    var i;
    function badge(st) {
      var d = doc.createElement('span'), words = st.name.replace(/[^A-Za-z0-9 ]/g, '').split(' '), t = '', k;
      for (k = 0; k < words.length && t.length < 2; k++) if (words[k]) t += words[k].charAt(0).toUpperCase();
      d.className = 'logo'; d.style.background = st.color || '#556'; d.textContent = t;
      if (st.logo) {
        var im = new root.Image();
        im.onload = function () { d.textContent = ''; d.style.background = '#fff2'; d.appendChild(im); };
        im.src = st.logo; // if it fails to load the initials badge simply stays
      }
      return d;
    }
    function mk(st) {
      var btn = doc.createElement('button'), nm = doc.createElement('span');
      btn.type = 'button'; nm.className = 'nm'; nm.textContent = st.name;
      btn.appendChild(badge(st)); btn.appendChild(nm);
      btn.onclick = function () { chooseStation(st); };
      buttons[st.id] = btn;
      list.appendChild(btn);
    }
    for (i = 0; i < root.SW_STATIONS.length; i++) mk(root.SW_STATIONS[i]);
  })();
  function chooseStation(st) {
    var k, msg = $('shiftMsg');
    msg.textContent = 'Connecting to ' + st.name + '…';
    radio.play(st, state.vol, function (s) {
      state.stationState = s;
      if (state.ended) return;
      if (s === 'playing') {
        engine.stop(); birdsReal.stop();
        state.sound = 'station:' + st.id; state.station = st.id;
        for (k in buttons) buttons[k].className = '';
        buttons[st.id].className = 'playing';
        $('ovShift').hidden = true; // back to the image and quotes
      } else {
        msg.textContent = (s === 'failed' ? 'Could not play ' : 'Lost ') + st.name + '. Try another.';
        state.station = null;
        for (k in buttons) buttons[k].className = '';
        if (!engine.ctx) startEngine(pickTune()); // never leave the room silent
      }
    });
  }
  $('btnShift').onclick = openShift;
  $('btnShiftBack').onclick = function () { $('ovShift').hidden = true; };
  $('btnReady').onclick = function () { finish('ready', 'Good morning'); };

  /* ---- Snooze ---- */
  var codeIn = $('codeIn');
  function openCode() {
    state.code = SW.makeCode();
    state.codeOpen = true;
    $('codeShow').textContent = state.code.substr(0, 4) + ' ' + state.code.substr(4);
    codeIn.value = ''; codeIn.className = ''; $('codeMsg').textContent = '';
    $('ovCode').hidden = false;
    try { codeIn.focus(); } catch (e) {}
  }
  function checkCode() {
    var v = codeIn.value.replace(/\D/g, '');
    if (v !== codeIn.value) codeIn.value = v;
    if (v.length < 8) { $('codeMsg').textContent = ''; return; }
    if (SW.codeMatches(state.code, v)) {
      var t = SW.addSnooze(Date.now(), S.snoozeMin);
      SW.pushSchedule();
      state.snoozeUntil = t;
      finish('snooze', 'Snoozed ' + S.snoozeMin + ' min');
    } else {
      $('codeMsg').textContent = 'Wrong code';
      codeIn.className = 'bad'; codeIn.value = '';
      setTimeout(function () { codeIn.className = ''; }, 350);
    }
  }
  codeIn.oninput = checkCode;
  $('btnSnooze').onclick = openCode;
  $('btnCodeBack').onclick = function () { state.codeOpen = false; $('ovCode').hidden = true; };

  /* ---- volume slider (Shift screen, and on the main screen once a station is playing) ---- */
  (function () {
    var a = $('volShift'), b = $('volMainIn'), pct = typeof S.shiftVol === 'number' ? S.shiftVol : 100, saveT = null;
    function show() { a.value = pct; b.value = pct; $('volShiftT').textContent = pct + '%'; $('volMainT').textContent = pct + '%'; }
    function set(v) {
      pct = Math.max(0, Math.min(100, Math.round(+v))); state.vol = pctLevel(pct); show(); applyLevels();
      clearTimeout(saveT); saveT = setTimeout(function () { S.shiftVol = pct; SW.saveSettings(S); }, 400);
    }
    a.oninput = function () { set(a.value); };
    b.oninput = function () { set(b.value); };
    show();
  })();

  root.SW_WAKE = { applyLevels: applyLevels, pctLevel: pctLevel, alarm: alarmPlayer, state: state, finish: finish, tick: tick, engine: engine, radio: radio, settings: S };
})(window);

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
    stationState: null, codeOpen: false, code: '', launch: L
  };
  var engine = new SW_AUDIO.Engine();
  var radio = new SW_AUDIO.StationPlayer();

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
  if (dataUrl) { img.style.backgroundImage = 'url("' + dataUrl + '")'; } else { img.className = 'default'; }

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
    if (!engine.start(kind, state.level || 0.01)) state.sound = 'none';
  }
  function findStation(id) {
    var i;
    for (i = 0; i < root.SW_STATIONS.length; i++) if (root.SW_STATIONS[i].id === id) return root.SW_STATIONS[i];
    return null;
  }
  function startAlarmSound() {
    if (S.sound === 'station') {
      var st = findStation(S.stationId);
      if (st && root.navigator.onLine !== false) {
        state.sound = 'station:' + st.id;
        radio.play(st, state.level || 0.01, function (s) {
          state.stationState = s;
          if (s === 'failed' || s === 'dropped') { radio.stop(); if (!state.ended && !state.station && !engine.ctx) startEngine(pickTune()); }
        });
        return;
      }
      startEngine(pickTune()); // unreachable: fall back to the generated tunes
      return;
    }
    startEngine(S.sound === 'birds' ? 'birds' : pickTune());
  }

  /* ---- ramp ---- */
  var dim = $('dim');
  function tick() {
    if (state.ended) return;
    var f = state.shift ? 1 : SW.rampFraction(Date.now(), L.start, L.end, L.hard);
    var v = SW.volumeFor(f), br = SW.brightnessFor(f);
    state.level = v; state.brightness = br;
    if (Native) { Native.setBrightness(br); } else { dim.style.opacity = String(1 - br); }
    engine.setLevel(v);
    radio.setLevel(v);
  }
  if (Native) Native.maxVolume();
  state.level = SW.volumeFor(SW.rampFraction(Date.now(), L.start, L.end, L.hard));
  tick();
  startAlarmSound();
  var rampTimer = setInterval(tick, 500);

  /* ---- ending ---- */
  function stopAll() {
    clearInterval(rampTimer); clearInterval(quoteTimer); clearTimeout(state.shiftTimer);
    engine.stop(); radio.stop();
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
  function openShift() {
    if (!state.shift) { // the 1-hour countdown starts on first Shift
      state.shift = true;
      state.shiftTimer = setTimeout(function () { finish('shift-timeout', 'Good morning'); }, S.shiftMaxMin * 60000);
      tick();
    }
    $('shiftMsg').textContent = '';
    $('ovShift').hidden = false;
  }
  var list = $('stationList'), buttons = {};
  (function buildStations() {
    var i;
    function mk(st) {
      var btn = doc.createElement('button');
      btn.type = 'button'; btn.textContent = st.name;
      btn.onclick = function () { chooseStation(st); };
      buttons[st.id] = btn;
      list.appendChild(btn);
    }
    for (i = 0; i < root.SW_STATIONS.length; i++) mk(root.SW_STATIONS[i]);
  })();
  function chooseStation(st) {
    var k, msg = $('shiftMsg');
    msg.textContent = 'Connecting to ' + st.name + '…';
    radio.play(st, 1, function (s) {
      state.stationState = s;
      if (state.ended) return;
      if (s === 'playing') {
        engine.stop();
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

  root.SW_WAKE = { state: state, finish: finish, tick: tick, engine: engine, radio: radio, settings: S };
})(window);

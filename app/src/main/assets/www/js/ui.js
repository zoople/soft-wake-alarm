/* Settings UI. ES5. */
(function (root) {
  'use strict';
  var doc = root.document;
  function $(id) { return doc.getElementById(id); }
  var Native = root.Native && root.Native.isNative ? root.Native : null;
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var S = SW.getSettings();

  $('ver').textContent = 'v' + SW.VERSION;
  $('ver2').textContent = 'Soft Wake v' + SW.VERSION;

  function persistSettings() { SW.saveSettings(S); SW.pushSchedule(); refreshNext(); }

  /* ---- next wake ---- */
  function fmt(ms) {
    var d = new Date(ms), days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[d.getDay()] + ' ' + SW.pad(d.getHours()) + ':' + SW.pad(d.getMinutes());
  }
  function refreshNext() {
    var list = SW.buildSchedule(Date.now(), { dry: true }), e, text;
    if (!list.length) { text = 'No upcoming alarms. Turn one on.'; }
    else {
      e = list[0];
      text = 'Next: soft wake starts ' + fmt(e.start) + ', full at ' + fmt(e.end) + (e.hard ? ' (snooze)' : '');
    }
    $('nextText').textContent = text;
  }
  function alarmsChanged() { SW.pruneAlarms(Date.now()); SW.pushSchedule(); refreshNext(); renderAlarms(); }

  /* ---- alarms ---- */
  function repeatAlarm() {
    var a = SW.getAlarms(), i;
    for (i = 0; i < a.length; i++) if (a[i].id === 'repeat') return a[i];
  }
  function saveRepeat(mut) {
    var a = SW.getAlarms(), i;
    for (i = 0; i < a.length; i++) if (a[i].id === 'repeat') mut(a[i]);
    SW.saveAlarms(a); alarmsChanged();
  }
  function renderAlarms() {
    var rep = repeatAlarm(), days = $('days'), i, a, all = SW.getAlarms();
    $('repTime').value = rep.time; $('repOn').checked = !!rep.enabled;
    days.innerHTML = '';
    function mkDay(d) {
      var b = doc.createElement('button');
      b.type = 'button'; b.textContent = DAY_NAMES[d];
      b.className = rep.days.indexOf(d) !== -1 ? 'on' : '';
      b.onclick = function () {
        saveRepeat(function (r) { var k = r.days.indexOf(d); if (k === -1) r.days.push(d); else r.days.splice(k, 1); });
      };
      days.appendChild(b);
    }
    for (i = 1; i <= 7; i++) mkDay(i % 7); // Mon..Sun
    var ol = $('onceList'); ol.innerHTML = '';
    function mkOnce(al) {
      var row = doc.createElement('div'), sp = doc.createElement('span'), del = doc.createElement('button');
      row.className = 'item';
      sp.textContent = al.date + '  ' + al.time + (al.enabled ? '' : ' (off)');
      del.type = 'button'; del.textContent = 'Delete'; del.className = 'ghost';
      del.onclick = function () { SW.deleteAlarm(al.id); alarmsChanged(); };
      row.appendChild(sp); row.appendChild(del); ol.appendChild(row);
    }
    for (i = 0; i < all.length; i++) { a = all[i]; if (a.type === 'once') mkOnce(a); }
    if (!ol.childNodes.length) ol.innerHTML = '<div class="hint">None</div>';
  }
  $('repTime').onchange = function () { var v = this.value; if (v) saveRepeat(function (r) { r.time = v; }); };
  $('repOn').onchange = function () { var v = this.checked; saveRepeat(function (r) { r.enabled = v; }); };
  $('onceAdd').onclick = function () {
    var d = $('onceDate').value, t = $('onceTime').value, a;
    if (!t) return;
    if (!d) { // no date: the next time that clock time occurs
      var now = new Date(), today = SW.dateStr(now);
      d = (today + ' ' + t) > (today + ' ' + SW.pad(now.getHours()) + ':' + SW.pad(now.getMinutes())) ? today : SW.dateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    }
    a = SW.getAlarms();
    a.push({ id: 'o' + Date.now(), type: 'once', time: t, date: d, enabled: true });
    SW.saveAlarms(a); alarmsChanged();
  };
  $('onceDate').value = SW.dateStr(new Date());

  /* ---- wake settings ---- */
  var st = root.SW_STATIONS, sel = $('stationId'), i;
  for (i = 0; i < st.length; i++) { var o = doc.createElement('option'); o.value = st[i].id; o.textContent = st[i].name; sel.appendChild(o); }
  function bindNum(id, key, min, max) {
    var el = $(id); el.value = S[key];
    el.onchange = function () {
      var v = parseInt(el.value, 10);
      if (isNaN(v) || v < min) v = min; if (v > max) v = max;
      el.value = v; S[key] = v; persistSettings(); updateQuotePreview();
    };
  }
  bindNum('rampMin', 'rampMin', 1, 60); bindNum('snoozeMin', 'snoozeMin', 1, 60);
  bindNum('quoteSec', 'quoteSec', 5, 300); bindNum('quoteSize', 'quoteSize', 14, 80);
  (function () {
    var r = doc.getElementsByName('sound'), k;
    for (k = 0; k < r.length; k++) {
      r[k].checked = r[k].value === S.sound;
      r[k].onchange = function () { if (this.checked) { S.sound = this.value; persistSettings(); } };
    }
    sel.value = S.stationId; sel.onchange = function () { S.stationId = sel.value; persistSettings(); };
    $('tune').value = S.tune; $('tune').onchange = function () { S.tune = $('tune').value; persistSettings(); };
  })();

  /* ---- real bird recordings: download once, play offline ---- */
  var birdsTimer = null;
  function applyRealBirdsOption(st) {
    var r = doc.getElementsByName('sound'), k, rb = null, have = !!(root.SW_BIRD_FILES && root.SW_BIRD_FILES.length), note;
    for (k = 0; k < r.length; k++) if (r[k].value === 'realbirds') rb = r[k];
    if (!rb) return;
    rb.disabled = !have;
    note = rb.parentNode.querySelector('.rbnote');
    if (!note) { note = doc.createElement('span'); note.className = 'rbnote'; rb.parentNode.appendChild(note); }
    note.textContent = have ? '' : ' \u2014 not available (see Real bird calls below)';
    rb.parentNode.style.opacity = have ? '' : '0.55';
    if (!have && S.sound === 'realbirds') { S.sound = 'birds'; persistSettings(); for (k = 0; k < r.length; k++) r[k].checked = r[k].value === 'birds'; }
  }
  function renderBirds() {
    var st = root.SW_BIRDS.refresh(), n = st.files.length, total = root.SW_BIRDS.sources.length, txt;
    if (!st.native) txt = 'Downloading bird calls works in the Android app only.';
    else if (st.busy) txt = 'Downloading… ' + st.percent + '%' + (st.current ? ' (' + st.current + ')' : '');
    else if (n === 0) txt = 'No bird calls on this phone yet. They download by themselves when you open the app with internet.';
    else txt = n + ' of ' + total + ' calls ready.' + (root.SW_BIRD_FILES.length ? ' Real birds is available.' : ' All are switched off below, so Real birds is unavailable.');
    if (st.error && !st.busy) txt += ' Problem: ' + st.error;
    $('birdsStatus').textContent = txt;
    $('birdsTrack').hidden = !st.busy; $('birdsBar').style.width = st.percent + '%';
    $('birdsGet').disabled = !st.native || st.busy || n >= total;
    $('birdsGet').textContent = n > 0 && n < total ? 'Download the rest' : 'Download bird calls';
    $('birdsDel').disabled = !st.native || st.busy || n === 0;
    applyRealBirdsOption(st);
    if (!st.busy) renderBirdList();
    if (st.busy && !birdsTimer) birdsTimer = setInterval(renderBirds, 700);
    if (!st.busy && birdsTimer) { clearInterval(birdsTimer); birdsTimer = null; }
  }
  /* list of calls: Use tick box + Play button for each one that is on the phone */
  function renderBirdList() {
    var ul = $('birdsList'), src = root.SW_BIRDS.sources, st = root.SW_BIRDS.status(), off = S.birdsOff || [], k;
    ul.innerHTML = '';
    function row(sr) {
      var li = doc.createElement('li'), have = st.files.indexOf(sr.name) >= 0, lab = doc.createElement('label'), t = doc.createTextNode(' ' + sr.title + (sr.secs ? ' (' + sr.secs + ' s)' : ''));
      li.style.listStyle = 'none'; li.style.margin = '8px 0';
      if (have) {
        var cb = doc.createElement('input'); cb.type = 'checkbox'; cb.checked = off.indexOf(sr.name) < 0;
        cb.onchange = function () {
          var cur = (S.birdsOff || []).filter(function (n) { return n !== sr.name; });
          if (!cb.checked) cur.push(sr.name);
          S.birdsOff = cur; persistSettings(); stopPreview(); renderBirds();
        };
        lab.appendChild(cb);
      }
      lab.appendChild(t); li.appendChild(lab);
      if (have) {
        var pb = doc.createElement('button'); pb.type = 'button'; pb.textContent = '\u25B6 Play'; pb.style.marginLeft = '8px';
        pb.onclick = function () {
          stopPreview();
          $('birdsNow').textContent = 'Playing: ' + sr.title + ' (quiet to start with)';
          pRealBirds.play(0.5, function (s) { if (s === 'failed') { pRealBirds.stop(); $('birdsNow').textContent = 'Could not play this one.'; } }, [root.SW_BIRDS.urlFor(sr.name)], true);
        };
        li.appendChild(pb);
      } else { li.appendChild(doc.createTextNode(' (not downloaded)')); }
      var cr = doc.createElement('div'); cr.className = 'hint'; cr.textContent = sr.credit + ', ' + sr.license; li.appendChild(cr);
      ul.appendChild(li);
    }
    for (k = 0; k < src.length; k++) row(src[k]);
  }
  (function () {
    var g = $('birdGap'), v = $('birdGapVal');
    function show() { v.textContent = 'about ' + g.value + ' s'; }
    g.value = typeof S.birdGap === 'number' ? S.birdGap : 8; show();
    g.oninput = function () { show(); };
    g.onchange = function () { S.birdGap = parseInt(g.value, 10); persistSettings(); };
  })();
  (function () {
    $('birdsGet').onclick = function () { root.SW_BIRDS.download(); setTimeout(renderBirds, 200); };
    $('birdsDel').onclick = function () { root.SW_BIRDS.remove(); S.birdsNoAuto = true; persistSettings(); renderBirds(); };
    renderBirds();
    /* no button needed: when the app opens and calls are missing, fetch them quietly (once per open; Delete turns this off) */
    var st0 = root.SW_BIRDS.status();
    if (st0.native && !st0.busy && st0.files.length < root.SW_BIRDS.sources.length && !S.birdsNoAuto) {
      setTimeout(function () { var s2 = root.SW_BIRDS.status(); if (!s2.busy) { root.SW_BIRDS.download(); renderBirds(); } }, 2500);
    }
  })();

  /* ---- alarm tone: how loud the music is under it, and a preview of both together ---- */
  (function () {
    var btn = $('alarmTry'), msg = $('alarmTryMsg'), pl = root.SW_ALARM ? new root.SW_ALARM.Player() : null, res = null, tm = null,
        sl = $('alarmMusic'), val = $('alarmMusicVal'), LABEL = 'Hear the alarm with music';
    if (!btn) return;
    function lvl() { var p = Math.max(0, Math.min(100, +sl.value)) / 100; return p * p; } // same squared scale as the wake screen
    sl.value = typeof S.alarmMusic === 'number' ? S.alarmMusic : 35;
    function show() { val.textContent = sl.value + '%'; }
    show();
    sl.oninput = function () { show(); if (pl && pl.on) pEngine.setLevel(lvl(), true); };
    sl.onchange = function () { S.alarmMusic = +sl.value; persistSettings(); };
    if (!pl) { btn.disabled = true; msg.textContent = 'Not available here.'; return; }
    function stop() { clearTimeout(tm); pl.stop(); pEngine.stop(); btn.textContent = LABEL; msg.textContent = ''; }
    function go() {
      pEngine.stop();
      pEngine.start('birds', lvl());
      if (!pl.start(res, 0.2, 0.65, 8)) { pEngine.stop(); msg.textContent = 'Could not play it.'; return; }
      btn.textContent = 'Stop'; msg.textContent = 'Playing at the real levels (birds under the alarm). Drag the music slider to change it. Stops by itself.'; tm = setTimeout(stop, 20000);
    }
    btn.onclick = function () {
      if (pl.on) { stop(); return; }
      stopPreview();
      if (res) { go(); return; }
      btn.disabled = true; msg.textContent = 'Preparing…';
      root.SW_ALARM.renderAsync(root.SW_ALARM.SR, function (r) { btn.disabled = false; res = r; if (!r) { msg.textContent = 'Could not prepare it.'; return; } go(); });
    };
  })();

  /* ---- what 0% and 100% mean for the screen and the torch ---- */
  (function () {
    var bMin = $('briMin'), bMax = $('briMax'), tMin = $('torMin'), tMax = $('torMax'), bT = null, tT = null,
        N = 0;
    if (Native && Native.torchLevels) { try { N = Native.torchLevels(); } catch (e) { N = 0; } }
    function pct(v) { return Math.round(v * 100); }
    function showB() { $('briMinVal').textContent = bMin.value + '%'; $('briMaxVal').textContent = bMax.value + '%'; }
    function lvl(v) { return +v === 0 ? 'off' : 'level ' + v + ' of ' + N + ' (' + Math.round(v / N * 100) + '%)'; }
    function showT() { $('torMinVal').textContent = lvl(tMin.value); $('torMaxVal').textContent = lvl(tMax.value); }
    bMin.value = Math.max(1, pct(S.briMin || 0)); bMax.value = Math.max(1, pct(S.briMax === undefined ? 1 : S.briMax)); showB();
    function previewB(v) {
      if (!Native || !Native.setBrightness) return;
      Native.setBrightness(v / 100);
      clearTimeout(bT); bT = setTimeout(function () { if (Native.resetBrightness) Native.resetBrightness(); }, 3000);
    }
    function saveB() { S.briMin = (+bMin.value) / 100; S.briMax = (+bMax.value) / 100; persistSettings(); }
    bMin.oninput = function () { if (+bMin.value > +bMax.value) bMax.value = bMin.value; showB(); previewB(+bMin.value); };
    bMax.oninput = function () { if (+bMax.value < +bMin.value) bMin.value = bMax.value; showB(); previewB(+bMax.value); };
    bMin.onchange = bMax.onchange = saveB;
    if (N > 1) {
      tMin.max = N; tMax.max = N;
      tMin.value = Math.min(N, S.torchMin === undefined ? 1 : S.torchMin);
      tMax.value = (!S.torchMax || S.torchMax > N) ? N : Math.max(1, S.torchMax);
      if (+tMax.value < +tMin.value) tMax.value = tMin.value;
      showT();
      $('torRangeHint').textContent = 'This phone\u2019s torch has ' + N + ' brightness levels, so the lowest it can go is level 1. Pick \u201Coff\u201D for 0% if you want it dark at the start.';
      var preview = function (v) {
        if (!Native.setTorchLevel) return;
        Native.setTorchLevel(+v);
        clearTimeout(tT); tT = setTimeout(function () { Native.setTorchLevel(0); }, 3000);
      };
      tMin.oninput = function () { if (+tMin.value > +tMax.value) tMax.value = tMin.value; showT(); preview(tMin.value); };
      tMax.oninput = function () { if (+tMax.value < +tMin.value) tMin.value = tMax.value; showT(); preview(tMax.value); };
      tMin.onchange = tMax.onchange = function () { S.torchMin = +tMin.value; S.torchMax = +tMax.value >= N ? 0 : +tMax.value; persistSettings(); };
    } else {
      $('torchRange').hidden = N === 0 && !!Native ? true : false;
      tMin.disabled = tMax.disabled = true;
      $('torRangeHint').textContent = N === 1 ? 'This phone\u2019s torch has no brightness levels (on/off only), so there is nothing to set.' : (Native ? 'No torch found on this phone.' : 'The torch works in the Android app only.');
      $('torMinVal').textContent = $('torMaxVal').textContent = '';
    }
  })();

  /* ---- wake-up extras: torch and stats display ---- */
  (function () {
    var tOn = $('torchOn'), hint = $('torchHint'), sOn = $('showStats'), n = 0;
    if (Native && Native.torchLevels) { try { n = Native.torchLevels(); } catch (e) { n = 0; } }
    tOn.checked = !!S.torch && n > 0;
    if (n > 1) hint.textContent = 'Smooth: this phone\u2019s torch has ' + n + ' brightness levels, so it brightens in ' + n + ' steps.';
    else if (n === 1) hint.textContent = 'This phone\u2019s torch has no brightness levels (on/off only), so it switches on when the ramp passes 50%.';
    else { tOn.disabled = true; hint.textContent = Native ? 'No torch found on this phone.' : 'The torch works in the Android app only.'; }
    tOn.onchange = function () { S.torch = tOn.checked; persistSettings(); };
    sOn.checked = S.showStats !== false;
    sOn.onchange = function () { S.showStats = sOn.checked; persistSettings(); };
  })();

  /* ---- background gradient ---- */
  (function () {
    var g1 = $('g1'), g2 = $('g2'), g3 = $('g3'), on = $('g3on'), prev = $('gradPrev');
    function cur() {
      var d = SW.DEFAULTS.gradient, g = (S.gradient && S.gradient.length >= 2) ? S.gradient : d;
      return [g[0], g[1], g[2] || null];
    }
    function show() {
      var c = cur(); g1.value = c[0];
      if (c[2]) { g2.value = c[1]; g3.value = c[2]; on.checked = true; g3.disabled = false; }
      else { g2.value = c[1]; g3.value = SW.DEFAULTS.gradient[2]; on.checked = false; g3.disabled = true; }
      prev.style.backgroundImage = SW.gradientCss(S.gradient); prev.textContent = '';
    }
    function save() { S.gradient = on.checked ? [g1.value, g2.value, g3.value] : [g1.value, g2.value]; persistSettings(); show(); }
    g1.onchange = g2.onchange = g3.onchange = on.onchange = save;
    $('gradReset').onclick = function () { S.gradient = SW.DEFAULTS.gradient.slice(); persistSettings(); show(); };
    show();
  })();

  /* ---- sound preview ---- */
  var pEngine = new SW_AUDIO.Engine(), pRadio = new SW_AUDIO.StationPlayer(), pRealBirds = new SW_AUDIO.RealBirds();
  function stopPreview() { pEngine.stop(); pRadio.stop(); pRealBirds.stop(); }
  $('stopPreview').onclick = stopPreview;
  $('previewSound').onclick = function () {
    stopPreview();
    var tune = SW_AUDIO.TUNES[S.tune] ? S.tune : SW_AUDIO.TUNE_IDS[Math.floor(Math.random() * 3)];
    var kind = S.sound;
    if (kind === 'random') {
      var pool = ['birds', 'tunes', 'station'];
      if (pRealBirds.available()) pool.push('realbirds');
      kind = pool[Math.floor(Math.random() * pool.length)];
    }
    if (kind === 'birds') pEngine.start('birds', 0.6);
    else if (kind === 'realbirds') pRealBirds.play(0.6, function (s) { if (s === 'failed') { pRealBirds.stop(); $('birdsStatus').textContent = 'Could not play the bird calls. Try Delete, then Download again.'; } });
    else if (kind === 'tunes') pEngine.start(tune, 0.6);
    else {
      var k, found = null;
      for (k = 0; k < st.length; k++) if (st[k].id === S.stationId) found = st[k];
      pRadio.play(found, 0.6, function (s) { if (s !== 'playing') { pRadio.stop(); pEngine.start(tune, 0.6); } });
    }
  };

  /* ---- image ---- */
  function showImg() {
    var d = SW.store.raw('sw.image'), el = $('imgPrev');
    if (d) { el.style.backgroundImage = 'url("' + d + '")'; el.textContent = ''; }
    else { el.style.backgroundImage = 'none'; el.textContent = 'No image chosen (a sunrise gradient is used)'; }
  }
  function shrink(file, maxSide, q, cb) {
    var rd = new root.FileReader();
    rd.onload = function () {
      var im = new root.Image();
      im.onload = function () {
        var sc = Math.min(1, maxSide / Math.max(im.width, im.height)), c = doc.createElement('canvas');
        c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', q));
      };
      im.onerror = function () { cb(null); };
      im.src = rd.result;
    };
    rd.onerror = function () { cb(null); };
    rd.readAsDataURL(file);
  }
  $('imgFile').onchange = function () {
    var f = this.files && this.files[0];
    if (!f) return;
    $('imgMsg').textContent = 'Processing…';
    shrink(f, 1600, 0.85, function (d) {
      if (!d) { $('imgMsg').textContent = 'Could not read that image.'; return; }
      if (!SW.store.setRaw('sw.image', d)) {
        shrink(f, 1100, 0.7, function (d2) {
          $('imgMsg').textContent = d2 && SW.store.setRaw('sw.image', d2) ? 'Saved (reduced to fit).' : 'Image too large to store.';
          showImg();
        });
        return;
      }
      $('imgMsg').textContent = 'Saved.'; showImg();
    });
  };
  $('imgClear').onclick = function () { SW.store.del('sw.image'); $('imgMsg').textContent = ''; showImg(); };

  /* ---- quote style ---- */
  $('quoteColor').value = S.quoteColor; $('hlOn').checked = !!S.quoteHighlight;
  $('hlColor').value = S.quoteHighlightColor; $('hlOp').value = S.quoteHighlightOpacity;
  function updateQuotePreview() {
    var p = $('qprevText'), hex = S.quoteHighlightColor || '#ffffff';
    p.style.fontSize = S.quoteSize + 'px'; p.style.color = S.quoteColor;
    if (S.quoteHighlight) {
      p.style.background = 'rgba(' + parseInt(hex.substr(1, 2), 16) + ',' + parseInt(hex.substr(3, 2), 16) + ',' + parseInt(hex.substr(5, 2), 16) + ',' + S.quoteHighlightOpacity + ')';
      p.style.padding = '10px 14px'; p.style.borderRadius = '12px'; p.style.textShadow = 'none';
    } else { p.style.background = 'none'; p.style.padding = '0'; p.style.textShadow = ''; }
  }
  $('quoteColor').onchange = function () { S.quoteColor = this.value; persistSettings(); updateQuotePreview(); };
  $('hlOn').onchange = function () { S.quoteHighlight = this.checked; persistSettings(); updateQuotePreview(); };
  $('hlColor').onchange = function () { S.quoteHighlightColor = this.value; persistSettings(); updateQuotePreview(); };
  $('hlOp').oninput = function () { S.quoteHighlightOpacity = parseFloat(this.value); persistSettings(); updateQuotePreview(); };
  updateQuotePreview();

  /* ---- quote list ---- */
  function getQuotes() { var q = SW.store.get('sw.quotes', null); return q && q.length ? q : root.SW_QUOTES.slice(); }
  function renderQuotes() {
    var q = getQuotes(), box = $('qList'), k;
    $('qcount').textContent = q.length;
    box.innerHTML = '';
    function mk(idx) {
      var row = doc.createElement('div'), sp = doc.createElement('span'), del = doc.createElement('button'), sm = doc.createElement('small');
      row.className = 'item';
      sp.textContent = q[idx][0]; sm.textContent = q[idx][1];
      sp.appendChild(sm);
      del.type = 'button'; del.textContent = 'Remove'; del.className = 'ghost';
      del.onclick = function () { var cur = getQuotes(); cur.splice(idx, 1); SW.store.set('sw.quotes', cur); renderQuotes(); };
      row.appendChild(sp); row.appendChild(del); box.appendChild(row);
    }
    for (k = 0; k < q.length; k++) mk(k);
  }
  $('qAdd').onclick = function () {
    var t = $('qNew').value.replace(/^\s+|\s+$/g, ''), a = $('qAuth').value.replace(/^\s+|\s+$/g, '');
    if (!t) return;
    var cur = getQuotes(); cur.push([t, a || 'Anonymous']); SW.store.set('sw.quotes', cur);
    $('qNew').value = ''; $('qAuth').value = ''; renderQuotes();
  };
  $('qReset').onclick = function () { SW.store.del('sw.quotes'); renderQuotes(); };

  /* ---- tests ---- */
  function openWake(start, end, hard) {
    if (Native) { Native.launchWake(start, end, hard); }
    else { root.location.href = 'wake.html?start=' + start + '&end=' + end + '&hard=' + (hard ? 1 : 0); }
  }
  $('testWake').onclick = function () { stopPreview(); var n = Date.now(); openWake(n, n + 30000, false); };
  $('testHard').onclick = function () { stopPreview(); var n = Date.now(); openWake(n, n, true); };

  /* ---- Android permissions ---- */
  var ROWS = [
    ['notifications', 'Notifications', 'Needed to show the wake screen over the lock screen'],
    ['exact', 'Exact alarms', 'Needed to start on time'],
    ['fullScreen', 'Full-screen notifications', 'Lets the wake screen open while locked'],
    ['battery', 'Ignore battery optimisation', 'Stops the system delaying the alarm']
  ];
  function renderPerms() {
    if (!Native || Native.platform === 'ios') return; // the Android permission card does not apply to iOS
    $('perms').hidden = false;
    var s = {}, box = $('permRows'), k;
    try { s = JSON.parse(Native.permStatus()); } catch (e) {}
    box.innerHTML = '';
    function mk(r) {
      var row = doc.createElement('div'), lab = doc.createElement('div'), b = doc.createElement('button'), ok = s[r[0]];
      row.className = 'perm';
      lab.className = 'grow';
      lab.innerHTML = '<strong></strong> <span class="' + (ok ? 'ok' : 'no') + '">' + (ok ? 'OK' : 'Off') + '</span><div class="hint"></div>';
      lab.firstChild.textContent = r[1]; lab.lastChild.textContent = r[2];
      b.type = 'button'; b.textContent = ok ? 'Open' : 'Fix';
      b.onclick = function () { Native.openPerm(r[0]); };
      row.appendChild(lab); row.appendChild(b); box.appendChild(row);
    }
    for (k = 0; k < ROWS.length; k++) mk(ROWS[k]);
  }
  $('permAuto').onclick = function () { if (Native) Native.openPerm('autostart'); };
  root.onNativeResume = renderPerms;

  /* ---- init ---- */
  renderAlarms(); renderQuotes(); showImg(); renderPerms(); alarmsChanged();
  root.SW_UI = { S: S };
})(window);

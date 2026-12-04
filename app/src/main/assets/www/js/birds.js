/* Real bird calls: songbirds known for pleasant song (nightingale, thrushes, blackbird, robin, chaffinch), single species per file.
   Not bundled in the APK: the phone downloads them once (Settings > Real bird calls) into app storage, then they play offline.
   Public domain, CC0 or CC BY, from the Internet Archive. Wake-up plays short random snippets (see RealBirds), never a file's start,
   so no spoken introductions. root.SW_BIRD_FILES = file:// URLs on the phone now; root.SW_BIRD_LEN[url] = file length in seconds. */
(function (root) {
  'use strict';
  var Native = root.Native && root.Native.isNative ? root.Native : null;
  var SOURCES = [
    {"name": "call01.mp3", "title": "Nightingale song", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 30.0, "url": "https://archive.org/download/bird-sound-effects-ringtones/Nightingale-song%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 480698},
    {"name": "call02.mp3", "title": "Nightingale", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 32.0, "url": "https://archive.org/download/bird-sound-effects-ringtones/nightingale%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 640845},
    {"name": "call03.mp3", "title": "Nightingale, Denmark", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 30.1, "url": "https://archive.org/download/bird-sound-effects-ringtones/nightingale-denmark%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 240429},
    {"name": "call04.mp3", "title": "Nightingale song (2)", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 30.0, "url": "https://archive.org/download/bird-sound-effects-ringtones/nightingale-song%202%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 480597},
    {"name": "call05.mp3", "title": "Thrush nightingale", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 30.1, "url": "https://archive.org/download/bird-sound-effects-ringtones/thrush-nightingale-birdsong%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones.mp3", "bytes": 240429},
    {"name": "call06.mp3", "title": "Hermit thrush", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 28.6, "url": "https://archive.org/download/bird-sound-effects-ringtones/hermit%20thrush%2028%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 1145600},
    {"name": "call07.mp3", "title": "American robin, morning song", "credit": "peacefl0wer ringtone collection", "license": "CC0 (public domain)", "secs": 30.0, "url": "https://archive.org/download/bird-sound-effects-ringtones/american-robin-morning-songs%2030%20sec%20%7C%20archive.org%3Adetails%3Abird-sound-effects-ringtones%20.mp3", "bytes": 240237},
    {"name": "call08.ogg", "title": "Hermit thrush, Ontario", "credit": "Matt Rogalsky (Radio Aporee)", "license": "Public domain", "secs": 71.3, "url": "https://archive.org/download/aporee_32684_37566/HermitThrushMikasewProvParkJuly192016.ogg", "bytes": 870543},
    {"name": "call09.ogg", "title": "Wood thrush, Vermont", "credit": "Lise LePage", "license": "Public domain", "secs": 193.6, "url": "https://archive.org/download/Thrush/thrush.ogg", "bytes": 1842107},
    {"name": "call10.ogg", "title": "Blackbird at dawn, Croatia", "credit": "Vlatko Blažek (Radio Aporee), CC BY 3.0", "license": "CC BY 3.0", "secs": 197.8, "url": "https://archive.org/download/aporee_27735_31967/birdblackbirdsongdawn.ogg", "bytes": 2327632},
    {"name": "call11.ogg", "title": "Blackbird on a rooftop, Innsbruck", "credit": "Vinzenz Mell (Radio Aporee)", "license": "Public domain", "secs": 80.7, "url": "https://archive.org/download/aporee_42288_48221/170613212756amselsingtaufdach.ogg", "bytes": 747496},
    {"name": "call12.ogg", "title": "Chaffinch, Norfolk", "credit": "Adam Clark", "license": "CC0 (public domain)", "secs": 58.1, "url": "https://archive.org/download/ChaffinchMarch2011/Chaffinch110311.ogg", "bytes": 686541}
  ];
  function status() {
    var s = { files: [], dir: '', busy: false, percent: 0, current: '', error: '', native: false };
    if (!Native || !Native.birdsStatus) return s;
    try { s = JSON.parse(Native.birdsStatus()); s.native = true; } catch (e) { s.native = true; }
    if (!s.files) s.files = [];
    return s;
  }
  function refresh() {
    var s = status(), out = [], lens = {}, i, j, off = [];
    try { off = (root.SW && root.SW.getSettings().birdsOff) || []; } catch (e) { off = []; }
    for (i = 0; i < s.files.length; i++) if (off.indexOf(s.files[i]) < 0) { out.push(s.dir + s.files[i]); for (j = 0; j < SOURCES.length; j++) if (SOURCES[j].name === s.files[i]) lens[s.dir + s.files[i]] = SOURCES[j].secs; }
    root.SW_BIRD_FILES = out; root.SW_BIRD_LEN = lens;
    return s;
  }
  root.SW_BIRDS = {
    sources: SOURCES, status: status, refresh: refresh,
    urlFor: function (name) { var st = status(), u = st.dir + name, j; root.SW_BIRD_LEN = root.SW_BIRD_LEN || {}; for (j = 0; j < SOURCES.length; j++) if (SOURCES[j].name === name) root.SW_BIRD_LEN[u] = SOURCES[j].secs; return u; },
    download: function () { if (Native && Native.downloadBirds) Native.downloadBirds(JSON.stringify(SOURCES)); },
    remove: function () { if (Native && Native.deleteBirds) Native.deleteBirds(); }
  };
  refresh();
})(typeof window !== 'undefined' ? window : this);

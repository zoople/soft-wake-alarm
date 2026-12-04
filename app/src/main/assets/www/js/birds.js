/* Real bird recordings. Not bundled in the APK: the phone downloads them once (Settings > Real bird recordings) into app
   storage, then they play offline. All are public domain or CC0, from the Internet Archive.
   root.SW_BIRD_FILES = full file:// URLs of the recordings that are on the phone right now (empty = none). */
(function (root) {
  'use strict';
  var Native = root.Native && root.Native.isNative ? root.Native : null;
  var SOURCES = [
    { name: 'yellowstone.mp3', title: 'Dawn chorus, Mammoth Hot Springs (Yellowstone)', credit: 'US National Park Service', license: 'Public domain',
      url: 'https://archive.org/download/nps-yell-sounds-dawn-chorus/01-Dawn-Chorus.mp3', bytes: 1500609 },
    { name: 'songbirds.mp3', title: 'Morning songbirds', credit: 'Shalimarlady Amy', license: 'CC0 (public domain)',
      url: 'https://archive.org/download/MorningSongbirds6.7.2013/MorningSongbirds6.7.2013.mp3', bytes: 2700800 },
    { name: 'woodland.mp3', title: 'Woodland birdsong, Chilcompton, Somerset', credit: 'Radio Aporee recording', license: 'Public domain',
      url: 'https://archive.org/download/aporee_32095_36863/16050206.mp3', bytes: 10327632 }
  ];
  function status() {
    var s = { files: [], dir: '', busy: false, percent: 0, current: '', error: '', native: false };
    if (!Native || !Native.birdsStatus) return s;
    try { s = JSON.parse(Native.birdsStatus()); s.native = true; } catch (e) { s.native = true; }
    if (!s.files) s.files = [];
    return s;
  }
  function refresh() {
    var s = status(), out = [], i, off = [];
    try { off = (root.SW && root.SW.getSettings().birdsOff) || []; } catch (e) { off = []; }
    for (i = 0; i < s.files.length; i++) if (off.indexOf(s.files[i]) < 0) out.push(s.dir + s.files[i]);
    root.SW_BIRD_FILES = out;
    return s;
  }
  root.SW_BIRDS = {
    sources: SOURCES, status: status, refresh: refresh,
    urlFor: function (name) { var st = status(); return st.dir + name; },
    download: function () { if (Native && Native.downloadBirds) Native.downloadBirds(JSON.stringify(SOURCES)); },
    remove: function () { if (Native && Native.deleteBirds) Native.deleteBirds(); }
  };
  refresh();
})(typeof window !== 'undefined' ? window : this);

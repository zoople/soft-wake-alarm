/* Real bird calls: a library of short single calls (0.6 to 30 s each), not long field recordings. Not bundled in the APK:
   the phone downloads them once (Settings > Real bird calls) into app storage, then they play offline. All are CC0, from
   the Internet Archive. The wake-up plays random calls with gaps between them, like the synthesised birds do.
   root.SW_BIRD_FILES = full file:// URLs of the recordings that are on the phone right now (empty = none). */
(function (root) {
  'use strict';
  var Native = root.Native && root.Native.isNative ? root.Native : null;
  var SOURCES = [
    {"name": "call01.mp3", "title": "Blue jay, single cry", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 0.6, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/CROW/BIRDCrow-Samsung%20Galaxy%20Smartphone%2C%20CU_Blue%20Jay%20Cry%2C%20Single%2C%20High%20Pitch_The%20Designer%27s%20Choice_GNRL1.mp3", "bytes": 16848},
    {"name": "call02.mp3", "title": "Rooster, single crow", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 2.2, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/FOWL/BIRDFowl-CU_Rooster%2C%20Single%20Morning%20Crow_Nicholas%20Judy_TDC.mp3", "bytes": 39964},
    {"name": "call03.mp3", "title": "Rooster, three morning crows", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 21.4, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/FOWL/BIRDFowl-Samsung%20Galaxy%20Smartphone_Rooster%2C%20Morning%20Crow%2C%20X3_The%20Designer%27s%20Choice_GNRL1.mp3", "bytes": 292231},
    {"name": "call04.mp3", "title": "Two roosters crowing", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 12.5, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/FOWL/BIRDFowl-CU_Roosters%2C%20Two%2C%20Crowing_Nicholas%20Judy_TDC.mp3", "bytes": 210472},
    {"name": "call05.mp3", "title": "Macaw call", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 2.9, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/TROPICAL/BIRDTrop-Distant_Macaw%20Howling_Nicholas%20Judy_TDC.mp3", "bytes": 49265},
    {"name": "call06.mp3", "title": "Northern mockingbird", "credit": "Nicholas A. Judy (The Designer’s Choice)", "license": "CC0 (public domain)", "secs": 12.0, "url": "https://archive.org/download/Designers-Choice-Collection-Birds/BIRDS/SONGBIRD/BIRDSong-Samsung%20Galaxy%20Smartphone%2C%20Distant_Northern%20Mockingbird%2C%20Florida_Nicholas%20Judy_TDC.mp3", "bytes": 246891},
    {"name": "call07.mp3", "title": "Small birds chirping", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 2.4, "url": "https://archive.org/download/Red_Library_Animals_Birds/R01-10-Birds%20Chirping%20Quickly.mp3", "bytes": 133477},
    {"name": "call08.mp3", "title": "Pigeon coos", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 14.6, "url": "https://archive.org/download/Red_Library_Animals_Birds/R01-28-Pigeon%20Coos.mp3", "bytes": 287760},
    {"name": "call09.mp3", "title": "Small bird in the forest", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 5.9, "url": "https://archive.org/download/Red_Library_Animals_Birds/R01-32-Small%20Bird%20Echoes%20in%20Forest.mp3", "bytes": 177969},
    {"name": "call10.mp3", "title": "Small bird singing", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 11.3, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-35-Small%20Bird%20Singing.mp3", "bytes": 259781},
    {"name": "call11.mp3", "title": "Small bird calling", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 11.0, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-38-Small%20Bird%20Calling.mp3", "bytes": 244070},
    {"name": "call12.mp3", "title": "Cliff swallows", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 12.4, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-36-Group%20of%20Cliff%20Swallows%20Sing.mp3", "bytes": 291494},
    {"name": "call13.mp3", "title": "Cave swallows", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 6.9, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-37-Group%20of%20Cave%20Swallows.mp3", "bytes": 196069},
    {"name": "call14.mp3", "title": "Canyon wren song", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 16.0, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-39-Canyon%20Wren%20Sings.mp3", "bytes": 295386},
    {"name": "call15.mp3", "title": "Western meadowlark", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 19.8, "url": "https://archive.org/download/Red_Library_Animals_Birds/R30-40-Western%20Meadow%20Lark%20Calls.mp3", "bytes": 335890},
    {"name": "call16.mp3", "title": "Bird song, rising pitch", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 29.6, "url": "https://archive.org/download/Red_Library_Animals_Birds/R28-21-Bird%20Song%20with%20Rising%20Pitch.mp3", "bytes": 526664},
    {"name": "call17.mp3", "title": "Bird songs", "credit": "Red Library (Internet Archive)", "license": "CC0 (public domain)", "secs": 22.8, "url": "https://archive.org/download/Red_Library_Animals_Birds/R04-34-Bird%20Songs.mp3", "bytes": 293392}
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

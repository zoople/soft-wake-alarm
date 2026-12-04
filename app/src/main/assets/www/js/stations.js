/* Radio stations for Shift and the "station" alarm sound.
   SomaFM stream paths come from SomaFM's published playlists (https://api.somafm.com/<id>.pls):
   each channel is served by mirrors ice2/ice4/ice5/ice6 at /<id>-128-mp3. Tried in order. */
(function (root) {
  'use strict';
  var MIRRORS = ['ice4', 'ice6', 'ice2', 'ice5'];
  function soma(id, name) {
    var urls = [], i;
    for (i = 0; i < MIRRORS.length; i++) urls.push('https://' + MIRRORS[i] + '.somafm.com/' + id + '-128-mp3');
    return { id: id, name: name, urls: urls };
  }
  root.SW_STATIONS = [
    soma('indiepop', 'Indie Pop Rocks!'),
    soma('groovesalad2', 'Groove Salad 2'),
    soma('poptron', 'PopTron'),
    soma('lush', 'Lush'),
    soma('beatblender', 'Beat Blender'),
    // K-LOVE Eras has no public direct stream URL (only klove.com's own player), so Groove Salad Classic stands in.
    soma('gsclassic', 'Groove Salad Classic')
  ];
})(typeof window !== 'undefined' ? window : this);

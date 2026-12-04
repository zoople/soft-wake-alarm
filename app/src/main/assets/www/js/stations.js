/* Radio stations for Shift and the "station" alarm sound.
   SomaFM stream paths come from SomaFM's published playlists (https://api.somafm.com/<id>.pls):
   each channel is served by mirrors ice2/ice4/ice5/ice6 at /<id>-128-mp3. Tried in order.
   Logos are SomaFM's own channel art (api.somafm.com/channels.json "largeimage"), loaded at runtime when online;
   a coloured initials badge is shown if a logo is missing or fails to load (offline, blocked, etc.).
   K-LOVE streams come from EMF's "maestro" redirector (maestro.emfcdn.com/stream_for/<slug>/<platform>/aac), which
   hands back a live AAC stream. The main K-LOVE slug is listed by several radio directories; the "k-love-eras" slug
   is a GUESS from that naming pattern and is unverified* (see README). */
(function (root) {
  'use strict';
  var MIRRORS = ['ice4', 'ice6', 'ice2', 'ice5'];
  function soma(id, name, logoExt) {
    var urls = [], i;
    for (i = 0; i < MIRRORS.length; i++) urls.push('https://' + MIRRORS[i] + '.somafm.com/' + id + '-128-mp3');
    return { id: id, name: name, urls: urls, color: '#2f6f8f', logo: 'https://api.somafm.com/logos/256/' + id + '256.' + (logoExt || 'png') };
  }
  function klove(id, name, slug) {
    var base = 'https://maestro.emfcdn.com/stream_for/' + slug + '/';
    return { id: id, name: name, urls: [base + 'tunein/aac', base + 'iheart/aac', base + 'airable/aac'], color: '#00a9ee', logo: 'img/stations/' + id + '.jpg' }; // logos are bundled in the app (work offline)
  }
  root.SW_STATIONS = [
    soma('indiepop', 'Indie Pop Rocks!', 'png'),
    soma('groovesalad2', 'Groove Salad 2', 'png'),
    soma('poptron', 'PopTron', 'png'),
    soma('lush', 'Lush', 'png'),
    soma('beatblender', 'Beat Blender', 'png'),
    klove('kloveeras', 'K-LOVE Eras', 'k-love-eras'),
    klove('klove', 'K-LOVE', 'k-love')
  ];
})(typeof window !== 'undefined' ? window : this);

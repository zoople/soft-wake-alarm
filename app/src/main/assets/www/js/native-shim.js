/* iOS bridge shim. The iOS app marks its UIWebView user agent with "SoftWakeiOS"; only then does this define
   window.Native. Calls go native via a softwake:// URL that the app intercepts. Android defines Native itself. ES5. */
(function (w) {
  'use strict';
  if (!/SoftWakeiOS/.test(w.navigator.userAgent)) return;
  function call(name, arg) {
    var f = w.document.createElement('iframe');
    f.style.display = 'none';
    f.src = 'softwake://' + name + '?a=' + encodeURIComponent(arg === undefined ? '' : String(arg));
    w.document.documentElement.appendChild(f);
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 50);
  }
  w.Native = {
    isNative: true,
    platform: 'ios',
    setSchedule: function (json) { call('setSchedule', json); },
    launch: function () { return ''; },               // launch info arrives in the URL query (wake.html?start=..)
    setBrightness: function (f) { call('setBrightness', f); },
    maxVolume: function () { call('maxVolume'); },
    finish: function () { call('finish'); },
    launchWake: function (start, end, hard) { call('launchWake', JSON.stringify({ start: start, end: end, hard: !!hard })); },
    birdsStatus: function () { return '{"files":[]}'; },  // no recording downloads on iOS 9
    downloadBirds: function () {}, deleteBirds: function () {},
    torchLevels: function () { return 0; },            // no torch control on iOS 9
    setTorch: function () { return 0; },
    setTorchLevel: function () { return 0; },
    resetBrightness: function () { },
    permStatus: function () { return '{}'; },
    openPerm: function () {}
  };
})(window);

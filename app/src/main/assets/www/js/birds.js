/* Real bird recordings bundled with the app (see audio/birds/README.md for how to add them).
   List each file name (relative to audio/birds/). While this list is empty, "Real birds" falls back to the
   synthesised birds so the alarm still sounds. */
(function (root) {
  'use strict';
  root.SW_BIRD_FILES = [];
})(typeof window !== 'undefined' ? window : this);

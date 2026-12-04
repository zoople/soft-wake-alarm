# Soft Wake

A soft-wake alarm for Android. Instead of firing at the alarm time, it begins **N minutes earlier** (default 10)
and ramps **volume and screen brightness together** from near-zero to 100%, so a dark room brightens like a sunrise.

**Version 0.1.0**

## How it behaves

- Screen stays off until the soft wake begins. No bedside clock mode.
- Works on the lock screen: the wake screen shows over it and turns the screen on, no unlock.
- One always-present repeating alarm (pick the days) plus one-off alarms that delete themselves after firing.
  All alarms share one wake image, sound choice and ramp length.
- Wake screen: your image, with a cycling quote on top. **No stop button.**
  - **Shift**: pick one of six radio stations (no code), then **Ready for the day** stops everything. Shift auto-ends after 1 hour.
  - **Snooze**: shows an 8-digit code you must type; then 10 more minutes at 100% volume and brightness.
- Alarm sounds: birds, a radio station, or one of three generated tunes (acoustic, soft synth pop, piano and bells).
  If a station can't be reached it falls back to a generated tune.

## Layout

- `app/src/main/assets/www/`: the shared web core (ES5, runs on old Safari too). `core.js` (alarms, schedule, ramp, snooze code),
  `audio.js` (synthesised tunes and birds, radio), `wake.js` (wake screen), `ui.js` (settings).
- `app/src/main/java/app/softwake/`: thin Android shell. AlarmManager scheduling, show-over-lock-screen activity,
  window brightness, volume, permission shortcuts. The JS pushes its upcoming schedule down; the shell chains the alarms.
- `tests/test.html`: browser tests. Serve the repo root (`py -m http.server 8765`) and open `/tests/test.html`.

## Install

Get `SoftWake.apk` from the latest release: <https://github.com/zoople/soft-wake-alarm/releases/latest/download/SoftWake.apk>
(allow "install unknown apps" for your browser), or scan:

![QR code for the APK download](docs/SoftWake-download-qr.png)

Then open the app, and under **Android setup** turn on every item.

## Honest status

Verified in a browser: ramp maths, schedule, snooze code, Shift and Ready flows, quote cycling, one-off deletion,
click-free audio (offline render and scan), hanging-network fallback.

**Not verified yet, needs the real phone:** running the APK at all (it builds in CI and the APK contents check out, but it has not been installed), waking a locked screen, brightness control,
SomaFM streams inside the WebView (SomaFM returns 403 to some user agents), the Honor/MagicOS auto-start screens, and
whether Android 14+ lets the full-screen wake screen open on a sideloaded app.

Bird sounds are synthesised, not recordings. K-LOVE Eras has no public direct stream, so Groove Salad Classic stands in.

## iOS 9 (jailbroken 32-bit iPad, e.g. iPad mini 1) — experimental

`ios/` holds a Theos project built in CI (`.github/workflows/ios.yml`, armv7, deployment target 9.0, linked against the 10.3 SDK):

- **SoftWake.app** (`/Applications`): a `UIWebView` hosting the same `www/` core. A silent background-audio loop keeps the
  process alive overnight; it polls the schedule every 5 s, sets screen brightness and system volume, and bridges JS to native
  through a `softwake://` URL scheme (`js/native-shim.js`).
- **SoftWakeSB** (SpringBoard tweak): on the Darwin notification `app.softwake.wake` it turns the screen on, tries to dismiss the
  lock screen, and launches the app.

CI checks that the `.deb` builds, that both binaries are 32-bit ARM with minimum iOS 9.0, and prints their undefined symbols
(all system symbols). Get the package from the latest `Build iOS 9 package` run's artifact (`SoftWake-ios-deb`).

**Install (unverified):** copy the `.deb` to the iPad (Filza, or SSH with `dpkg -i`), run `uicache`, then respring.

**Not verified on a device, and the real risks:**
- The private SpringBoard calls (`turnOnScreenFullyWithBacklightSource:`, `unlockUIFromSource:withOptions:`, `SBSLaunchApplicationWithIdentifier`)
  come from iOS 7-9 era headers and are guarded, not tested on 9.3.5. Unlocking works only if the iPad has **no passcode**.
- Web Audio inside a `UIWebView` started without a touch may stay silent on iOS 9; the generated tunes and birds depend on it.
  Radio streams use an HTML audio element with user-action not required.
- Phoenix is semi-untethered: after any reboot (a flat battery included) the jailbreak, and so the wake tweak, is gone until
  Phoenix is re-run. Its app also needs re-signing about every 7 days with a free Apple ID.
- If the app is force-quit, the background audio stops and so does the alarm.

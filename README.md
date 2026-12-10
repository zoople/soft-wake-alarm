# Soft Wake

A soft-wake alarm for Android. Instead of firing at the alarm time, it begins **N minutes earlier** (default 10)
and ramps **volume and screen brightness together** from near-zero to 100%, so a dark room brightens like a sunrise.

**Version 0.11.0**

## How it behaves

- Screen stays off until the soft wake begins. No bedside clock mode.
- Works on the lock screen: the wake screen shows over it and turns the screen on, no unlock.
- One always-present repeating alarm (pick the days) plus one-off alarms that delete themselves after firing.
  All alarms share one wake image, sound choice and ramp length.
- Wake screen: your image, with a cycling quote on top. **No stop button.**
  - **Shift**: pick one of six radio stations (no code), then **Ready for the day** stops everything. Shift auto-ends after 1 hour.
  - **Snooze**: shows an 8-digit code you must type; then 10 more minutes at 100% volume and brightness.
- Alarm sounds: synthesised birds, **real bird calls**, a radio station, one of three generated tunes (acoustic, soft synth pop,
  piano and bells), or **Random** (a different one each morning). If a station can't be reached, or no bird calls are downloaded,
  it falls back to a generated sound.
- Real bird calls: 12 recordings of songbirds known for pleasant song (nightingales, hermit and wood thrush, blackbirds, American robin, chaffinch), one species each, public domain / CC0 / CC BY from the Internet Archive. The phone downloads them by itself in the background the first time the app opens with internet (about 10 MB; Delete turns this off), because the build sandbox cannot reach archive.org file servers to bundle them. The wake-up plays short random snippets (8 to 15 s, faded in and out, never from a file's start so spoken intros are skipped), with a quiet break between them. **Quiet between calls** is adjustable (1 to 60 s, default 8). Sometimes a second bird joins. Each recording can be previewed or switched off. Nobody has listened to them yet.
- Volume starts near silent and rises on an equal-dB curve, reaching 100% exactly at the alarm time. The whole ramp is scheduled
  on the audio thread, so a screen change or throttled page can't cause a catch-up jump. The wake screen shows live **Volume** and
  **Brightness** bars, and in Shift a corner label shows when it will turn off.
- Torch (optional, Android): the phone's torch ramps 0% to 100% with the screen. Phones with brightness steps (Android 13+, hardware-dependent) brighten smoothly; others only switch on at 50%. It goes off when you open Shift. Untested on a real phone*.
- Setting to show/hide the Volume / Brightness / Torch bars (they also hide at 100% and in radio mode).
- **Alarm tone**: at the alarm time a rising bell-fanfare alarm (about a minute long, then it loops the full-strength part) always starts on top of whatever sound you chose, whatever the setting. The music under it is set by **Music volume while the alarm plays** (Settings, default 35%; 0% silences it). It gets louder for 45 s and keeps going until you tap **Shift** (Snooze or Ready also stop it). The wake screen shows the clock and "Time to get up". Settings has a "Hear the alarm with music" button that plays both at the real levels. It is drawn into a buffer ahead of time (no live synthesis, so no crackle).
- **Volume slider on the Shift screen** (top of the station picker, and on the main screen once a station is playing): sets the music/radio volume without touching the phone's volume. Quiet end is finer. Remembered for next time.
- **Torch and screen range** (Settings): pick what 0% and 100% mean for the screen brightness and for the torch. Sliders run from the hardware's lowest to highest setting and preview live as you drag. The wake-up ramps between your two values. The torch has only as many steps as the phone offers, and its lowest level is never fully dim on some phones.
- Settings: choose 2 or 3 colours for the wake-screen gradient (used when no image is chosen).
- Shift radio picker fits any phone screen (compact rows; the list scrolls if it ever overflows).
- K-LOVE and K-LOVE Eras logos are bundled in the app (`img/stations/`), supplied by the user; they show with no internet.
- Radio list shows station logos (SomaFM art, loaded when online; initials badge otherwise).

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

## Open items (unverified*)

- **K-LOVE Eras**: EMF's player has no documented direct URL. The entry uses the pattern `maestro.emfcdn.com/stream_for/k-love-eras/<platform>/aac`;
  the main `k-love` slug is listed by several directories, but the `k-love-eras` slug is a guess and needs testing on the phone*.
  If it errors, find the real slug in klove.com's player network traffic and edit `js/stations.js`.
- **Real birds**: Settings > Real bird recordings > Download. The phone downloads three public-domain / CC0 recordings from the Internet Archive once (about 15 MB) into app storage; they then play offline, in random order, at the ramped volume. The option stays greyed out until they are downloaded. If the files can't play at alarm time it falls back to synthesised birds so the alarm still sounds. Real phone download and playback: untested*.
  `js/birds.js` (see the README there). Until then "Real birds" plays the synthesised birds.
- **Brightness snapping**: the app now re-applies brightness on resume/focus; whether the phone's own curve still jumps is untested on the device*.
- iOS is parked: see `docs/IOS-PENDING.md`.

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

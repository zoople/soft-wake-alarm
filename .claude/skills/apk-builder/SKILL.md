---
name: apk-builder
description: Build, verify and deliver an Android APK of one of Michael's web apps or Android projects, entirely inside the cloud session, then send the file to him. Use whenever he says "APK", "build the app", "install on my phone", "send me the app" or asks for a new version of an app that has an Android build (Brain Training, M&W Sound, Soft Wake, and any new one). Never send him to GitHub, Actions, tags or releases to get an APK.
---

# APK builder

**The user wants the file in this chat. Build it here and send it with `SendUserFile`. Do not hand him GitHub steps, do not ask permission to build, do not say it can't be done.** Building APKs in this cloud session has always worked: Gradle is at `/opt/gradle`, Java 17 is installed, and the Android SDK downloads from `dl.google.com` in about two minutes.

## The one command

```bash
tools/build-apk.sh <gradle-project-dir> <output.apk> [expected.package.name]
# e.g. tools/build-apk.sh /home/user/soft-wake-alarm /home/user/WebApps/SoftWake-0.3.0.apk app.softwake
```

It finds or installs the SDK, runs `gradle assembleRelease`, verifies the signature, and prints package, versionCode, versionName and the signer. If the script isn't in the checkout you are in, copy it from `zoople/WebApps` (`tools/build-apk.sh`).

## Steps

1. **Find the project.** Check `list_repos` / `list_sessions` (titles, `post_turn_summary`) and `list_events` of the session that last built it. If the app lives in a repo that isn't attached, `add_repo` it (access `push`) and clone with a 10-minute timeout, then `register_repo_root`. Different repos hold different apps: `zoople/WebApps` (BrainTraining, MWSound, games) and `zoople/soft-wake-alarm`. Claude.ai chats are not readable from a code session; don't promise to search them.
2. **Bump the version** in the app (its `APP_VERSION`/`VERSION`) and in `app/build.gradle` (`versionCode` +1, `versionName`). Keep them in step.
3. **Test what can be tested** (browser tests in headless Chromium; serve over http from inside the test script, since `file://` blocks iframe tests). Say honestly it was not tried on a phone.
4. **Build** with `tools/build-apk.sh`. Put the output **inside the primary working directory** (the app can only open files there).
5. **Check the script's output**: package name correct, versionCode higher than the last, signer is the app's own key (see below).
6. **Send** with `SendUserFile` (`display: "attach"`, caption = app + version + "installs over X" only if the signer matches).
7. **Save the work**: commit the source (and the APK if the app's folder already keeps one) and push to the session branch. Merging, pushing to `main` and pushing tags can be refused by the permission checker; if so, say so in one line and move on. The user already has the APK.

## Signing: the rule that causes "App not installed"

Android only installs an update over an app if both APKs are signed with **the same key**. The machine's default debug key is different on every machine, so a cloud-built APK will not install over a CI-built or earlier-session one.

- **Every app gets its own fixed keystore committed in its repo**, referenced from `signingConfigs.release` in `app/build.gradle` (see `BrainTraining/android/app/build.gradle` and `soft-wake-alarm/app/softwake.keystore`). It's a personal sideload key, not a store key.
- Create one for a new app: `keytool -genkeypair -keystore app/<name>.keystore -storepass <name> -keypass <name> -alias <name> -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=<App>, O=zoople"`.
- If the script prints `WARNING: signed with a machine debug key`, fix the project before sending.
- **Only tell the user "installs over the old one" if the signer SHA-256 matches the previous APK's** (`apksigner verify --print-certs old.apk`). If the key changed, say plainly: "one-time uninstall needed, this wipes that app's data on the phone (export first if the app has an export)". Let him decide.
- Never change an app's key again once it's in use.

## Two kinds of app in this account

- **Native WebView shell** (Brain Training, Soft Wake): Gradle project with the web files as `assets`. `gradle assembleRelease` is all it needs. Brain Training copies `index.html`, `modules/**`, `icons/**` into assets with a `syncWeb` task on every build.
- **Capacitor wrapper** (M&W Sound): web app in `www/`, then `npx cap sync android`, then `cd android && gradle assembleDebug`, APK at `android/app/build/outputs/apk/debug/app-debug.apk`. That route produced a debug-signed APK named `MW-Sound-vX.Y.Z-debug.apk`. When touching it again, move it to a fixed release keystore too.

## Environment facts (as of Dec 2026)

- Earlier sessions had the SDK preinstalled at `/opt/android-sdk`. Newer containers don't, which is why it looked like APK builds stopped working. `tools/build-apk.sh` handles both.
- SDK needed: `platforms;android-34`, `build-tools;34.0.0` (Gradle then self-installs platform-tools). Licenses: `yes | sdkmanager --licenses`.
- Command-line tools URL that worked: `https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip`.
- GitHub Actions in the repos (`build.yml`) are a backup, not the delivery route. The `releases/latest/download/<App>.apk` link only updates when a `v*` tag is pushed.
- Don't run a background web server with `&`; the permission checker blocks it. Serve from inside the test script.

## Tell the user

Short and plain: what changed, the version, that the APK is attached, whether it installs over the old one (and why), and what wasn't tested (real phone). No setup instructions unless he asks.

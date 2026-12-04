# iOS catch-up list (parked until the iPad is jailbroken)

Android is the only build for now (CI builds the APK only). The shared web core in `app/src/main/assets/www/` is
already updated, so the iOS package just needs rebuilding from it when the time comes. Still to do for iOS:

- Bump the version in `ios/app/AppDelegate.m` (SW_VERSION), `ios/app/Resources/Info.plist` and `ios/control` to match the Android version (0.3.0 or later); they are still 0.2.0.
- Re-run `ios.yml` to build the .deb/.ipa from the updated `www/`.
- Check on iOS 9 Safari: gradient CSS, station logo badges (`new Image` + onload), the "turns off at" corner, `RealBirds` (HTML audio, bundled files) and the "Random" sound.
- Resume the jailbreak: recover the old Apple ID, add it in Impactor, reinstall Phoenix, then Verify App.

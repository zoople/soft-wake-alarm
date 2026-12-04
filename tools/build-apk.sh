#!/usr/bin/env bash
# Build, sign-check and name an Android APK from a Gradle project, in one go.
#
#   tools/build-apk.sh <gradle-project-dir> <output.apk> [expected-package]
#
# - Finds an Android SDK (ANDROID_HOME, /opt/android-sdk, /tmp/claude-0/sdk/sdk) or downloads one.
# - Runs `gradle assembleRelease` (the project must sign the release build with its OWN fixed keystore).
# - Verifies the signature and prints package, versionCode, versionName and the signing-certificate SHA-256.
# Exit code is non-zero if anything fails.
set -euo pipefail

PROJ="${1:?usage: build-apk.sh <gradle-project-dir> <output.apk> [package]}"
OUT="${2:?usage: build-apk.sh <gradle-project-dir> <output.apk> [package]}"
PKG="${3:-}"
BT="34.0.0"; PLATFORM="android-34"

find_sdk() {
  local d
  for d in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}" /opt/android-sdk /tmp/claude-0/sdk/sdk; do
    [ -n "$d" ] && [ -d "$d/build-tools/$BT" ] && [ -d "$d/platforms/$PLATFORM" ] && { echo "$d"; return 0; }
  done
  return 1
}

if ! SDK="$(find_sdk)"; then
  SDK=/tmp/claude-0/sdk/sdk
  echo ">> No Android SDK found; installing to $SDK (about 1 GB, 1-2 minutes)"
  mkdir -p "$SDK/cmdline-tools" /tmp/claude-0/sdk/dl
  if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
    curl -fsS -m 300 -o /tmp/claude-0/sdk/dl/cmd.zip \
      https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
    rm -rf /tmp/claude-0/sdk/dl/x && unzip -q -o /tmp/claude-0/sdk/dl/cmd.zip -d /tmp/claude-0/sdk/dl/x
    rm -rf "$SDK/cmdline-tools/latest" && mv /tmp/claude-0/sdk/dl/x/cmdline-tools "$SDK/cmdline-tools/latest"
  fi
  export ANDROID_HOME="$SDK"
  yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true
  "$SDK/cmdline-tools/latest/bin/sdkmanager" "platforms;$PLATFORM" "build-tools;$BT" 2>&1 | grep -v 'Picked up' | tail -1
fi
export ANDROID_HOME="$SDK"
echo ">> Using SDK $SDK"

command -v gradle >/dev/null || { echo "gradle not found (expected /opt/gradle/bin/gradle)"; exit 1; }
( cd "$PROJ" && gradle --no-daemon -q assembleRelease 2>&1 | { grep -v 'Picked up' || true; } | tail -15 ) || { echo '!! gradle build failed'; exit 1; }

APK="$(ls -t "$PROJ"/app/build/outputs/apk/release/*.apk | head -1)"
mkdir -p "$(dirname "$OUT")"; cp "$APK" "$OUT"

B="$SDK/build-tools/$BT"
"$B/apksigner" verify "$OUT" 2>&1 | grep -v 'Picked up' || true
"$B/apksigner" verify "$OUT" >/dev/null 2>&1 || { echo "!! APK signature did not verify"; exit 1; }
INFO="$("$B/aapt2" dump badging "$OUT" 2>&1 | grep -E '^package:' | head -1)"
echo ">> $INFO"
if [ -n "$PKG" ] && ! grep -q "name='$PKG'" <<<"$INFO"; then echo "!! unexpected package (wanted $PKG)"; exit 1; fi
CERT="$("$B/apksigner" verify --print-certs "$OUT" 2>&1 | grep -E 'SHA-256' | head -1 | sed 's/.*: //')"
DN="$("$B/apksigner" verify --print-certs "$OUT" 2>&1 | grep -E 'certificate DN' | head -1 | sed 's/.*DN: //')"
echo ">> signer: $DN"
echo ">> signer SHA-256: $CERT"
case "$DN" in *"Android Debug"*) echo "!! WARNING: signed with a machine debug key. It will NOT install over an APK built on another machine. Give the project its own fixed keystore." ;; esac
ls -l "$OUT"

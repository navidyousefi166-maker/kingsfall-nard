#!/usr/bin/env bash
# Requires JDK 17, Gradle 8.9, Android SDK 35 and Build Tools 35.0.0.
set -euo pipefail
app=$(cd "$(dirname "$0")" && pwd)
: "${ANDROID_HOME:?Android SDK missing}" "${NARD_KEYSTORE:?Private signing key required}" "${NARD_PASSWORD_FILE:?Raw private password file required}"
output=${1:?Output APK path}
gradle -p "$app" --no-daemon assembleRelease -PnardBillingEnabled="${NARD_BILLING_ENABLED:-false}"
apk="$app/build/outputs/apk/release/android-release.apk"
if [[ ! -f "$apk" ]]; then apk=$(find "$app/build/outputs/apk/release" -maxdepth 1 -name '*.apk' ! -name '*unsigned*' -print -quit); fi
test -n "$apk"
signer="$ANDROID_HOME/build-tools/35.0.0/apksigner"
"$signer" verify --verbose --print-certs "$apk" | tee /tmp/nard-certs-$$
trap 'rm -f /tmp/nard-certs-$$' EXIT
grep -qi 'ac71f3f0da10dbe8e93d91e9e708a115dd742ae58314336d4b820559a82f017e' /tmp/nard-certs-$$
cp "$apk" "$output"

#!/usr/bin/env bash
# Requires JDK 17+, Android platform 35 and Build Tools 35.0.0.
set -euo pipefail
app=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$app")
platform=${ANDROID_JAR:-${ANDROID_HOME:?}/platforms/android-35/android.jar}
tools=${BUILD_TOOLS:-${ANDROID_HOME:?}/build-tools/35.0.0}
output=${1:?Supply the release APK output path}
: "${NARD_KEYSTORE:?Supply the private keystore path}" "${NARD_PASSWORD_FILE:?Supply the private password file path}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/assets" "$work/classes"
cp "$root"/*.html "$root"/*.js "$root"/*.css "$work/assets/"
"$tools/aapt2" compile --dir "$app/res" -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest "$app/AndroidManifest.xml" -A "$work/assets" -o "$work/base.apk" "$work/res.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -bootclasspath "$platform" -d "$work/classes" "$app/src/ir/kingsfall/nard/MainActivity.java"
(cd "$work/classes" && zip -q -r "$work/classes.jar" .)
java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$platform" --output "$work" "$work/classes.jar"
(cd "$work" && zip -q base.apk classes.dex)
"$tools/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
java -jar "$tools/lib/apksigner.jar" sign --ks "$NARD_KEYSTORE" --ks-key-alias kingsfall-nard --ks-pass "file:$NARD_PASSWORD_FILE" --v4-signing-enabled false --out "$output" "$work/aligned.apk"
java -jar "$tools/lib/apksigner.jar" verify --verbose --print-certs "$output"

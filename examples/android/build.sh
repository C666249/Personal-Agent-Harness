#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out="$(realpath -m "${1:?supply a fresh output directory}")"
sdk="${ANDROID_HOME:?set ANDROID_HOME}"
build="$sdk/build-tools/36.0.0"
platform="$sdk/platforms/android-36/android.jar"
mkdir -p "$out"
mkdir "$out/assets" "$out/classes"
node scripts/bundle-webview.cjs > "$out/assets/pah.js"
cp examples/android/exercise.js "$out/assets/"
javac -encoding UTF-8 --release 11 -cp "$platform" -d "$out/classes" examples/android/Fixture.java
jar cf "$out/classes.jar" -C "$out/classes" .
"$build/d8" --min-api 30 --lib "$platform" --output "$out" "$out/classes.jar"
"$build/aapt2" link -o "$out/unsigned.apk" -I "$platform" --manifest examples/android/AndroidManifest.xml -A "$out/assets"
(cd "$out" && zip -q unsigned.apk classes.dex)
"$build/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
keytool -genkeypair -alias fixture -keystore "$out/local.jks" -keyalg RSA -validity 2 \
  -dname CN=TemporaryFixture -storepass android -keypass android
"$build/apksigner" sign --ks "$out/local.jks" --ks-pass pass:android --out "$out/fixture.apk" "$out/aligned.apk"
"$build/apksigner" verify "$out/fixture.apk"

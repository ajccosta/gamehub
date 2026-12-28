#!/usr/bin/env bash
#
# Builds the Android app: the hub's files as they are now, around a small WebView activity.
#
#   ./build.sh            out/gamehub-debug.apk, to try on your own phone or an emulator
#   ./build.sh release    out/gamehub.apk, signed with the app's own key (asks for its password)
#
# There's no Gradle and there are no libraries. It needs a JDK (17 or newer), python3, zip, and an Android
# SDK with a platform (36 or newer) and build tools. ANDROID_HOME says where the SDK is, if it isn't in the usual place.
# GAMEHUB_KEYSTORE says where the key is; it stays out of the repository (see the README).

set -euo pipefail
kind="${1:-debug}"
here="$(cd "$(dirname "$0")" && pwd)"
hub="$here/.."
out="$here/out"
work="$out/work"
min=26 target=36
key="${GAMEHUB_KEYSTORE:-$HOME/.android/gamehub.keystore}"

# What of the hub goes in the app. A new game in src/ needs nothing here.
bundle=(index.html signin.html race.html styles.css icon.svg icon-tab.svg icon.png src vendor)

fail() { echo "$*" >&2; exit 1; }
newest() { ls -d "$1"/* 2>/dev/null | sort -V | tail -1; }

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
for d in "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do [ -n "$sdk" ] || [ ! -d "$d" ] || sdk="$d"; done
[ -n "$sdk" ] || fail "No Android SDK found. Set ANDROID_HOME to one."
tools="$(newest "$sdk/build-tools")"
jar="$(newest "$sdk/platforms")/android.jar"
[ -x "$tools/aapt2" ] && [ -f "$jar" ] || fail "The SDK in $sdk needs a platform and build tools."

# Android only installs an update whose version is higher: the number of commits, which only grows.
version="${VERSION:-$(git -C "$hub" rev-list --count HEAD)}"

case "$kind" in
  debug) apk="$out/gamehub-debug.apk"; flags=(--debug-mode) ;;
  release) apk="$out/gamehub.apk"; flags=()
    [ -f "$key" ] || fail "No key at $key. The README says how to make it, once." ;;
  *) fail "usage: build.sh [debug|release]" ;;
esac

rm -rf "$work"
mkdir -p "$work"/{assets/www,res/drawable,gen,classes,dex}
for f in "${bundle[@]}"; do cp -R "$hub/$f" "$work/assets/www/"; done
find "$work/assets" -name .DS_Store -delete
cp -R "$here/res/." "$work/res/"
python3 "$here/icon.py" "$hub/icon.svg" > "$work/res/drawable/icon_front.xml"

"$tools/aapt2" compile --dir "$work/res" -o "$work/res.zip"
"$tools/aapt2" link -o "$work/app.zip" -I "$jar" --manifest "$here/AndroidManifest.xml" -A "$work/assets" --java "$work/gen" \
  --min-sdk-version "$min" --target-sdk-version "$target" --version-code "$version" --version-name "1.$version" \
  ${flags[@]+"${flags[@]}"} "$work/res.zip"
find "$here/java" "$work/gen" -name '*.java' > "$work/sources"
javac -nowarn -Xlint:-options --release 17 -classpath "$jar" -d "$work/classes" @"$work/sources"
find "$work/classes" -name '*.class' > "$work/compiled"
"$tools/d8" --release --lib "$jar" --min-api "$min" --output "$work/dex" @"$work/compiled"
(cd "$work/dex" && zip -q ../app.zip classes.dex)
"$tools/zipalign" -f 4 "$work/app.zip" "$work/aligned.apk"

if [ "$kind" = debug ]; then
  # A throwaway key, with the password every Android debug key has.
  debug="$out/debug.keystore"
  [ -f "$debug" ] || keytool -genkeypair -keystore "$debug" -storepass android -keypass android -alias debug \
    -keyalg RSA -validity 10000 -dname "CN=Game Hub debug" 2>/dev/null
  "$tools/apksigner" sign --ks "$debug" --ks-pass pass:android --out "$apk" "$work/aligned.apk"
else
  "$tools/apksigner" sign --ks "$key" --out "$apk" "$work/aligned.apk"
fi
rm -rf "$work" "$apk.idsig"
echo "$apk: version $version, $(du -h "$apk" | cut -f1)"

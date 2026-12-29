#!/usr/bin/env bash
# Builds Shughuli.apk without Android Studio (Ubuntu/Debian):
#   sudo apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-17-jdk-headless
#   ./build-apk.sh https://your-site.com        (leave the address out and the app asks on first launch)
set -euo pipefail
cd "$(dirname "$0")"
SITE="${1:-}"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf build && mkdir -p build/gen build/classes
cp -r res build/res
printf '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="site_url">%s</string></resources>\n' "$SITE" > build/res/values/site.xml
aapt package -f -m -J build/gen -S build/res -M AndroidManifest.xml -I "$JAR" --min-sdk-version 24 --target-sdk-version 34
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d build/classes build/gen/app/shughuli/R.java src/app/shughuli/MainActivity.java
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
aapt package -f -S build/res -M AndroidManifest.xml -I "$JAR" --min-sdk-version 24 --target-sdk-version 34 -F build/unsigned.apk
(cd build && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/unsigned.apk build/aligned.apk
# Keep release.keystore safe: updates must be signed with the same key.
[ -f release.keystore ] || keytool -genkeypair -keystore release.keystore -storepass "${KEYSTORE_PASS:-shughuli-test}" -keypass "${KEYSTORE_PASS:-shughuli-test}" -alias shughuli -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Shughuli"
apksigner sign --ks release.keystore --ks-pass "pass:${KEYSTORE_PASS:-shughuli-test}" --out build/Shughuli.apk build/aligned.apk
apksigner verify build/Shughuli.apk && echo "Built $(pwd)/build/Shughuli.apk"

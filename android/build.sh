#!/usr/bin/env bash
# Life Calculator Android paketi (APK).
# Depodaki web uygulamasını (index.html) APK'nın içine koyar; telefonda internetsiz çalışır.
# GitHub Actions bu dosyayı kendiliğinden çalıştırır (.github/workflows/android.yml).
set -euo pipefail
cd "$(dirname "$0")/.."

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] && [ -d "$SDK" ] || { echo "HATA: Android SDK bulunamadı (ANDROID_HOME)"; exit 1; }

# En yeni, eksiksiz build-tools klasörü
BT=""
for v in $(ls "$SDK/build-tools" | sort -rV); do
  d="$SDK/build-tools/$v"
  if [ -x "$d/aapt2" ] && [ -e "$d/d8" ] && [ -x "$d/zipalign" ] && [ -e "$d/apksigner" ]; then BT="$d"; break; fi
done
[ -n "$BT" ] || { echo "HATA: build-tools bulunamadı"; exit 1; }

# Platform (android.jar): bilinen sürümler önce, yoksa en yenisi
JAR=""
for p in android-36 android-35 android-34 $(ls "$SDK/platforms" | sort -rV); do
  if [ -f "$SDK/platforms/$p/android.jar" ]; then JAR="$SDK/platforms/$p/android.jar"; break; fi
done
[ -n "$JAR" ] || { echo "HATA: Android platformu bulunamadı"; exit 1; }

echo "build-tools: $BT"
echo "platform:    $JAR"
java -version 2>&1 | head -1

VERSION_CODE="${VERSION_CODE:-1}"
APP_VERSION="$(grep -o "APP_VERSION = '[0-9.]*'" index.html | grep -o "[0-9][0-9.]*" | head -1 || true)"
VERSION_NAME="${APP_VERSION:-1.0}.${VERSION_CODE}"
echo "sürüm:       $VERSION_NAME ($VERSION_CODE)"

OUT=build-android
rm -rf "$OUT"
mkdir -p "$OUT/assets/www/fonts" "$OUT/classes" "$OUT/dex"

# 1) Web uygulaması ve Android yazı tipleri
cp index.html manifest.webmanifest icon-*.png "$OUT/assets/www/"
cp android/fonts/*.woff "$OUT/assets/www/fonts/"
python3 android/inject_fonts.py "$OUT/assets/www/index.html" android/fonts/android-fonts.css

# 2) Kaynaklar (simge, tema) ve uygulama bildirimi
"$BT/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$JAR" \
  --manifest android/AndroidManifest.xml \
  -A "$OUT/assets" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  "$OUT/res.zip"

# 3) Kod
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR" -classpath "$JAR" \
  -d "$OUT/classes" $(find android/src -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q -X ../unsigned.apk classes.dex)

# 4) Hizalama ve imza
"$BT/zipalign" -p -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
if [ -n "${KEYSTORE:-}" ]; then
  "$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias lifecalc \
    --ks-pass env:KS_PASS --key-pass env:KS_PASS \
    --out "$OUT/Life-Calculator.apk" "$OUT/aligned.apk"
  "$BT/apksigner" verify "$OUT/Life-Calculator.apk"
else
  echo "UYARI: imza anahtarı verilmedi, APK imzasız kaldı"
  cp "$OUT/aligned.apk" "$OUT/Life-Calculator-imzasiz.apk"
fi
echo "$VERSION_NAME" > "$OUT/version.txt"
ls -l "$OUT"/*.apk
echo "Life Calculator $VERSION_NAME hazır"

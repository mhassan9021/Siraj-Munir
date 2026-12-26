set -e
# the version comes from the repo's VERSION file, so a release never ships an apk
# stamped with a stale number; versionCode is derived from it and only grows
V=$(tr -d '[:space:]' < ../VERSION)
VC=$(printf '%s' "$V" | awk -F. '{printf "%d%02d%02d", $1, $2, $3}')
BT=/tmp/btx/android-14
AJ=/tmp/sdk/platforms/android-33/android.jar
JDK=/tmp/sdkdl/jdk-17.0.13+11/bin
APP=/tmp/siraj-build/app
OUT=${1:-/tmp/dist-siraj11}
mkdir -p "$OUT"
python3 - <<PY
import re
p="AndroidManifest.xml"; s=open(p).read()
s=re.sub(r'android:versionName="[^"]*"','android:versionName="$V"',s)
s=re.sub(r'android:versionCode="[^"]*"','android:versionCode="$VC"',s)
open(p,"w").write(s)
PY
rm -rf assets/www && mkdir -p assets/www
cp -R "$APP"/. assets/www/
rm -rf build/res.zip build/app-base.apk build/classes build/dex build/unsigned.apk build/app-aligned.apk
mkdir -p build/classes build/dex
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/app-base.apk -I "$AJ" --manifest AndroidManifest.xml -R build/res.zip --auto-add-overlay -A assets
"$JDK/javac" -source 8 -target 8 -nowarn -cp "$AJ" -d build/classes $(find src -name '*.java') 2>&1 | grep -v "^Note:" || true
"$BT/d8" --lib "$AJ" --min-api 21 --output build/dex $(find build/classes -name '*.class')
cp build/app-base.apk build/unsigned.apk
(cd build/dex && zip -q ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 build/unsigned.apk build/app-aligned.apk
"$BT/apksigner" sign --ks /tmp/mimo.jks --ks-pass pass:mimomimo --key-pass pass:mimomimo --ks-key-alias mimo --out "$OUT/sirajmunir-android.apk" build/app-aligned.apk
echo APK_BUILT

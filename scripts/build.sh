#!/bin/bash
# Builds the Siraj Munir packages from this repo plus the shared Quran files in
# Mimo at the commit pinned in shared.lock.
#
#   scripts/build.sh [out-dir]        ipk + wgt (pure shell, no toolchain needed)
#
# The ipk is assembled exactly the way Mimo's scripts/build-ipk.sh assembles
# Mimo's, including the control.tar.gz member and Mimo's own mkipk.py for the ar
# header. A hand-rolled `ar rc ... debian-binary data.tar.gz` looks fine and
# transfers fine, but webOS uploads it and then fails the install with
# statusValue 268, because the package has no control member. That is what 0.1.0
# shipped. Do not hand-roll the archive.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
MIMO_REPO="${MIMO_REPO:-https://github.com/mhassan9021/Mimo-IPTV-Lg-webos-tv-.git}"
WORK="${WORK:-/tmp/siraj-build}"
OUT="${1:-$HERE/dist}"
V="$(tr -d '[:space:]' < "$HERE/VERSION")"
ID=io.byoplayer.sirajmunir
TITLE="سراج منير"
PIN="$(grep '^mimo_commit=' "$HERE/shared.lock" | cut -d= -f2)"
[ -n "$PIN" ] || { echo "shared.lock has no mimo_commit"; exit 1; }

# ---- the shared Quran files, at the pinned commit ----
rm -rf "$WORK/mimo" "$WORK/app"
git clone --quiet --no-checkout "$MIMO_REPO" "$WORK/mimo"
git -C "$WORK/mimo" checkout --quiet "$PIN"
SRC="$WORK/mimo"
mkdir -p "$WORK/app"
cp -r "$SRC/js" "$SRC/css" "$SRC/assets" "$SRC/fonts" "$SRC/quran" "$WORK/app/"
cp "$HERE/quran.html" "$WORK/app/index.html"
cp "$HERE/js/quran-shell.js" "$WORK/app/js/quran-shell.js"
# the app's own stylesheet: the look is Siraj's, the structure is Mimo's
mkdir -p "$WORK/app/css"
cp "$HERE/css/siraj.css" "$WORK/app/css/siraj.css"
# the text mushaf: our own reader, its Tanzil text and the OFL font it is set in
cp "$HERE/js/siraj-text.js" "$WORK/app/js/siraj-text.js"
cp "$HERE/js/siraj-text-data.js" "$WORK/app/js/siraj-text-data.js"
cp "$HERE/js/siraj-pages.js" "$WORK/app/js/siraj-pages.js"
cp "$HERE/js/siraj-lang.js" "$WORK/app/js/siraj-lang.js"
cp "$HERE/js/siraj-ar.js" "$WORK/app/js/siraj-ar.js"
cp "$HERE/js/siraj-prayer.js" "$WORK/app/js/siraj-prayer.js"
cp "$HERE/js/siraj-lazy.js" "$WORK/app/js/siraj-lazy.js"
# the mushaf page never sits blank: wraps the shared page renderer, does not edit it
cp "$HERE/js/siraj-pagefix.js" "$WORK/app/js/siraj-pagefix.js"
# التفسير: the panel and the two editions bundled with it
cp "$HERE/js/siraj-tafsir.js" "$WORK/app/js/siraj-tafsir.js"
cp "$HERE/js/siraj-trans.js" "$WORK/app/js/siraj-trans.js"
rm -rf "$WORK/app/translations"
cp -R "$HERE/translations" "$WORK/app/translations"
rm -rf "$WORK/app/tafsir"
cp -R "$HERE/tafsir" "$WORK/app/tafsir"
# the adhan recording, with its licence beside it
mkdir -p "$WORK/app/audio"
cp "$HERE"/audio/* "$WORK/app/audio/"
cp "$HERE/fonts/AmiriQuran-Regular.ttf" "$WORK/app/fonts/AmiriQuran-Regular.ttf"
cp "$HERE/fonts/AmiriQuran-OFL.txt" "$WORK/app/fonts/AmiriQuran-OFL.txt"
cp "$SRC/manifest.webmanifest" "$WORK/app/" 2>/dev/null || true
# ---- Siraj's own identity: the icons are ours, not Mimo's ----
# The tree comes from Mimo, whose assets carry Mimo's icon files. Every icon the
# packages show is overwritten here from branding/, so a rename can never ship
# with the previous app's logo again.
cp "$HERE/branding/icon-80.png"   "$WORK/app/assets/icon.png"
cp "$HERE/branding/icon-130.png"  "$WORK/app/assets/largeIcon.png"
cp "$HERE/branding/icon-512.png"  "$WORK/app/assets/icon512.png"
cp "$HERE/branding/icon-192.png"  "$WORK/app/assets/icon192.png"
cp "$HERE/branding/icon-192.png"  "$WORK/app/apple-touch-icon.png"
cp "$HERE/branding/favicon.ico"   "$WORK/app/assets/favicon.ico"
cp "$HERE/branding/banner.png"    "$WORK/app/assets/banner.png" 2>/dev/null || true
# ---- 0.1.24: the cover plate at the size it is drawn ----
# Mimo's quran/cover.png is 1193x1830 (8.33 MB decoded) drawn into a 369x566
# box. That one decode is the largest allocation the cover makes, and a TV under
# memory pressure drops it half-painted and then restarts the app. Our own
# 566x869 copy (1.97 MB decoded) is what ships; the shared file is not edited.
# Regenerate it with scripts/make-plate.py.
# the page asks for quran/cover.png first; that one is a 1x1 blank so the first
# request costs nothing. The plate itself is the baseline JPEG the set can
# decode, with our downscaled PNG kept beside it as the fallback.
cp "$HERE/branding/cover-stub.png" "$WORK/app/quran/cover.png"
# 0.1.25: the plate also ships as a baseline JPEG and the cover asks for it
# first (js/siraj-lazy.js): the set's decoder gave the PNG no size at all, which
# collapsed the plate to a strip. A baseline JPEG is the least demanding thing
# to decode; the PNG stays as the fallback.
cp "$HERE/branding/cover-tv.jpg"  "$WORK/app/quran/cover-tv.jpg"
cp "$HERE/branding/cover-tv.png"  "$WORK/app/quran/cover-fallback.png"
rm -rf "$WORK/app/quran/assets/qcf2" "$WORK/app/quran/assets/print" "$WORK/app/quran/pages" "$WORK/app/quran/data"
# 0.1.29: the first four pages travel in the package at the size they are drawn,
# so the first open draws with the network off instead of waiting on a fetch
mkdir -p "$WORK/app/quran/pages"
for n in 1 2 3 4; do cp "$HERE/quran/pages/$n.jpg" "$WORK/app/quran/pages/$n.jpg"; done

while read -r f h; do
  [ -z "$f" ] && continue
  got="$(sha256sum "$WORK/app/$f" | cut -d' ' -f1)"
  [ "$got" = "$h" ] || { echo "shared file changed: $f ($got != $h)"; exit 1; }
done < <(grep -v '^#' "$HERE/shared.lock" | grep -v '^mimo_commit=' | grep -v '^$')

cat > "$WORK/app/appinfo.json" <<JSON
{
  "id": "$ID",
  "version": "$V",
  "vendor": "Owner",
  "type": "web",
  "main": "index.html",
  "title": "$TITLE",
  "icon": "assets/icon.png",
  "largeIcon": "assets/largeIcon.png",
  "bgColor": "#0b0d12",
  "resolution": "1920x1080",
  "requiredACG": [],
  "disableBackHistoryAPI": true
}
JSON

mkdir -p "$OUT"

# ---- LG webOS ipk: the same steps as Mimo's scripts/build-ipk.sh ----
B="$WORK/ipk"; A="$B/usr/palm/applications/$ID"; P="$B/usr/palm/packages/$ID"
mkdir -p "$A" "$P"
cp -R "$WORK/app/." "$A/"
python3 -c "import json,sys;json.dump({'id':'$ID','version':'$V','app':'$ID'},open('$P/packageinfo.json','w'),indent=2)"
SZ=$(du -sk "$A" | cut -f1)
C="$WORK/ctl"; K="$WORK/ar"; rm -rf "$C" "$K"; mkdir -p "$C" "$K"
printf 'Package: %s\nVersion: %s\nSection: misc\nPriority: optional\nArchitecture: all\nInstalled-Size: %s\nMaintainer: Mohamed Ahmed hassan <m.hassan90n@gmail.com>\nDescription: This is a webOS application.\nwebOS-Package-Format-Version: 2\nwebOS-Packager-Version: x.y.x\n' "$ID" "$V" "$SZ" > "$C/control"
printf '2.0\n' > "$K/debian-binary"
(cd "$C" && tar czf "$K/control.tar.gz" --owner=0 --group=0 --numeric-owner control)
(cd "$B" && tar czf "$K/data.tar.gz" --owner=0 --group=0 --numeric-owner usr)
(cd "$K" && python3 "$SRC/scripts/mkipk.py" "$OUT/sirajmunir_${V}_all.ipk" debian-binary control.tar.gz data.tar.gz)

# ---- Samsung Tizen wgt: the same shape as Mimo's build-wgt.sh ----
W="$WORK/wgt"; rm -rf "$W"; mkdir -p "$W"
cp -R "$WORK/app/." "$W/"
cat > "$W/config.xml" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="http://byoplayer.io/sirajmunir" version="$V" viewmodes="maximized">
    <tizen:application id="SIRAJ01.SirajMunir" package="SIRAJ01" required_version="2.3"/>
    <content src="index.html"/>
    <feature name="http://tizen.org/feature/screen.size.normal.1080.1920"/>
    <icon src="icon.png"/>
    <name>$TITLE</name>
    <access origin="*" subdomains="true"/>
    <tizen:privilege name="http://tizen.org/privilege/internet"/>
    <tizen:category name="http://tizen.org/category/tv"/>
    <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" hwkey-event="enable"/>
</widget>
XML
cp "$HERE/branding/icon-512.png" "$W/icon.png"
(cd "$W" && zip -q -r -X "$OUT/sirajmunir-tizen-${V}.wgt" ./*)

echo "ipk: $OUT/sirajmunir_${V}_all.ipk"
echo "wgt: $OUT/sirajmunir-tizen-${V}.wgt"

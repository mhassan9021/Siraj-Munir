#!/bin/bash
# Build Siraj Munir packages from this repo + the shared Quran files in Mimo at a pinned commit.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
MIMO_REPO="${MIMO_REPO:-https://github.com/mhassan9021/Mimo-IPTV-Lg-webos-tv-.git}"
WORK="${WORK:-/tmp/siraj-build}"
PIN="$(grep '^mimo_commit=' "$HERE/shared.lock" | cut -d= -f2)"
[ -n "$PIN" ] || { echo "shared.lock has no mimo_commit"; exit 1; }
rm -rf "$WORK/mimo" "$WORK/tree"
git clone --quiet --no-checkout "$MIMO_REPO" "$WORK/mimo"
git -C "$WORK/mimo" checkout --quiet "$PIN"
SRC="$WORK/mimo"
mkdir -p "$WORK/tree"
cp -r "$SRC/js" "$SRC/css" "$SRC/assets" "$SRC/fonts" "$SRC/quran" "$WORK/tree/"
cp "$HERE/quran.html" "$WORK/tree/index.html"
cp "$HERE/js/quran-shell.js" "$WORK/tree/js/quran-shell.js"
cp "$SRC/manifest.webmanifest" "$WORK/tree/" 2>/dev/null || true
rm -rf "$WORK/tree/quran/assets/qcf2" "$WORK/tree/quran/assets/print" "$WORK/tree/quran/pages" "$WORK/tree/quran/data"
# shared files must match the lock
while read -r f h; do
  [ -z "$f" ] && continue
  got="$(sha256sum "$WORK/tree/$f" | cut -d' ' -f1)"
  [ "$got" = "$h" ] || { echo "shared file changed: $f ($got != $h)"; exit 1; }
done < <(grep -v '^#' "$HERE/shared.lock" | grep -v '^mimo_commit=' | grep -v '^$')
echo "tree ready at $WORK/tree"

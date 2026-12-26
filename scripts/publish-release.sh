#!/bin/sh
# scripts/publish-release.sh <version> <dist dir> <notes file> [tag]
# Requires GH_TOKEN, Python 3, jq and git push access to Siraj-Munir main.
# Never delete old releases or their assets: older install pages pin those URLs.
set -eu
V=${1:?version, e.g. 0.1.13}
D=${2:?dist directory holding the built files}
N=${3:?release notes file}
TAG=${4:-v$V}
REPO=mhassan9021/Siraj-Munir
: "${GH_TOKEN:?set GH_TOKEN}"
API=https://api.github.com/repos/$REPO
UP=https://uploads.github.com/repos/$REPO
PAGES=https://mhassan9021.github.io/Siraj-Munir/install.html
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
trap 'exit 1' HUP INT TERM

fail() { printf 'Release check failed: %s\n' "$*" >&2; exit 1; }
api() {
  curl -fsS --max-time "${API_TIMEOUT:-90}" -H "Authorization: Bearer $GH_TOKEN" \
    -H 'Accept: application/vnd.github+json' "$@"
}
check_links() {
  failures=0
  while IFS= read -r url; do
    # Follow the GitHub redirect and require the CDN's final 200, without
    # downloading the entire Windows zip. Range requests would return 206.
    if code=$(curl -sS -I -L --max-time 30 -o "$TMP/headers" -w '%{http_code}' "$url"); then
      printf '  %s -> %s\n' "$url" "$code"
      [ "$code" = 200 ] || failures=$((failures + 1))
    else
      printf '  %s -> request failed\n' "$url" >&2
      failures=$((failures + 1))
    fi
  done < "$1"
  [ "$failures" -eq 0 ] || fail "$failures of the four download checks failed. See URLs above."
}

[ "$(git -C "$ROOT" branch --show-current)" = main ] || fail 'check out Siraj-Munir main first'
git -C "$ROOT" diff --quiet HEAD || fail 'commit or stash tracked changes before publishing'
# Sanity-check the push target without logging a remote URL that may carry credentials.
remote=$(git -C "$ROOT" remote get-url --push origin)
case "$remote" in
  "https://github.com/$REPO"|"https://github.com/$REPO.git"|https://*@github.com/"$REPO"|https://*@github.com/"$REPO.git"|"git@github.com:$REPO"|"git@github.com:$REPO.git") ;;
  *) fail 'origin must push to Siraj-Munir' ;;
esac
sha=$(git -C "$ROOT" rev-parse HEAD)
remote_main=$(git -C "$ROOT" ls-remote --exit-code origin refs/heads/main | cut -f1)
[ "$sha" = "$remote_main" ] || fail 'push this build commit to Siraj-Munir main before publishing'
[ "$(cat "$ROOT/VERSION")" = "$V" ] || fail "VERSION does not match $V"
python3 "$ROOT/scripts/install-page.py" render "$V" "$TAG" "$ROOT/docs/install.html" > "$TMP/install.html"
python3 "$ROOT/scripts/install-page.py" links "$V" "$TAG" "$TMP/install.html" > "$TMP/links"
set -- "sirajmunir_${V}_all.ipk" "sirajmunir-tizen-${V}.wgt" sirajmunir-android.apk sirajmunir-windows-64bit-folder.zip
for n do
  [ -s "$D/$n" ] || fail "missing or empty asset $D/$n"
done

jq -n --arg tag "$TAG" --arg sha "$sha" --arg name "سراج منير $V" --rawfile notes "$N" \
  '{tag_name:$tag,target_commitish:$sha,name:$name,body:$notes,draft:true,prerelease:false,make_latest:"false"}' > "$TMP/draft.json"
api -X POST -H 'Content-Type: application/json' --data-binary "@$TMP/draft.json" "$API/releases" > "$TMP/release.json"
id=$(jq -er 'select(.draft == true) | .id | numbers' "$TMP/release.json") || fail 'GitHub did not return a draft release ID'
printf 'Draft %s created for %s.\n' "$id" "$TAG"

for n do
  API_TIMEOUT=900 api -X POST -H 'Content-Type: application/octet-stream' --data-binary "@$D/$n" \
    "$UP/releases/$id/assets?name=$n" > "$TMP/asset.json" || fail "upload failed for $n (draft $id)"
  jq -e --arg name "$n" '.state == "uploaded" and .name == $name and .size > 0' "$TMP/asset.json" > "$TMP/upload-check" \
    || fail "GitHub did not confirm upload of $n (draft $id)"
  printf '  Uploaded %s\n' "$n"
done

# Publish the new tag without moving `latest` yet. The old live page (even
# one using legacy latest/download links) stays valid during Pages deployment.
api -X PATCH -H 'Content-Type: application/json' -d '{"draft":false,"make_latest":"false"}' \
  "$API/releases/$id" > "$TMP/release.json" || fail "could not publish draft $id"
release_url=$(jq -er 'select(.draft == false) | .html_url | strings' "$TMP/release.json") || fail 'GitHub did not confirm publish'
printf 'Published %s (not latest yet).\n' "$release_url"
check_links "$TMP/links"

# Advance the install page only once the packages it names actually work.
if ! cmp -s "$TMP/install.html" "$ROOT/docs/install.html"; then
  cp "$TMP/install.html" "$ROOT/docs/install.html"
  git -C "$ROOT" add -- docs/install.html
  git -C "$ROOT" commit --only -m "Pin install downloads to $TAG" -- docs/install.html
  git -C "$ROOT" push origin HEAD:refs/heads/main || fail "could not deploy install page; $release_url is already published, not latest"
fi
printf 'Waiting for GitHub Pages to serve the install page for %s.\n' "$TAG"
attempt=0
until curl -fsS -L --max-time 15 -o "$TMP/live.html" "$PAGES?release=$TAG&check=$(date +%s)-$attempt" \
    && python3 "$ROOT/scripts/install-page.py" links "$V" "$TAG" "$TMP/live.html" > "$TMP/live-links" 2> "$TMP/page-error"; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 30 ] || fail "Pages did not serve the four $TAG links; $release_url is already published, not latest"
  sleep 10
done
printf 'Checking the four URLs on the live install page:\n'
check_links "$TMP/live-links"

api -X PATCH -H 'Content-Type: application/json' -d '{"make_latest":"true"}' \
  "$API/releases/$id" > "$TMP/release.json" || fail "install page is live, but could not promote $release_url to latest"
api "$API/releases/latest" > "$TMP/latest.json"
jq -e --arg tag "$TAG" '.tag_name == $tag' "$TMP/latest.json" > "$TMP/latest-check" || fail "GitHub latest is not $TAG"
printf 'Latest release: %s\nInstall page: %s\n' "$release_url" "$PAGES"

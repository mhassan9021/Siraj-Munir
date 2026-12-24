#!/bin/sh
# Publishes a release without a window in which the download links are dead.
#
# Why this exists: `releases/latest/download/<name>` is a redirect to
# `releases/download/<newest tag>/<name>`. Two ways to break every link people
# already have, both of which happened on 2026-12-19:
#
#   1. Creating the release as published makes it "latest" immediately, and
#      until its assets finish uploading every latest/download URL answers 404.
#      A 416 MB zip takes half a minute to upload, so the window is not small.
#   2. Deleting the previous release's assets breaks every pinned
#      `releases/download/<old tag>/...` link, and leaves the newest release as
#      the only carrier of the file names everyone was given.
#
# So: create the release as a DRAFT, upload every asset, then publish it with
# make_latest. Never delete a previous release's assets.
#
#   scripts/publish-release.sh <version> <dist dir> <notes file> [tag]
#
# Needs GH_TOKEN in the environment (the repo push token works).
set -e
V=${1:?version, e.g. 0.9.260}
D=${2:?dist directory holding the built files}
N=${3:?release notes file}
TAG=${4:-v$V}
REPO=mhassan9021/Siraj-Munir
: "${GH_TOKEN:?set GH_TOKEN}"
API=https://api.github.com/repos/$REPO
UP=https://uploads.github.com/repos/$REPO

body=$(jq -Rs . < "$N")
id=$(curl -sS -X POST -H "Authorization: token $GH_TOKEN" -H "Accept: application/vnd.github+json" \
  -d "{\"tag_name\":\"$TAG\",\"name\":\"Mimo IPTV $V\",\"body\":$body,\"draft\":true,\"prerelease\":false}" \
  "$API/releases" | jq -r .id)
[ "$id" != "null" ] || { echo "could not create the draft release" >&2; exit 1; }
echo "draft release $id created for $TAG"

for f in "$D"/sirajmunir_"$V"_all.ipk "$D"/sirajmunir-tizen-"$V".wgt "$D"/sirajmunir-android.apk \
         "$D"/sirajmunir-windows-64bit-folder.zip; do
  [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
  n=$(basename "$f")
  state=$(curl -sS -X POST -H "Authorization: token $GH_TOKEN" -H "Content-Type: application/octet-stream" \
    --data-binary "@$f" "$UP/releases/$id/assets?name=$n" | jq -r '.state // .message')
  echo "  $n -> $state"
  [ "$state" = "uploaded" ] || exit 1
done

curl -sS -X PATCH -H "Authorization: token $GH_TOKEN" -H "Accept: application/vnd.github+json" \
  -d '{"draft":false,"make_latest":"true"}' "$API/releases/$id" | jq -r '"published: \(.html_url)"'

# The install page rides on these URLs.
echo "checking the links people already have:"
for n in sirajmunir_${V}_all.ipk sirajmunir-tizen-${V}.wgt sirajmunir-android.apk sirajmunir-windows-64bit-folder.zip; do
  code=$(curl -sS -L -o /dev/null -w '%{http_code}' -r 0-0 "https://github.com/$REPO/releases/latest/download/$n")
  echo "  latest/download/$n -> $code"
  [ "$code" = "206" ] || [ "$code" = "200" ] || exit 1
done

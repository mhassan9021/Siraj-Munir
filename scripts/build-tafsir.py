#!/usr/bin/env python3
"""Turn the per-ayah tafsir source into the per-surah shards the app loads.

Source: spa5k/tafsir_api on raw.githubusercontent.com, which mirrors the
Quranic Universal Library editions. One file per surah, one item per ayah.

The app loads a surah shard when the reader opens tafsir for that surah, so a
shard is one surah and a shard's entry is one passage: consecutive ayahs whose
commentary is the same string are merged into a range [first, last, text], the
shape documented in the data FORMAT.

Bundled editions are written as .js so they load from the app package on a TV
(fetch of a local file is not reliable there); the same object is written as
.json for the editions the app fetches over HTTPS.

usage: build-tafsir.py <slug> [<slug> ...]
"""
import json, os, pathlib, sys, urllib.request

RAW = "https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/%s/%d.json"
OUT = pathlib.Path(__file__).resolve().parent.parent / "tafsir"


def shard(items):
    items = sorted(items, key=lambda x: x["ayah"])
    entries = []
    for it in items:
        a, t = it["ayah"], (it["text"] or "").strip()
        if not t:
            continue
        if entries and entries[-1][1] == a - 1 and entries[-1][2] == t:
            entries[-1][1] = a
        else:
            entries.append([a, a, t])
    return {"s": items[0]["surah"], "n": items[-1]["ayah"], "e": entries}


def build(slug, meta, bundled=True):
    d = OUT / slug
    d.mkdir(parents=True, exist_ok=True)
    ayahs = entries = nbytes = 0
    surahs = {}
    for s in range(1, 115):
        local = pathlib.Path("/home/sandbox") / slug / ("%d.json" % s)
        if local.exists():
            items = json.loads(local.read_text())
        else:
            with urllib.request.urlopen(RAW % (slug, s), timeout=60) as r:
                items = json.load(r)
        obj = shard(items)
        raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
        if bundled:
            head = ('window.SIRAJ_TF=window.SIRAJ_TF||{};window.SIRAJ_TF["%s"]='
                    'window.SIRAJ_TF["%s"]||{};window.SIRAJ_TF["%s"][%d]='
                    % (slug, slug, slug, s)).encode()
            (d / ("%d.js" % s)).write_bytes(head + raw + b";\n")
        else:
            (d / ("%d.json" % s)).write_bytes(raw)
        nbytes += len(raw)
        ayahs += len(items)
        entries += len(obj["e"])
        surahs[str(s)] = {"n": obj["n"], "entries": len(obj["e"]), "bytes": len(raw)}
    index = dict(id=slug, **meta)
    index.update(ayahs=ayahs, entries=entries, bytes=nbytes, surahs=surahs)
    (d / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    print("%-28s ayahs %d entries %d bytes %d" % (slug, ayahs, entries, nbytes))


if __name__ == "__main__":
    META = json.load(open(pathlib.Path(__file__).resolve().parent / "tafsir-meta.json"))
    for slug in sys.argv[1:]:
        build(slug, META[slug])

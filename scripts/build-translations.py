#!/usr/bin/env python3
"""Turn the QuranEnc per-ayah JSON into the per-surah shards the app loads.

Source: quranenc.com/api/v1/translation/sura/<key>/<surah>, one file per surah
per edition, saved first to a local directory (the API host has no DNS from
every build machine, quranenc.com/api/v1 does).

The Arabic text QuranEnc returns with each ayah is dropped: the app already
sets the mushaf text itself, and keeping it would double the payload.

usage: build-translations.py <key> [<key> ...]   (reads <src>/<key>/<n>.json)
"""
import json, os, pathlib, sys

SRC = pathlib.Path(os.environ.get("TR_SRC", "/tmp/tr"))
OUT = pathlib.Path(__file__).resolve().parent.parent / "translations"


def shard(items):
    entries = []
    for it in sorted(items, key=lambda x: int(x["aya"])):
        a = int(it["aya"])
        t = (it.get("translation") or "").strip()
        fn = (it.get("footnotes") or "").strip()
        if not t:
            continue
        entries.append([a, t] + ([fn] if fn else []))
    return entries


def build(key):
    d = OUT / key
    d.mkdir(parents=True, exist_ok=True)
    total = 0
    ayahs = 0
    for s in range(1, 115):
        src = SRC / key / ("%d.json" % s)
        if not src.exists():
            sys.exit("missing %s" % src)
        items = json.loads(src.read_text())["result"]
        entries = shard(items)
        raw = json.dumps({"s": s, "e": entries}, ensure_ascii=False,
                         separators=(",", ":")).encode()
        head = ('window.SIRAJ_TR=window.SIRAJ_TR||{};window.SIRAJ_TR["%s"]='
                'window.SIRAJ_TR["%s"]||{};window.SIRAJ_TR["%s"][%d]='
                % (key, key, key, s)).encode()
        (d / ("%d.js" % s)).write_bytes(head + raw + b";\n")
        total += len(raw)
        ayahs += len(entries)
    print("%-22s ayahs=%d bytes=%d" % (key, ayahs, total))


for k in sys.argv[1:]:
    build(k)

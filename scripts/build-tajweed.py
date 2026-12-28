#!/usr/bin/env python3
"""Turn quran-ws/quran-tajweed v0.4.3 into per-surah shards the reader colours.

Source files (fetched first into <src>): packages/annotations/uthmani-hafs.json,
packages/rules/rules.json, editions/hafs-quran-text.json. CC BY 4.0.

A span is [start, end, ruleIndex] over that edition's own Uthmani text, so the
colouring is only valid on that text: the reader must set the ayah from
editions/hafs-quran-text.json, not from the Tanzil text the text mushaf has
used so far. Rule index -> rule id -> hukum -> category -> topic, and the topic
is what carries the colour.

usage: build-tajweed.py   (env TJ_SRC, default /tmp/tj)
"""
import json, os, pathlib

SRC = pathlib.Path(os.environ.get("TJ_SRC", "/tmp/tj"))
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "tajweed"

ann = json.loads((SRC / "uthmani-hafs.json").read_text())
rules = json.loads((SRC / "rules.json").read_text())
text = json.loads((SRC / "hafs-quran-text.json").read_text())["ayahs"]

hukum = {h["id"]: h for h in rules["hukums"]}
cat = {c["id"]: c for c in rules["categories"]}
topics = [t["id"] for t in rules["topics"]]
rule_topic = {}
for r in rules["rules"]:
    h = hukum.get(r.get("hukum")) or {}
    c = cat.get(h.get("category")) or {}
    if c.get("topic"):
        rule_topic[r["id"]] = topics.index(c["topic"])

OUT.mkdir(exist_ok=True)
(OUT / "meta.js").write_text(
    "window.SIRAJ_TJ_TOPICS=%s;\nwindow.SIRAJ_TJ_META=%s;\n" % (
        json.dumps(topics, ensure_ascii=False),
        json.dumps({"edition": ann["edition"]["id"], "version": "0.4.3",
                    "riwayah": ann["riwayah"], "licence": "CC BY 4.0",
                    "credit": "quran-ws/quran-tajweed"}, ensure_ascii=False)),
    encoding="utf-8")

per = {}
mapped = dropped = 0
for key, spans in ann["spans"].items():
    s = int(key.split(":")[0])
    out = []
    for sp in spans:
        rid = ann["ruleIds"][sp[2]]
        t = rule_topic.get(rid)
        if t is None:
            dropped += 1
            continue
        out.append([sp[0], sp[1], t])
        mapped += 1
    if out:
        per.setdefault(s, {})[key] = out

total = 0
for s in range(1, 115):
    obj = {"s": s, "a": per.get(s, {})}
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    head = ("window.SIRAJ_TJ=window.SIRAJ_TJ||{};window.SIRAJ_TJ[%d]=" % s).encode()
    (OUT / ("%d.js" % s)).write_bytes(head + raw + b";\n")
    total += len(raw)

traw = json.dumps(text, ensure_ascii=False, separators=(",", ":")).encode()
(OUT / "text.js").write_bytes(b"window.SIRAJ_TJ_TEXT=" + traw + b";\n")
print("spans mapped=%d dropped=%d shard_bytes=%d text_bytes=%d ayahs=%d"
      % (mapped, dropped, total, len(traw), len(text)))

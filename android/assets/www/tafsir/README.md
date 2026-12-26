# Tafsir shards

One shard per surah, built by `scripts/build-tafsir.py` from the editions listed
in `scripts/tafsir-meta.json`. Each shard is one surah:

    {"s": 2, "n": 286, "e": [[1, 5, "…"], [6, 6, "…"]]}

`s` surah, `n` the last ayah in it, `e` the passages in order, each
`[firstAyah, lastAyah, text]`, sorted and non-overlapping. Look up ayah A by
finding the entry with `firstAyah <= A <= lastAyah`.

- Bundled editions ship as `<surah>.js`, which assigns the same object to
  `window.SIRAJ_TF["<id>"][<surah>]`. They load from the app package on a TV,
  where fetching a local file is not reliable.
- Editions the app fetches over HTTPS are written as `<surah>.json` and read with
  `fetch()`.
- `index.json` in each folder carries the name, author, licence, licence
  evidence, ayah and entry counts, and a per-surah size table, so the app can
  list the editions and know a shard's size before loading it.

Bundled in the package (0.1.20): `ar-tafsir-al-mukhtasar`, `ar-tafsir-as-saadi`.
Fetched on first open (0.1.21): `ar-tafsir-ibn-kathir`, `ar-tafseer-al-qurtubi`,
`ar-tafsir-al-tabari`, `ar-tafsir-al-baghawi`, `ar-tafsir-al-jalalayn`.

الجلالين has no entry for 226 ayahs; the app shows "لا يوجد تفسير لهذه الآية" for
those rather than an empty panel.

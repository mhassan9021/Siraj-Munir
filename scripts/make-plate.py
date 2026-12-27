#!/usr/bin/env python3
"""Rebuild branding/cover-tv.png from the shared mushaf cover.

The cover that ships in the packages is not the one in the Mimo tree. Mimo's
quran/cover.png is 1193x1830 RGBA (2.9 MB, 8.33 MB once decoded); the cover
screen draws it in a 369x566 box, so the TV decodes ten times the pixels it can
show. On a low-memory set that decode is the largest single allocation the app
makes, and the set can drop the image half-painted and then restart the app.

This writes our own downscaled copy at 566x869 -- 1.5x the drawn box, enough to
stay sharp when a 4K panel upscales -- into branding/. build.sh copies it over
the tree's cover.png; the shared file itself is never edited.

    python3 scripts/make-plate.py path/to/mimo/quran/cover.png
"""
import os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "quran/cover.png"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   "branding", "cover-tv.png")
SIZE = (566, 869)

im = Image.open(SRC)
if im.size == SIZE:
    print("already", SIZE); sys.exit(0)
im.resize(SIZE, Image.LANCZOS).save(OUT, optimize=True)
print("wrote", OUT, Image.open(OUT).size, os.path.getsize(OUT), "bytes")

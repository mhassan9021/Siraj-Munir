# Mushaf pages: source, edition and processing

Edition: King Fahd Complex for the Printing of the Holy Quran, Madinah.
The blue ornate "Jawamee" print, narration Hafs 'an 'Asim, 604 pages, standard
Madinah pagination.

Source: Internet Archive item `mushaf-hafs-jawamee`
(https://archive.org/details/mushaf-hafs-jawamee), 643 scanned leaves. Leaves
5 to 608 are the mushaf body, so page N is leaf N+4. Checked at page 1
(al-Fatiha), page 12 (al-Baqara 76-83), page 296 (18:21-27) and page 604
(ends 114:6). Page images were fetched at
`https://archive.org/download/mushaf-hafs-jawamee/page/n{leaf}_w3000.jpg`
(4607x6615).

Narration check: the Fatiha page reads مَالِكِ يَوْمِ الدِّينِ with the alif over
the kashida, which is the Hafs reading. This was read off the page itself, not
from the item title.

Pagination: the same 604-page standard Madinah order as the previous edition
shipped in 0.9.173, so the ayah-to-page map carried over unchanged. The printed
rosette positions do not carry over and were re-detected for this edition.

Processing: each page was resized to 1280x1830 with Lanczos and saved as JPEG,
quality 82, chroma subsampling 4:4:4, so the coloured ornament stays clean.
Pages are `pages/N.jpg` for N = 1..604. `pages/MANIFEST.sha256` lists their
hashes.

Ayah rosettes: detected per page by normalised cross-correlation against a 48x48
medallion template taken from page 296, threshold 0.45, peaks deduplicated at
18 px and restricted to the blue frame interior. Each page's marker count was
checked against its ayah count; all 604 pages match (6,236 markers). Each box was
then refined to the medallion's own bounding box. Positions live in
`js/quran-data.js` as `QURAN_POS`.

Cover: `cover.png`, leaf n2 of the same item, the flat printed title page
(not the photographed binding). Trimmed to the artwork, the white outside the
ornament is transparent, edges feathered by one pixel. Nothing is drawn on it.

Licence: the King Fahd Complex permits free use of its mushaf in personal,
government and institutional work, in print, desktop and media publishing,
websites and programs, inside and outside Saudi Arabia; only commercial paper
printing inside Saudi Arabia is reserved. See
https://qurancomplex.gov.sa/mushaf-printing

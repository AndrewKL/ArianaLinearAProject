# Prioritized improvements

Written 2026-10-04 from two inputs: the ideas doc (`/docs/ariana-project-ideas.md`
and `/docs/ariana-sources/salgarella-2025.md` on fs.andrewklong.com) and a
review of this repository at `63cc26f`. Ordered by cost against impact, cheapest
and most valuable first.

Items marked **found in review** are not in the ideas doc. Everything stated as
a fact below was checked against the code, `lineara.db`, or the built `web/dist`.

Cost: **S** is an hour or two, **M** is a day or two, **L** is a week or more.

## Summary

| # | Improvement | Cost | Source | Complete |
|---|---|---|---|---|
| 1 | Add numeral signs up into one number | S | found in review | yes |
| 2 | A `/texts/` index and a sitemap: 290 of 298 text pages have no inbound link | S | found in review | yes |
| 3 | Import Salgarella 2025, the first peer-reviewed source | S | ideas doc 3b | yes |
| 4 | Show each reading's `basis` and `notes` | S | found in review | yes |
| 5 | Give pages to faces with 2–4 signs (adds the Arkalochori axes) | S | both | yes |
| 6 | Per-page description, canonical URL and link-preview tags | S | found in review | yes |
| 7 | Show the fields the database already has: findspot, scribe, other faces, conflicts | S | both | yes |
| 8 | Home page: HT 31 panel, fix the libation list, drop the hardcoded size | S | both | yes |
| 9 | Run the web unit tests in CI | S | found in review | yes |
| 10 | Bring the docs back in line with what is deployed; settle the rights questions | S | found in review | yes |
| 11 | Glossary and per-word pages, then English lookup | M | ideas doc | yes |
| 12 | Famous-texts index driven by a `featured` list | M | ideas doc | yes |
| 13 | Markdown explainer pages (Phaistos Disc first) | M | ideas doc | no |
| 14 | KU-RO arithmetic check and the ledger layout | M | both | no |
| 15 | Global search | M | both | no |
| 16 | Map of findspots, with Linear A outside Crete | M | ideas doc | no |
| 17 | Sign chart and per-sign pages | M | both | no |
| 18 | Coverage that counts logograms and numerals | M | ideas doc | no |
| 19 | Accessibility and loading | M | found in review | no |
| 20 | Mavro Spilio ring flagship | L | ideas doc | no |
| 21 | Segmentation layers and layout fields in the schema | L | ideas doc | no |
| 22 | Sceptre, MARG and the other data gaps | L | ideas doc | no |
| 23 | Phrasebook | L | ideas doc | no |
| 24 | Hypothesis testing and decipherment experiments | L | ideas doc | no |

## Tier 1: low cost, high impact

### 1. Add numeral signs up into one number

`tokenize` in `web/src/data/queries.ts` emits one token per Aegean numeral code
point. A number is written as several signs (tens, then units), so every
multi-sign number is shown split. On the built HT 13 page, 56 renders as `50`
`6`, 27 as `20` `7`, and the KU-RO total 130 as `100` `30`.

This is a visible error on the pages that carry the strongest evidence the site
has: 352 faces contain numerals. Sum consecutive numeral tokens into one. It is
also a prerequisite for the KU-RO check (item 14). `translit_text` from the
Python side already shows `56` and `130`, so only the web tokenizer is wrong.

### 2. A `/texts/` index and a sitemap

The home page links 8 libation vessels. Of the 298 prerendered text pages, only
those 8 are linked from any other prerendered page. The other 290 are reachable
only by typing the URL or by expanding a word on another page, which loads the
database in the browser and so is invisible to crawlers. There is no
`sitemap.xml` and no `robots.txt`.

- Add a prerendered `/texts/` page listing every text page by site and object
  type, and link it from the masthead.
- Write `sitemap.xml` in `web/scripts/prerender.mjs`, which already has the
  full route list.
- Extend `web/scripts/check-dist.mjs` to fail when a text page has no inbound
  link, so this cannot regress.

The design doc already plans `/texts`. This is the single change that makes the
existing work findable.

### 3. Import Salgarella 2025

The records are written out in `/docs/ariana-sources/salgarella-2025.md`. Turn
them into `readings/salgarella-2025.json` and rebuild. It adds 8 readings (31
to 39), the first peer-reviewed source, and a third rival meaning for
JA-SA-SA-RA-ME.

Three things to handle while doing it:

- **I-JA-TI on PS Za 2.** The corpus has `ja-ti` there, preceded by an unread
  word `[?]`. A reading for `i-ja-ti` will not attach, and the build only warns
  about unattested forms, it does not fail. Either record the form as `ja-ti`
  with `source_form: "I-JA-TI"`, or accept that it stays unattached and say so
  in `notes`.
- **Role** (verb, subject, object) has no column. It goes in `notes` for now. A
  `role` field would be worth adding once a second source uses one.
- **Footnote 74** may credit the analysis to an earlier scholar. Check it and
  record it in `basis` before importing.

### 4. Show each reading's `basis` and `notes`

`readingsFor` already selects `basis` and `notes`, and they are in every page's
inlined data, but `ReadingRow` in `web/src/pages/Text.tsx` never renders them.
The design doc calls for a "What this rests on" disclosure. A `<details>`
element under each reading does it with no JavaScript.

This is the evidence behind each claim, which is the point of the site, and it
is already written for all 31 readings.

### 5. Give pages to faces with 2–4 signs

`routes()` in `web/scripts/prerender.mjs` takes faces with 5 or more signs.
Changing the threshold to 2 adds 256 pages (298 to 554). The image step in
`lineara/site.py` already collects images for faces with 2 or more signs, so
those images are copied and never used today.

The Arkalochori axes, AR Zf 1 and AR Zf 2, have 4 signs each. The ideas doc
wants them featured, and they currently have no page at all. Do this after item
2 so the new pages are linked.

### 6. Per-page description, canonical URL and link-preview tags

`web/index.html` has one `<meta name="description">` shared by every page, and
no canonical link, Open Graph or Twitter tags. Add placeholders to the template
and fill them in `prerender.mjs`, next to the title. For a text page the
description can be the id, site, object type and first line of transliteration.
Use the facsimile as the preview image where there is one.

Also, `404.html` is a copy of the home page with the home page's title. A short
real "not found" page with a link to `/texts/` is clearer.

### 7. Show the fields the database already has

`getTextPage` selects site, type, period, GORILA reference and museum number.
The corpus also holds, unused by the site:

| Field | Faces with a value |
|---|---|
| `findspot` (the room or area within the site) | 1,062 |
| `scribe` | 591 |
| `parent_object` (links the faces of one object) | 352 |
| `conflicts` (unresolved upstream disagreements) | 16 |
| `gorila_dating` | alongside `period`, in a different vocabulary |

Showing findspot and scribe is a query column and a line of JSX each.
`parent_object` gives "other faces of this object" links, for example HT 117a
to HT 117b. Showing `conflicts` covers ideas-doc item 15, and the design doc
says a doubtful value should never be silently picked.

`sign_occurrences.certain` marks 358 of 4,936 sign positions as uncertain. That
could be shown on the sign cells too, but it needs the token-to-occurrence
alignment, so it is a larger piece than the rest of this item.

### 8. Home page fixes

- **HT 31 panel.** The ideas doc proposes a "best-understood tablet" panel: 7
  of its 9 words have readings. A static panel next to the libation vessels.
- **The libation list misses libation tables.** `featuredTexts` filters on
  `type = 'stone_vessel'`. PS Za 2 has type `libation_table`, so it is left out
  of a list headed "Libation vessels".
- **Hardcoded size.** `Home.tsx` says "322 KB gzipped". The file is 361 KB now.
  `databaseBytes` in `web/src/data/browser.ts` exists for this and is never
  called. Compute the size at prerender, or remove the number.
- **State the coverage plainly.** The ideas doc notes only 47 of 403 tablets
  have any glossed word. That belongs on `/database/`, as a query.

### 9. Run the web unit tests in CI

`.github/workflows/deploy.yml` runs the Python tests, the typecheck, the build
and the smoke test, but not `npm test`. The 11 tests in `web/src/data/*.test.ts`
cover the matching logic that must agree with `lineara/signs.py`. They pass
locally. One added step.

### 10. Bring the docs in line with what is deployed

The site is live at `www.andrewklong.com/ArianaLinearAProject/`, and several
documents still describe an earlier state:

- `README.md` says "Nothing is deployed" and that publishing needs the two
  rights questions settled first.
- `docs/website-design.md` says "20 readings from 2 sources" and lists both
  rights questions as open blockers.
- `docs/data-sources.md` says the Di Mino PDF is not on `origin/main`. It is.
- `web/README.md` lists three pages; `Database.tsx` is missing, and it lists
  images as not yet built.
- The repository is still described as `linear-a-seattle`; the remote is
  `AndrewKL/ArianaLinearAProject`.

Two decisions sit behind this and are yours to make:

- **Rights.** Images marked © EFA and `web.db` with lineara.xyz's unlicensed
  text are both published. Record whether permission was obtained. If it was
  not, the fallbacks in the design doc still apply: build without images, and
  build `web.db` from SigLA-derived fields.
- **`ya-diktu-grammar-tom-di-mino.pdf`** is a third-party document with no
  licence recorded, in a public repository. Nothing in the build reads it.
  Removing it from the tree is simple; removing it from history is a rewrite
  and a force push, so that is a separate decision.

The analytics note in `web/README.md` also still stands: GA4 sets cookies and
nothing asks for consent.

## Tier 2: medium cost, high impact

### 11. Glossary and per-word pages, then English lookup

Start with what can be prerendered: a `/words/` glossary of every glossed form
(35 forms today) and one page per glossed word showing all rival meanings and
every attestation. `exploreWord` and `readingsFor` already produce that data.
Then extend to all 1,101 distinct words, and add the English search box using
the query in the ideas doc, which runs on the current `web.db`.

Word pages also fix item 2 properly: every word becomes a link between texts
that a crawler can follow.

### 12. Famous-texts index

Add a curated list (`data/featured.csv`: id, title, one-line blurb) loaded into
a `featured` table, and a home-page section driven by it. Once item 5 is done,
every piece in the ideas doc's list has a page except the sceptre. The index
replaces "the 8 longest stone vessels" as the way in.

### 13. Markdown explainer pages

`/about/` is rendered from `docs/who-were-the-minoans.md` by one hardcoded
branch in `prerender.mjs`. Generalise it to a folder of markdown pages. The
Phaistos Disc explainer is then only writing, and so are context pages for the
ring, the axes and the ink cups.

Note that `docs/data-sources.md` records the Minoans one-pager's genetics and
trade sections as resting on search summaries. Check those against the papers
before adding more prose built the same way.

### 14. KU-RO arithmetic check and the ledger layout

After item 1, the page has whole numbers. Build a `kuro_checks` table at build
time: entries, stated total, computed total, balanced or not. Show the result
on the tablet page. Keep fractions as sign labels, as the design doc requires.

The ledger table layout from the design doc is the larger half. 214 of the 298
current text pages are tablets, so it changes most of the site. The check can
ship first as a line under the text.

### 15. Global search

Design-doc phase 2 and the ideas doc agree on the shape. The pieces:

- Port the normaliser from `lineara/signs.py` to TypeScript, with tests on both
  sides. This is the real work; `explore.ts` has the key-to-display half.
- A `search_index` table built in `lineara/site.py`.
- A header box and a `/search/?q=` page.

Start with ids, transliteration and pasted Unicode. Wildcards, facets and the
sign picker can follow. Item 11's English lookup becomes one tab of it.

### 16. Map of findspots

`data/sites.csv` has coordinates for 41 of 54 sites, each with a `precision`. A
static map page needs no new data for those. The ideas doc counts 115
inscriptions outside Crete. Geocode the 13 missing sites as part of this, and
mark MARG Wa as disputed rather than plotting it as fact.

### 17. Sign chart and per-sign pages

The `signs` table has 402 rows with glyph, value, category and counts. A
`/signs/` chart and a page per sign are prerender work only. This is also the
pronunciation guide the phrasebook needs.

### 18. Coverage that counts logograms and numerals

`getDatabaseSummary` counts a word as covered only if a reading attaches.
Logograms and numerals are understood content and are ignored. Add the combined
score from ideas-doc item 21, and a derived reading status per inscription
(none, partial, full) to drive a "texts with any reading" filter on `/texts/`.

### 19. Accessibility and loading

- The Linear A font is a 121 KB TTF. The design doc specifies a WOFF2 subset.
- Glyph spans have no `lang` attribute. The design doc asks for `lab-Lina`,
  with both subtags verified first.
- Copy buttons and a Cite block are designed and not built.
- Word-level alignment highlighting is designed and not built.
- Cache the database bytes in Cache Storage, so a second visit does not
  download it again.

## Tier 3: high cost

### 20. Mavro Spilio ring flagship

KN Zf 13 already has a page: one unsegmented run and no readings. The database
counts 19 syllabic signs in it, where the ideas doc says 20; check which is
right. A sensible order:

1. Published-proposals tracker: add attributed readings. Content only.
2. Cross-corpus matcher: run every substring through the existing attestation
   query. Small once item 11 exists.
3. Segmentation enumerator, scored against attested vocabulary.
4. Spiral viewer.
5. Hypothesis gallery, which depends on item 24.

Steps 1 and 2 are cheap and make the page worth featuring. Steps 3 to 5 are the
expensive part.

### 21. Segmentation layers and layout fields

`words` holds one segmentation per face, keyed on `(inscription_id, pos)`.
Competing segmentations need a `segmentation_id` and `source_id`, and the web
queries, the `attestations` view and the tests all assume the single layer.
Layout fields (linear, spiral, circular; start point; direction) are a smaller
addition. Both must be curated here, since the upstream corpus is treated as
fixed input, so they need an overlay file in the style of `data/sites.csv`.

The same overlay mechanism covers ideas-doc items 10 and 11 (bibliography per
inscription, non-Linear-A comparanda).

### 22. Data gaps

- **Knossos sceptre.** Two rows from `old_corpus` with no site, text or signs.
  Filling them needs the publication. Until then, treat them as stubs so they
  do not appear as empty pages.
- **MARG Wa 1–26.** Review provenance, or flag as disputed.
- **Backfills.** 63 faces without a site, 241 without a period, 1,183 without a
  `word_source`, 296 signs without a confidence. Most of these are upstream
  gaps. Fix them upstream where possible, or through an overlay.

### 23. Phrasebook

Mostly a presentation of items 11, 14 and 17. Build it after those exist.

### 24. Hypothesis testing and decipherment experiments

The pluggable language-hypothesis framework, random-baseline scoring, the Luo,
Cao and Barzilay reproduction, and the sign classifier. These are research
projects. The corpus-size limit stated in the README applies: define the null
model first, since that is one of the ideas doc's own open questions.

## Suggested first pass

Items 1, 2, 4, 5 and 9 are code-only, touch a handful of files, and can ship
together. Item 3 needs the footnote check. Item 10 needs your decisions on
rights and the PDF.

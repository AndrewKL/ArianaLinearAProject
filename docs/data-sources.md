# Data sources

What this project has downloaded, what it has only read, and what it could not
get. Checked against the repository, the build database and the live site on
2026-09-20. The counts here are as of that day; the site's own
[`/database/`](../web/src/pages/Database.tsx) page recomputes its numbers on
every build and is the one to trust if they drift.

## At a glance

| Source | What it gives us | Status | Rights |
|---|---|---|---|
| Navarre-AI/linear-a | the corpus and sign inventory | **downloaded**, pinned, hash-checked | mixed: CC BY-NC-SA and CC BY |
| lineara.xyz images | facsimile drawings and photographs | **downloaded**, pinned | © École Française d'Athènes |
| Wikidata | findspot coordinates, Wikipedia titles | **queried once**, kept as `data/sites.csv` | CC0 |
| Noto Sans Linear A | the font | **downloaded** | SIL OFL 1.1 |
| Readings files | 82 proposed meanings | **hand-encoded** from the literature | ours, citing others |
| Di Mino grammar PDF | one claim tested (`*301`) | **supplied by Andrew**, kept locally, gitignored | not recorded |
| Younger's lexicon | the standard free reference | **unreachable** | n/a |
| GORILA, RILA, SigLA site | the primary publications | **not obtainable** | copyright / CC BY-NC-SA |
| Goi 2026, accounting edition | 958 claims, 8 contested questions, 32 references | **copied** into `data/accounting/` | CC BY 4.0, not peer-reviewed |

## Downloaded

### The corpus: Navarre-AI/linear-a

`lineara/fetch.py` pulls two files from
`github.com/Navarre-AI/linear-a` at commit `3a83a327505b` and refuses any file
whose SHA-256 differs from the pin.

- `corpus.json` (1.5 MB): **1,884 inscription faces**. 1,707 have Unicode
  text, 762 have per-sign data, and 701 have editorial word divisions.
- `signs.json` (273 KB): **402 signs** with occurrence counts, categories, and
  Linear B-derived sound values where one exists.

Where the faces come from, by their `sources` field: 1,025 lineara.xyz only;
627 lineara.xyz and SigLA; 99 SigLA only; 46 those two plus the older corpus;
23 lineara.xyz plus the older corpus; 60 older corpus only; 4 from RILA and
the GORILA index. 772 records carry a SigLA id.

**Licence is mixed, per Navarre's own `LICENSE-NOTICE.md`.** The 772
SigLA-derived records and `signs.json` (whose counts are computed over them)
are **CC BY-NC-SA 4.0**, so the site must stay non-commercial and carry the
SigLA credit line. The rest is CC BY 4.0. The files land in the gitignored
`data/upstream/`, so they are fetched, not redistributed by the repo.

### The images: lineara.xyz

`lineara/images.py` pulls from `github.com/mwenge/lineara.xyz` at commit
`43fe7cf1abc8`, into `data/upstream/lineara-images/`.

- On disk: **3,482 files, 141 MB**. That is the whole upstream image set, not
  only what the site needs.
- Used by the site: **1,042 images for 554 faces**, copied into
  `web/public/img/` by `site data`.
- **1,172 candidate names do not exist upstream.** They are recorded in the
  committed `data/images-absent.json`, so a warm run makes no requests.
- CI caches `data/upstream/`, keyed on both pinned commits.

These are GORILA plate material, marked © École Française d'Athènes upstream.

### Findspot coordinates: Wikidata

`data/sites.csv` has **54 sites: 41 with coordinates, 34 with an English
Wikipedia article**. Each row cites the Wikidata item it came from and says
what the point marks (`site`, `locality` or `region`). 13 sites have no
coordinates, and their map links search by name instead.

The lookup was a one-off script that lived in a scratch directory and was
**not committed**. The CSV is the record. Correcting a row and rebuilding is
the way to change it, and `load_sites` warns if the CSV and the corpus
disagree.

### The font

Noto Sans Linear A 2.000, taken from the lineara.xyz repository. See
`web/public/fonts/FONTS.md`.

## Encoded by hand

The thirteen files in `readings/` are **compiled for this repository from the
literature; none of them is a download.** Together they give 82 readings that
attach 87 forms. That covers 78 of the corpus's 1,101 distinct forms (7.1%)
and 182 of 1,740 word instances (10.5%). (Counted the way the site links them:
a reading key is a contiguous run of signs inside the word key.)

| File | Basis | Fetched from |
|---|---|---|
| `conventional.json` | interpretations most discussions start from | none; see Younger below |
| `linear-b-names.json` | Linear A words spelled like names on the Knossos tablets | none |
| `ht-31-vessels.json` | the layout of tablet HT 31, checked against this database | none |
| `salgarella-2025.json` | Salgarella's analysis of the libation formula (CUP 2025, Table 6, p. 46), a peer-reviewed source | none; encoded from Andrew's notes on his own copy. **Footnote 74 is unchecked** |
| `wola-2025.json` | *The Wor(l)ds of Linear A* (ed. Salgarella & Petrakis, AURA Supplement 15, Athens 2025, CC BY-NC-ND 4.0), ch. 2 (Davis, pp. 43-60) and ch. 6 (Nosch & Weilhartner, pp. 115-136): the offering formula, Valério's Diktaian reading, the wool logogram A 559; KU-RO from ch. 4 | the open-access PDF (nepub.lib.uoa.gr); 12 readings |
| `schumann-2026.json` | Schümann's preprint on IO Za 2 (Zenodo, CC BY 4.0) | Zenodo metadata page and an Arkeonews report; **the preprint itself was not read in full** |
| `schumann-tlza1-2026.json` | Schümann's preprint on TL Za 1 (Zenodo v1.1, 10.5281/zenodo.20698245) | the PDF; 6 readings, 1 translation |
| `schumann-prza1-2026.json` | Schümann's preprint on PR Za 1 (Zenodo v2.5, 10.5281/zenodo.20402781) | the PDF; 3 readings, 1 translation |
| `schumann-zazb3-2026.json` | Schümann's preprint on ZA Zb 3 (Zenodo v1.5, 10.5281/zenodo.20371447) | the PDF; 6 readings, 1 translation |
| `schumann-htwc3006-2026.json` | Schümann's preprint on HT Wc 3006 (Zenodo v1.0, 10.5281/zenodo.20763011) | the PDF; 2 readings, 1 translation |
| `schumann-koza1-2026.json` | Schümann's preprint on KO Za 1 (Zenodo v1.0, 10.5281/zenodo.20697918) | the PDF; 7 readings, 1 translation |
| `schumann-crzf1-2026.json` | Schümann's preprint on CR (?)Zf 1 (Zenodo v1.2, 10.5281/zenodo.20404480) | the PDF; 5 readings, 1 translation |
| `schumann-demeter-2026.json` | Schümann's preprint on I-DA-MA-TE and DA-MA-TE (Zenodo v1.3, 10.5281/zenodo.20465233) | the PDF; 2 readings, no whole-text translation |

All seven newer Schümann files are the same Zenodo series as `schumann-2026.json`:
CC BY 4.0, no peer review, one inscription each, and every gloss resting on the
author's own phonetic values (A301 as JO, AB013 as ŽA) and on comparison with
Old Lithuanian. All their readings are rated speculative.

## A third-party collection: the accounting edition (Goi 2026)

`data/accounting/` holds three files copied unmodified from Gabriele Goi,
*An accounting edition of the Linear A administrative documents*, v0.3
(preview), December 2026 (DOI <https://doi.org/10.5281/zenodo.25114361>):
`claims.csv` (958 statements scholars make about documents, each paraphrased
in English with author, short reference, pages and, where reported
second-hand, the original author), `contested.csv` (8 open questions with
their competing positions) and `sources.csv` (the full reference for each
short name it cites). **CC BY 4.0**, not peer-reviewed; the edition's
`sigla_cc-by-nc-sa/` files are not taken. `collection.json` beside them is
ours: the citation shown with every claim.

`lineara/build.py: load_accounting()` loads them into the `collections`,
`claims`, `claim_faces`, `contested`, `contested_faces` and `bibliography`
tables, resolving each document id (`HT110`) to the corpus faces it covers
(`HT 110a`, `HT 110b`). Every claim is shown with the original scholar and the
collection; the edition's typologies, totals and author counts are not used.
See `data/accounting/README.md`.

## Supplied by Andrew

- **Tom Di Mino, *Ya Diktu* grammar** (`ya-diktu-grammar-tom-di-mino.pdf`, in
  the repo root on Andrew's machine, gitignored). Used for one thing: testing its claim that `*301` is `na`.
  The claim fails against this corpus: `*301` alone stands on 239 faces and
  `na` on 14, `na` sits inside 129 words against 25 for `*301`, and six words
  contain both signs. Nothing from it is encoded as a reading.

## Read on the web, not stored

Used to check claims. Nothing from these is kept in the repo.

- Wikipedia's *Linear A* and *Minoan language* articles.
- The aiclambake.com decipherment article, reviewed for the user.
- A BMCR review of Davis (2014). It did not discuss Davis's conclusions, so it
  told us little.
- The Konosos lexicon page, which is only an index to a lexicon.
- Web searches on genetics, Aegean trade and the Keftiu texts.

**The one-pager (`who-were-the-minoans.md`) rests on search-result summaries
for its genetics and trade claims.** No genetics paper was read in full. The
Nature article was a redirect that was never followed. Treat those sections as
secondary until someone checks the papers.

## Tried and failed

- **Younger, *Linear A Texts in phonetic transcription*.** `people.ku.edu` has
  no DNS record. It failed on two separate checks on 2026-09-20 while `ku.edu`
  itself resolves. The Wayback Machine could not be fetched from this tool, so
  a cached copy was never tried by other means. Navarre's bibliography says
  its Younger snapshots sit in a **private** companion repository.
- **MDPI *Information* 15(2):73** (DOI `10.3390/info15020073`). The page and
  the PDF both return 403, including with a browser user-agent. We have the
  Semantic Scholar metadata only.
- **Wikimedia's API** rejected urllib's default User-Agent with a 403 that a
  broad `except OSError` swallowed, so every lookup silently returned nothing.
  It later rate-limited with 429. Both were fixed in the one-off lookup.

## Available upstream but never fetched

A shallow clone of Navarre's repo was read once, but only the two files above
are pinned.

- Nine GORILA index tables (`gorila_*.json`, `signs_to_gorila_index.json`).
  Navarre marks these an **open decision** on whether they stay public.
- `rila_2025_concordances.json`, `sign_301_cross_check.json`,
  `word_dedup_audit.json`, `corpus_audit_matrix.json`, `gorila_page_map.json`.
- `BIBLIOGRAPHY.md` (35 KB), the best map of what else exists, with its
  held/missing status per work.
- In the lineara.xyz repo: `commentary/` (42 pages) and `network/`.

## Not obtainable

- **GORILA and RILA.** In copyright; cited by Navarre, never included.
- **SigLA's own site** (`sigla.phis.me`). Only the data derived from it, via
  Navarre.
- **Davis, *Minoan Stone Vessels with Linear A Inscriptions*** (2014), beyond
  search summaries.

## Rights and publication: open

Recorded 2026-10-04. **The site is live and the permissions have not been
obtained.** This is a known, open question, not an oversight in the docs.

**What is live.** Checked on 2026-10-04 at
`https://www.andrewklong.com/ArianaLinearAProject/`:

- `/img/io-za-2-facsimile.jpg` returns 200: the images are published.
- `/data/web.db.gz` returns 200: the database is published.
- `/`, `/about/` and `/database/` return 200.

The repository variables `INCLUDE_IMAGES` and `PUBLISH_ALLOWED` have both been
`true` since 2026-09-20, so every push to `main` publishes both.

**What has not been obtained.**

- **The EFA's permission for the images.** The photographs and facsimile
  drawings are GORILA plate material, marked © École Française d'Athènes.
- **lineara.xyz's permission for the Unicode text** in `web.db`, which carries
  no licence. The upstream Navarre dataset declines to redistribute it.

**The ways to close it**, from `website-design.md`:

- Ask the EFA and lineara.xyz.
- For the images: unset `INCLUDE_IMAGES`, which builds the site without them
  and changes nothing else, or use SigLA's tracings (CC BY-NC-SA) where they
  cover the same object.
- For the database: build `web.db` from the SigLA-derived fields only, which
  covers the 762 faces that have per-sign data.

**The Di Mino PDF** (`ya-diktu-grammar-tom-di-mino.pdf`, 446 KB) is a
third-party document with no licence recorded. It was committed in `a289412`
and pushed, so it was public on `origin/main`. It was removed from the tree on
2026-10-04 and is now gitignored. **It is still in the git history** and can
be retrieved from the public repository; removing it from there would mean
rewriting history and force-pushing `main`, which has not been done.

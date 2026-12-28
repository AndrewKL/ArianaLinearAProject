"""Build lineara.db from the pinned upstream corpus plus the readings/*.json files."""

import csv
import json
import sqlite3
from pathlib import Path

from . import fetch as upstream
from .signs import SignTable, key_len

ROOT = upstream.ROOT
DB_PATH = ROOT / "lineara.db"
READINGS_DIR = ROOT / "readings"
SITES_CSV = ROOT / "data" / "sites.csv"
FEATURED_CSV = ROOT / "data" / "featured.csv"
ACCOUNTING_DIR = ROOT / "data" / "accounting"
COLLECTION_JSON = "collection.json"
ACCOUNTING_CSV = "claims.csv"
CONTESTED_CSV = "contested.csv"
BIBLIOGRAPHY_CSV = "sources.csv"
FIRST_HAND = ("yes", "no", "ours")

CONFIDENCE = ("established", "widely-accepted", "debated", "speculative")
# What a site's point marks: the excavated site, the settlement it lies in, or
# only the island or region. Shown to the reader, never silently rounded off.
PRECISION = ("site", "locality", "region")

SCHEMA = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE signs (
    id TEXT PRIMARY KEY,          -- GORILA siglum: AB08, A301, AB120 ...
    glyph TEXT,                   -- Unicode character, when one exists
    codepoint TEXT,
    phonetic TEXT,                -- Linear B-derived sound value, where one is conventional
    translit TEXT,                -- phonetic, else *NNN
    category TEXT,                -- syllabogram, logogram, fraction, ligature ...
    primary_reading TEXT,         -- logogram label, e.g. AB120/GRA
    linear_b TEXT,
    occurrences INTEGER,
    documents INTEGER,
    confidence TEXT
);

-- One row per inscribed face, as in the upstream corpus.
CREATE TABLE inscriptions (
    id TEXT PRIMARY KEY,          -- 'IO Za 2', 'HT 115a'
    site TEXT, type TEXT, period TEXT, findspot TEXT, scribe TEXT,
    parent_object TEXT,
    gorila_ref TEXT, gorila_dating TEXT, museum_inventory TEXT,
    unicode_text TEXT,
    translit_text TEXT,           -- rendered from unicode_text by this project
    word_source TEXT,             -- who segmented `words`: sigla | lineara
    sources TEXT,                 -- JSON list of upstream sources
    conflicts TEXT,               -- JSON: unresolved rival values upstream
    raw TEXT                      -- the full upstream record, JSON
);

-- Where the objects were found. The corpus names a site but gives no
-- position, so these coordinates are curated here: see data/sites.csv.
CREATE TABLE sites (
    name TEXT PRIMARY KEY,        -- exactly as inscriptions.site
    label TEXT,                   -- display name, the usual English one
    region TEXT,                  -- Crete, Cyclades, Peloponnese ...
    lat REAL, lon REAL,           -- null where no position is recorded
    precision TEXT,               -- site | locality | region
    wikidata TEXT,                -- the Q-id the position was taken from
    wikipedia TEXT,               -- English Wikipedia article title, where there is one
    note TEXT
);

-- The texts the website leads with, curated here: see data/featured.csv.
-- A choice about presentation, never a claim about the text.
CREATE TABLE featured (
    inscription_id TEXT PRIMARY KEY REFERENCES inscriptions(id),
    sort INTEGER,                 -- order in the file
    title TEXT,                   -- the name the object goes by
    blurb TEXT                    -- what it is and why it is worth reading
);

-- Editorial word divisions, as the upstream source gives them.
CREATE TABLE words (
    inscription_id TEXT REFERENCES inscriptions(id),
    pos INTEGER,
    form TEXT,                    -- as written by the source
    key TEXT,                     -- sign-id key (see signs.py)
    n_signs INTEGER,
    PRIMARY KEY (inscription_id, pos)
);
CREATE INDEX words_key ON words(key);

-- Mechanical segmentation of unicode_text: maximal runs of syllabic signs.
-- Covers the ~1,000 records that have Unicode text but no editorial words.
CREATE TABLE runs (
    inscription_id TEXT REFERENCES inscriptions(id),
    pos INTEGER,
    line INTEGER,
    key TEXT,
    n_signs INTEGER,
    PRIMARY KEY (inscription_id, pos)
);
CREATE INDEX runs_key ON runs(key);

-- Per-position sign data from SigLA.
CREATE TABLE sign_occurrences (
    inscription_id TEXT REFERENCES inscriptions(id),
    n INTEGER,
    sign_id TEXT,
    role TEXT,
    reading TEXT,
    certain INTEGER,
    PRIMARY KEY (inscription_id, n)
);
CREATE INDEX sign_occ_sign ON sign_occurrences(sign_id);

-- Who proposed a reading.
CREATE TABLE sources (
    id TEXT PRIMARY KEY,
    author TEXT, year INTEGER, date TEXT, title TEXT, url TEXT,
    label TEXT,                   -- short attribution shown beside a reading;
                                  -- required when several compilations coexist
    kind TEXT,                    -- preprint, article, book, compilation ...
    peer_reviewed INTEGER,        -- 1, 0, or NULL when not applicable
    reported_by TEXT,
    notes TEXT,
    file TEXT
);

-- Proposed meanings. Competing claims are separate rows; nothing is overwritten.
CREATE TABLE readings (
    id INTEGER PRIMARY KEY,
    source_id TEXT REFERENCES sources(id),
    form TEXT,                    -- normalised display form of the target
    key TEXT,
    source_form TEXT,             -- how the source itself writes it, if different
    gloss TEXT,
    kind TEXT,                    -- lexical, theonym, toponym, accounting, formula ...
    confidence TEXT CHECK (confidence IN ('established','widely-accepted','debated','speculative')),
    proposed_on TEXT,             -- inscription the claim was made about, if any
    basis TEXT,                   -- the evidence offered
    notes TEXT
);

-- A proposed rendering of a whole text, as opposed to a per-word gloss.
-- Kept apart because the claim is of a different kind: it depends on the
-- source's own segmentation and on any restorations it makes.
CREATE TABLE translations (
    id INTEGER PRIMARY KEY,
    source_id TEXT REFERENCES sources(id),
    inscription_id TEXT REFERENCES inscriptions(id),
    text TEXT,
    notes TEXT
);
CREATE INDEX translations_inscription ON translations(inscription_id);

-- Every form a reading applies to: its own plus any declared variants.
CREATE TABLE reading_forms (
    reading_id INTEGER REFERENCES readings(id),
    key TEXT,
    form TEXT,
    PRIMARY KEY (reading_id, key)
);
CREATE INDEX reading_forms_key ON reading_forms(key);

-- A scholarly collection we take claims from: who compiled it and how to cite
-- it. Each claim is attributed to the collection and to the scholar whose
-- claim it is; both names go on the page.
CREATE TABLE collections (
    id TEXT PRIMARY KEY,          -- goi-2026-accounting
    author TEXT NOT NULL,
    title TEXT NOT NULL,
    version TEXT,
    year INTEGER,
    date TEXT,
    url TEXT,                     -- DOI link
    doi TEXT,
    licence TEXT,
    peer_reviewed INTEGER,        -- 1, 0, or NULL when not applicable
    note TEXT
);

-- Scholars' statements about a document, paraphrased and collected in an
-- edition. `collection_id` is the collection; `author`, `short_ref` and
-- `pages` are the original scholar; `via` names the original author when the
-- claim is reported second-hand. Not a reading: no gloss, no confidence.
CREATE TABLE claims (
    id INTEGER PRIMARY KEY,
    collection_id TEXT NOT NULL REFERENCES collections(id),
    doc_id TEXT NOT NULL,         -- the collection's document id (HT110 ...)
    author TEXT NOT NULL,
    short_ref TEXT NOT NULL,      -- as the collection cites it (Montecchi 2012)
    pages TEXT,                   -- page(s) in that work
    via TEXT,                     -- original author, when reported by someone else
    topic TEXT NOT NULL,          -- classifies, metrology, totals, interpretation ...
    paraphrase TEXT NOT NULL,     -- the collection's English paraphrase
    first_hand TEXT NOT NULL CHECK (first_hand IN ('yes','no','ours')),
    collection_point TEXT         -- the collection's own numbered note
);
CREATE INDEX claims_doc ON claims(doc_id);

-- The corpus faces a claim's document id stands for. A document may cover
-- more than one face (HT110 -> HT 110a, HT 110b).
CREATE TABLE claim_faces (
    claim_id INTEGER NOT NULL REFERENCES claims(id),
    inscription_id TEXT NOT NULL REFERENCES inscriptions(id),
    PRIMARY KEY (claim_id, inscription_id)
);
CREATE INDEX claim_faces_inscription ON claim_faces(inscription_id);

-- Questions the sources leave open, as the collection records them: the
-- competing positions, each with its source, and the documents affected.
CREATE TABLE contested (
    issue_id TEXT PRIMARY KEY,
    collection_id TEXT NOT NULL REFERENCES collections(id),
    sort INTEGER,                 -- order in the collection's file
    question TEXT NOT NULL,
    positions TEXT NOT NULL,
    sources TEXT NOT NULL
);
CREATE TABLE contested_faces (
    issue_id TEXT NOT NULL REFERENCES contested(issue_id),
    inscription_id TEXT NOT NULL REFERENCES inscriptions(id),
    PRIMARY KEY (issue_id, inscription_id)
);
CREATE INDEX contested_faces_inscription ON contested_faces(inscription_id);

-- The collection's bibliography: the short references its claims and
-- contested questions cite, with the full reference and where to read it.
CREATE TABLE bibliography (
    collection_id TEXT NOT NULL REFERENCES collections(id),
    short_ref TEXT NOT NULL,
    full_ref TEXT,
    url TEXT,
    licence_note TEXT,
    PRIMARY KEY (collection_id, short_ref)
);

-- Editorial words and mechanical runs in one place, with site/type for context.
CREATE VIEW attestations AS
    SELECT 'word' AS layer, w.inscription_id, w.pos, w.key, w.n_signs,
           i.site, i.type, i.period
    FROM words w JOIN inscriptions i ON i.id = w.inscription_id
    UNION ALL
    SELECT 'run', r.inscription_id, r.pos, r.key, r.n_signs, i.site, i.type, i.period
    FROM runs r JOIN inscriptions i ON i.id = r.inscription_id;
"""


class ReadingsError(Exception):
    pass


class AccountingError(Exception):
    pass


def load_corpus(conn, corpus, signs):
    for sid, e in sorted(signs.entries.items()):
        glyph = e.get("unicode")
        conn.execute(
            "INSERT INTO signs VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (sid, glyph, e.get("unicode_codepoint") or ("U+%04X" % ord(glyph) if glyph else None),
             e.get("phonetic"), signs.translit(sid), e.get("category"), e.get("primary_reading"),
             e.get("linear_b"), e.get("occurrences"), e.get("documents"), e.get("confidence")))

    for iid, r in sorted(corpus.items()):
        text = r.get("unicode_text") or ""
        conn.execute(
            "INSERT INTO inscriptions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (iid, r.get("site") or None, r.get("type") or None, r.get("period") or None,
             r.get("findspot"), r.get("scribe"), r.get("parent_object"),
             r.get("gorila_ref"), r.get("gorila_dating"), r.get("museum_inventory"),
             text or None, signs.render(text) if text else None, r.get("word_source"),
             json.dumps(r.get("sources", [])), json.dumps(r["conflicts"], ensure_ascii=False)
             if r.get("conflicts") else None, json.dumps(r, ensure_ascii=False)))

        for pos, form in enumerate(r.get("words") or []):
            key = signs.key_from_form(form)
            conn.execute("INSERT INTO words VALUES (?,?,?,?,?)", (iid, pos, form, key, key_len(key)))

        for pos, (line, toks) in enumerate(signs.runs(text)):
            key = signs.key_from_tokens(toks)
            conn.execute("INSERT INTO runs VALUES (?,?,?,?,?)", (iid, pos, line, key, len(toks)))

        for s in r.get("signs") or []:
            conn.execute("INSERT INTO sign_occurrences VALUES (?,?,?,?,?,?)",
                         (iid, s.get("n"), s.get("type"), s.get("role"), s.get("reading"),
                          None if s.get("certain") is None else int(bool(s["certain"]))))


def load_sites(conn, path=SITES_CSV, warn=print):
    """Load the curated findspot gazetteer.

    The upstream corpus names a site ('Iouktas') and sometimes a findspot
    within it ('Portico 11 and Room 13'), but never a position. data/sites.csv
    supplies one per site name, each cited to the Wikidata item it came from,
    with `precision` saying what the point actually marks. Rows with no
    coordinates are still loaded: the site keeps its display name and region,
    and the website falls back to a search by name.
    """
    if not Path(path).exists():
        warn("no gazetteer at %s; sites will have no coordinates" % path)
        return 0
    used = {row[0] for row in conn.execute(
        "SELECT DISTINCT site FROM inscriptions WHERE site IS NOT NULL")}
    seen, n = set(), 0
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            name = (row.get("site") or "").strip()
            if not name or name.startswith("#"):
                continue
            if name in seen:
                raise SystemExit("%s: duplicate site %r" % (path, name))
            seen.add(name)
            if name not in used:
                warn("%s: %r is not a site in the corpus" % (path, name))
            lat, lon = (row.get("lat") or "").strip(), (row.get("lon") or "").strip()
            precision = (row.get("precision") or "").strip() or None
            if (lat == "") != (lon == ""):
                raise SystemExit("%s: %r has only one of lat/lon" % (path, name))
            if lat and precision not in PRECISION:
                raise SystemExit("%s: %r has precision %r, expected one of %s"
                                 % (path, name, precision, ", ".join(PRECISION)))
            conn.execute("INSERT INTO sites VALUES (?,?,?,?,?,?,?,?,?)", (
                name, (row.get("label") or "").strip() or name,
                (row.get("region") or "").strip() or None,
                float(lat) if lat else None, float(lon) if lon else None,
                precision if lat else None,
                (row.get("wikidata") or "").strip() or None,
                (row.get("wikipedia") or "").strip() or None,
                (row.get("note") or "").strip() or None))
            n += 1
    missing = sorted(used - seen)
    if missing:
        warn("%s: no entry for %d corpus site(s): %s" % (path, len(missing), ", ".join(missing)))
    return n


def load_featured(conn, path=FEATURED_CSV, warn=print):
    """Load the curated list of texts the website leads with.

    data/featured.csv names faces by their corpus id, in the order they are to
    be shown, each with a title and a blurb. A face listed here gets a page
    even when it is shorter than the usual cut-off, so it has to have text:
    an id the corpus does not know, a face with nothing on it, a repeated id
    or a missing title or blurb stops the build.
    """
    if not Path(path).exists():
        warn("no featured list at %s; the site will have none" % path)
        return 0
    with_text = {row[0]: bool(row[1]) for row in conn.execute(
        "SELECT id, unicode_text FROM inscriptions")}
    seen = set()
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            iid = (row.get("id") or "").strip()
            if not iid or iid.startswith("#"):
                continue
            title, blurb = (row.get("title") or "").strip(), (row.get("blurb") or "").strip()
            if iid not in with_text:
                raise SystemExit("%s: %r is not an inscription id" % (path, iid))
            if not with_text[iid]:
                raise SystemExit("%s: %r has no text to show" % (path, iid))
            if iid in seen:
                raise SystemExit("%s: %r is listed twice" % (path, iid))
            if not title or not blurb:
                raise SystemExit("%s: %r needs both a title and a blurb" % (path, iid))
            conn.execute("INSERT INTO featured VALUES (?,?,?,?)", (iid, len(seen), title, blurb))
            seen.add(iid)
    return len(seen)


def load_readings(conn, signs, readings_dir=READINGS_DIR, warn=print):
    known_ids = {row[0] for row in conn.execute("SELECT id FROM inscriptions")}
    attested = {row[0] for row in conn.execute("SELECT DISTINCT key FROM attestations")}
    n = 0
    for path in sorted(Path(readings_dir).glob("*.json")):
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
        src = doc.get("source") or {}
        where = path.name
        for field in ("id", "author", "title", "kind"):
            if not src.get(field):
                raise ReadingsError("%s: source.%s is required" % (where, field))
        pr = src.get("peer_reviewed")
        conn.execute("INSERT INTO sources VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                     (src["id"], src["author"], src.get("year"), src.get("date"), src["title"],
                      src.get("url"), src.get("label"), src["kind"],
                      None if pr is None else int(bool(pr)),
                      src.get("reported_by"), src.get("notes"), path.name))

        for i, tr in enumerate(doc.get("translations") or []):
            loc = "%s translations[%d]" % (where, i)
            for field in ("inscription", "text"):
                if not tr.get(field):
                    raise ReadingsError("%s: %s is required" % (loc, field))
            if tr["inscription"] not in known_ids:
                raise ReadingsError("%s: inscription %r is not in the corpus" % (loc, tr["inscription"]))
            conn.execute(
                "INSERT INTO translations (source_id, inscription_id, text, notes) VALUES (?,?,?,?)",
                (src["id"], tr["inscription"], tr["text"], tr.get("notes")))

        for i, rd in enumerate(doc.get("readings") or []):
            loc = "%s readings[%d]" % (where, i)
            for field in ("form", "gloss", "kind", "confidence"):
                if not rd.get(field):
                    raise ReadingsError("%s: %s is required" % (loc, field))
            if rd["confidence"] not in CONFIDENCE:
                raise ReadingsError("%s: confidence must be one of %s" % (loc, ", ".join(CONFIDENCE)))
            if rd.get("proposed_on") and rd["proposed_on"] not in known_ids:
                raise ReadingsError("%s: proposed_on %r is not an inscription id" % (loc, rd["proposed_on"]))

            key = signs.key_from_form(rd["form"])
            if "x:" in key or "?" in key.split(" "):
                raise ReadingsError("%s: %r has tokens that are not signs (%s)" % (loc, rd["form"], key))
            cur = conn.execute(
                "INSERT INTO readings (source_id, form, key, source_form, gloss, kind, confidence,"
                " proposed_on, basis, notes) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (src["id"], signs.display(key), key, rd.get("source_form"), rd["gloss"], rd["kind"],
                 rd["confidence"], rd.get("proposed_on"), rd.get("basis"), rd.get("notes")))
            rid = cur.lastrowid
            for form in [rd["form"]] + list(rd.get("variants") or []):
                vkey = signs.key_from_form(form)
                conn.execute("INSERT OR IGNORE INTO reading_forms VALUES (?,?,?)",
                             (rid, vkey, signs.display(vkey)))
                if not any(vkey == a or (" %s " % vkey) in (" %s " % a) for a in attested):
                    warn("note: %s: %s is not attested in the corpus" % (loc, signs.display(vkey)))
            n += 1
    return n


def doc_faces(doc_id, by_norm):
    """The corpus faces a collection document id stands for.

    The collection writes document ids without spaces (HT110, HT123+124); the
    corpus writes face ids with them and often per face (HT 123+124a). An id
    matches when only the spaces differ, or when the face continues it with
    lowercase letters (HT110 -> HT 110a, HT 110b).
    """
    key = doc_id.replace(" ", "")
    if key in by_norm:
        return by_norm[key]
    return sorted(iid for norm, ids in by_norm.items()
                  if norm.startswith(key) and norm[len(key):].islower()
                  and norm[len(key):].isalpha() for iid in ids)


def load_accounting(conn, directory=ACCOUNTING_DIR, warn=print):
    """Load the claims and contested questions of a scholarly collection.

    The files in data/accounting/ are copied from the edition (see the README
    there): its own paraphrase of what each scholar says about a document,
    the questions it leaves open, and its bibliography. Every claim is kept
    with the collection and the original scholar; its document id is resolved
    to the corpus faces. Nothing here is a reading: no gloss, no confidence.
    """
    directory = Path(directory)
    meta_path = directory / COLLECTION_JSON
    if not meta_path.exists():
        warn("no accounting collection at %s; none will be shown" % directory)
        return 0
    with open(meta_path, encoding="utf-8") as f:
        col = json.load(f)
    for field in ("id", "author", "title"):
        if not col.get(field):
            raise AccountingError("%s: %s is required" % (meta_path.name, field))
    if conn.execute("SELECT 1 FROM collections WHERE id = ?", (col["id"],)).fetchone():
        raise AccountingError("collection %r is already loaded" % col["id"])
    pr = col.get("peer_reviewed")
    conn.execute("INSERT INTO collections VALUES (?,?,?,?,?,?,?,?,?,?,?)", (
        col["id"], col["author"], col["title"], col.get("version"), col.get("year"),
        col.get("date"), col.get("url"), col.get("doi"), col.get("licence"),
        None if pr is None else int(bool(pr)), col.get("note")))

    by_norm = {}
    for (iid,) in conn.execute("SELECT id FROM inscriptions"):
        by_norm.setdefault(iid.replace(" ", ""), []).append(iid)

    n_claims = 0
    with open(directory / ACCOUNTING_CSV, newline="", encoding="utf-8") as f:
        for lineno, row in enumerate(csv.DictReader(f), start=2):
            where = "%s line %d" % (ACCOUNTING_CSV, lineno)
            doc_id = (row.get("doc_id") or "").strip()
            author = (row.get("author") or "").strip()
            short_ref = (row.get("short_ref") or "").strip()
            topic = (row.get("topic") or "").strip()
            paraphrase = (row.get("paraphrase_en") or "").strip()
            first_hand = (row.get("first_hand") or "").strip()
            for name, value in (("doc_id", doc_id), ("author", author), ("short_ref", short_ref),
                                ("topic", topic), ("paraphrase_en", paraphrase),
                                ("first_hand", first_hand)):
                if not value:
                    raise AccountingError("%s: %s is required" % (where, name))
            if first_hand not in FIRST_HAND:
                raise AccountingError("%s: first_hand %r is not one of %s"
                                      % (where, first_hand, ", ".join(FIRST_HAND)))
            faces = doc_faces(doc_id, by_norm)
            if not faces:
                raise AccountingError("%s: document %r matches no inscription" % (where, doc_id))
            cur = conn.execute(
                "INSERT INTO claims (collection_id, doc_id, author, short_ref, pages, via,"
                " topic, paraphrase, first_hand, collection_point) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (col["id"], doc_id, author, short_ref,
                 (row.get("pages") or "").strip() or None,
                 (row.get("via") or "").strip() or None,
                 topic, paraphrase, first_hand,
                 (row.get("our_point") or "").strip() or None))
            cid = cur.lastrowid
            for iid in faces:
                conn.execute("INSERT INTO claim_faces VALUES (?,?)", (cid, iid))
            n_claims += 1

    n_issues = 0
    with open(directory / CONTESTED_CSV, newline="", encoding="utf-8") as f:
        for lineno, row in enumerate(csv.DictReader(f), start=2):
            where = "%s line %d" % (CONTESTED_CSV, lineno)
            issue = (row.get("issue_id") or "").strip()
            if not issue:
                raise AccountingError("%s: issue_id is required" % where)
            for name in ("question", "positions", "sources"):
                if not (row.get(name) or "").strip():
                    raise AccountingError("%s: %s is required" % (where, name))
            if conn.execute("SELECT 1 FROM contested WHERE issue_id = ?", (issue,)).fetchone():
                raise AccountingError("%s: duplicate issue_id %r" % (where, issue))
            documents = (row.get("documents") or "").strip()
            faces = []
            for part in documents.split(";"):
                token = part.strip().split(" ")[0] if part.strip() else ""
                if token:
                    faces.extend(doc_faces(token, by_norm))
            if not faces:
                raise AccountingError("%s: no document in %r matches an inscription"
                                      % (where, documents))
            conn.execute("INSERT INTO contested VALUES (?,?,?,?,?,?)",
                         (issue, col["id"], n_issues, row["question"].strip(),
                          row["positions"].strip(), row["sources"].strip()))
            for iid in sorted(set(faces)):
                conn.execute("INSERT INTO contested_faces VALUES (?,?)", (issue, iid))
            n_issues += 1

    bib_path = directory / BIBLIOGRAPHY_CSV
    if bib_path.exists():
        with open(bib_path, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                short = (row.get("short_ref") or "").strip()
                if not short:
                    continue
                conn.execute(
                    "INSERT INTO bibliography VALUES (?,?,?,?,?)",
                    (col["id"], short, (row.get("full_ref") or "").strip() or None,
                     (row.get("doi_or_url") or "").strip() or None,
                     (row.get("licence_note") or "").strip() or None))
    return n_claims + n_issues


def build(db_path=DB_PATH, log=print):
    data_dir = upstream.fetch(log=log)
    signs = SignTable.load(data_dir / "signs.json")
    with open(data_dir / "corpus.json", encoding="utf-8") as f:
        corpus = json.load(f)

    tmp = Path(str(db_path) + ".tmp")
    if tmp.exists():
        tmp.unlink()
    conn = sqlite3.connect(str(tmp))
    try:
        conn.executescript(SCHEMA)
        conn.executemany("INSERT INTO meta VALUES (?,?)", [
            ("upstream", "https://github.com/%s" % upstream.REPO),
            ("upstream_commit", upstream.COMMIT),
        ])
        load_corpus(conn, corpus, signs)
        load_sites(conn, warn=log)
        load_featured(conn, warn=log)
        load_readings(conn, signs, warn=log)
        n_accounting = load_accounting(conn, warn=log)
        conn.commit()
    finally:
        conn.close()
    tmp.replace(db_path)

    conn = sqlite3.connect(str(db_path))
    counts = {t: conn.execute("SELECT count(*) FROM %s" % t).fetchone()[0]
              for t in ("inscriptions", "words", "runs", "sign_occurrences", "signs", "sources",
                        "readings", "translations", "claims", "contested")}
    conn.close()
    log("built %s: %s (%d accounting rows)" % (
        Path(db_path).name, ", ".join("%d %s" % (v, k) for k, v in counts.items()), n_accounting))
    return db_path

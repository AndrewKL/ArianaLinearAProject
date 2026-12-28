import csv
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from lineara import build as builder
from lineara import site
from lineara.signs import SignTable, contains, sign_edit_distance

# A few real entries from signs.json, enough to exercise the tokenizer offline.
ENTRIES = {
    "AB08": {"phonetic": "a", "category": "syllabogram", "unicode": "\U00010607"},
    "AB59": {"phonetic": "ta", "category": "syllabogram", "unicode": "\U00010633"},
    "AB28": {"phonetic": "i", "category": "syllabogram", "unicode": "\U0001061A"},
    "AB28b": {"phonetic": None, "category": "syllabogram", "unicode": "\U0001061A"},
    "A301": {"phonetic": None, "category": "syllabogram", "unicode": "\U00010655"},
    "AB54": {"phonetic": "wa", "category": "syllabogram", "unicode": "\U0001062E"},
    "AB57": {"phonetic": "ja", "category": "syllabogram", "unicode": "\U00010631"},
    "AB79": {"phonetic": "zu", "category": "syllabogram", "unicode": "\U00010640"},
    "AB81": {"phonetic": "ku", "category": "syllabogram", "unicode": "\U0001063C"},
    "AB02": {"phonetic": "ro", "category": "syllabogram", "unicode": "\U00010601"},
    "AB120": {"phonetic": None, "category": "logogram", "unicode": "\U00010649",
              "primary_reading": "AB120/GRA"},
}
ATAI = "\U00010607\U00010633\U0001061A\U00010655\U0001062E\U00010631"  # A-TA-I-*301-WA-JA
KURO = "\U0001063C\U00010601"                                            # KU-RO
DIVIDER, MARK, TEN = "\U00010101", "\U0001076B", "\U00010110"


class SignTableTest(unittest.TestCase):
    def setUp(self):
        self.s = SignTable(ENTRIES)

    def test_spellings_and_unicode_share_a_key(self):
        key = "AB08 AB59 AB28 A301 AB54 AB57"
        self.assertEqual(self.s.key_from_form("a-ta-i-*301-wa-ja"), key)
        self.assertEqual(self.s.key_from_form("A-TA-I-A301-WA-JA"), key)  # SigLA style
        self.assertEqual(self.s.key_from_text(ATAI), key)
        self.assertEqual(self.s.key_from_form("*79"), self.s.key_from_form("zu"))

    def test_variant_glyph_prefers_base_sign(self):
        self.assertEqual(self.s.by_glyph["\U0001061A"], "AB28")

    def test_non_signs_in_forms(self):
        self.assertEqual(self.s.key_from_form("a-[?]"), "AB08 ?")
        self.assertEqual(self.s.key_from_form("ku-ro-vin"), "AB81 AB02 x:vin")

    def test_display(self):
        self.assertEqual(self.s.display(self.s.key_from_text(ATAI)), "A-TA-I-*301-WA-JA")

    def test_render(self):
        text = ATAI + DIVIDER + KURO + TEN + "\U00010108" + "\n" + "\U00010649"
        self.assertEqual(self.s.render(text), "a-ta-i-*301-wa-ja · ku-ro 12\nAB120/GRA")

    def test_damage_mark_does_not_split_runs(self):
        runs = list(self.s.runs(KURO[0] + MARK + KURO[1]))
        self.assertEqual([self.s.key_from_tokens(t) for _, t in runs], ["AB81 AB02"])

    def test_runs_split_at_dividers_numbers_logograms_lines(self):
        text = ATAI + DIVIDER + KURO + TEN + KURO + "\U00010649" + KURO + "\n" + KURO
        runs = [(line, self.s.key_from_tokens(t)) for line, t in self.s.runs(text)]
        self.assertEqual([k for _, k in runs], [self.s.key_from_text(ATAI)] + ["AB81 AB02"] * 4)
        self.assertEqual(runs[-1][0], 1)

    def test_contains_whole_signs_only(self):
        self.assertTrue(contains("AB81 AB02", "AB81"))
        self.assertFalse(contains("AB81 AB02", "AB8"))

    def test_edit_distance(self):
        self.assertEqual(sign_edit_distance("A B C", "A B C"), 0)
        self.assertEqual(sign_edit_distance("J A B C", "A B C"), 1)
        self.assertEqual(sign_edit_distance("A B C", "A X C"), 1)


class ReadingsValidationTest(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript(builder.SCHEMA)
        self.conn.execute("INSERT INTO inscriptions (id) VALUES ('HT 13')")
        self.conn.execute("INSERT INTO words VALUES ('HT 13', 0, 'ku-ro', 'AB81 AB02', 2)")
        self.signs = SignTable(ENTRIES)
        self.dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.dir.cleanup()

    def load(self, readings, source=None):
        doc = {"source": source or {"id": "t", "author": "A. Author", "title": "T", "kind": "article"},
               "readings": readings}
        Path(self.dir.name, "t.json").write_text(json.dumps(doc), encoding="utf-8")
        notes = []
        n = builder.load_readings(self.conn, self.signs, self.dir.name, warn=notes.append)
        return n, notes

    def test_valid_reading_loads_with_variants(self):
        n, notes = self.load([{"form": "ku-ro", "variants": ["zu-ro"], "gloss": "total",
                               "kind": "accounting", "confidence": "widely-accepted",
                               "proposed_on": "HT 13"}])
        self.assertEqual(n, 1)
        keys = {k for (k,) in self.conn.execute("SELECT key FROM reading_forms")}
        self.assertEqual(keys, {"AB81 AB02", "AB79 AB02"})
        self.assertEqual(len(notes), 1)  # zu-ro is not attested

    def test_rejects_bad_confidence(self):
        with self.assertRaises(builder.ReadingsError):
            self.load([{"form": "ku-ro", "gloss": "x", "kind": "k", "confidence": "certain"}])

    def test_rejects_unknown_inscription(self):
        with self.assertRaises(builder.ReadingsError):
            self.load([{"form": "ku-ro", "gloss": "x", "kind": "k", "confidence": "debated",
                        "proposed_on": "HT 9999"}])

    def test_translation_loads_and_is_kept_apart_from_readings(self):
        doc = {"source": {"id": "t", "author": "A. Author", "title": "T", "kind": "preprint"},
               "translations": [{"inscription": "HT 13", "text": "a whole-text proposal"}],
               "readings": []}
        Path(self.dir.name, "t.json").write_text(json.dumps(doc), encoding="utf-8")
        builder.load_readings(self.conn, self.signs, self.dir.name, warn=lambda _m: None)
        rows = self.conn.execute("SELECT inscription_id, text FROM translations").fetchall()
        self.assertEqual(rows, [("HT 13", "a whole-text proposal")])
        self.assertEqual(self.conn.execute("SELECT count(*) FROM readings").fetchone()[0], 0)

    def test_rejects_translation_for_unknown_inscription(self):
        doc = {"source": {"id": "t", "author": "A", "title": "T", "kind": "preprint"},
               "translations": [{"inscription": "HT 9999", "text": "x"}]}
        Path(self.dir.name, "t.json").write_text(json.dumps(doc), encoding="utf-8")
        with self.assertRaises(builder.ReadingsError):
            builder.load_readings(self.conn, self.signs, self.dir.name, warn=lambda _m: None)

    def test_rejects_unresolvable_form(self):
        with self.assertRaises(builder.ReadingsError):
            self.load([{"form": "ku-vin", "gloss": "x", "kind": "k", "confidence": "debated"}])


class GazetteerTest(unittest.TestCase):
    """The findspot coordinates are curated, so the loader has to police them."""

    HEADER = "site,label,region,lat,lon,precision,wikidata,note\n"

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript(builder.SCHEMA)
        self.conn.execute("INSERT INTO inscriptions (id, site) VALUES ('IO Za 2', 'Iouktas')")
        self.dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.dir.cleanup()

    def load(self, body):
        path = Path(self.dir.name, "sites.csv")
        path.write_text(self.HEADER + body, encoding="utf-8")
        notes = []
        n = builder.load_sites(self.conn, path, warn=notes.append)
        return n, notes

    def test_loads_a_located_site(self):
        n, notes = self.load("Iouktas,Mount Juktas,Crete,35.2467,25.1556,site,Q1349103,\n")
        self.assertEqual((n, notes), (1, []))
        row = self.conn.execute(
            "SELECT label, region, lat, lon, precision, wikidata FROM sites").fetchone()
        self.assertEqual(row[:3], ("Mount Juktas", "Crete", 35.2467))
        self.assertEqual(row[4:], ("site", "Q1349103"))

    def test_a_site_may_have_no_coordinates(self):
        n, _ = self.load("Iouktas,Mount Juktas,Crete,,,,,not located\n")
        self.assertEqual(n, 1)
        self.assertEqual(
            self.conn.execute("SELECT lat, lon, precision FROM sites").fetchone(),
            (None, None, None))

    def test_rejects_half_a_coordinate(self):
        with self.assertRaises(SystemExit):
            self.load("Iouktas,Mount Juktas,Crete,35.2467,,site,,\n")

    def test_rejects_unknown_precision(self):
        with self.assertRaises(SystemExit):
            self.load("Iouktas,Mount Juktas,Crete,35.2467,25.1556,exact,,\n")

    def test_rejects_a_duplicate_site(self):
        with self.assertRaises(SystemExit):
            self.load("Iouktas,Mount Juktas,Crete,,,,,\nIouktas,Juktas,Crete,,,,,\n")

    def test_warns_about_both_directions_of_mismatch(self):
        _, notes = self.load("Atlantis,Atlantis,,,,,,\n")
        self.assertTrue(any("not a site in the corpus" in note for note in notes))
        self.assertTrue(any("Iouktas" in note for note in notes))

    def test_the_repository_gazetteer_covers_the_corpus(self):
        """The shipped file must name every site the corpus uses, located or not."""
        if not builder.DB_PATH.exists():
            self.skipTest("no database; run python3 -m lineara build")
        conn = sqlite3.connect(str(builder.DB_PATH))
        try:
            missing = conn.execute(
                """SELECT DISTINCT i.site FROM inscriptions i
                    LEFT JOIN sites s ON s.name = i.site
                    WHERE i.site IS NOT NULL AND s.name IS NULL""").fetchall()
        finally:
            conn.close()
        self.assertEqual(missing, [])


class SlugTest(unittest.TestCase):
    def test_plain_ids(self):
        self.assertEqual(site.slugify("IO Za 2"), "io-za-2")
        self.assertEqual(site.slugify("HT 123+124a"), "ht-123-124a")
        self.assertEqual(site.slugify("AP Za <3>"), "ap-za-3")
        self.assertEqual(site.slugify("HT Wa 1019\u03b1"), "ht-wa-1019a")

    def test_collisions_both_get_a_suffix(self):
        m = site.slugs_for(["HT 154", "HT 154.", "IO Za 2"])
        self.assertEqual(m["IO Za 2"], "io-za-2")
        self.assertNotEqual(m["HT 154"], m["HT 154."])
        self.assertTrue(m["HT 154"].startswith("ht-154-"))
        self.assertTrue(m["HT 154."].startswith("ht-154-"))

    def test_slugs_do_not_depend_on_order_or_neighbours(self):
        a = site.slugs_for(["HT 154", "HT 154.", "IO Za 2"])
        b = site.slugs_for(["IO Za 2", "HT 154.", "HT 154"])
        self.assertEqual(a, b)
        # Adding an unrelated id must not move an existing slug.
        c = site.slugs_for(["HT 154", "HT 154.", "IO Za 2", "ZA 15"])
        self.assertEqual(a["HT 154"], c["HT 154"])

    def test_slugs_are_unique_across_the_corpus(self):
        ids = ["HT 154", "HT 154.", "HT 154a", "HT 154a.", "IO Za 2"]
        self.assertEqual(len(set(site.slugs_for(ids).values())), len(ids))


class ImageNameTest(unittest.TestCase):
    def test_candidate_names_try_drawing_then_photograph(self):
        from lineara import images
        self.assertEqual(images.candidate_names("IOZa2"), [
            "IOZa2-Facsimile.jpg", "IOZa2-Facsimile.png",
            "IOZa2-Inscription.jpg", "IOZa2-Inscription.png"])

    def test_url_escapes_ids_with_punctuation(self):
        from lineara import images
        url = images._url("APZa<3>-Facsimile.jpg")
        self.assertIn("APZa%3C3%3E-Facsimile.jpg", url)
        self.assertIn(images.COMMIT, url)


class AbsentImageCacheTest(unittest.TestCase):
    """Most candidate image names do not exist upstream. We must ask only once."""

    def setUp(self):
        from lineara import images
        self.images = images
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name, "images-absent.json")

    def tearDown(self):
        self.dir.cleanup()

    def test_round_trips_the_names(self):
        self.images.save_absent({"b.jpg", "a.jpg"}, self.path, "deadbeef")
        self.assertEqual(self.images.load_absent(self.path, "deadbeef"), {"a.jpg", "b.jpg"})

    def test_a_different_pin_invalidates_the_cache(self):
        """A name absent at one commit says nothing about another."""
        self.images.save_absent({"a.jpg"}, self.path, "deadbeef")
        self.assertEqual(self.images.load_absent(self.path, "cafe1234"), set())

    def test_a_missing_or_corrupt_file_is_not_fatal(self):
        self.assertEqual(self.images.load_absent(self.path, "deadbeef"), set())
        self.path.write_text("{not json", encoding="utf-8")
        self.assertEqual(self.images.load_absent(self.path, "deadbeef"), set())

    def test_known_absent_names_are_never_requested_again(self):
        images = self.images
        asked = []

        def fake_download(name, dest, force):
            asked.append(name)
            return "missing" if name.endswith(".png") else "new"

        original_download, original_wanted = images._download, images.wanted
        images._download = fake_download
        images.wanted = lambda *_a, **_k: ["IOZa2"]
        try:
            dest = Path(self.dir.name, "img")
            images.fetch(dest=dest, log=lambda _m: None, absent_path=self.path)
            first = len(asked)
            self.assertEqual(first, 4)  # two stems, two suffixes

            asked.clear()
            images.fetch(dest=dest, log=lambda _m: None, absent_path=self.path)
            # The two .png names 404'd, so only the two .jpg names are asked again.
            self.assertEqual(sorted(asked), ["IOZa2-Facsimile.jpg", "IOZa2-Inscription.jpg"])
        finally:
            images._download, images.wanted = original_download, original_wanted


class FeaturedTest(unittest.TestCase):
    HEADER = "id,title,blurb\n"

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript(builder.SCHEMA)
        self.conn.execute("INSERT INTO inscriptions (id, unicode_text) VALUES ('IO Za 2', 'x')")
        self.conn.execute("INSERT INTO inscriptions (id, unicode_text) VALUES ('HT 13', 'y')")
        self.conn.execute("INSERT INTO inscriptions (id) VALUES ('KN Blank')")
        self.dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.dir.cleanup()

    def load(self, body):
        path = Path(self.dir.name, "featured.csv")
        path.write_text(self.HEADER + body, encoding="utf-8")
        return builder.load_featured(self.conn, path, warn=lambda _m: None)

    def test_keeps_the_order_of_the_file(self):
        n = self.load('# a comment\nHT 13,A tablet,"Adds up, to 130."\nIO Za 2,A table,Formula.\n')
        self.assertEqual(n, 2)
        self.assertEqual(
            self.conn.execute("SELECT inscription_id, title, blurb FROM featured ORDER BY sort").fetchall(),
            [("HT 13", "A tablet", "Adds up, to 130."), ("IO Za 2", "A table", "Formula.")])

    def test_rejects_an_unknown_id(self):
        with self.assertRaises(SystemExit):
            self.load("IO Za 99,A table,Formula.\n")

    def test_rejects_a_face_with_no_text(self):
        with self.assertRaises(SystemExit):
            self.load("KN Blank,A blank,Nothing on it.\n")

    def test_rejects_a_repeat(self):
        with self.assertRaises(SystemExit):
            self.load("HT 13,A tablet,One.\nHT 13,A tablet,Two.\n")

    def test_rejects_a_missing_blurb(self):
        with self.assertRaises(SystemExit):
            self.load("HT 13,A tablet,\n")

    def test_a_missing_file_is_not_fatal(self):
        self.assertEqual(builder.load_featured(
            self.conn, Path(self.dir.name, "none.csv"), warn=lambda _m: None), 0)


class AccountingTest(unittest.TestCase):
    """The accounting collection's claims and contested questions.

    Each claim must keep both attributions — the collection and the scholar —
    and the document id the collection uses must resolve to corpus faces.
    """

    COLLECTION = {"id": "c", "author": "A. Collector", "title": "A collection",
                  "version": "0.1", "year": 2026, "url": "https://example.org/x",
                  "licence": "CC BY 4.0", "peer_reviewed": False}
    CLAIM = {"doc_id": "HT110", "author": "M. Scholar", "short_ref": "Scholar 2012",
             "pages": "p. 15", "via": "", "topic": "totals",
             "paraphrase_en": "A paraphrase.", "first_hand": "yes", "our_point": "7"}
    ISSUE = {"issue_id": "I_one", "question": "Which value?",
             "positions": "1/5 (Scholar 2012) vs 1/6 (Other 2014)",
             "documents": "HT110; HT13 and all documents like it",
             "sources": "Scholar 2012; Other 2014"}
    BIB = {"short_ref": "Scholar 2012", "full_ref": "Scholar, M. (2012), A Book.",
           "doi_or_url": "https://example.org/book", "access": "", "read_by_us": "",
           "licence_note": "cited, not reproduced"}

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name)
        self.fresh()

    def tearDown(self):
        self.dir.cleanup()

    def fresh(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript(builder.SCHEMA)
        for iid in ("HT 13", "HT 110a", "HT 110b", "HT 123+124a"):
            self.conn.execute("INSERT INTO inscriptions (id) VALUES (?)", (iid,))

    def write(self, name, rows, fields):
        with open(self.path / name, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            for row in rows:
                w.writerow(row)

    def load(self, claims=None, issues=None, collection=None, bib=None):
        self.fresh()
        (self.path / "collection.json").write_text(
            json.dumps(collection if collection is not None else self.COLLECTION), encoding="utf-8")
        self.write("claims.csv", claims if claims is not None else [self.CLAIM],
                   list(self.CLAIM) + ["paraphrase_it", "origin"])
        self.write("contested.csv", issues if issues is not None else [self.ISSUE],
                   list(self.ISSUE))
        self.write("sources.csv", bib if bib is not None else [self.BIB], list(self.BIB))
        notes = []
        n = builder.load_accounting(self.conn, self.path, warn=notes.append)
        return n, notes

    def test_a_claim_loads_with_both_attributions_and_its_faces(self):
        n, _ = self.load()
        self.assertEqual(n, 2)  # one claim and one contested question
        row = self.conn.execute(
            "SELECT collection_id, doc_id, author, short_ref, pages, topic, paraphrase, first_hand"
            " FROM claims").fetchone()
        self.assertEqual(row, ("c", "HT110", "M. Scholar", "Scholar 2012", "p. 15",
                               "totals", "A paraphrase.", "yes"))
        faces = [r[0] for r in self.conn.execute(
            "SELECT inscription_id FROM claim_faces ORDER BY inscription_id")]
        self.assertEqual(faces, ["HT 110a", "HT 110b"])
        col = self.conn.execute("SELECT author, url, licence, peer_reviewed FROM collections").fetchone()
        self.assertEqual(col, ("A. Collector", "https://example.org/x", "CC BY 4.0", 0))

    def test_a_via_credit_is_kept(self):
        claim = dict(self.CLAIM, via="First Author 1950")
        self.load(claims=[claim])
        self.assertEqual(self.conn.execute("SELECT via FROM claims").fetchone()[0],
                         "First Author 1950")

    def test_rejects_an_unknown_document(self):
        with self.assertRaises(builder.AccountingError):
            self.load(claims=[dict(self.CLAIM, doc_id="HT9999")])

    def test_rejects_a_bad_first_hand_flag(self):
        with self.assertRaises(builder.AccountingError):
            self.load(claims=[dict(self.CLAIM, first_hand="maybe")])

    def test_rejects_a_claim_without_a_paraphrase_or_author(self):
        for field in ("paraphrase_en", "author", "short_ref", "topic", "doc_id"):
            with self.assertRaises(builder.AccountingError):
                self.load(claims=[dict(self.CLAIM, **{field: ""})])

    def test_contested_question_resolves_documents_from_free_text(self):
        self.load()
        row = self.conn.execute("SELECT question, positions, sources FROM contested").fetchone()
        self.assertEqual(row[0], "Which value?")
        faces = [r[0] for r in self.conn.execute(
            "SELECT inscription_id FROM contested_faces ORDER BY inscription_id")]
        self.assertEqual(faces, ["HT 110a", "HT 110b", "HT 13"])

    def test_rejects_a_duplicate_issue(self):
        with self.assertRaises(builder.AccountingError):
            self.load(issues=[self.ISSUE, self.ISSUE])

    def test_rejects_an_issue_with_no_known_document(self):
        with self.assertRaises(builder.AccountingError):
            self.load(issues=[dict(self.ISSUE, documents="nowhere")])

    def test_bibliography_loads(self):
        self.load()
        row = self.conn.execute("SELECT short_ref, full_ref, url FROM bibliography").fetchone()
        self.assertEqual(row, ("Scholar 2012", "Scholar, M. (2012), A Book.",
                               "https://example.org/book"))

    def test_a_missing_collection_is_not_fatal(self):
        self.assertEqual(builder.load_accounting(
            self.conn, self.path / "none", warn=lambda _m: None), 0)


@unittest.skipUnless(builder.DB_PATH.exists(), "run `python3 -m lineara build` first")
class AccountingDataTest(unittest.TestCase):
    """The shipped collection: every claim and question reaches a face."""

    @classmethod
    def setUpClass(cls):
        cls.conn = sqlite3.connect(str(builder.DB_PATH))

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()

    def test_every_claim_is_attributed_and_reaches_a_face(self):
        total = self.conn.execute("SELECT count(*) FROM claims").fetchone()[0]
        self.assertGreaterEqual(total, 950)
        orphan = self.conn.execute(
            """SELECT count(*) FROM claims c WHERE NOT EXISTS
                 (SELECT 1 FROM claim_faces f WHERE f.claim_id = c.id)""").fetchone()[0]
        self.assertEqual(orphan, 0)
        # Both attributions are present on every row: the collection and the
        # original scholar's reference.
        missing = self.conn.execute(
            """SELECT count(*) FROM claims c
                LEFT JOIN collections col ON col.id = c.collection_id
                WHERE col.id IS NULL OR c.author = '' OR c.short_ref = ''""").fetchone()[0]
        self.assertEqual(missing, 0)

    def test_every_contested_question_has_faces_and_a_collection(self):
        issues = self.conn.execute("SELECT count(*) FROM contested").fetchone()[0]
        self.assertGreaterEqual(issues, 8)
        bare = self.conn.execute(
            """SELECT count(*) FROM contested k WHERE NOT EXISTS
                 (SELECT 1 FROM contested_faces f WHERE f.issue_id = k.issue_id)""").fetchone()[0]
        self.assertEqual(bare, 0)


@unittest.skipUnless(builder.DB_PATH.exists(), "run `python3 -m lineara build` first")
class CorpusTest(unittest.TestCase):
    """Checks against the built database."""

    @classmethod
    def setUpClass(cls):
        cls.conn = sqlite3.connect(str(builder.DB_PATH))
        cls.signs = SignTable.from_db(cls.conn)

    def keys(self, table, iid):
        return [k for (k,) in self.conn.execute(
            "SELECT key FROM %s WHERE inscription_id = ? ORDER BY pos" % table, (iid,))]

    def test_io_za_2_runs_match_editorial_words(self):
        words = self.keys("words", "IO Za 2")
        self.assertEqual([self.signs.display(k) for k in words], [
            "A-TA-I-*301-WA-JA", "JA-DI-KI-TU", "JA-SA-SA-RA-ME", "U-NA-KA-NA-SI",
            "I-PI-NA-MA", "SI-RU-TE", "TA-NA-RA-TE-U-TI-NU"])
        # The mechanical layer agrees, plus the trailing I-DA[...] fragment.
        self.assertEqual(self.keys("runs", "IO Za 2"), words + ["AB28"])

    def test_ht_13_ku_ro_is_the_sum(self):
        text = self.conn.execute("SELECT translit_text FROM inscriptions WHERE id='HT 13'").fetchone()[0]
        self.assertIn("ku-ro 130", text)

    def test_every_reading_form_is_attested(self):
        rows = self.conn.execute(
            """SELECT r.form FROM readings r WHERE NOT EXISTS (
                 SELECT 1 FROM attestations a
                 WHERE instr(' ' || a.key || ' ', ' ' || r.key || ' ') > 0)""").fetchall()
        self.assertEqual(rows, [])

    def test_upstream_words_mostly_resolve_to_signs(self):
        total, clean = self.conn.execute(
            "SELECT count(*), sum(key NOT LIKE '%x:%') FROM words").fetchone()
        self.assertGreater(clean / total, 0.97)


if __name__ == "__main__":
    unittest.main()

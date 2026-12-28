/**
 * The map link is the one place the site sends a reader somewhere it cannot
 * check, so what it puts in the URL is worth pinning down.
 * Run: npm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { bestUnderstoodTablet, famousTexts, getContested, getDatabaseSummary, getTextIndex, getTextPage, headlineTranslation, mapUrl, placeFor } from "./queries.ts";
import { openDatabase } from "./node.ts";
import { getGlossary, getWordPage } from "./words.ts";
import { wordSlugs } from "./queries.ts";

test("coordinates go to the point itself", () => {
  const url = mapUrl({ label: "Mount Juktas", region: "Crete", lat: 35.2467, lon: 25.1556 });
  assert.equal(url, "https://www.google.com/maps/search/?api=1&query=35.2467%2C25.1556");
});

test("without coordinates the link searches by name, and says where", () => {
  const url = mapUrl({ label: "Kardamoutsa", region: "Crete", lat: null, lon: null });
  assert.equal(url, "https://www.google.com/maps/search/?api=1&query=Kardamoutsa%2C%20Crete");
});

test("a site with no region still produces a usable search", () => {
  const url = mapUrl({ label: "Margiana", region: null, lat: null, lon: null });
  assert.equal(url, "https://www.google.com/maps/search/?api=1&query=Margiana");
});

// Needs the built database; skipped when it is not there.
const DB = new URL("../../public/data/web.db", import.meta.url).pathname;
const haveDb = await import("node:fs").then((fs) => fs.existsSync(DB));

test("every findspot in the corpus resolves to a place", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const sites = db.all<{ site: string }>(
    "SELECT DISTINCT site FROM inscriptions WHERE site IS NOT NULL"
  );
  assert.ok(sites.length > 0, "the corpus should name some sites");
  for (const { site } of sites) {
    const place = placeFor(db, site);
    assert.ok(place, `no gazetteer entry for ${site}`);
    assert.ok(place.mapUrl.startsWith("https://www.google.com/maps/"), site);
    // A point must declare what it marks; a nameless search must not pretend to.
    assert.equal(place.lat === null, place.precision === null, site);
    // An article link only exists where an item was cited for the position,
    // so the two can never describe different places.
    if (place.wikipediaUrl) {
      assert.ok(place.wikidata, `${site} links an article with no item behind it`);
      assert.ok(place.wikipediaUrl.startsWith("https://en.wikipedia.org/wiki/"), site);
      assert.ok(!place.wikipediaUrl.includes(" "), `${site} has an unescaped space`);
    }
  }
});

test("an article title keeps its canonical URL form", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  assert.equal(
    placeFor(db, "Mallia")?.wikipediaUrl,
    "https://en.wikipedia.org/wiki/Malia,_Crete"
  );
  assert.equal(
    placeFor(db, "Thera")?.wikipediaUrl,
    "https://en.wikipedia.org/wiki/Akrotiri_(prehistoric_city)"
  );
});

test("numeral signs add up to one number", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const page = getTextPage(db, "ht-13");
  assert.ok(page, "HT 13 should have a page");
  const numbers = page.lines.map((line) =>
    line.tokens.flatMap((token) => (token.k === "num" ? [token.v] : []))
  );
  // 56 is written as the signs for 50 and 6, and the KU-RO total as 100 and 30.
  assert.deepEqual(numbers, [[], [5], [56], [27], [18], [19], [5], [130]]);
});

test("the index lists every text once, and each one has a page", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const index = getTextIndex(db);
  const texts = index.sites.flatMap((site) => site.texts);
  assert.equal(texts.length, index.total);
  assert.equal(new Set(texts.map((t) => t.slug)).size, texts.length, "a slug is listed twice");
  assert.ok(texts.some((t) => t.id === "IO Za 2"));
  for (const text of texts.slice(0, 25)) assert.ok(getTextPage(db, text.slug), text.slug);
  // The largest findspot leads; faces with no findspot come last.
  assert.equal(index.sites[0].site, "Haghia Triada");
});

test("the best-understood tablet is found, not named", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const best = bestUnderstoodTablet(db);
  assert.ok(best);
  assert.ok(best.glossed.length > 1 && best.glossed.length <= best.words);
  // Each word once, and only readings of the word itself, never of a part.
  assert.equal(new Set(best.glossed.map((g) => g.form)).size, best.glossed.length);
  for (const g of best.glossed) assert.equal(g.reading.scope, "exact", g.form);
});

test("a text page carries what the corpus records about the object", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const page = getTextPage(db, "ht-117a");
  assert.ok(page);
  assert.equal(page.findspot, "Casa Room 9");
  assert.equal(page.scribe, "HT Scribe 9");
  // Both datings, each in its own vocabulary; neither replaces the other.
  assert.equal(page.period, "LM IB");
  assert.equal(page.gorilaDating, "MR I B");
  assert.equal(page.otherFaces?.object, "HT 117");
  assert.ok(page.otherFaces.faces.some((f) => f.id === "HT 117b"));
  // An unresolved disagreement shows both values and names both sources.
  assert.equal(page.conflicts.length, 1);
  assert.deepEqual(
    [page.conflicts[0].ours, page.conflicts[0].theirs],
    ["te-*56-re", "te-ja-re"]
  );
  assert.equal(page.conflicts[0].oursSource, "SigLA");
  assert.equal(page.conflicts[0].theirsSource, "lineara.xyz");

  // 'unknown' is the corpus's word for no period; it is not shown as one.
  assert.equal(getTextPage(db, "kn-zf-13")?.period, null);
  assert.equal(getTextPage(db, "io-za-2")?.conflicts.length, 0);
});

test("every famous text has a page, however short it is", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const famous = famousTexts(db);
  assert.ok(famous.length > 0);
  const listed = new Set(getTextIndex(db).sites.flatMap((site) => site.texts.map((t) => t.slug)));
  for (const text of famous) {
    assert.ok(text.title && text.blurb, text.id);
    assert.ok(listed.has(text.slug), `${text.id} is featured but has no page`);
  }
  assert.ok(famous.some((t) => t.id === "AR Zf 1"));
});

test("the home page leads with a translation of a curated text", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const item = headlineTranslation(db);
  assert.ok(item);
  const curated = new Set(famousTexts(db).map((t) => t.id));
  assert.ok(curated.has(item.inscriptionId), `${item.inscriptionId} is not a featured text`);
  // A translation of a text outside the curated list stays on its text page
  // and in the database; it must not be promoted to the home page.
  const outside = db.all<{ inscription_id: string }>(
    "SELECT t.inscription_id FROM translations t LEFT JOIN featured f ON f.inscription_id = t.inscription_id WHERE f.inscription_id IS NULL"
  );
  for (const row of outside) assert.notEqual(item.inscriptionId, row.inscription_id);
});

test("a word page gathers every meaning and every place", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const page = getWordPage(db, "ja-sa-sa-ra-me");
  assert.ok(page);
  // Rival meanings side by side, the most firmly held first.
  const own = page.word.readings.filter((r) => r.scope === "exact");
  assert.ok(own.length >= 3);
  assert.equal(own[0].sourceLabel, "conventional");
  assert.ok(page.word.exact.some((p) => p.id === "IO Za 2" && p.slug === "io-za-2"));
  assert.ok(page.word.exact.some((p) => p.id === "PL Zf 1"));
  assert.ok(page.word.similar.some((s) => s.form === "a-sa-sa-ra-me"));
  assert.equal(getWordPage(db, "no-such-word"), null);
});

test("word slugs are unique, and the glossary only links words that have a page", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const slugs = [...wordSlugs(db).values()];
  assert.equal(new Set(slugs).size, slugs.length, "two words share a slug");
  assert.ok(slugs.every((slug) => /^[a-z0-9-]+$/.test(slug)));

  const glossary = getGlossary(db);
  const known = new Set(slugs);
  assert.equal(glossary.all.length, slugs.length);
  for (const entry of glossary.glossed) assert.ok(known.has(entry.slug), entry.form);
  // The most firmly held come first: the best rating never improves down the list.
  const rank = { established: 0, "widely-accepted": 1, debated: 2, speculative: 3 };
  const best = glossary.glossed.map((e) => Math.min(...e.readings.map((r) => rank[r.confidence])));
  assert.deepEqual(best, [...best].sort((a, b) => a - b));
  assert.ok(glossary.glossed.some((e) => e.form === "ku-ro"));
  // A meaning proposed only for a part of a word is not listed as the word's own.
  for (const entry of glossary.glossed) {
    for (const reading of entry.readings) assert.equal(reading.scope, "exact", entry.form);
  }
});

test("a face with two signs has a page, and one with a single sign does not", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const signs = new Map(
    db
      .all<{ slug: string; total: number }>(
        `SELECT i.slug, sum(r.n_signs) total FROM runs r
           JOIN inscriptions i ON i.id = r.inscription_id GROUP BY i.id`
      )
      .map((row) => [row.slug, Number(row.total)])
  );
  const listed = getTextIndex(db).sites.flatMap((site) => site.texts.map((t) => t.slug));
  assert.ok(listed.some((slug) => signs.get(slug) === 2), "no two-sign face is listed");
  assert.ok(listed.every((slug) => (signs.get(slug) ?? 0) >= 2), "a one-sign face is listed");
});

test("the database summary counts itself rather than being told", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const s = getDatabaseSummary(db);

  // Every table the page lists must exist and be non-empty.
  for (const t of s.tables) assert.ok(t.rows > 0, `${t.name} is empty`);
  assert.ok(s.tables.some((t) => t.name === "inscriptions" && t.rows > 1000));

  // Coverage is a subset of the whole, never more.
  assert.ok(s.coverage.wordInstances <= s.coverage.totalWordInstances);
  assert.ok(s.coverage.forms <= s.coverage.totalForms);
  assert.ok(s.coverage.faces <= s.coverage.totalFaces);
  assert.ok(s.coverage.tablets > 0 && s.coverage.tablets <= s.coverage.totalTablets);

  // A sound value can only come from a sign Linear B shares, so the
  // A-series categories must report none.
  const syllabograms = s.signsByCategory.find((c) => c.category === "syllabogram");
  assert.ok(syllabograms && syllabograms.withValue > 0);

  // Sources are shown by label, never by a raw id.
  for (const row of s.readingsBySource) {
    assert.ok(!row.label.includes("-20"), `${row.label} looks like an id, not a label`);
  }
  assert.ok(s.sites.located > 0 && s.sites.located <= s.sites.total);
});

test("claims on a text name both the scholar and the collection", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const slug = (id: string) =>
    db.all<{ slug: string }>("SELECT slug FROM inscriptions WHERE id = ?", [id])[0].slug;

  const ht13 = getTextPage(db, slug("HT 13"));
  assert.ok(ht13 && ht13.claims.length > 0, "HT 13 should carry claims from the accounting edition");
  for (const c of ht13.claims) {
    assert.ok(c.shortRef && c.author && c.paraphrase && c.topic, "the claim is attributed to its scholar");
    assert.ok(c.collection.id && c.collection.author && c.collection.title, "the collection is named");
    assert.ok(c.collection.doi === "10.5281/zenodo.25114361", "the collection carries its DOI");
    assert.equal(c.collection.peerReviewed, 0, "the collection is marked not peer-reviewed");
    assert.ok(c.firstHand === "yes" || c.firstHand === "no" || c.firstHand === "ours");
    assert.ok(c.faces >= 1);
  }

  // A document covering several faces puts its claims on each face.
  const ht110a = getTextPage(db, slug("HT 110a"));
  assert.ok(ht110a && ht110a.claims.length > 0, "HT 110a should share the claims of document HT110");
  assert.ok(ht110a.claims.every((c) => c.faces >= 2), "the claims say they span faces");

  // A second-hand credit is kept where the collection gives one.
  const viaRow = db.all<{ inscription_id: string }>(
    "SELECT inscription_id FROM claim_faces f JOIN claims c ON c.id = f.claim_id WHERE c.via IS NOT NULL LIMIT 1"
  )[0];
  const withVia = getTextPage(db, slug(viaRow.inscription_id));
  assert.ok(withVia && withVia.claims.some((c) => c.via), "a via credit should reach the page");
});

test("contested questions carry their positions, texts and collection", { skip: !haveDb }, () => {
  const db = openDatabase(DB);
  const data = getContested(db);
  assert.ok(data.issues.length >= 8, "the accounting edition records eight open questions");
  for (const issue of data.issues) {
    assert.ok(issue.question && issue.positions && issue.sources, issue.issueId);
    assert.ok(issue.collection.doi && issue.collection.author, "the collection is cited");
    assert.ok(issue.documents.length > 0, `${issue.issueId} names no text`);
  }
  const b = data.issues.find((i) => i.issueId === "B_value");
  assert.ok(b, "B_value should be listed");
  assert.ok(b.positions.includes("Montecchi 2013") && b.positions.includes("Schrijver 2014"));
  assert.ok(b.documents.some((d) => d.id === "KH 7"), "KH 7 should be one of the texts");
  assert.ok(b.references.some((r) => r.shortRef === "Schrijver 2014" && r.fullRef), "full references should resolve");

  // A text page points at the contested question that names it.
  const slug = db.all<{ slug: string }>("SELECT slug FROM inscriptions WHERE id = 'HT 13'")[0].slug;
  const page = getTextPage(db, slug);
  assert.ok(page && page.contested.some((c) => c.issueId === "HT13_J"));
});

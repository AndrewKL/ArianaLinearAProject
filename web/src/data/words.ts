/**
 * The word pages and the glossary: one word across the whole corpus, as a
 * page with an address. The text page answers "where else?" by loading the
 * database into the browser; these pages answer it in plain HTML, so the
 * answer can be linked, crawled and read without JavaScript.
 *
 * The matching is `exploreWord`'s, unchanged. See docs/website-design.md,
 * "Information architecture".
 */

import { exploreWord } from "./explore.ts";
import { displayForm, glyphsFor, readingsFor, textSlugs, wordSlugs } from "./queries.ts";
import type { Db, GlossaryData, Reading, WordPageData } from "./types";

const RANK = { established: 0, "widely-accepted": 1, debated: 2, speculative: 3 } as const;

export function getWordPage(db: Db, slug: string): WordPageData | null {
  const slugs = wordSlugs(db);
  const key = [...slugs].find(([, s]) => s === slug)?.[0];
  if (!key) return null;
  const texts = textSlugs(db);
  const report = exploreWord(db, key);
  // A text is linked only where it has a page; the rest are named.
  const place = (a: (typeof report.exact)[number]) => ({
    id: a.id,
    slug: texts.has(a.slug) ? a.slug : null,
    site: a.site,
    type: a.type,
    form: a.form,
    wordSlug: slugs.get(a.key) ?? null,
  });
  return {
    route: "word",
    word: {
      key,
      slug,
      form: displayForm(db, key),
      glyphs: glyphsFor(db, key),
      readings: readingsFor(db, key),
      exact: report.exact.map(place),
      inside: report.inside.map(place),
      similar: report.similar.map((s) => ({ ...s, slug: slugs.get(s.key) ?? null })),
    },
  };
}

/**
 * Every word with a proposed meaning, the most firmly held first, then every
 * word that has a page. The English lookup is a filter over the first list:
 * it is already on the page, so searching it needs no database.
 */
export function getGlossary(db: Db): GlossaryData {
  const slugs = wordSlugs(db);
  const counts = new Map(
    db
      .all<{ key: string; texts: number }>(
        "SELECT key, count(DISTINCT inscription_id) texts FROM attestations GROUP BY key"
      )
      .map((row) => [row.key, Number(row.texts)])
  );
  const glossedKeys = db
    .all<{ key: string }>("SELECT DISTINCT key FROM reading_forms")
    .map((row) => row.key)
    .filter((key) => slugs.has(key));

  const best = (readings: Reading[]) => Math.min(...readings.map((r) => RANK[r.confidence]));
  const glossed = glossedKeys
    .map((key) => ({
      slug: slugs.get(key)!,
      form: displayForm(db, key),
      glyphs: glyphsFor(db, key),
      texts: counts.get(key) ?? 0,
      // Only readings of the word itself: a meaning proposed for a part of
      // it belongs on the word's own page, with the part named.
      readings: readingsFor(db, key).filter((r) => r.scope === "exact"),
    }))
    .filter((entry) => entry.readings.length > 0)
    .sort(
      (a, b) =>
        best(a.readings) - best(b.readings) || b.texts - a.texts || a.form.localeCompare(b.form)
    );

  const all = [...slugs]
    .map(([key, slug]) => ({ slug, form: displayForm(db, key), texts: counts.get(key) ?? 0 }))
    .sort((a, b) => a.form.localeCompare(b.form));
  return { route: "words", glossed, all };
}

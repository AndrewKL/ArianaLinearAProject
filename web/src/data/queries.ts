/**
 * Every query the site runs. These are the CLI's queries, unchanged: matching
 * is on sign-id keys, so pasted Unicode and typed transliteration agree.
 */

import type {
  BestUnderstood,
  Claim,
  ClaimCollection,
  Conflict,
  ContestedData,
  ContestedRef,
  DatabaseSummary,
  Db,
  FamousText,
  Featured,
  Image,
  Place,
  Reading,
  Stats,
  TextIndexData,
  TextPage,
  Token,
  Translation,
  Word,
} from "./types";

/** Unassigned code points that lineara.xyz uses; never emit them as characters. */
const DAMAGE_MARK = "\u{1076B}";

export function getStats(db: Db): Stats {
  const one = (sql: string) => Number(db.all<{ n: number }>(sql)[0].n);
  return {
    faces: one("SELECT count(*) n FROM inscriptions"),
    withText: one("SELECT count(*) n FROM inscriptions WHERE unicode_text IS NOT NULL"),
    words: one("SELECT count(*) n FROM words"),
    distinctWords: one("SELECT count(DISTINCT key) n FROM words"),
    readings: one("SELECT count(*) n FROM readings"),
    sources: one("SELECT count(*) n FROM sources"),
    upstreamCommit: String(
      db.all<{ value: string }>("SELECT value FROM meta WHERE key='upstream_commit'")[0]?.value ?? ""
    ).slice(0, 12),
  };
}

interface SignRow {
  id: string;
  glyph: string | null;
  phonetic: string | null;
  translit: string;
  category: string | null;
  primary_reading: string | null;
}

/** glyph -> sign, built once per page render. Variants share glyphs; prefer the base sign. */
function signIndex(db: Db) {
  const rows = db.all<SignRow>(
    "SELECT id, glyph, phonetic, translit, category, primary_reading FROM signs WHERE glyph IS NOT NULL"
  );
  const byGlyph = new Map<string, SignRow>();
  for (const row of rows) {
    const current = byGlyph.get(row.glyph!);
    const better =
      !current ||
      (!current.phonetic && !!row.phonetic) ||
      (!!current.phonetic === !!row.phonetic && row.id.length < current.id.length);
    if (better) byGlyph.set(row.glyph!, row);
  }
  return byGlyph;
}

function tokenize(text: string, byGlyph: Map<string, SignRow>): { n: number; tokens: Token[] }[] {
  const lines: { n: number; tokens: Token[] }[] = [];
  let tokens: Token[] = [];
  let n = 0;
  let i = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (ch === "\n") {
      lines.push({ n, tokens });
      tokens = [];
      n += 1;
    } else if (ch === DAMAGE_MARK) {
      tokens.push({ k: "mark", kind: "damage" });
    } else if (cp === 0x10100 || cp === 0x10101) {
      tokens.push({ k: "div" });
    } else if (byGlyph.has(ch)) {
      const s = byGlyph.get(ch)!;
      if (s.category === "syllabogram") {
        tokens.push({ k: "sign", i: i++, id: s.id, g: ch, t: s.translit, novalue: !s.phonetic });
      } else if (s.category === "fraction") {
        tokens.push({ k: "frac", id: s.id, g: ch, t: s.primary_reading ?? s.id });
      } else {
        tokens.push({ k: "logo", id: s.id, g: ch, t: s.primary_reading ?? s.id });
      }
    } else if (cp >= 0x10107 && cp <= 0x10133) {
      // A number is written as several signs (hundreds, tens, units), so
      // adjacent numeral signs are one number: 50 then 6 is 56. This is how
      // signs.py renders them too.
      const last = tokens[tokens.length - 1];
      if (last?.k === "num") last.v += aegeanValue(cp);
      else tokens.push({ k: "num", v: aegeanValue(cp) });
    }
    // Anything else (stray punctuation in the source) is dropped deliberately.
  }
  lines.push({ n, tokens });
  return lines.filter((l) => l.tokens.length > 0);
}

const AEGEAN_UNITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
function aegeanValue(cp: number): number {
  if (cp >= 0x10107 && cp <= 0x1010f) return AEGEAN_UNITS[cp - 0x10107];
  if (cp >= 0x10110 && cp <= 0x10118) return (cp - 0x10110 + 1) * 10;
  if (cp >= 0x10119 && cp <= 0x10121) return (cp - 0x10119 + 1) * 100;
  if (cp >= 0x10122 && cp <= 0x1012a) return (cp - 0x10122 + 1) * 1000;
  if (cp >= 0x1012b && cp <= 0x10133) return (cp - 0x1012b + 1) * 10000;
  return 0;
}

export function readingsFor(db: Db, key: string): Reading[] {
  const rows = db.all<Record<string, any>>(
    `SELECT r.id AS reading_id, r.gloss, r.confidence, r.source_id, r.proposed_on,
            r.basis, r.notes, rf.key AS matched_key, rf.form AS matched_form,
            s.author, s.year, s.kind, s.peer_reviewed, s.label AS source_label
       FROM reading_forms rf
       JOIN readings r ON r.id = rf.reading_id
       JOIN sources s ON s.id = r.source_id
      WHERE instr(' ' || ? || ' ', ' ' || rf.key || ' ') > 0`,
    [key]
  );
  const order = { established: 0, "widely-accepted": 1, debated: 2, speculative: 3 } as const;
  const mapped = rows
    .map((r) => ({
      id: r.reading_id as number,
      gloss: r.gloss as string,
      confidence: r.confidence as Reading["confidence"],
      sourceId: r.source_id as string,
      // A source may name its own short label. Several compilations coexist
      // and "conventional" no longer tells them apart.
      sourceLabel:
        (r.source_label as string | null) ??
        (r.kind === "compilation"
          ? "conventional"
          : `${String(r.author).split(" ").pop()}${r.year ? " " + r.year : ""}`),
      peerReviewed: r.peer_reviewed as number | null,
      scope: (r.matched_key === key ? "exact" : "part") as Reading["scope"],
      matchedForm: r.matched_form as string,
      proposedOn: r.proposed_on as string | null,
      basis: r.basis as string | null,
      note: r.notes as string | null,
    }))
    .sort(
      (a, b) =>
        Number(a.scope === "part") - Number(b.scope === "part") ||
        order[a.confidence] - order[b.confidence]
    );

  // A reading can match through several of its declared variants
  // (ja-sa-sa-ra-me and sa-sa-ra-me are one claim). Keep the closest match.
  const seen = new Set<number>();
  return mapped
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .map(({ id, ...reading }) => reading);
}

function wordsFor(db: Db, id: string): { words: Word[]; layer: "editorial" | "mechanical" } {
  let layer: "editorial" | "mechanical" = "editorial";
  let rows = db.all<{ pos: number; key: string; form: string }>(
    "SELECT pos, key, form FROM words WHERE inscription_id = ? ORDER BY pos",
    [id]
  );
  if (rows.length === 0) {
    layer = "mechanical";
    rows = db.all("SELECT pos, key, key AS form FROM runs WHERE inscription_id = ? ORDER BY pos", [id]);
  }
  const words = rows.map((row) => {
    const spread = db.all<{ texts: number; sites: number }>(
      `SELECT count(DISTINCT inscription_id) texts, count(DISTINCT site) sites
         FROM attestations WHERE instr(' ' || key || ' ', ' ' || ? || ' ') > 0`,
      [row.key]
    )[0];
    return {
      i: row.pos,
      key: row.key,
      form: displayForm(db, row.key),
      glyphs: glyphsFor(db, row.key),
      slug: wordSlugs(db).get(row.key) ?? null,
      layer,
      attest: { texts: Number(spread.texts), sites: Number(spread.sites) },
      readings: readingsFor(db, row.key),
    };
  });
  return { words, layer };
}

let signLookup: Map<string, { translit: string; glyph: string | null }> | null = null;

function signTable(db: Db) {
  if (!signLookup) {
    signLookup = new Map(
      db
        .all<{ id: string; translit: string; glyph: string | null }>(
          "SELECT id, translit, glyph FROM signs"
        )
        .map((row) => [row.id, { translit: row.translit, glyph: row.glyph }])
    );
  }
  return signLookup;
}

/** Key -> lowercase transliteration, the convention used on the site. */
export function displayForm(db: Db, key: string): string {
  const lookup = signTable(db);
  return key
    .split(" ")
    .map((sid) =>
      sid === "?" ? "[?]" : sid.startsWith("x:") ? sid.slice(2) : lookup.get(sid)?.translit ?? sid
    )
    .join("-");
}

/** Key -> the word in Linear A characters, skipping signs Unicode does not encode. */
export function glyphsFor(db: Db, key: string): string {
  const lookup = signTable(db);
  return key
    .split(" ")
    .map((sid) => lookup.get(sid)?.glyph ?? "")
    .join("");
}

const TRANSLATION_COLUMNS = `t.text, t.notes, t.source_id, s.author, s.year, s.title,
       s.url, s.kind, s.peer_reviewed, s.label AS source_label`;

function toTranslation(r: Record<string, any>): Translation {
  return {
    text: r.text,
    notes: r.notes ?? null,
    sourceId: r.source_id,
    sourceLabel:
      (r.source_label as string | null) ??
      `${String(r.author).split(" ").pop()}${r.year ? " " + r.year : ""}`,
    sourceTitle: r.title,
    sourceUrl: r.url ?? null,
    sourceKind: r.kind,
    peerReviewed: r.peer_reviewed ?? null,
    year: r.year ?? null,
  };
}

/** Whole-text proposals for one face. Usually none: there are 1,884 faces and one of these. */
function translationsFor(db: Db, id: string): Translation[] {
  return db
    .all<Record<string, any>>(
      `SELECT ${TRANSLATION_COLUMNS} FROM translations t
         JOIN sources s ON s.id = t.source_id
        WHERE t.inscription_id = ?`,
      [id]
    )
    .map(toTranslation);
}

/** The most recent whole-text proposal, for the home page. */
const CLAIM_COLLECTION_SQL = `col.id collection_id, col.author collection_author,
  col.title collection_title, col.version collection_version, col.year collection_year,
  col.url collection_url, col.doi collection_doi, col.licence collection_licence,
  col.peer_reviewed collection_peer_reviewed, col.note collection_note`;

function toCollection(r: Record<string, any>): ClaimCollection {
  return {
    id: r.collection_id,
    author: r.collection_author,
    title: r.collection_title,
    version: r.collection_version ?? null,
    year: r.collection_year ?? null,
    url: r.collection_url ?? null,
    doi: r.collection_doi ?? null,
    licence: r.collection_licence ?? null,
    peerReviewed: r.collection_peer_reviewed ?? null,
    note: r.collection_note ?? null,
  };
}

/**
 * The claims a collection records about a text. Every claim carries the
 * original scholar (shortRef, pages, via) and the collection it comes from.
 * It is the collection's paraphrase, not a reading of this site.
 */
function claimsFor(db: Db, id: string): Claim[] {
  return db
    .all<Record<string, any>>(
      `SELECT c.id, c.doc_id, c.author, c.short_ref, c.pages, c.via, c.topic,
              c.paraphrase, c.first_hand, ${CLAIM_COLLECTION_SQL},
              (SELECT count(*) FROM claim_faces f WHERE f.claim_id = c.id) faces
         FROM claims c
         JOIN claim_faces cf ON cf.claim_id = c.id
         JOIN collections col ON col.id = c.collection_id
        WHERE cf.inscription_id = ?
        ORDER BY c.id`,
      [id]
    )
    .map((r) => ({
      id: Number(r.id),
      docId: r.doc_id,
      author: r.author,
      shortRef: r.short_ref,
      pages: r.pages ?? null,
      via: r.via ?? null,
      topic: r.topic,
      paraphrase: r.paraphrase,
      firstHand: r.first_hand,
      faces: Number(r.faces),
      collection: toCollection(r),
    }));
}

/** The contested questions a collection ties to a text. */
function contestedFor(db: Db, id: string): ContestedRef[] {
  return db
    .all<{ issue_id: string; question: string }>(
      `SELECT k.issue_id, k.question
         FROM contested k JOIN contested_faces f ON f.issue_id = k.issue_id
        WHERE f.inscription_id = ? ORDER BY k.issue_id`,
      [id]
    )
    .map((r) => ({ issueId: r.issue_id, question: r.question }));
}

/** "Montecchi 2009 p. 33" names the bibliography's "Montecchi 2009". */
function namesRef(source: string, shortRef: string): boolean {
  const s = source.trim();
  if (!s.startsWith(shortRef)) return false;
  const rest = s.slice(shortRef.length);
  return rest === "" || /^[\s(,;]/.test(rest);
}

/**
 * Every contested question the collections record, with the texts each one
 * touches and the full reference for every source it names. The positions are
 * the collection's wording, cited to the scholars it names; no side is taken.
 */
export function getContested(db: Db): ContestedData {
  const issues = db.all<Record<string, any>>(
    `SELECT k.issue_id, k.question, k.positions, k.sources, ${CLAIM_COLLECTION_SQL}
       FROM contested k JOIN collections col ON col.id = k.collection_id
      ORDER BY k.sort, k.issue_id`
  );
  const docs = db.all<{ issue_id: string; id: string; slug: string }>(
    `SELECT f.issue_id, i.id, i.slug
       FROM contested_faces f JOIN inscriptions i ON i.id = f.inscription_id
      ORDER BY i.id`
  );
  const refs = db.all<{ collection_id: string; short_ref: string; full_ref: string | null; url: string | null }>(
    "SELECT collection_id, short_ref, full_ref, url FROM bibliography ORDER BY short_ref"
  );
  const pages = textSlugs(db);
  return {
    route: "contested",
    issues: issues.map((r) => ({
      issueId: r.issue_id,
      question: r.question,
      positions: r.positions,
      sources: r.sources,
      collection: toCollection(r),
      documents: docs
        .filter((d) => d.issue_id === r.issue_id)
        .map((d) => ({ id: d.id, slug: pages.has(d.slug) ? d.slug : null })),
      references: refs
        .filter(
          (b) =>
            b.collection_id === r.collection_id &&
            String(r.sources)
              .split(";")
              .some((s) => namesRef(s, b.short_ref))
        )
        .map((b) => ({ shortRef: b.short_ref, fullRef: b.full_ref, url: b.url })),
    })),
  };
}

/**
 * The whole-text translation the home page leads with: the newest one among
 * the curated texts (data/featured.csv). A translation outside that list is
 * still shown on its own text page; it is not promoted to the front page
 * merely for being recent.
 */
export function headlineTranslation(db: Db): Featured | null {
  const row = db.all<Record<string, any>>(
    `SELECT ${TRANSLATION_COLUMNS}, i.slug, i.id AS inscription_id, i.site, i.type
       FROM translations t
       JOIN sources s ON s.id = t.source_id
       JOIN inscriptions i ON i.id = t.inscription_id
       LEFT JOIN featured f ON f.inscription_id = i.id
      ORDER BY (f.inscription_id IS NULL), coalesce(s.date, cast(s.year AS text)) DESC, t.id DESC
      LIMIT 1`
  )[0];
  if (!row) return null;
  return {
    ...toTranslation(row),
    slug: row.slug,
    inscriptionId: row.inscription_id,
    site: row.site,
    type: row.type,
  };
}

/** The facsimile drawing and the photograph, where this build has them. */
function imagesFor(db: Db, id: string): Image[] {
  return db
    .all<{ kind: string; file: string; width: number | null; height: number | null; credit: string }>(
      "SELECT kind, file, width, height, credit FROM images WHERE inscription_id = ? ORDER BY sort",
      [id]
    )
    .map((row) => ({
      kind: row.kind as Image["kind"],
      src: row.file,
      width: row.width ?? null,
      height: row.height ?? null,
      credit: row.credit,
    }));
}

/**
 * A Google Maps link for a findspot. With coordinates the query is the point
 * itself, so the pin is where the gazetteer says and nowhere else; without
 * them it is a search by name, which is honest about knowing only the name.
 */
export function mapUrl(place: {
  label: string;
  region: string | null;
  lat: number | null;
  lon: number | null;
}): string {
  const query =
    place.lat !== null && place.lon !== null
      ? `${place.lat},${place.lon}`
      : [place.label, place.region].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function placeFor(db: Db, site: string | null): Place | null {
  if (!site) return null;
  const row = db.all<Record<string, any>>(
    `SELECT name, label, region, lat, lon, precision, wikidata, wikipedia
       FROM sites WHERE name = ?`,
    [site]
  )[0];
  if (!row) return null;
  const place = {
    name: row.name,
    label: row.label ?? row.name,
    region: row.region ?? null,
    lat: row.lat ?? null,
    lon: row.lon ?? null,
    precision: row.precision ?? null,
    wikidata: row.wikidata ?? null,
  };
  return {
    ...place,
    mapUrl: mapUrl(place),
    // The article title comes from the same Wikidata item as the position,
    // so the two links can never point at different places.
    // encodeURI, not encodeURIComponent: article titles cannot contain the
    // characters encodeURI leaves alone, and commas and parentheses are part
    // of the canonical URL ("Malia,_Crete", "Akrotiri_(prehistoric_city)").
    wikipediaUrl: row.wikipedia
      ? `https://en.wikipedia.org/wiki/${encodeURI(String(row.wikipedia).replace(/ /g, "_"))}`
      : null,
  };
}

const CONFLICT_FIELD: Record<string, string> = {
  w: "a word",
  p: "the period",
  s: "the site",
  id: "how the text is divided between records",
};

/** "SigLA, through our own import; references/…" -> "SigLA". The rest is the corpus's own filing. */
const shortSource = (source: unknown) => String(source ?? "").split(/[;,]/)[0].trim() || "unrecorded";

/**
 * The upstream `conflicts` field, as the page needs it. The corpus writes
 * "ours" and "theirs" from its own point of view; here they are just two
 * values, each with the source that gives it.
 */
function conflictsFrom(json: string | null): Conflict[] {
  if (!json) return [];
  let items: unknown;
  try {
    items = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(items)) return [];
  return items
    .filter((c) => c && c.ours && c.theirs)
    .map((c) => ({
      about: CONFLICT_FIELD[c.field] ?? "a field",
      ours: String(c.ours),
      oursSource: shortSource(c.our_source),
      theirs: String(c.theirs),
      theirsSource: shortSource(c.their_source),
      note: c.note ? String(c.note) : null,
    }));
}

/**
 * The other faces of one object, linked where they have a page of their own.
 * The corpus sometimes also keeps a record for the object itself (HT 117
 * beside HT 117a and HT 117b); that is not a face, so it is left out.
 */
function otherFacesFor(db: Db, id: string, object: string | null): TextPage["otherFaces"] {
  if (!object) return null;
  const signs = "(SELECT coalesce(sum(n_signs), 0) FROM runs WHERE inscription_id = i.id)";
  const faces = db.all<{ id: string; slug: string; page: number }>(
    `SELECT i.id, i.slug, ${hasPage(signs, "i.id")} page
       FROM inscriptions i
      WHERE i.parent_object = ? AND i.id <> ? AND i.id <> i.parent_object
      ORDER BY i.id`,
    [TEXT_PAGE_MIN_SIGNS, object, id]
  );
  if (faces.length === 0) return null;
  return {
    object,
    faces: faces.map((f) => ({
      id: f.id,
      slug: Number(f.page) ? f.slug : null,
    })),
  };
}

export function getTextPage(db: Db, slug: string): TextPage | null {
  const row = db.all<Record<string, any>>(
    `SELECT id, slug, site, type, period, gorila_dating, findspot, scribe, parent_object,
            conflicts, gorila_ref, museum_inventory, unicode_text, translit_text
       FROM inscriptions WHERE slug = ?`,
    [slug]
  )[0];
  if (!row) return null;
  const { words, layer } = wordsFor(db, row.id);
  return {
    id: row.id,
    slug: row.slug,
    site: row.site,
    place: placeFor(db, row.site),
    type: row.type,
    // The corpus writes 'unknown' where it has no period; that is an absence, not a value.
    period: row.period && row.period !== "unknown" ? row.period : null,
    gorilaDating: row.gorila_dating || null,
    findspot: row.findspot || null,
    scribe: row.scribe || null,
    otherFaces: otherFacesFor(db, row.id, row.parent_object),
    conflicts: conflictsFrom(row.conflicts),
    claims: claimsFor(db, row.id),
    contested: contestedFor(db, row.id),
    refs: { gorila: row.gorila_ref, museum: row.museum_inventory },
    images: imagesFor(db, row.id),
    lines: row.unicode_text ? tokenize(row.unicode_text, signIndex(db)) : [],
    words,
    wordLayer: layer,
    translations: translationsFor(db, row.id),
  };
}

/**
 * A face gets its own page once it carries this many syllabic signs. Two is
 * the least that can be a word; a single sign is a mark, and most of the
 * corpus's nodules carry no more. lineara/site.py collects images to the same
 * rule, so the two must change together.
 */
export const TEXT_PAGE_MIN_SIGNS = 2;

/**
 * Which faces have a page: the ones long enough, and the ones the site leads
 * with whatever their length. `signs` and `id` are SQL expressions; the
 * minimum is bound as the one parameter. Every query that decides whether to
 * link a text uses this, so a link and a page cannot disagree.
 */
const hasPage = (signs: string, id: string) =>
  `(${signs} >= ? OR ${id} IN (SELECT inscription_id FROM featured))`;

let wordSlugCache: Map<string, string> | null = null;

/**
 * key -> URL slug, for every word that gets a page: each editorial word of
 * two or more signs, and each form a reading is attached to. A word with an
 * unread sign in it has no identity to hang a page on, and is left out.
 *
 * The slug is the transliteration ("a-ta-i-301-wa-ja"). Two keys can spell
 * alike, since variant signs share a value; then both take their sign ids as
 * a suffix, so neither slug depends on which other words exist.
 */
export function wordSlugs(db: Db): Map<string, string> {
  if (wordSlugCache) return wordSlugCache;
  const keys = db
    .all<{ key: string }>(
      `SELECT DISTINCT key FROM words WHERE n_signs >= 2
        UNION SELECT key FROM reading_forms ORDER BY key`
    )
    .map((row) => row.key)
    .filter((key) => !key.split(" ").some((sign) => sign === "?" || sign.startsWith("x:")));
  const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const bases = new Map<string, string[]>();
  for (const key of keys) {
    const base = slugify(displayForm(db, key));
    bases.set(base, [...(bases.get(base) ?? []), key]);
  }
  wordSlugCache = new Map();
  for (const [base, members] of bases) {
    for (const key of members) {
      wordSlugCache.set(key, members.length === 1 ? base : `${base}-${slugify(key)}`);
    }
  }
  return wordSlugCache;
}

let textSlugCache: Set<string> | null = null;

/** The slugs of the texts that have a page, for deciding whether to link one. */
export function textSlugs(db: Db): Set<string> {
  textSlugCache ??= new Set(getTextIndex(db).sites.flatMap((site) => site.texts.map((t) => t.slug)));
  return textSlugCache;
}

/** The curated texts the home page leads with, in the order of the file. */
export function famousTexts(db: Db): FamousText[] {
  return db
    .all<Record<string, any>>(
      `SELECT i.slug, i.id, coalesce(s.label, i.site) site, f.title, f.blurb
         FROM featured f
         JOIN inscriptions i ON i.id = f.inscription_id
         LEFT JOIN sites s ON s.name = i.site
        ORDER BY f.sort`
    )
    .map((r) => ({ slug: r.slug, id: r.id, site: r.site ?? null, title: r.title, blurb: r.blurb }));
}

/**
 * Every face that gets a page, grouped by findspot, the largest group first.
 * The prerender step takes its routes from this same list, so the index can
 * never link a page that was not built, or miss one that was.
 */
export function getTextIndex(db: Db): TextIndexData {
  const rows = db.all<{
    slug: string;
    id: string;
    site: string | null;
    label: string | null;
    type: string | null;
    translit_text: string | null;
  }>(
    `SELECT i.slug, i.id, i.site, s.label, i.type, i.translit_text
       FROM inscriptions i
       JOIN (SELECT inscription_id, sum(n_signs) total FROM runs GROUP BY inscription_id) r
         ON r.inscription_id = i.id
       LEFT JOIN sites s ON s.name = i.site
      WHERE ${hasPage("r.total", "i.id")}
      ORDER BY i.id`,
    [TEXT_PAGE_MIN_SIGNS]
  );
  const bySite = new Map<string | null, TextIndexData["sites"][number]>();
  for (const row of rows) {
    let group = bySite.get(row.site);
    if (!group) {
      group = { site: row.site, label: row.label ?? row.site ?? "Findspot not recorded", texts: [] };
      bySite.set(row.site, group);
    }
    group.texts.push({
      slug: row.slug,
      id: row.id,
      type: row.type,
      translit: (row.translit_text ?? "").replace(/\s*\n\s*/g, " / ").slice(0, 80),
    });
  }
  const order = new Intl.Collator("en", { numeric: true });
  const sites = [...bySite.values()].sort(
    (a, b) =>
      Number(a.site === null) - Number(b.site === null) ||
      b.texts.length - a.texts.length ||
      a.label.localeCompare(b.label)
  );
  for (const group of sites) group.texts.sort((a, b) => order.compare(a.id, b.id));
  return { route: "texts", total: rows.length, sites };
}

/** Texts with the most signs: the ones worth reading. */
export function featuredTexts(db: Db, limit = 8) {
  return db
    .all<{ slug: string; id: string; site: string | null; translit_text: string }>(
      `SELECT i.slug, i.id, i.site, i.translit_text
         FROM inscriptions i
         JOIN (SELECT inscription_id, sum(n_signs) total FROM runs GROUP BY inscription_id) r
           ON r.inscription_id = i.id
        WHERE i.translit_text IS NOT NULL AND i.type IN ('stone_vessel', 'libation_table')
        ORDER BY r.total DESC LIMIT ?`,
      [limit]
    )
    .map((r) => ({
      slug: r.slug,
      id: r.id,
      site: r.site,
      translit: r.translit_text.split("\n")[0].slice(0, 80),
    }));
}

/**
 * The tablet with the most distinct words that have a reading of their own.
 * Distinct, and exact: a tablet that repeats ku-ro, or merely contains a
 * glossed sequence inside a longer word, is not better understood for it.
 */
export function bestUnderstoodTablet(db: Db): BestUnderstood | null {
  const row = db.all<{ slug: string }>(
    `SELECT i.slug
       FROM words w JOIN inscriptions i ON i.id = w.inscription_id
      WHERE i.type = 'tablet'
        AND EXISTS (SELECT 1 FROM reading_forms rf WHERE rf.key = w.key)
      GROUP BY i.id
      ORDER BY count(DISTINCT w.key) DESC, i.id
      LIMIT 1`
  )[0];
  const page = row && getTextPage(db, row.slug);
  if (!page) return null;
  const seen = new Set<string>();
  const glossed = page.words.flatMap((word) => {
    const reading = word.readings.find((r) => r.scope === "exact");
    if (!reading || seen.has(word.key)) return [];
    seen.add(word.key);
    return [{ form: word.form, glyphs: word.glyphs, reading }];
  });
  return { slug: page.slug, id: page.id, site: page.place?.label ?? page.site, words: page.words.length, glossed };
}

/** Tables the shipped database contains, in the order the page lists them. */
const TABLES = [
  "inscriptions",
  "words",
  "runs",
  "signs",
  "sign_occurrences",
  "sites",
  "featured",
  "readings",
  "reading_forms",
  "translations",
  "sources",
  "images",
  "meta",
  "collections",
  "claims",
  "claim_faces",
  "contested",
  "contested_faces",
  "bibliography",
] as const;

/**
 * Everything the database summary page shows, derived rather than written
 * down. Counting rows needs the table name in the SQL, so the list above is a
 * fixed constant — it never comes from a URL or a query string.
 */
export function getDatabaseSummary(db: Db): DatabaseSummary {
  const one = (sql: string, params: unknown[] = []) =>
    Number(db.all<{ n: number }>(sql, params)[0]?.n ?? 0);

  const coverage = {
    wordInstances: one(
      `SELECT count(*) n FROM words w WHERE EXISTS
         (SELECT 1 FROM reading_forms rf
           WHERE instr(' ' || w.key || ' ', ' ' || rf.key || ' ') > 0)`
    ),
    totalWordInstances: one("SELECT count(*) n FROM words"),
    forms: one(
      `SELECT count(DISTINCT w.key) n FROM words w WHERE EXISTS
         (SELECT 1 FROM reading_forms rf
           WHERE instr(' ' || w.key || ' ', ' ' || rf.key || ' ') > 0)`
    ),
    totalForms: one("SELECT count(DISTINCT key) n FROM words"),
    faces: one(
      `SELECT count(DISTINCT w.inscription_id) n FROM words w WHERE EXISTS
         (SELECT 1 FROM reading_forms rf
           WHERE instr(' ' || w.key || ' ', ' ' || rf.key || ' ') > 0)`
    ),
    totalFaces: one("SELECT count(DISTINCT inscription_id) n FROM words"),
    tablets: one(
      `SELECT count(DISTINCT w.inscription_id) n
         FROM words w JOIN inscriptions i ON i.id = w.inscription_id
        WHERE i.type = 'tablet' AND EXISTS
         (SELECT 1 FROM reading_forms rf
           WHERE instr(' ' || w.key || ' ', ' ' || rf.key || ' ') > 0)`
    ),
    totalTablets: one(
      `SELECT count(DISTINCT w.inscription_id) n
         FROM words w JOIN inscriptions i ON i.id = w.inscription_id
        WHERE i.type = 'tablet'`
    ),
  };

  return {
    route: "database",
    upstreamCommit: String(
      db.all<{ value: string }>("SELECT value FROM meta WHERE key='upstream_commit'")[0]?.value ?? ""
    ).slice(0, 12),
    tables: TABLES.map((name) => ({ name, rows: one(`SELECT count(*) n FROM ${name}`) })),
    signsByCategory: db.all(
      `SELECT coalesce(category, 'unclassified') category, count(*) n,
              sum(CASE WHEN phonetic IS NOT NULL THEN 1 ELSE 0 END) withValue
         FROM signs GROUP BY category ORDER BY n DESC`
    ),
    inscriptionsByType: db.all(
      `SELECT coalesce(type, 'unrecorded') type, count(*) n
         FROM inscriptions GROUP BY type ORDER BY n DESC LIMIT 10`
    ),
    topSites: db.all(
      `SELECT i.site, count(*) n,
              max(CASE WHEN s.lat IS NOT NULL THEN 1 ELSE 0 END) located
         FROM inscriptions i LEFT JOIN sites s ON s.name = i.site
        WHERE i.site IS NOT NULL GROUP BY i.site ORDER BY n DESC LIMIT 10`
    ),
    readingsBySource: db.all(
      `SELECT coalesce(s.label, s.id) label, s.kind, count(*) readings,
              count(DISTINCT r.key) forms
         FROM readings r JOIN sources s ON s.id = r.source_id
        GROUP BY s.id ORDER BY readings DESC`
    ),
    readingsByConfidence: db.all(
      `SELECT confidence, count(*) n FROM readings
        GROUP BY confidence
        ORDER BY CASE confidence WHEN 'established' THEN 0 WHEN 'widely-accepted' THEN 1
                                 WHEN 'debated' THEN 2 ELSE 3 END`
    ),
    coverage,
    sites: {
      located: one("SELECT count(*) n FROM sites WHERE lat IS NOT NULL"),
      total: one("SELECT count(*) n FROM sites"),
      withArticle: one("SELECT count(*) n FROM sites WHERE wikipedia IS NOT NULL"),
    },
    images: {
      files: one("SELECT count(*) n FROM images"),
      faces: one("SELECT count(DISTINCT inscription_id) n FROM images"),
    },
  };
}

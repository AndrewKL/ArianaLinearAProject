/**
 * Shapes shared by the prerender step (Node, node:sqlite) and the browser
 * (sqlite-wasm). Both satisfy `Db`, so every query in queries.ts runs
 * unchanged on either side. See docs/website-design.md, "Data access".
 */

export interface Db {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
}

export type TokenKind = "sign" | "logo" | "num" | "frac" | "div" | "mark";

export type Token =
  | { k: "sign"; i: number; id: string; g: string; t: string; novalue?: boolean }
  | { k: "logo"; id: string; g: string; t: string }
  | { k: "num"; v: number }
  | { k: "frac"; id: string; g: string; t: string }
  | { k: "div" }
  | { k: "mark"; kind: "damage" };

export interface Reading {
  gloss: string;
  confidence: "established" | "widely-accepted" | "debated" | "speculative";
  sourceId: string;
  sourceLabel: string;
  peerReviewed: number | null;
  scope: "exact" | "part";
  matchedForm: string;
  proposedOn: string | null;
  basis: string | null;
  note: string | null;
}

export interface Word {
  i: number;
  key: string;
  form: string;
  /** The word in Linear A characters; "" where no sign has a glyph. */
  glyphs: string;
  /** The word's own page, where it has one. */
  slug: string | null;
  layer: "editorial" | "mechanical";
  attest: { texts: number; sites: number };
  readings: Reading[];
}

/**
 * Where a text was found. The corpus names a site but records no position,
 * so this comes from the curated gazetteer in data/sites.csv. `precision`
 * says what the point marks, and is shown rather than rounded away: a peak
 * sanctuary is a site, a findspot known only as "Crete" is a region.
 */
export interface Place {
  name: string;
  label: string;
  region: string | null;
  lat: number | null;
  lon: number | null;
  precision: "site" | "locality" | "region" | null;
  wikidata: string | null;
  mapUrl: string;
  wikipediaUrl: string | null;
}

export interface TextPage {
  id: string;
  slug: string;
  site: string | null;
  place: Place | null;
  type: string | null;
  period: string | null;
  /** GORILA's own dating, in its French vocabulary (MR I B); shown beside `period`, never merged. */
  gorilaDating: string | null;
  /** Where on the site it was found: a room or a deposit. */
  findspot: string | null;
  /** The hand the editors attribute it to. */
  scribe: string | null;
  /** The other inscribed faces of the same object. */
  otherFaces: { object: string; faces: { id: string; slug: string | null }[] } | null;
  /** Places where the upstream sources disagree and nothing has been decided. */
  conflicts: Conflict[];
  /** Scholars' claims about this text's document, as a collection paraphrases them. */
  claims: Claim[];
  /** Contested questions the collection ties to this text. */
  contested: ContestedRef[];
  refs: { gorila: string | null; museum: string | null };
  images: Image[];
  lines: { n: number; tokens: Token[] }[];
  words: Word[];
  wordLayer: "editorial" | "mechanical";
  translations: Translation[];
}

/**
 * One unresolved disagreement between the corpus's sources. The corpus records
 * both values and chooses neither; so does the page.
 */
export interface Conflict {
  /** What is disputed, in words: "a word", "the period". */
  about: string;
  ours: string;
  oursSource: string;
  theirs: string;
  theirsSource: string;
  note: string | null;
}

export interface Image {
  kind: "facsimile" | "photograph";
  src: string;
  width: number | null;
  height: number | null;
  credit: string;
}

export interface Translation {
  text: string;
  notes: string | null;
  sourceId: string;
  sourceLabel: string;
  sourceTitle: string;
  sourceUrl: string | null;
  sourceKind: string;
  peerReviewed: number | null;
  year: number | null;
}

export interface Featured extends Translation {
  slug: string;
  inscriptionId: string;
  site: string | null;
  type: string | null;
}

/**
 * A scholarly collection that claims or contested questions come from. It is
 * cited with its DOI, version, licence and peer-review status wherever its
 * material is shown: the collection's credit is not optional.
 */
export interface ClaimCollection {
  id: string;
  author: string;
  title: string;
  version: string | null;
  year: number | null;
  url: string | null;
  doi: string | null;
  licence: string | null;
  peerReviewed: number | null;
  note: string | null;
}

/**
 * One scholar's statement about a document, in the paraphrase of a collection
 * that gathers such statements. It is not a reading: the collection assigns no
 * gloss and no confidence. Both attributions are kept — the original scholar
 * (`shortRef`, `pages`, `via`) and the collection it was taken from.
 */
export interface Claim {
  id: number;
  /** The collection's document id (HT110), which may cover more than one face. */
  docId: string;
  author: string;
  shortRef: string;
  pages: string | null;
  /** The original author, where the claim is reported second-hand. */
  via: string | null;
  topic: string;
  paraphrase: string;
  firstHand: "yes" | "no" | "ours";
  /** How many corpus faces the document covers; more than one spans faces. */
  faces: number;
  collection: ClaimCollection;
}

/** What a text page needs to point at a contested question about it. */
export interface ContestedRef {
  issueId: string;
  question: string;
}

/**
 * A question the sources leave open, as a collection records it: the competing
 * positions in the collection's own wording, with the scholars it cites, and
 * the texts it touches. The site picks no side.
 */
export interface ContestedIssue {
  issueId: string;
  question: string;
  positions: string;
  sources: string;
  collection: ClaimCollection;
  documents: { id: string; slug: string | null }[];
  references: { shortRef: string; fullRef: string | null; url: string | null }[];
}

export interface ContestedData {
  route: "contested";
  issues: ContestedIssue[];
}

export interface Stats {
  faces: number;
  withText: number;
  words: number;
  distinctWords: number;
  readings: number;
  sources: number;
  upstreamCommit: string;
}

/**
 * The tablet on which the most different words have a proposed meaning. It is
 * found by a query, not named in the code, so it changes if the readings do.
 */
export interface BestUnderstood {
  slug: string;
  id: string;
  site: string | null;
  words: number;
  glossed: { form: string; glyphs: string; reading: Reading }[];
}

/** One of the texts the site leads with: curated in data/featured.csv. */
export interface FamousText {
  slug: string;
  id: string;
  site: string | null;
  title: string;
  blurb: string;
}

export interface HomeData {
  route: "home";
  stats: Stats;
  /** Size of web.db.gz as shipped, filled in by the prerender step. */
  databaseBytes: number | null;
  headline: Featured | null;
  bestUnderstood: BestUnderstood | null;
  famous: FamousText[];
  featured: { slug: string; id: string; site: string | null; translit: string }[];
}

export interface TextData {
  route: "text";
  text: TextPage;
}

/**
 * The about page is prose, not a query. It is authored once in
 * docs/who-were-the-minoans.md and converted to HTML at prerender time, so
 * the repository document and the published page cannot drift apart.
 */
export interface AboutData {
  route: "about";
  html: string;
}

/** One line of the index of texts: enough to choose a text by, and no more. */
export interface TextListing {
  slug: string;
  id: string;
  type: string | null;
  translit: string;
}

/**
 * Every text that has a page, grouped by where it was found. This is the page
 * that makes the others reachable by a plain link: without it a text is found
 * only by knowing its URL, or through a search that needs the database loaded.
 */
export interface TextIndexData {
  route: "texts";
  total: number;
  sites: { site: string | null; label: string; texts: TextListing[] }[];
}

/** What an unknown address gets: a way back, not a copy of the home page. */
export interface NotFoundData {
  route: "notfound";
}

/** One place a word occurs. `slug` is null where that text has no page. */
export interface WordPlace {
  id: string;
  slug: string | null;
  site: string | null;
  type: string | null;
  /** The word as it stands there: the same, or a longer one containing it. */
  form: string;
  wordSlug: string | null;
}

/** One word across the corpus: every meaning proposed for it, and everywhere it stands. */
export interface WordPageData {
  route: "word";
  word: {
    key: string;
    slug: string;
    form: string;
    glyphs: string;
    readings: Reading[];
    exact: WordPlace[];
    inside: WordPlace[];
    similar: { key: string; form: string; texts: number; distance: number; slug: string | null }[];
  };
}

/** The glossary: the words with a proposed meaning, then every word with a page. */
export interface GlossaryData {
  route: "words";
  glossed: { slug: string; form: string; glyphs: string; texts: number; readings: Reading[] }[];
  all: { slug: string; form: string; texts: number }[];
}

export type PageData =
  | HomeData
  | WordPageData
  | GlossaryData
  | TextData
  | AboutData
  | DatabaseSummary
  | TextIndexData
  | ContestedData
  | NotFoundData;

/** One row of the database summary: a table and how much is in it. */
export interface TableStat {
  name: string;
  rows: number;
}

/**
 * What is actually in the shipped database. The site makes claims about
 * coverage — "6% of word instances have a reading" — and those numbers go
 * stale the moment a readings file changes. This page derives them, so they
 * cannot drift.
 */
export interface DatabaseSummary {
  route: "database";
  upstreamCommit: string;
  tables: TableStat[];
  signsByCategory: { category: string; n: number; withValue: number }[];
  inscriptionsByType: { type: string; n: number }[];
  topSites: { site: string; n: number; located: number }[];
  readingsBySource: { label: string; kind: string; readings: number; forms: number }[];
  readingsByConfidence: { confidence: string; n: number }[];
  coverage: {
    wordInstances: number;
    totalWordInstances: number;
    forms: number;
    totalForms: number;
    faces: number;
    totalFaces: number;
    tablets: number;
    totalTablets: number;
  };
  sites: { located: number; total: number; withArticle: number };
  images: { files: number; faces: number };
}

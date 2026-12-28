import { renderToString } from "react-dom/server";
import { App } from "./App";
import {
  bestUnderstoodTablet,
  famousTexts,
  featuredTexts,
  getContested,
  getDatabaseSummary,
  getStats,
  getTextIndex,
  getTextPage,
  headlineTranslation,
  wordSlugs,
} from "./data/queries";
import { getGlossary, getWordPage } from "./data/words";
import type { Db, PageData, TextPage } from "./data/types";

export { wordSlugs };
export { featuredTexts, getDatabaseSummary, getStats, getTextIndex, getTextPage, headlineTranslation };

/** Route -> the data that route needs. The browser gets the same object. */
export function pageData(db: Db, route: string): PageData | null {
  if (route === "/") {
    return {
      route: "home",
      stats: getStats(db),
      databaseBytes: null, // the prerender step knows the file; this module does not
      headline: headlineTranslation(db),
      bestUnderstood: bestUnderstoodTablet(db),
      famous: famousTexts(db),
      featured: featuredTexts(db),
    };
  }
  if (route === "/about/") return null; // built by aboutData; it needs no database
  if (route === "/database/") return getDatabaseSummary(db);
  if (route === "/contested/") return getContested(db);
  if (route === "/texts/") return getTextIndex(db);
  if (route === "/words/") return getGlossary(db);
  const word = /^\/words\/([^/]+)\/$/.exec(route);
  if (word) return getWordPage(db, word[1]);
  const match = /^\/texts\/([^/]+)\/$/.exec(route);
  if (match) {
    const text = getTextPage(db, match[1]);
    return text ? { route: "text", text } : null;
  }
  return null;
}

/** The about page's data. `html` comes from the markdown, converted by the
 *  prerender script, which is the only place that touches the filesystem. */
export function aboutData(html: string): PageData {
  return { route: "about", html };
}

export function render(data: PageData): string {
  return renderToString(<App data={data} />);
}

export function title(data: PageData): string {
  if (data.route === "home") return "The Ariana Project: Deciphering Linear A";
  if (data.route === "about") return "Who were the Minoans? — The Ariana Project";
  if (data.route === "database") return "What is in the database — The Ariana Project";
  if (data.route === "texts") return "All texts — The Ariana Project";
  if (data.route === "contested") return "Contested questions — The Ariana Project";
  if (data.route === "notfound") return "Page not found — The Ariana Project";
  if (data.route === "words") return "Words and proposed meanings — The Ariana Project";
  if (data.route === "word") return `${data.word.form} — The Ariana Project`;
  return `${data.text.id} — The Ariana Project`;
}

/** As much of the text as fits a search result, cut at a word, never inside one. */
function opening(text: TextPage, limit = 60): string {
  let out = "";
  for (const word of text.words) {
    if (word.form === "[?]") continue;
    if (out && out.length + word.form.length + 1 > limit) return out + " …";
    out += (out ? " " : "") + word.form;
  }
  return out;
}

/**
 * The page in one sentence, for a search result or a link preview. It is
 * read out of context, so it says the script is undeciphered wherever it
 * mentions meaning, exactly as the page does.
 */
export function description(data: PageData): string {
  if (data.route === "home") {
    return "The Ariana Project: every inscribed face of the Linear A corpus, its transliteration, and the competing proposals for what it means.";
  }
  if (data.route === "about") {
    return "Who the Minoans were, what they wrote, and what is and is not known about their language: background to the Linear A corpus.";
  }
  if (data.route === "database") {
    const rows = (name: string) =>
      (data.tables.find((t) => t.name === name)?.rows ?? 0).toLocaleString("en");
    return `What the database behind the site holds: ${rows("inscriptions")} inscribed faces, ${rows("readings")} proposed meanings from ${rows("sources")} sources, and how little of Linear A any of them covers.`;
  }
  if (data.route === "texts") {
    return `All ${data.total.toLocaleString("en")} Linear A texts long enough to read, grouped by findspot, each transliterated sign by sign with the meanings proposed for its words.`;
  }
  if (data.route === "contested") {
    return `${data.issues.length} questions the sources leave open about Linear A's accounting documents: each competing value with the scholars who hold it and the texts it touches. No side is chosen here.`;
  }
  if (data.route === "notfound") return "There is no page at this address.";
  if (data.route === "words") {
    return `A glossary of Linear A: the ${data.glossed.length} words anyone has proposed a meaning for, each with its source and how firmly it is held, and an index of ${data.all.length.toLocaleString("en")} words. Linear A is undeciphered.`;
  }
  if (data.route === "word") {
    const w = data.word;
    const places = w.exact.length + w.inside.length;
    const own = w.readings.filter((r) => r.scope === "exact");
    const meaning =
      own.length === 0
        ? "No meaning has been proposed for it."
        : `Proposed: ${own.map((r) => `"${r.gloss}" (${r.sourceLabel}, ${r.confidence.replace("-", " ")})`).join("; ")}.`;
    return `${w.form}, a Linear A word found on ${places} ${places === 1 ? "text" : "texts"}. ${meaning} Linear A is undeciphered.`;
  }
  const t = data.text;
  const object = t.type ? t.type.replace(/_/g, " ") : "object";
  const from = t.place?.label ?? t.site;
  const start = opening(t);
  return (
    `${t.id}, a Linear A inscription on a ${object}${from ? ` from ${from}` : ""}` +
    `${start ? `: ${start}` : ""}${start.endsWith("…") ? "" : "."}` +
    ` Transliterated sign by sign, with the meanings proposed for its words. Linear A is undeciphered.`
  );
}

/** The image a link preview shows: the drawing, which stays legible small. */
export function previewImage(data: PageData): string | null {
  return data.route === "text" ? data.text.images[0]?.src ?? null : null;
}

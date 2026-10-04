/**
 * Guards the three promises the design doc makes about the built site.
 * Run after prerender; fails the build, not a review.
 *
 *  1. No unassigned or private-use code point reaches the HTML. lineara.xyz's
 *     damage mark alone appears 2,257 times in the corpus and renders as tofu.
 *  2. Every internal link resolves. Slugs are generated, and 77 ids contain
 *     characters that need escaping.
 *  3. Every Linear A run carries a transliteration, or the text is silent to
 *     a screen reader.
 */

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const BASE = process.env.BASE ?? "/";

// U+1076B damage mark, U+1076C-F lineara.xyz's own signs, U+FD1EB private use.
const FORBIDDEN = /[\u{1076B}-\u{1076F}\u{FD1EB}]/u;

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory()
      ? htmlFiles(path)
      : path.endsWith(".html")
        ? [path]
        : [];
  });
}

const failures = [];
const files = htmlFiles(DIST);
// Internal pages each page links to, to find pages nothing links to.
const linkedFrom = new Map();
// description -> the pages that carry it; each page should have its own.
const descriptions = new Map();

for (const file of files) {
  const html = readFileSync(file, "utf8");
  const name = file.slice(DIST.length + 1);

  const bad = html.match(FORBIDDEN);
  if (bad) {
    failures.push(`${name}: emits unassigned code point U+${bad[0].codePointAt(0).toString(16).toUpperCase()}`);
  }

  if (!/<title>[^<]+<\/title>/.test(html)) failures.push(`${name}: empty <title>`);

  // A search result and a link preview are built from these. The template
  // placeholder surviving means the page was never given its own.
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  if (!description) failures.push(`${name}: no description`);
  else descriptions.set(description, [...(descriptions.get(description) ?? []), name]);
  if (html.includes("<!--app-")) failures.push(`${name}: an unfilled template placeholder`);
  if (name !== "404.html" && !/<link rel="canonical" href="https?:\/\/[^"]+"/.test(html)) {
    failures.push(`${name}: no canonical URL`);
  }

  // Linear A characters must sit in an aria-hidden glyph span, with a
  // transliteration cell alongside.
  const glyphs = [...html.matchAll(/<span class="glyph"[^>]*>([^<]*)<\/span>/g)];
  const linearA = /[\u{10600}-\u{1077F}]/u;
  for (const [tag, content] of glyphs) {
    if (linearA.test(content) && !tag.includes('aria-hidden="true"')) {
      failures.push(`${name}: Linear A glyph not aria-hidden`);
      break;
    }
  }
  const signCells = (html.match(/class="cell"/g) ?? []).length;
  const translits = (html.match(/class="translit/g) ?? []).length;
  if (signCells > 0 && translits < signCells) {
    failures.push(`${name}: ${signCells} sign cells but only ${translits} transliterations`);
  }

  // Images: the file must exist, and alt text must describe the object —
  // a screen reader gets nothing from the glyphs themselves.
  for (const [tag, src] of html.matchAll(/<img[^>]*src="([^"]+)"[^>]*>/g)) {
    if (!src.startsWith(BASE)) continue;
    if (!existsSync(join(DIST, src.slice(BASE.length)))) {
      failures.push(`${name}: missing image ${src}`);
    }
    if (!/alt="[^"]+"/.test(tag)) failures.push(`${name}: image without alt text`);
  }

  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    if (!href.startsWith(BASE) || href.startsWith("//")) continue;
    const rel = href.slice(BASE.length).split(/[?#]/)[0];
    const page = rel.replace(/\/$/, "");
    if (page !== name.replace(/\/?index\.html$/, "")) {
      if (!linkedFrom.has(page)) linkedFrom.set(page, name);
    }
    const file = join(DIST, rel);
    if (rel !== "" && existsSync(file) && !statSync(file).isDirectory()) continue; // image, font, data
    const target = rel === "" ? join(DIST, "index.html") : join(DIST, rel, "index.html");
    if (!existsSync(target)) {
      failures.push(`${name}: dead internal link ${href}`);
    }
  }
}

// Every page must be reachable by a plain link from another page. A text
// found only through the in-browser search is invisible to a crawler and to
// a reader without JavaScript.
for (const file of files) {
  const page = file.slice(DIST.length + 1).replace(/\/?index\.html$/, "");
  if (page === "" || page === "404.html") continue;
  if (!linkedFrom.has(page)) failures.push(`${page}/: no other page links to it`);
}

for (const [, pages] of descriptions) {
  if (pages.length > 1) failures.push(`${pages.length} pages share one description: ${pages.slice(0, 3).join(", ")}`);
}

// The evidence behind a reading has to reach the page. IO Za 2 carries
// readings from every source, each of which gives a basis or a note.
const evidence = join(DIST, "texts", "io-za-2", "index.html");
if (existsSync(evidence) && !readFileSync(evidence, "utf8").includes("<summary>What this rests on</summary>")) {
  failures.push("texts/io-za-2/: readings are shown without what they rest on");
}

for (const asset of ["sitemap.xml", "data/web.db.gz", "fonts/NotoSansLinearA-Regular.ttf", ".nojekyll", "404.html"]) {
  if (!existsSync(join(DIST, asset))) failures.push(`missing ${asset}`);
}

if (failures.length > 0) {
  console.error(`check-dist: ${failures.length} problem(s) in ${files.length} pages`);
  for (const failure of [...new Set(failures)].slice(0, 20)) console.error("  " + failure);
  process.exit(1);
}
console.log(`check-dist: ${files.length} pages pass`);

/**
 * Render every route to a real HTML file.
 *
 * GitHub Pages has no rewrite rules, so a client-only SPA 404s on a cold
 * visit to /texts/io-za-2/. Prerendering also gives crawlers, link previews
 * and readers without JavaScript the actual text, and lets first paint happen
 * without waiting for a WebAssembly runtime and a database download.
 *
 * Reads the same web.db the browser will later fetch, through node:sqlite.
 */

import { mkdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "..");
const DB = join(web, "public", "data", "web.db");
const DIST = join(web, "dist");

if (!existsSync(DB)) {
  console.error(`missing ${DB}\nRun: python3 -m lineara site data`);
  process.exit(1);
}

const server = await import(join(web, "dist-ssr", "entry-server.js"));
const { marked } = await import("marked");
const { DatabaseSync } = await import("node:sqlite");

const handle = new DatabaseSync(DB, { readOnly: true });
const db = {
  all(sql, params = []) {
    return handle.prepare(sql).all(...params);
  },
};

const template = readFileSync(join(DIST, "index.html"), "utf8");

// The text routes come from the index page's own list, so the index links
// exactly the pages that are built.
function routes() {
  const texts = server.getTextIndex(db).sites.flatMap((site) => site.texts);
  const words = [...server.wordSlugs(db).values()];
  return [
    "/",
    "/about/",
    "/database/",
    "/contested/",
    "/texts/",
    ...texts.map((t) => `/texts/${t.slug}/`),
    "/words/",
    ...words.map((slug) => `/words/${slug}/`),
  ];
}

function write(route, html) {
  const out = route === "/" ? join(DIST, "index.html") : join(DIST, route, "index.html");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
}

// Canonical links, link previews and the sitemap need absolute URLs, and
// nothing else in the build knows the host: BASE is only the path.
// SITE_ORIGIN overrides it for another domain.
const ORIGIN = (process.env.SITE_ORIGIN ?? "https://www.andrewklong.com").replace(/\/$/, "");
const BASE = process.env.BASE ?? "/";

/**
 * Per-page <head>: what a search result and a link preview are made from.
 * `route` is null for the not-found page, which has no address of its own
 * and must stay out of the index.
 */
function head(data, route) {
  const title = server.title(data);
  const description = server.description(data);
  const image = server.previewImage(data);
  const meta = (attr, name, content) => `<meta ${attr}="${name}" content="${escapeHtml(content)}" />`;
  const tags = [meta("name", "description", description)];
  if (route === null) {
    tags.push(meta("name", "robots", "noindex"));
  } else {
    const url = ORIGIN + BASE + route.slice(1);
    tags.push(
      `<link rel="canonical" href="${escapeHtml(url)}" />`,
      meta("property", "og:site_name", "The Ariana Project"),
      meta("property", "og:type", data.route === "home" ? "website" : "article"),
      meta("property", "og:title", title),
      meta("property", "og:description", description),
      meta("property", "og:url", url)
    );
    if (image) tags.push(meta("property", "og:image", `${ORIGIN}${BASE}img/${image}`));
    tags.push(meta("name", "twitter:card", image ? "summary_large_image" : "summary"));
  }
  return tags.join("\n    ");
}

function page(data, route) {
  return template
    .replace("<!--app-title-->", escapeHtml(server.title(data)))
    .replace("<!--app-head-->", head(data, route))
    .replace("<!--app-html-->", server.render(data))
    .replace(
      "<!--app-data-->",
      `<script>window.__PAGE__=${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`
    );
}

let count = 0;
const written = [];
// The about page is prose, authored once in docs/ and rendered here so the
// document and the published page cannot say different things.
const ABOUT_MD = resolve(web, "..", "docs", "who-were-the-minoans.md");
if (!existsSync(ABOUT_MD)) {
  console.error(`missing ${ABOUT_MD}`);
  process.exit(1);
}
const aboutHtml = marked.parse(readFileSync(ABOUT_MD, "utf8"), { async: false });

for (const route of routes()) {
  const data = route === "/about/" ? server.aboutData(aboutHtml) : server.pageData(db, route);
  if (!data) {
    console.warn(`no data for ${route}, skipped`);
    continue;
  }
  // The home page states the download size; measure the file that ships.
  if (data.route === "home" && existsSync(DB + ".gz")) data.databaseBytes = statSync(DB + ".gz").size;
  write(route, page(data, route));
  written.push(route);
  count += 1;
}

writeFileSync(
  join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    written.map((route) => `  <url><loc>${escapeHtml(ORIGIN + BASE + route.slice(1))}</loc></url>\n`).join("") +
    `</urlset>\n`
);

// Pages serves 404.html for any unknown path. It is its own page, with links
// back in, so a mistyped address is not answered with the home page under the
// home page's title.
writeFileSync(join(DIST, "404.html"), page({ route: "notfound" }, null));
// Pages would otherwise run the output through Jekyll and drop files starting with _.
writeFileSync(join(DIST, ".nojekyll"), "");

console.log(`prerendered ${count} routes`);

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

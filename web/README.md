# The website

React over the corpus database, prerendered to static HTML. Design and
rationale: [`../docs/website-design.md`](../docs/website-design.md).

## Run it

```sh
# from the repository root, once: fetch the corpus and build the databases
python3 -m lineara build
python3 -m lineara images fetch   # optional: inscription images, see RIGHTS below
python3 -m lineara site data      # -> web/public/data/web.db (+ .gz), copies images

cd web
npm install
npm run dev                       # development server
npm run build                     # client + SSR bundle + prerender + checks
npm run preview                   # serve the build on :4173
npm run smoke                     # headless-browser test of the WebAssembly path
```

`BASE=/linear-a-seattle/ npm run build` builds for a GitHub Pages project site.

## How it fits together

```
lineara.db ──► python3 -m lineara site data ──► public/data/web.db(.gz)
                                                  │
                    ┌─────────────────────────────┴───────────────────┐
                    ▼                                                 ▼
        node:sqlite (prerender)                        sqlite-wasm (browser)
        scripts/prerender.mjs                          src/data/browser.ts
                    │                                                 │
                    └────────────► src/data/queries.ts ◄──────────────┘
                                   one set of queries
```

Both sides satisfy the same `Db` interface, so every query runs identically in
Node and in the browser. Pages are prerendered because GitHub Pages has no
rewrite rules — and because the text should be readable without JavaScript.

## Scripts that are not builds

- `scripts/check-dist.mjs` — fails the build if any unassigned code point
  reaches the HTML (the damage mark `U+1076B` appears 2,257 times in the
  corpus and renders as tofu), if an internal link is dead, if a page has no
  title, or if a Linear A glyph is missing its transliteration. Screen readers
  cannot pronounce Linear A, so that last one is an accessibility check.
- `scripts/smoke.mjs` — drives headless Chrome over the DevTools protocol and
  checks that sqlite-wasm boots, the database inflates and a query returns
  rows, and that the about page survives hydration. Node cannot exercise
  those paths. Set `CHROME=` to point at a browser. It loads `/?selftest`,
  which makes the page run its query on load.

## Layout

```
src/
  data/
    types.ts      shapes shared by both sides, including the Db interface
    queries.ts    every query the site runs
    node.ts       prerender adapter (node:sqlite)
    browser.ts    browser adapter (sqlite-wasm), gzip sniffing, SQLite header check
  pages/
    Home.tsx      corpus summary, featured texts, in-browser query
    Text.tsx      one face: signs, transliteration, readings
    About.tsx     ../docs/who-were-the-minoans.md, converted at prerender
  App.tsx, main.tsx (hydrate), entry-server.tsx (render + route data)
public/
  fonts/          Noto Sans Linear A, SIL OFL 1.1 — see FONTS.md
  data/           generated, not committed
```

## Findspots

The corpus names the site an object was found at but records no position, so
`data/sites.csv` supplies one per site name, each cited to the Wikidata item
it came from and tagged with what the point actually marks — the excavated
`site`, the `locality` around it, or only a `region`. Sites with no trusted
coordinates are still listed; their map link searches by name. Where the cited
item has an English Wikipedia article, the site name carries a `wiki` link
too. Correcting a row and rebuilding is enough to fix a pin. See the design
doc, "Findspots".

## Images and rights

`python3 -m lineara images fetch` downloads the facsimile drawings and
photographs from lineara.xyz at a pinned commit, for the 554 faces that get a
full page. They land in gitignored `data/upstream/lineara-images/`, and
`site data` copies them into `public/img/` and records each one's kind,
dimensions and credit.

It is polite about it. A file already on disk is not re-requested, and the
names that do not exist upstream are recorded in committed
`data/images-absent.json`, so they are not requested twice — a warm run makes
no network requests at all, and CI caches `data/upstream/` keyed on the two
pinned commits. Use `--force` to re-probe.

They are GORILA plate material, © École Française d'Athènes. Downloading them
for local work is fine. **Publishing them is redistribution and needs the
EFA's permission**, which is why CI downloads them only when the repository
variable `INCLUDE_IMAGES` is set, and deploys only when `PUBLISH_ALLOWED` is
set as well. `site data --no-images` builds without them.

## Analytics

`index.html` carries the Google Analytics 4 tag (`G-6W9SMS5BQ0`), the same
property as www.andrewklong.com. It sits in the template, so the prerenderer
copies it into all 302 built pages, the 404 included.

Two consequences worth stating, since the rest of these docs are careful about
what the site fetches. Every page now makes a third-party request to
googletagmanager.com before anything else loads, on a site that otherwise
serves only its own files. And GA4 sets cookies, while nothing here asks for
consent first — visitors in jurisdictions that require consent for analytics
cookies are not covered by anything the site currently does.

Removing it is deleting the two script tags from `index.html`.

## Not yet built

The ledger layout for accounting tablets, word-level alignment highlighting,
search, and word and sign pages. See the design doc's phases.

import { useEffect, useMemo, useState } from "react";
import { ReadingRow } from "../components/ReadingRow";
import type { GlossaryData, WordPageData, WordPlace } from "../data/types";

/** Lowercase, without the brackets and punctuation a gloss is written with. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9*\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Does this entry answer the query? Every word typed must appear, either in
 * a proposed meaning or in the transliteration — so "offering", "total" and
 * "ku-ro" all work in the one box. A whole-word match ranks above a partial
 * one ("offer" finds "offering", after any entry that says "offer").
 */
function matchRank(entry: GlossaryData["glossed"][number], terms: string[]): number {
  const form = entry.form.toLowerCase();
  const glosses = entry.readings.map((r) => plain(r.gloss));
  let rank = 0;
  for (const term of terms) {
    if (form === term || form.replace(/-/g, "") === term.replace(/-/g, "")) continue;
    if (glosses.some((g) => g.split(" ").includes(term))) continue;
    if (glosses.some((g) => g.includes(term)) || form.includes(term)) {
      rank = 1;
      continue;
    }
    return -1;
  }
  return rank;
}

/**
 * The glossary, and the English lookup over it. The list is complete in the
 * prerendered HTML; typing only filters what is already there, so the lookup
 * needs no database and the page reads the same without JavaScript.
 */
export function Glossary({ data }: { data: GlossaryData }) {
  const base = import.meta.env.BASE_URL;
  const [query, setQuery] = useState("");

  // The query lives in the address, so a search can be linked. Read after
  // hydration: the prerendered page is the unfiltered list.
  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get("q") ?? "");
  }, []);

  function update(next: string) {
    setQuery(next);
    const url = new URL(window.location.href);
    if (next.trim()) url.searchParams.set("q", next);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }

  const terms = useMemo(() => plain(query).split(" ").filter(Boolean), [query]);
  const shown = useMemo(() => {
    if (terms.length === 0) return data.glossed;
    return data.glossed
      .map((entry, i) => ({ entry, i, rank: matchRank(entry, terms) }))
      .filter((m) => m.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .map((m) => m.entry);
  }, [data.glossed, terms]);

  // The same box searches the full index by signs, so a word with no
  // proposed meaning is still found: "ku-ro", "kuro" and "ku ro" all match.
  const signs = (text: string) => text.toLowerCase().replace(/[^a-z0-9*]+/g, "");
  const typed = signs(query);
  const indexed = useMemo(
    () => (typed ? data.all.filter((word) => signs(word.form).includes(typed)) : data.all),
    [data.all, typed]
  );

  return (
    <article className="glossary">
      <h1>Words and proposed meanings</h1>
      <p className="lede">
        Every Linear A word that anyone has proposed a meaning for, with who proposed it and how
        firmly it is held. These are proposals, not translations: the script is undeciphered, and
        where sources disagree every one of them is shown.
      </p>

      <form className="lookup" role="search" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="lookup">Search words by a proposed meaning, or by their signs</label>
        <input
          id="lookup"
          type="search"
          value={query}
          placeholder="offering, total, ku-ro…"
          autoComplete="off"
          onChange={(event) => update(event.target.value)}
        />
      </form>
      <p className="layer-note" aria-live="polite">
        {terms.length === 0
          ? `${data.glossed.length} words have a proposed meaning, the most firmly held first.`
          : shown.length === 0
            ? `No proposed meaning mentions “${query.trim()}”. Most words have none; words spelled that way are listed below.`
            : `${shown.length} of ${data.glossed.length} words match “${query.trim()}”.`}
      </p>

      <ol className="words">
        {shown.map((entry) => (
          <li className="word" key={entry.slug}>
            <div className="word-head">
              <a className="form" href={`${base}words/${entry.slug}/`}>
                {entry.glyphs && (
                  <span className="word-glyphs" aria-hidden="true">
                    {entry.glyphs}
                  </span>
                )}
                <span className="word-form">{entry.form}</span>
              </a>
              <span className="attest">
                {entry.texts === 0
                  ? "only inside longer words"
                  : `${entry.texts} ${entry.texts === 1 ? "text" : "texts"}`}
              </span>
            </div>
            <ul className="readings">
              {entry.readings.map((reading, i) => (
                <ReadingRow reading={reading} key={i} />
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <h2 id="all">Every word</h2>
      <p className="layer-note">
        {typed
          ? `${indexed.length.toLocaleString("en")} of ${data.all.length.toLocaleString("en")} words contain the signs “${query.trim()}”.`
          : `The ${data.all.length.toLocaleString("en")} words of two or more signs that an editor has divided off, in the order of their transliteration. The number is how many texts each stands on. Most have no proposed meaning.`}
      </p>
      <ul className="word-index">
        {indexed.map((word) => (
          <li key={word.slug}>
            <a href={`${base}words/${word.slug}/`}>{word.form}</a>
            {word.texts > 1 && <span className="count"> {word.texts}</span>}
          </li>
        ))}
      </ul>
    </article>
  );
}

function Places({ places, showForm }: { places: WordPlace[]; showForm: boolean }) {
  const base = import.meta.env.BASE_URL;
  return (
    <ul className="hits">
      {places.map((place) => (
        <li key={place.id + place.form}>
          {place.slug ? <a href={`${base}texts/${place.slug}/`}>{place.id}</a> : <span>{place.id}</span>}
          {showForm &&
            (place.wordSlug ? (
              <a className="form-inline" href={`${base}words/${place.wordSlug}/`}>
                {place.form}
              </a>
            ) : (
              <span className="form-inline">{place.form}</span>
            ))}
          <span>{place.site ?? "findspot not recorded"}</span>
          {!showForm && <span>{place.type?.replace(/_/g, " ")}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * One word across the corpus. A proposed meaning has to make sense everywhere
 * the word stands, so the meanings and the places are on one page: this is
 * the check the site exists to make easy.
 */
export function WordPage({ data }: { data: WordPageData }) {
  const base = import.meta.env.BASE_URL;
  const w = data.word;
  const total = w.exact.length + w.inside.length;
  return (
    <article className="word-page">
      <h1>
        {w.glyphs && (
          <span className="word-glyphs" aria-hidden="true">
            {w.glyphs}{" "}
          </span>
        )}
        <span className="word-form">{w.form}</span>
      </h1>
      <p className="meta">
        Found on {total} {total === 1 ? "text" : "texts"} · <a href={`${base}words/`}>all words</a>
      </p>

      <h2>Proposed meanings</h2>
      {w.readings.length > 0 ? (
        <>
          <p className="layer-note">
            Each is one source’s proposal. A meaning has to hold on every text listed below.
          </p>
          <ul className="readings detailed">
            {w.readings.map((reading, i) => (
              <ReadingRow reading={reading} detail="shown" key={i} />
            ))}
          </ul>
        </>
      ) : (
        <p className="no-reading">No reading recorded. Where it stands is all that is known.</p>
      )}

      <h2>Where it stands</h2>
      {w.exact.length > 0 ? (
        <>
          <h3>As a word</h3>
          <Places places={w.exact} showForm={false} />
        </>
      ) : (
        <p className="no-reading">Nowhere as a word on its own.</p>
      )}
      {w.inside.length > 0 && (
        <>
          <h3>Inside a longer word</h3>
          <p className="layer-note">
            The same signs in sequence within another word. This is a lead, not evidence: the
            longer word may be unrelated.
          </p>
          <Places places={w.inside} showForm />
        </>
      )}

      {w.similar.length > 0 && (
        <>
          <h2>Similar forms</h2>
          <p className="layer-note">One sign added, dropped or changed, with the number of texts.</p>
          <ul className="similar">
            {w.similar.map((form) => (
              <li key={form.key}>
                {form.slug ? (
                  <a className="form-inline" href={`${base}words/${form.slug}/`}>
                    {form.form}
                  </a>
                ) : (
                  <span className="form-inline">{form.form}</span>
                )}
                <span className="count">{form.texts}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

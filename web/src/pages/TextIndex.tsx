import type { TextIndexData } from "../data/types";

/**
 * Every text that has a page, by findspot.
 *
 * The home page shows a handful; this is the way to the rest. It is plain
 * links in prerendered HTML on purpose, so a crawler, a link checker and a
 * reader without JavaScript all reach every text the same way.
 */
export function TextIndex({ data }: { data: TextIndexData }) {
  const base = import.meta.env.BASE_URL;
  const anchor = (site: string | null) =>
    "site-" + (site ?? "unrecorded").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <article className="text-index">
      <h1>All texts</h1>
      <p className="lede">
        The {data.total.toLocaleString()} inscribed faces that carry two or more syllabic signs,
        grouped by where they were found. Most of the rest of the corpus is nodules with a single
        sign, which have no page of their own.
      </p>

      <ul className="site-jump">
        {data.sites.map((group) => (
          <li key={group.label}>
            <a href={`#${anchor(group.site)}`}>{group.label}</a>{" "}
            <span className="count">{group.texts.length}</span>
          </li>
        ))}
      </ul>

      {data.sites.map((group) => (
        <section key={group.label}>
          <h2 id={anchor(group.site)}>
            {group.label} <span className="count">{group.texts.length}</span>
          </h2>
          <ul className="featured">
            {group.texts.map((text) => (
              <li key={text.slug}>
                <a href={`${base}texts/${text.slug}/`}>{text.id}</a>
                <span className="site">{text.type?.replace(/_/g, " ")}</span>
                <span className="snippet">{text.translit}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}

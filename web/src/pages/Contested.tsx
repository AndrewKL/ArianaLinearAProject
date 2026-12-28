import { CollectionCredit } from "../components/CollectionCredit";
import type { ContestedData } from "../data/types";

/**
 * What the sources leave open, as a collection records it. The positions are
 * the collection's wording and carry the scholars it cites, with pages; the
 * page repeats them without choosing between them.
 */
export function Contested({ data }: { data: ContestedData }) {
  const base = import.meta.env.BASE_URL;
  const collection = data.issues[0]?.collection ?? null;
  return (
    <article className="contested-page">
      <h1>Contested questions</h1>
      <p className="lede">
        Points in the Linear A accounting documents where the sources disagree: competing values or
        readings, each with the scholar who holds it, and the texts each one touches. Neither side
        is chosen here.
      </p>
      {collection && (
        <p className="layer-note">
          Collected in <CollectionCredit collection={collection} />. {collection.note}
        </p>
      )}
      {data.issues.map((issue) => (
        <section className="issue" id={issue.issueId} key={issue.issueId}>
          <h2>{issue.question}</h2>
          <p>{issue.positions}</p>
          <p className="meta">
            Texts:{" "}
            {issue.documents.map((document, i) => (
              <span key={document.id}>
                {i > 0 && " · "}
                {document.slug ? (
                  <a href={`${base}texts/${document.slug}/`}>{document.id}</a>
                ) : (
                  document.id
                )}
              </span>
            ))}
          </p>
          <p className="attribution">Sources: {issue.sources}</p>
          {issue.references.length > 0 && (
            <details className="reading-detail">
              <summary>Full references</summary>
              <ul>
                {issue.references.map((reference) => (
                  <li key={reference.shortRef}>
                    <b>{reference.shortRef}</b> —{" "}
                    {reference.url ? (
                      <a href={reference.url} rel="nofollow noopener">
                        {reference.fullRef ?? reference.url}
                      </a>
                    ) : (
                      reference.fullRef
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
    </article>
  );
}

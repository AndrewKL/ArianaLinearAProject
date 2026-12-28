import type { ClaimCollection } from "../data/types";

/**
 * The citation of a collection, in full: author, title, version and year,
 * DOI, licence, peer-review status. Shown wherever its claims appear, so the
 * collection is credited and never merely implied.
 */
export function CollectionCredit({ collection }: { collection: ClaimCollection }) {
  return (
    <>
      {collection.author},{" "}
      {collection.url ? (
        <a href={collection.url} rel="nofollow noopener">
          <i>{collection.title}</i>
        </a>
      ) : (
        <i>{collection.title}</i>
      )}
      {collection.version ? `, v${collection.version}` : ""}
      {collection.year ? ` (${collection.year})` : ""}
      {collection.doi ? `, doi:${collection.doi}` : ""}
      {collection.licence ? `, ${collection.licence}` : ""}
      {collection.peerReviewed === 0 ? ", not peer-reviewed" : ""}
    </>
  );
}

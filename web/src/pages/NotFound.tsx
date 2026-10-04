/**
 * What an unknown address gets. GitHub Pages serves this for every path it
 * has no file for, so the links are the point: the reader came for a text,
 * and the index of texts is where to find it.
 */
export function NotFound() {
  const base = import.meta.env.BASE_URL;
  return (
    <article>
      <h1>Page not found</h1>
      <p className="lede">There is no page at this address.</p>
      <p>
        A text that has a page is listed under <a href={`${base}texts/`}>All texts</a>, by
        findspot. Faces with a single sign, or none, have no page of their own.
      </p>
      <p>
        <a href={base}>Back to the start</a>
      </p>
    </article>
  );
}

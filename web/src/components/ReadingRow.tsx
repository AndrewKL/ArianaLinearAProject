import type { Reading } from "../data/types";

const CONFIDENCE_BARS: Record<Reading["confidence"], string> = {
  established: "▰▰▰▰",
  "widely-accepted": "▰▰▰▱",
  debated: "▰▰▱▱",
  speculative: "▱▱▱▱",
};

/**
 * One proposed meaning: how firmly it is held, what it says, and whose it is.
 * Never colour alone — the bars and the written label say the same thing.
 *
 * `detail` adds the evidence the source offers. On a word's own page it is
 * "shown"; on a text page, where a dozen words each carry several readings,
 * it is "folded" behind a disclosure. That is a <details> element, so it
 * opens without JavaScript and its text is in the page for a search to find.
 */
export function ReadingRow({
  reading,
  detail = "none",
}: {
  reading: Reading;
  detail?: "none" | "shown" | "folded";
}) {
  const evidence = (reading.basis || reading.note || reading.proposedOn) && (
    <>
      {reading.basis && <p>{detail === "shown" ? <b>What this rests on. </b> : null}{reading.basis}</p>}
      {reading.note && <p>{reading.note}</p>}
      {reading.proposedOn && <p>Proposed on {reading.proposedOn}.</p>}
    </>
  );
  return (
    <li className={`reading ${reading.confidence}`}>
      <span className="bars" aria-hidden="true">
        {CONFIDENCE_BARS[reading.confidence]}
      </span>
      <span className="confidence">{reading.confidence.replace("-", " ")}</span>
      <span className="gloss">{reading.gloss}</span>
      <span className="attribution">
        {[
          `— ${reading.sourceLabel}`,
          reading.peerReviewed === 0 ? "not peer-reviewed" : "",
          reading.scope === "part" ? `on the part ${reading.matchedForm.toLowerCase()}` : "",
        ]
          .filter(Boolean)
          .join(", ")}
      </span>
      {detail === "shown" && evidence && <div className="reading-detail">{evidence}</div>}
      {detail === "folded" && evidence && (
        <details className="reading-detail">
          <summary>What this rests on</summary>
          {evidence}
        </details>
      )}
    </li>
  );
}

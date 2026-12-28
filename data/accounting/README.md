# The accounting edition (Goi 2026): claims and contested questions

`claims.csv`, `contested.csv` and `sources.csv` are copied unmodified from
Gabriele Goi's *An accounting edition of the Linear A administrative
documents*, version 0.3 (preview), December 2026.

- DOI: <https://doi.org/10.5281/zenodo.25114361>
- Author: Gabriele Goi (independent researcher, Milan)
- Licence: **CC BY 4.0** for the edition's own tables, counts and paraphrases.
  The files under its `sigla_cc-by-nc-sa/` folder are CC BY-NC-SA 4.0 and are
  **not** copied here.
- Not peer-reviewed. The edition adds no interpretation of its own beyond the
  arithmetic, and does not translate Minoan words.

| file | what it holds | SHA-256 |
|---|---|---|
| `claims.csv` | 958 statements scholars make about documents: `doc_id`, `author`, `short_ref`, `pages`, `via` (the original author, when the claim is reported by someone else), `topic`, `paraphrase_en`, `first_hand` (`yes` / `no` / `ours`) and the edition's own numbered note | `afb985a25b8e4bc290690f31f41d1dc3ce7fd8851d6a496ccf630bf04b988fe9` |
| `contested.csv` | 8 open questions: `issue_id`, `question`, `positions` (competing values, each with its source), `documents`, `sources` | `1fb532734cc8d189fde78cdadc7d720f5b5b29ec537a242443b49b41f48770a6` |
| `sources.csv` | the edition's bibliography: full reference for each short name it cites | `3fd18f45036c28ea79fae649f68fa817b96500df7552ca7e5fceddb609d9cae1` |

`collection.json` is ours, not the edition's: it is the citation the site
renders wherever a claim or a contested question is shown.

## How the site uses them

`lineara/build.py: load_accounting()` loads the three files into the
`collections`, `claims`, `claim_faces`, `contested`, `contested_faces` and
`bibliography` tables. A claim's `doc_id` (the edition writes documents without
spaces: `HT110`, `HT123+124`) is resolved to the corpus faces it covers
(`HT 110a` and `HT 110b`; `HT 123+124a` and `HT 123+124b`).

Every claim is shown with **both** attributions: the original author
(`short_ref`, `pages`, and `via` where the claim was reported second-hand) and
the collection it was taken from, cited with its DOI, licence and
not-peer-reviewed status wherever its claims appear. The site takes only the
claims and the contested questions — none of the edition's typologies, totals
or author counts.

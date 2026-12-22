# Design

## Context

The comparer reports a row whose captures differ in size as `size-mismatch` with both sizes and no discrepancies, since it only compares pixels at the same place. Triage clusters discrepancies by the hash of their pixels and their place.

## Decisions

- **Cluster in triage, not in the comparer.** The report already holds the sizes and both captures. Triage reads the two images and needs no new contract.
- **The key of a size difference is its change of size and its differing band.** The band is what is left of the canonical rows after the rows equal from the top and from the bottom. In the recorded run 45 dialogs of many sizes share the change +0,+5 and a band in rows 7 to 18, and two more with the same change differ further down. Those two are a cluster of their own: a repair passes only when all of its cluster's captures match, so one capture with a second difference would reject a right fix for the other 45. When the widths differ no row can be equal, and the change of size alone decides.
- **A fixed tolerance of 8 pixels** for the band, not the 97 % of the position rule: the parts of a window keep their pixel height whatever the window's size.
- **The prompt says what the evidence is, not what the cause may be.** The section is added only for size differences and adds `+size-v1` to the prompt version, so every other prompt keeps its text, version and certificates.
- **`improved` in widening.** The two dialogs above get the canonical height from a right fix and still differ. As `changed` they would block it. The rule is narrow: a width or height that was wrong is now exactly the canonical one, the other did not change to a wrong value, and fewer pixels differ. A capture that only came nearer stays `changed`, since hiding a row of controls does that too. The row stays in the findings, and the next thread reports what still differs in it.
- **Only clusters of one case are retaken.** A difference that two cases show has come back already.
- **The retake runs the canonical side live.** The odd capture may be the cached one, and a retake against it would confirm the difference for ever.
- **Only a full match drops a cluster.** A missing capture, a failed action or any difference keeps it.
- **A second appearance is investigated.** The store keeps each dropped cluster under its identity with the run that showed it. The same recorded captures, which the next thread reuses, are the same appearance; other captures are a new one. A cached canonical capture that was the odd one out returns in every new run, so the hashes of both files identify the appearance; the candidate must not have changed in any pixel.
- **A difference that came back once cannot be dropped.** An intermittent difference can match in a later retake, so `recurred`, `seen-again` and `several-cases` are stored too and end the retakes of that identity.
- **Unattended threads and evals leave size differences out.** Their prompts have a section no eval run has measured, so no certificate covers it.
- **A dropped cluster keeps the outcome at `findings_remaining`.** It was seen once and nothing explained it.

## Risks

- A patch could make a window's size right and its content worse. The captures of the cluster must match in full, and the next thread reports every other capture that still differs.
- A difference that appears rarely needs two appearances before a model looks at it. Its first is on record.

## Evidence

Tests prove the grouping, the retake's decisions, the routing and the attribution. Triage of the recorded run shows the grouping on real captures. That a model finds the cause and that a fix passes, only a live run can prove.

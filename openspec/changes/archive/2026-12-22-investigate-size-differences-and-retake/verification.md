# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

## Tests

| Command | Result |
|---|---|
| `retake`, `triage-size`, `widening-attribution`, `widening-graph`, `fix-priors`, `eval-dataset`, `graph` and `diagnosis-graph` tests, on the final code | 114 tests, 114 passed |
| `validation`, `repair-patch`, `tuning-prompts`, `dashboard` and `loop-activity` tests, before the review's fixes | passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 20 passed, 0 failed |

A complete run of the workflow suite on an earlier state had 902 of 912 tests passing; the 10 others are in the files above and pass now. The complete suite runs again in the pull request's CI.

An independent review of the first implementation found six problems, all fixed: a difference that had come back could be dropped by a later retake, a cached canonical capture was blamed without having changed, the retake did not check its inputs, unattended threads would have used prompts no certificate covers, `improved` accepted a size that only came nearer, and an equal change of size ranked as an equal image in the retrieval of earlier fixes.

A second review of those fixes found three more, fixed too: records about size differences could make an automatic tuning due that has nothing to freeze, a one-off beside a lasting difference of the same capture was recorded as recurring, and `improved` accepted a side that was wrong the other way.

## The recorded run

Triage of this change ran over the captures and reports of a recorded thread with 134 cases, into a scratch folder.

| | Recorded | This change |
|---|---|---|
| Clusters | 3 | 7 |
| Other findings | 50, all `size-mismatch` | 0 |

The 50 size differences form 4 clusters: +0,+5 in canonical rows 7 to 18 (45 captures), +0,+5 reaching further down (2), -9,+5 (2) and -3,+5 (1). The retake would capture the 4 clusters that one case shows: that last one and the 3 pixel differences. `bin/ChummerGenSR4.exe` has its pinned SHA-256 `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## Unverified

A retake on the desktop, and the model jobs, repair and widening of a size difference. They need a live run of the operator command.

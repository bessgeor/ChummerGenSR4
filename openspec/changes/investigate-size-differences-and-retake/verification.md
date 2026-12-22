# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

## Tests

| Command | Result |
|---|---|
| `triage-size`, `retake`, `widening-attribution`, `widening-graph`, `graph`, `diagnosis-graph`, `validation`, `repair-patch`, `tuning-prompts`, `dashboard` and `loop-activity` tests | 152 tests, 152 passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 20 passed, 0 failed |

A complete run of the workflow suite before the last edits had 902 of 912 tests passing; the 10 others are in the files above and pass now. The complete suite runs again in the pull request's CI.

## The recorded run

Triage of this change ran over the captures and reports of a recorded thread with 134 cases, into a scratch folder.

| | Recorded | This change |
|---|---|---|
| Clusters | 3 | 7 |
| Other findings | 50, all `size-mismatch` | 0 |

The 50 size differences form 4 clusters: +0,+5 in canonical rows 7 to 18 (45 captures), +0,+5 reaching further down (2), -9,+5 (2) and -3,+5 (1). The retake would capture the 4 clusters that one case shows: that last one and the 3 pixel differences. `bin/ChummerGenSR4.exe` has its pinned SHA-256 `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## Unverified

A retake on the desktop, and the model jobs, repair and widening of a size difference. They need a live run of the operator command.

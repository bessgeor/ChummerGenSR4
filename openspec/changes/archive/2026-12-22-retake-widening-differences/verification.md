# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

| Command | Result |
|---|---|
| `widening-graph`, `widening-attribution`, `widening-tries`, `widening-branch`, `loop-graph`, `loop-rules`, `fix-promotion` and `fix-changes` tests | 88 tests, 88 passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 0 failed |

The recorded level had 325 captures. 5 were outside the threshold: 2 `introduced`, each only by the highlight border of the button that was clicked, and 3 that did not fail it.

An independent review of a first version with a single retake found that clocks and text cursors made it a matter of chance, that a one-off on a screen with an older difference still rejected the patch, that a retake could put an unlisted one-off into the baseline, and that one failed retake could end the loop. All four are fixed.

## Unverified

A retake of a level on the desktop. It needs a live run of the operator command.

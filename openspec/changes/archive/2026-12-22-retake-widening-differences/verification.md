# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

| Command | Result |
|---|---|
| `widening-graph`, `widening-attribution`, `widening-tries`, `widening-branch`, `loop-graph`, `loop-rules`, `fix-promotion` and `fix-changes` tests | 86 tests, 86 passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 0 failed |

The recorded level had 325 captures. 5 were outside the threshold: 2 `introduced`, each only by the highlight border of the button that was clicked, and 3 that did not fail it.

## Unverified

A retake of a level on the desktop. It needs a live run of the operator command.

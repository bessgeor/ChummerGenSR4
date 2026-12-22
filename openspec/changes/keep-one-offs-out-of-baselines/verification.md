# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

| Command | Result |
|---|---|
| `widening-graph`, `widening-attribution`, `widening-tries`, `loop-graph`, `fix-promotion` and `fix-changes` tests | 67 tests, 67 passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 0 failed |

## Unverified

Two promotions with a cleared one-off in a live thread.

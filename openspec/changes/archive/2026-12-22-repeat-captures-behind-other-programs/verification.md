# Verification

Host: Windows 10 Pro 22H2, .NET SDK 10.0.405, Node 22.17.0. No screenshot was taken for this change.

| Command | Result |
|---|---|
| `dotnet test parity/tests/Parity.Tests` | 347 tests, 347 passed |
| `npm run contracts:test` | 9 passed |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 0 failed |

## Unverified

A repeat after another program really took the foreground. The repeat itself ran twice in a live run, after pointer moves.

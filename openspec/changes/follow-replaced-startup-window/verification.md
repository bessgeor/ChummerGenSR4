# Verification

Host: Windows 10 Pro 22H2, .NET SDK 10.0.405, Node 22.17.0. No screenshot was taken for this change.

| Command | Result |
|---|---|
| `dotnet test parity/tests/Parity.Tests` | 357 tests, 357 passed |
| `npm run openspec:validate` | 0 failed |

## Unverified

A real window replacement during an activation, and that this is what ended the side of the live run: its failure said only that the window was gone.

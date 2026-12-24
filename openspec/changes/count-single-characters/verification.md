# Verification

- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.
- CI run 51568016297, job `dotnet` on Windows: `Parity.Tests` 364 of 364 and `Parity.Hosted.Tests` 78 of 78 passed, none skipped.
- The captures of 1,108 earlier runs were compared again pixel by pixel, read-only, on the owner's desktop: all 7,084 passed pairs have no differing pixel.
- Not verified live: a loop with this runner.

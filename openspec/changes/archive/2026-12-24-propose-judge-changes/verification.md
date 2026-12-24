# Verification

- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.
- `self-repair.test.ts` makes a proposal over a real git repository with a stand-in GitHub: it stays open, a merge of it is refused, the loop stays stopped and goes on after somebody else merged it.
- `known-differences.test.ts` passes. `KnownDifferencesTests` runs in CI's job `dotnet` on Windows.
- Not verified live: a proposal by real models, and CI's job `proposal`, which runs only for a proposal.
- `check-proposal.ts` ran by hand on two toy proposals: it accepted a small sound one, and refused one that lowered a goal and removed the known differences.

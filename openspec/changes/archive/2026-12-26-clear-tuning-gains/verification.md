# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- The tests in `tuning-*.test.ts` pass on Linux. A candidate without a gain on the test items is refused with its reason, and one with a clear gain is activated, published and rolled back as before.
- Fixtures whose candidate had only held its score on the test items now let it gain there, since it would be refused.
- The figures in `design.md` come from a simulation, not from real tunings.
- Not verified live: a real tuning with 24 items.

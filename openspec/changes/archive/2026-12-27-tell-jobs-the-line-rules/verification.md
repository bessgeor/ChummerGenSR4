# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `self-repair.test.ts`: each example is refused by the program; those for tests without a window are not refused elsewhere; a repair is told the rules for TypeScript, a proposal those for C#, too.
- `ability-growth.test.ts`: the first prompt of an ability holds the rules, that of a revision the one on its own tests.
- Not verified live: a job with these prompts.

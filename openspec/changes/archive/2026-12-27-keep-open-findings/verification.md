# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `ability-growth.test.ts`: a revision is killed in its second round, after a window test failed in the first; the next one starts from the first round's commit, is told the failure, and the pull request does not show it.

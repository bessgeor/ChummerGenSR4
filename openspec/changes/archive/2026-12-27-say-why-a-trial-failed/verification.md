# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `ability-growth.test.ts`: a failed action with a kind only the changed tool knows, a failed start, a coverage file without cases or with an unknown shape, and a run without any reason.
- `discovery-proof.test.ts` passes unchanged.
- Not verified live: a failed trial on the desktop.

# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `widening-graph.test.ts`: two repairs of the same file; the second ends `covered`, without a build, a capture or a label. While one of its captures differs or was not shown, it is widened, and a patch that conflicts is rejected as before.
- `loop-graph.test.ts`: both clusters end `fixed` with one merge.
- Not verified live: a thread on the desktop with such a pair.

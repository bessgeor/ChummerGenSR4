# Tasks

- [x] 1.1 Cluster size differences in triage and hand both whole captures to the jobs. Evidence: `triage-size.test.ts` passes.
- [x] 1.2 Attribute a capture whose size came nearer as `improved`. Evidence: `widening-attribution.test.ts` passes.
- [x] 1.3 Retake the clusters of one case before diagnosis, record the dropped ones, and end them `not_reproduced`. Evidence: `retake.test.ts`, `graph.test.ts` and `diagnosis-graph.test.ts` pass.
- [x] 1.4 Triage the recorded run with the new code, update `AGENTS.md` and write `verification.md`. Evidence: the recorded 53 differences form 7 clusters.
- [x] 1.5 Archive the change with `openspec archive investigate-size-differences-and-retake`. Evidence: `npm run openspec:validate` passes after the archive.

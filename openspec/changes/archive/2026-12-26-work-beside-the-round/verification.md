# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `beside-round.test.ts`: one job runs beside a thread and outlasts it, none starts while it is held back, a stop request lets its step end, any other end aborts it, it pauses with the loop, two pools share the places and a killed process gives its place back, and two processes use worktrees of one repository at the same time while one merges into the checkout.
- `ability-growth.test.ts`: beside a thread that staged a file an ability is proposed and the checkout stays as it was; a merged program is taken in only between two threads.
- `npm run workflow:test` on Linux: the six tests that fail there fail on `master`, too, since they need Windows. CI runs all on Windows.
- Not verified live: work beside a real thread, and the app's build for a trial (Windows only).

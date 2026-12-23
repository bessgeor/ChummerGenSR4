# Verification

- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.
- `self-repair.test.ts` runs whole repairs over a real git repository with a stand-in GitHub and stand-in agents. `supervise-loop.test.ts` runs the supervisor over stand-in loops.
- The real checks ran once by hand on this repository with a toy change: the test failed on the old source, passed on the new one, and `node_modules` was untouched.
- Not verified live: a repair by real models, on Windows, or of a real failure.

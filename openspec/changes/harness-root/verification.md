# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate`, `npm run ci:test` (30 of 30) and `node ci/app-lines.mjs` pass.
- `harness-root.test.ts`: the root is the folder the harness's files lie in; paths made for another project keep it and put the output of runs in the project; neither a repair, a proposal nor an ability reaches the file or its test.
- Of the tests beside it, run on Linux (`adapter`, `app-names`, `compose-workflow`, `discovery-graph`, `discovery-runner`, `self-repair`, `ability-growth`, `steps`), 98 pass and the 3 of `compose-workflow` fail, which fail on Linux on master too.
- The full test suite runs in CI on Windows.
- Not verified live: nothing reads the new root yet.

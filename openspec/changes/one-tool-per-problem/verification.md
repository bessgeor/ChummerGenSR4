# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `build-tool.test.ts`, with scripted agents: the plan is shown the other open findings; the pull request, the stored tool and its evidence name the joined one and not the one left out; a plan that names an unknown finding, names one twice or names one without a change is refused; a joined finding waits for the shared tool, is due again when that did not help and keeps a try of its own.
- The revision tests in `build-tool.test.ts` pass with evidence that holds no joined findings, as a tool from before this change has.
- `retro-job`, `dashboard`, `ability-growth`, `self-repair` and `app-names` tests pass. The full suite runs in CI on Windows.
- Not verified live: no real model has joined findings yet.

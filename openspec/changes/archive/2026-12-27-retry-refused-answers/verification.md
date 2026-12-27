# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `claude-adapter`, `claude-api-adapter`, `agents`, `self-repair`, `ability-growth`, `beside-round` and `discovery-graph` tests pass on Windows (130 tests). In `claude-adapter.test.ts` a stand-in for the CLI gives two refused answers and then a valid one: the job succeeds, each next prompt holds the refused answer and the reason, and usage and duration are those of all three runs. A second run that crashes leaves the job with its refused answer. The job ends after three refused answers, and after the first when it is writable or out of time.
- The failure behind the change was seen live: a rank job on the CLI named an unknown case, and the loop ended with status 2.
- Not verified live: a real second answer of the CLI, and a self repair that reads a discovery's folder.

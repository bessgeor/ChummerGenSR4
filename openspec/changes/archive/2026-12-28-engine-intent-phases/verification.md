# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. The real GSD Path 1.7.1 checks every
phase in a scratch repository; all agents are scripted. No model ran.

- **From a new goal to its decisions** (`gsd-path-intent.test.ts`): six jobs lead through the four phases and stop at
  `decide/done`, before any plan. Only the two research jobs had web access. Run again, no job starts.
- **Questions** (same file): an open question holds the work, also when it is run again without an answer. With the answer
  the same phase goes on and its prompt holds what the person said. A job that asks an answered question again is sent
  back.
- **Refused files** (same file): a map without its section, an audit that leaves out a document and evidence without a
  finding each go back to their own job only, two of them at once without overwriting each other. An intent refused three
  times ends the work.
- **A usage limit** (same file): the evidence that was finished stays, and only the stopped job runs again.
- **Web access** (tests of the three adapters): the Claude CLI and Codex give it only to a job that asks for it; the
  adapter for the API leaves such a job to the CLI.
- **The planning** (`gsd-path-plan.test.ts`), whose graph was taken apart, passes unchanged.
- 526 tests about goals, jobs, retros and the engine pass. Two fail here and on the branch below too (a program's name on
  Windows, a merge in `self-program-repository.test.ts`). `npm run ci:test` (55), the type check, `ci/app-lines.mjs` and
  `ci/task-format.mjs` pass.

## Not verified

- The new prompts with real models, and so how often a gate refuses a file or a person is asked.
- Web access with a real job. That a research job keeps the project's code and names out of its searches is only told to
  it; nothing checks it.

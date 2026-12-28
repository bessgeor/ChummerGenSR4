# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. The real GSD Path 1.7.1 checks and
approves the plans in a scratch repository; all agents are scripted. No model ran.

- **From a decided goal to a built one** (`gsd-path-plan.test.ts`): a plan is attacked, sent back with the finding, changed
  and approved, and `build-loop.ts` builds it to the end. The planner had also changed the intent, written code and left out
  a check: the intent stayed, the code was not taken, and the harness's check stood in the task.
- **Rules before the challenge** (same file): a task outside the goal's folders, a plan that GSD Path's gate refuses and a
  file that is no task each go back to the planner. After the third the planning ends, and no challenge was asked.
- **The person's approval** (same file): without it no job starts. When it is lost during the planning, the plan is not
  approved, and after a new approval the planning ends without repeating a job.
- **A usage limit** (same file): the planning waits and asks the same job again.
- 96 other tests that touch the changed files pass, also those of the unchanged prompts, and `npm run ci:test` (55),
  `npm run workflow:typecheck` and `node ci/app-lines.mjs` pass.

## Not verified

- The new prompts with real models. They say what the agents of the planner comparison were told, in other words: there
  GSD Path's planner wrote plans that passed its gate, and our challenge prompt for one task found missing tests in them.
- Whether three plans are enough. No plan of the comparison was planned a second time.

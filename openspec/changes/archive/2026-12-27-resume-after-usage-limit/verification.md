# Verification

All on Linux with fake agents, on master `5854308`.

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- The tests of repair, self-repair, abilities, work beside a round, goals, widening, publication, fix evidence and the shared rounds pass: 239 tests, and the fix evidence and publication tests on their own.
- **A limit in the middle of an attempt.** A repair, a review that asks for a revision, the revision and the approving review ran once without a limit and once with a limit at each of the four jobs; a stopped developer left half a change. Each time only the stopped job ran twice, and status, answer, patch size, labels, model time charged and the source that was built were the same as without a limit. The state went through JSON between the two halves.
- Also tested: three planned subtasks, two tries, a stop during the wait with a resume by another process, a run killed after it went on, five hours of waiting that leave the deadline as it was, and a budget spent meanwhile.
- **A limit in work on the program.** A limit in the plan, the change and the review each ended in the same merged pull request, with only the stopped job run twice. Before, the repair ended there.
- **The goal loop** had no such bug: its test for a limit repeats only the stopped job, unchanged.
- **Nothing else changed.** The 44 recorded runs of the shared block's change give the same jobs, prompts, records and log lines as master, apart from the four with a limit and the new `parked` field.

Four tests that expected the attempt to start over were changed: they expect it to go on.

Not verified: a real usage limit and a live loop. The whole suite runs on Windows in the pull request's CI.

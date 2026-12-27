# Verification

Tested on Linux with Node 22, `workflow/tests/block-lists.test.ts` and `workflow/tests/block-run.test.ts` (12 tests).
The same files run in CI on Windows before the merge.

- **Three homes**: the project's entry wins over a pack's; only named packs count; `develop-review` is refused in a pack
  and in a project; each wrong list is a setup error that names what is wrong.
- **Separate program**: Node programs started as blocks read the request, answer with findings, proof and output, and
  leave their request, answer and output in the run's folder, also with names that are not ASCII.
- **Broken blocks**: a crash after a written `passed`, no answer, an unreadable or wrong answer, missing proof, a run past
  its time limit, a stopped run and a program that cannot start are each a setup error.
- **No keys**: a block started with keys, a token and a password in the environment lists none of them.
- **Judging by place** and **out of the loop's reach**: tests over all places and all three reaches.
- The engine's own test passes unchanged after its rule for keys moved to the shared place.
- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.

## Not verified

- A block that a project really uses. The next change brings the first one.
- A block in another language than JavaScript.

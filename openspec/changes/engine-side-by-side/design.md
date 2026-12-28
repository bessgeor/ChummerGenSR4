# Design

- **A program around the driver, no fork.** George prefers a decorator over a changed copy. `side_by_side.py` imports the
  published driver, wraps its function `ready`, and hands over the arguments. The package's files are still compared with
  their fingerprint first.
- **Only one of the two rules of the trial.** The prototype (closed pull request 270) also put off the earlier tasks'
  checks and ran them itself at the end of a wave. Here a task's check only looks for the harness's proof, which takes a
  moment, and `wave-check.ts` already runs all checks on the combined result. So that half is not needed.
- **What stays.** Tasks of a wave that name the same file are refused by GSD Path as before, and a task that a plan
  replaces by another still counts for the order.
- **A project's own copy.** GSD Path may load its scripts from the project. If `build_state.py` there is not the published
  one, the rule stays, and the build is only slower.

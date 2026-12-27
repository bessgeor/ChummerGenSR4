# Design

- **One workflow file, not two.** `gate` needs to see every job, and a job of a called workflow that was skipped by mistake would look like one that passed. At the move each repository keeps the jobs of its side.
- **Delete the other side instead of trusting the lists.** A list of what tests read can be wrong. A missing file cannot be read, so a wrong entry shows as a failure.
- **The pin is one variable.** After the move `HARNESS_COMMIT` holds a commit of the harness's repository and `HARNESS_REPOSITORY` its name. Until then a real pin would test a pull request of the harness against an old harness.
- **The planner's own tests stay with both sides.** `npm run ci:test` compares the sides (ownership, sample project), so it needs both and runs in `plan`.
- **Goal tests are the project's for now.** Files such as `goal-graph.test.ts` read the real goal files in a few of their tests and run whole on the project's side. Splitting them follows.

What a rehearsal proves: that no check reads the other side's files, and that paths between two folders fit. Only CI on Windows proves the build of the app, the C# tests and the coverage share.

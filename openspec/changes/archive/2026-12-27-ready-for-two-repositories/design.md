# Design

## Who moves the pin

The project's CI fetches the harness at a fixed commit, so that a change of the harness cannot turn the project's checks red by itself. But the loop repairs itself and builds abilities, and then publishes cases that need them. With a pin that stays behind, those cases would fail in CI.

- **CI takes the newest harness.** No pin to move, but then a run says nothing about a known harness, and two runs of one commit can differ.
- **A person or a robot moves it.** The loop would wait for a person, or CI would need a token that can write.
- **The loop moves it (chosen).** It knows which commit it runs. The pull request goes first in each publishing step, so CI already uses the new harness when the cases come. If CI fails with it, the pin stays, the log says so, and the other changes are judged by the old harness.

The commit is the merge base of the checkout and the harness's default branch: the newest commit that runs here and that CI can fetch. The loop never moves the pin back and leaves it alone when it names a commit this harness does not hold.

## The planner

The planner needs the text of both sides to tell which tests a file reaches. It reads each side's files from that side's checkout, by `ci/ownership.json`. The commits it compares are the project's when `--project` is given. The line check is planned on both sides, since a change of either can bring a line of the app into the harness.

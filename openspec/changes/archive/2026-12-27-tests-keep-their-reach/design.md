# Design

- **Coverlet, not our counting copy.** `Parity.ModelReach` counts what the running app calls. Coverlet does this for test projects and is maintained. Compared before: dotnet-coverage has Microsoft's own terms, AltCover was not tried.
- **Both sides are measured in the job.** A stored number would have to be kept current by every change, also the loop's. Building and testing the commit before takes about half a minute.
- **By percent, not by name.** The person asked for a coverage share that no change may reduce against `master`; it is one number and the usual rule. Known limits: a lost test can be made up for by another, which is why the methods that lost theirs are still named, and removing well-tested code lowers the share, so such a change adds a test.
- **No tolerance.** The shares are compared as whole numbers of lines, not rounded.
- **A method that moved or takes other parameters is found again**, so the hint is not full of moved code: by its name and parameters, or by its class and name, when exactly one new method fits. The goals move code between classes and replace XML parameters.
- **Only a pull request is measured.** A push to `master` is one that was measured already.
- **The loop hears of it only from CI.** A step whose pull request fails here stays open and holds back the ones after it. Measuring on the loop's machine would need coverlet there, which is a person's decision.

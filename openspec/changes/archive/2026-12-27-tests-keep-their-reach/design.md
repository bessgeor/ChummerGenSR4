# Design

- **Coverlet, not our counting copy.** `Parity.ModelReach` counts what the running app calls. Coverlet does this for test projects and is maintained. Compared before: dotnet-coverage has Microsoft's own terms, AltCover was not tried.
- **Both sides are measured in the job.** A stored number would have to be kept current by every change, also the loop's. Building and testing the commit before takes about half a minute.
- **By name, not by percent.** Deleting tested code lowers a percentage, and adding untested code does too, though neither loses a test. A name says which test to write.
- **A method that moved or takes other parameters is found again** by its name and parameters, or by its class and name, when exactly one new method fits. The goals move code between classes and replace XML parameters, which would otherwise be the way to lose its tests.
- **Only a pull request is measured.** A push to `master` is one that was measured already.
- **The loop hears of it only from CI.** A step whose pull request fails here stays open and holds back the ones after it. Measuring on the loop's machine would need coverlet there, which is a person's decision.

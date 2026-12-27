# Design

- **A share of methods, not a list of tests.** Which tests are needed shows only while the model changes. The share can be computed at any time, needs no earlier build to compare with, and a person can read and approve it.
- **What counts.** The library's methods with code of their own, now 682, and the app's that have nothing to do with windows. The goal lets loading and saving move into the app, which would otherwise be a way around the rule. A test project compiles such files, as it does already. Windows stay with the comparison of screens.
- **100 %.** Any lower number leaves open which methods are not kept, and nobody would choose them. A method that cannot be tested is named as an exception, by a person.
- **At the end, not at each step.** Steps stay as they are. When the measure is met and the tests are not enough, the stage plans steps whose progress is the number of methods without a quick test. The planner sees that number from the start and may plan such tests earlier.
- **Before the audit.** The auditor reads the source with the tests that will keep it, and is asked whether they would notice what matters: to be run is not to be checked.
- **The tool that notes the methods is the one that coverage uses.** Coverlet does the same, but would have to be installed on the machine that runs the harness.
- **A second run on a copy.** The tests are judged as they are built. Then a copy of them notes its methods. A .NET program loads only what its `deps.json` lists, so the copy lists the probe.
- **CI has no agent and needs none.** It runs the same tests and the same count.

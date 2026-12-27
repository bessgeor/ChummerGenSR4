# Design

- **Each step, not the goal's end.** At the end the list would be long, and the developer would test code that others wrote. When every step leaves its methods tested, so does the goal.
- **Compiled code is compared, not lines.** The compiler tells what a method is, and a changed comment or a file that moved is no change. Lambdas, iterators and local functions belong to the method they are written in. The numbers in the compiler's names are left out, since they shift when another method gets a lambda.
- **Library and app are compared together.** A method that moves between them as it is, is no change. One that moves to another class is, since its callers and what it works on are others.
- **The app counts, too.** The goal lets loading and saving move into the app, which would otherwise be a way around the rule. A test project compiles such files, as it does already. Code of windows is left to the comparison of screens.
- **The tool that notes the methods is the one that coverage uses.** Coverlet does the same, but would have to be installed on the machine that runs the harness. `Parity.ModelReach` is not changed, because every stored case would have to run again.
- **A second run on a copy.** The tests are judged as they are built. Then a copy of them notes its methods. These tests take seconds.
- **To be run is not to be checked.** A test can run a method and look at nothing. That stays with the reviewer, who is told so. Changing the code on purpose to see whether a test fails (Stryker) would show it, and takes far longer.
- **Keeping the tests** is not part of this: the tests that plans name stay already, and a check in CI that tests may not reach less than before is a change of its own.

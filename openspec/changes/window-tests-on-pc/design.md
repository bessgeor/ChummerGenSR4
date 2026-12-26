# Design

## Decisions

- **Under the trial's rules.** The tests take the same local lanes, so a pause and Chummer in use hold them; they get no key, and each of their processes twenty minutes. A model read them before.
- **By the goal's test run.** It builds, repeats a run something disturbed, reads the results and stops what is left over. It got a filter, so that only the change's own window tests take the desktop.
- **A test has to pass in both places.** One that fails on this machine goes back, even if CI would pass it: the character-model goal runs all of them here.
- **One class for each file,** named like it, since the class is what the program runs: a test of another would be left out unnoticed.
- **A lane that fails is not the change's fault.** Only a failed build, a failed test or a process that took too long goes back to the developer.
- **The run before a revision** shows whether CI's failure is one of its machine. Without it the developer could not tell.

## Risks

- A failure that only CI shows still needs a push for each try.
- The desktop is held a few minutes longer for each try with window tests.

## ADDED Requirements

### Requirement: A cause in the code that judges becomes a proposal
When the cause of a failure lies in the code that judges the loop's work, the loop SHALL write the change with new tests, have it reviewed and checked as a repair, and open it as a pull request from `loop-proposal/<repair>` that says it is a proposal and gives the loop's own word on whether the check gets stricter, stays neutral or gets more forgiving. The loop SHALL NOT merge it: its merging SHALL refuse every branch other than its fixes', cases', tunings' and repairs'. It SHALL stay stopped with a last line that names the pull request, and look at no other failure while it is open; only a newer program on the default branch SHALL let it go on. After somebody merged it, the loop SHALL take the merged program at its next failure; one closed without a merge SHALL count as a failure that was looked at.

#### Scenario: A bug in the screenshot tool
- **WHEN** the plan finds the cause in `parity/src/Parity.Capture/`
- **THEN** a proposal with the fix and a new test in `parity/tests/Parity.Tests/` is open, nothing is merged, and the loop's last line names it

#### Scenario: An attempt to merge it
- **WHEN** any part of the loop asks to merge a pull request from `loop-proposal/`
- **THEN** it fails with a setup error and GitHub is not asked to merge

### Requirement: A proposal has limits too
A proposal SHALL change or add only source files in the folders of `workflow/src/` that judge and in `parity/src/`, besides what a repair may change, and add tests only as new files. It SHALL NOT touch a goal, an existing test, the known differences, CI, a package or project file, publishing, what reads a change for the guard, or `workflow/src/self/`, nor delete a file. A new test of the parity tools SHALL show no window and send no input. CI SHALL check with the base branch's checker the files and that the new tests fail without the change and pass with it, and `gate` SHALL need that.

#### Scenario: A lower goal
- **WHEN** a proposal changes `workflow/goals/coverage.json` or removes a test
- **THEN** it is refused before its review, and by CI

### Requirement: Known differences are still found
For a proposal, and for every change of the parity tools, CI SHALL run the capture runner's session, normalisations and comparison and the comparer on windows of a stand-in app that differ in one known way each, with the runner's own threshold, and SHALL fail unless each difference is reported and two starts of the same window show none. It SHALL likewise fail when the triage's retake or the widening drops, or takes for a match, a known difference of captured images.

#### Scenario: A mask that hides too much
- **WHEN** a change of the capture runner also hides a time that is not the current one
- **THEN** the known differences fail

## MODIFIED Requirements

### Requirement: What judges the loop is out of its reach
A repair, which the loop merges itself, SHALL change only the files `workflow/src/self/self-scope.ts` lists, and add tests only as new files. What a job changed besides SHALL be put back. It SHALL change no existing test, CI, package, goal, measurement, grading, publishing, parity tool or this module, delete no file, and hold no path, name or key of the machine. A program SHALL check this before a reviewer sees the change.

#### Scenario: A change of a grader
- **WHEN** a repair changes a file in `workflow/src/evals/`
- **THEN** it is refused before its review, and the developer is told

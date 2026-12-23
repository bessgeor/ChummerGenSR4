# self-repair Specification

## Purpose
Let the loop go on after a failure of its own code without a person, while what judges its work, publishes it and grants access stays out of its reach.

## Requirements

### Requirement: The loop repairs its own code after a failure
With `--self-repair`, which goes with `--pull-requests` or `--resume`, `npm run loop` SHALL run the loop in a process of its own. When that process ends with status 2 or 3 or without memory, no person stopped it, its loop is still running or failed, and its loop is recorded with `--pull-requests`, it SHALL first merge the default branch when that brings a newer program, and else plan, write, review, check and publish a repair. After either it SHALL resume a running loop, or start one with the failed loop's options and the threads left of `--max-runs`, in a new process. In every other case it SHALL end with the loop's own exit status and say why.

#### Scenario: A repaired failure
- **WHEN** the loop stops on an error in `workflow/src/diagnosis/`
- **THEN** one pull request with the repair and its test is merged after CI, the checkout gets it, and the loop is resumed

#### Scenario: A failure that is not the code's
- **WHEN** the plan finds that the API credit is spent
- **THEN** no code is written, the reason is recorded in `out/self/repairs.json`, and the loop stays stopped

### Requirement: What judges the loop is out of its reach
A repair SHALL change only the files `workflow/src/self/self-scope.ts` lists, and add tests only as new files. What a job changed besides SHALL be put back. It SHALL change no existing test, CI, package, goal, measurement, grading, publishing, parity tool or this module, delete no file, and hold no path, name or key of the machine. A program SHALL check this before a reviewer sees the change.

#### Scenario: A change of a grader
- **WHEN** a repair changes a file in `workflow/src/evals/`
- **THEN** it is refused before its review, and the developer is told

### Requirement: A repair is shown to repair
Before it is published, a repair SHALL be approved by a review job of another model, and its new tests SHALL compile and fail on the source as it was and pass with the repair, where everything SHALL compile. It SHALL be merged only when CI's `gate` passed on the reviewed commit, and opened only while no other pull request of the loop waits for CI.

#### Scenario: A test that proves nothing
- **WHEN** the new test passes without the repair
- **THEN** the change goes back to the developer, within four rounds

### Requirement: Repairs are limited
A failure SHALL be recognised again whatever its paths, numbers and IDs. Within a week it SHALL be looked at once, and once more when its repair was merged and did not end it, and at most three repairs SHALL start within a day. A usage limit SHALL count against neither.

#### Scenario: The same failure again
- **WHEN** a failure returns whose repair CI refused
- **THEN** no model job runs and the loop stays stopped

### Requirement: The checkout is updated without losing edits
The merged repair SHALL be merged into the branch the checkout is on. Before a model runs, staged changes, an unfinished merge, a changed package file and a program that differs from the default branch's SHALL end the repair. Uncommitted edits SHALL stay as they are: the case files the discoveries write are set aside and put back, and any other edit the merge would touch, staged changes, a changed package file or a case only the default branch holds SHALL stop it and leave the checkout as it was.

#### Scenario: An edited file
- **WHEN** a person's uncommitted edit is in a file the repair changed
- **THEN** the checkout keeps the edit, the merge is not made and the loop stays stopped

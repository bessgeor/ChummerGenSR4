## MODIFIED Requirements

### Requirement: The loop repairs its own code after a failure
With `--self-repair`, which goes with `--pull-requests` or `--resume`, `npm run loop` SHALL run the loop in a process of its own. When that process ends with status 2 or 3 or without memory, no person stopped it, its loop is still running or failed, and its loop is recorded with `--pull-requests`, it SHALL first merge the default branch when that brings a newer program, and else plan, write, review, check and publish a repair. The jobs of a repair or an ability SHALL be able to read the folder of the loop, of its last thread and of that thread's discovery. After either it SHALL resume a running loop, or start one with the failed loop's options and the threads left of `--max-runs`, in a new process. In every other case, but for a proposal or an ability, it SHALL end with the loop's own exit status and say why.

#### Scenario: A repaired failure
- **WHEN** the loop stops on an error in `workflow/src/diagnosis/`
- **THEN** one pull request with the repair and its test is merged after CI, the checkout gets it, and the loop is resumed

#### Scenario: A failure that is not the code's
- **WHEN** the plan finds that the API credit is spent
- **THEN** no code is written, the reason is recorded in `out/self/repairs.json`, and the loop stays stopped

#### Scenario: A failure in the discovery of a thread
- **WHEN** the loop fails because a job of its thread's discovery failed
- **THEN** the repair's plan can read that discovery's folder, which names the job and its failure

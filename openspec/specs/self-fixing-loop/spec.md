# self-fixing-loop Specification

## Purpose
The self-fixing loop routes each discrepancy cluster of a workflow thread through diagnosis, repair and widening, gives a rejected cluster bounded next attempts, ends every cluster at a disposition and the thread at one outcome: verified for its scope, findings remaining, or budget exhausted.

## Requirements

### Requirement: A rejected attempt is followed by a next attempt
After widening finished, or after repair finished when widening is off, the workflow SHALL start a next repair attempt for each cluster that is retryable, and SHALL widen each next attempt that passes. A cluster SHALL be retryable only when its latest repair attempt was rejected, or passed and its widening was rejected; when that rejection was not an execution failure (a narrow check with status 2 or invalid coverage, or a level or baseline capture with execution failures) and not at widening stage `apply` or `promote`; when not every try of that attempt ended with a repair job's answer `no_patch` (the answer of a planned attempt's subtask speaks only against that plan); when its finished attempts are fewer than `repair.maxAttempts` (from the profile, default 2; 1 for a thread whose stored options lack it); and when the thread's charged model time is below the run budget. A repair job that failed with `invalid_output` or `refused`, or that was not started for the budget, SHALL NOT be retried. Next attempts SHALL repeat until no cluster is retryable. A resumed thread SHALL NOT start a next attempt again that it already started.

#### Scenario: Rejected at the narrow check
- **WHEN** a cluster's first attempt is rejected at stage `check` with a visual difference and `repair.maxAttempts` is 2
- **THEN** a second attempt of that cluster runs with its own record and archive `attempt-2`
- **AND** no third attempt runs when the second is rejected too

#### Scenario: Rejected by widening
- **WHEN** a cluster's attempt passes and its widening is rejected at the `character` level with an `introduced` row
- **THEN** a next attempt runs, and when it passes it is widened on the source accepted at that time

#### Scenario: Execution failure
- **WHEN** an attempt's narrow check, or a level run of its widening, ends with status 2
- **THEN** the cluster gets no next attempt and the run's status is 2

#### Scenario: Budget spent
- **WHEN** a cluster's attempt is rejected at stage `check` after the thread's model time reached the run budget
- **THEN** no next attempt starts and the cluster's disposition is `budget_exhausted`

#### Scenario: No patch found
- **WHEN** the repair job of a cluster's only try answers `no_patch` and `repair.maxAttempts` is 2
- **THEN** the cluster gets no next attempt and ends as `repair_rejected` with that answer as its reason

### Requirement: A next attempt sees the earlier attempts
A next attempt SHALL start from the thread's source snapshot like the first. Its prompt SHALL list every earlier attempt of the cluster as untrusted data: its number, whether repair or widening rejected it with the stage, the reason, and the patch text from its archive (empty without a patch, and cut after 20 000 characters with a note of the full length). The prompt SHALL forbid repeating a rejected patch, except one rejected at stage `deadline`, which was never judged. An archive without its `patch.diff` SHALL end the run with a setup error rather than count as a patch that was never made. The repair prompt version SHALL change with this section.

#### Scenario: Second attempt after a rejected check
- **WHEN** the second attempt of a cluster starts after the first changed `Chummer/frmCreate.cs` and was rejected at stage `check`
- **THEN** its prompt holds the first attempt's patch of `Chummer/frmCreate.cs`, the stage `check` and its reason
- **AND** its source copy does not hold the first attempt's change

#### Scenario: An earlier attempt that ran out of time
- **WHEN** an earlier attempt's build was still running at the deadline
- **THEN** the next prompt holds its patch and says that it may be used again, since nothing showed it to be wrong

#### Scenario: A very large earlier patch
- **WHEN** an earlier attempt was rejected at stage `patch` with a diff of more than 20 000 characters
- **THEN** the next prompt holds its first 20 000 characters and a note of how long the whole patch was

#### Scenario: An archive lost its patch
- **WHEN** a next attempt starts and an earlier attempt's archive folder holds no `patch.diff`
- **THEN** the run ends with a setup error naming the missing file, and the model job does not start

### Requirement: Every cluster ends at a disposition
When the run concludes, every cluster of the thread's `triage.json` SHALL have exactly one disposition: `not_reproduced`, with the stage `retake` and the reason of `retake.json`, when the retake dropped it; else `fixed` when its widening was promoted and its fix was merged into the branch the thread started on (or was promoted in a thread stored before merging existed); `merge_failed` when its widening was promoted and its fix was not merged; a cluster whose widening ended `covered` SHALL be `fixed` or `merge_failed` as the fix that covers it, naming its cluster; else `budget_exhausted` when its diagnosis or repair is `budget_exhausted` or it was retryable but for the spent budget; else `not_diagnosed`, `diagnosis_failed`, `abstained`, `refuted`, `undecided` (also without a check), `not_repaired`, `repair_failed`, `repair_rejected`, `not_widened` or `widening_rejected` after the stage where it stopped. Each disposition SHALL carry the cluster's number of attempts, the stage and reason of its latest rejection or failure (none for a `fixed` cluster, which carries the commit of its fix and its merge commit instead; its earlier rejections stay in `repair.json`); a `merge_failed` cluster SHALL carry the stage `merge`, the reason and the commit of its fix.

#### Scenario: One fix for two clusters
- **WHEN** the first cluster's fix was promoted and merged and the second ended `covered` by it
- **THEN** both are `fixed` with the same commit and merge commit, the second naming the first, and one fix was merged

#### Scenario: Refuted and fixed clusters
- **WHEN** a thread's check refutes one cluster and another cluster's attempt is promoted and merged
- **THEN** the first cluster's disposition is `refuted` with 0 attempts and the second's is `fixed` with its commit and merge commit

#### Scenario: A next attempt refused at the budget
- **WHEN** a cluster's first attempt was rejected at stage `check` and its next attempt is refused because the run budget is spent
- **THEN** its disposition is `budget_exhausted` with 1 attempt and the stage `check` and reason of the rejection

#### Scenario: Diagnosis turned off
- **WHEN** `npm start -- --no-diagnosis` triages two clusters
- **THEN** both dispositions are `not_diagnosed`

#### Scenario: Dropped by the retake
- **WHEN** the retake did not show a cluster again
- **THEN** its disposition is `not_reproduced` with 0 attempts and the stage `retake`, and the outcome is not `verified_for_scope`

### Requirement: The thread ends with one outcome
Every run whose graph triaged SHALL end in a `conclude` step that decides the thread's outcome: `verified_for_scope` when every cluster's disposition is `fixed` (or there is no cluster), no planned case's capture or compare has status 2, and triage lists no other findings; else `budget_exhausted` when a cluster's disposition is `budget_exhausted`; else `findings_remaining`. The outcome SHALL NOT change the exit status. A run that ends before triage (`--only capture`, `--only compare`, a setup error) SHALL have no outcome.

#### Scenario: Nothing differs
- **WHEN** every planned case's capture and compare exits with 0 and triage finds no cluster
- **THEN** the outcome is `verified_for_scope` and the exit status is 0

#### Scenario: Every cluster fixed
- **WHEN** every capture exits with 1 and the only cluster is fixed
- **THEN** the outcome is `verified_for_scope` and the exit status is 1

#### Scenario: Execution failure in the scope
- **WHEN** triage finds no cluster but one case's capture exits with 2
- **THEN** the outcome is `findings_remaining` and the case is listed as a problem of the scope

#### Scenario: A cluster stays open
- **WHEN** one cluster is fixed and another is `refuted`
- **THEN** the outcome is `findings_remaining`

### Requirement: The outcome is documented and reported
`conclude` SHALL write `outcome.json` in the thread's folder with the thread, the outcome, the scope (the planned cases and captures), the scope's problems, each cluster's disposition, attempts, stage, reason, commit and merge commit, the accepted branch and commit, the merge (the branch the thread started on, its commit before and after, and each merged or failed cluster with its fix branch and merge commit or reason; null when nothing was promoted) and the measures: clusters, fixed, fix rate (null without clusters), attempts, the thread's charged model time and the elapsed time since the thread started (null when the thread does not record its start). The end-of-run report SHALL print one line per cluster with its disposition, a `Merge:` line with the branch and its commits before and after when anything was promoted, and an `Outcome:` line with the outcome, the counts and the document's path, after the widening lines.

#### Scenario: Report of a thread with a fix after two attempts
- **WHEN** a cluster is fixed by its second attempt and merged
- **THEN** the report prints that the cluster is `fixed` after 2 attempts with the commit, a `Merge:` line with the branch's commits before and after, and `outcome.json` counts 2 attempts and 1 fixed of 1 cluster

### Requirement: The outcome records the thread's discovery
`outcome.json` SHALL hold `discovery`: null when the thread did not discover, else the discovery thread, its exit status, the scenarios it admitted, those of them that differ and the path of its `discovery.json`. The thread's outcome SHALL stay about its planned scope: a scenario admitted by its discovery SHALL NOT change it. `outcome.json` SHALL also hold `goal`: null when the thread did not work toward a goal, else its name, whether it is met and why not, what the goal's measure still found before and after, and the steps merged, accepted but not merged (with the reason) and rejected. A goal with an accepted step that was not merged SHALL be unmet, and the uses after SHALL be those of the last merged step. The goal SHALL NOT change the outcome either, and its model time SHALL count in the measures.

#### Scenario: Clean scope with an admitted scenario
- **WHEN** a thread's planned scope has no finding and its discovery admits a scenario that differs
- **THEN** the outcome is `verified_for_scope` and `outcome.json` lists the admitted scenario as differing

#### Scenario: Accepted and not merged
- **WHEN** the last step meets the goal and conflicts with a commit the branch gained meanwhile, so it is not merged
- **THEN** `outcome.json` says that the goal is unmet and why the step was not merged

#### Scenario: An unmet goal
- **WHEN** a thread's scope is clean and its goal is not met
- **THEN** the outcome is `verified_for_scope`, `outcome.json` says that the goal is unmet, and the thread exits as it would without a goal

### Requirement: Fixed clusters are merged into the branch the thread started on
A thread SHALL record, when it starts, the branch its repository's `HEAD` names and that branch's commit; a thread with repair and widening whose `HEAD` is detached SHALL end with a setup error before the build. When the thread concludes, each cluster whose widening was promoted SHALL be merged into that branch, in the order of the promotions, in a worktree of the thread outside the repository's working tree: its fix commit SHALL be rebased from its parent onto the current tip as the branch `workflow/<thread>/fix/<cluster>`, and merged into the tip with a merge commit of its own whose message names the cluster and carries the trailers `Workflow-Thread` and `Merged-Fix: <thread>/<cluster>`. A rebase that conflicts SHALL be aborted, its cluster SHALL NOT be merged, and every cluster promoted after it SHALL NOT be merged either; so SHALL every cluster when the thread's source held uncommitted edits of files that the branch does not hold in the same state, because the fixes were verified on top of those edits (a resumed merge checks this against the state of the last fix merged before). The source's uncommitted edits SHALL be the files the person's own `git add` on the commit the source was captured on would hold otherwise than that commit (with their line-ending settings and that commit's attributes), whatever the branch gained since, so a file captured from a clean checkout that converts line endings is no uncommitted edit. The thread's commits SHALL be compared with the branch, and their files replayed onto it, as the person's own `git add` on the branch's tip would stage them (with their line-ending settings and the tip's attributes), each file named literally and with the mode it has in the thread's commit, so a merged fix holds each file in the form the branch holds it; a file the tip lacks SHALL be staged on its entry at the commit the source was captured on, so a fix of a file the branch renamed meanwhile follows the rename. The branch `workflow/<thread>/fix/<cluster>` SHALL hold the rebased fix, or the fix commit itself when the rebase conflicts or drops it. A fix whose change the branch holds already SHALL still get its merge commit, which records the fix without changing the branch's tree, also when the branch holds the fix commit itself (the commit the fix was made on is then the second parent). The merged tip SHALL be kept on `workflow/<thread>/integration`; then the branch SHALL be advanced to it by a fast-forward of the worktree that has it checked out, or by a compare-and-swap ref update when none has. A branch that is no longer an ancestor of the merged tip, or a fast-forward git refuses, SHALL be a setup error that names the integration branch, and the resumed thread SHALL try the merges again, skipping each cluster whose `Merged-Fix` trailer is already reachable from the branch. No branch SHALL be pushed or deleted. A thread stored before the start branch was recorded SHALL conclude without merging and say so.

#### Scenario: Two fixes merged
- **WHEN** a thread started on `master` promotes the fixes of clusters `a` and `b`, in that order, and `master` did not move
- **THEN** `master` gains a merge commit of `workflow/<thread>/fix/a` followed by a merge commit of `workflow/<thread>/fix/b`, and its working tree holds both fixes

#### Scenario: A fix that does not rebase
- **WHEN** `master` moved during the thread and the rebase of cluster `a`'s fix onto it conflicts in `Chummer/frmCreate.cs`
- **THEN** neither `a` nor the later `b` is merged, `master` keeps its commit, `workflow/<thread>/fix/a` holds `a`'s fix commit, and both clusters end `merge_failed`, `a` naming the file and `b` naming `a`

#### Scenario: Fixes verified on uncommitted edits
- **WHEN** the thread's source held an uncommitted edit of `Core/XmlManager.cs` that `master` lacks, and a cluster's fix changes another file
- **THEN** that cluster and every later one end `merge_failed` naming `Core/XmlManager.cs`, and `master` keeps its commit

#### Scenario: A checkout that converts line endings
- **WHEN** the person's checkout has `core.autocrlf=true`, so the thread's source holds CRLF for files `master` holds with LF, and a cluster's fix changes `Chummer/frmCreate.cs`
- **THEN** the fix is merged, `master` gains only the change to `Chummer/frmCreate.cs`, with LF line endings, and the working tree stays clean

#### Scenario: A file the branch changed while the thread ran
- **WHEN** the person's checkout has `core.autocrlf=true`, holds a file the thread's start commit holds with CRLF, and `master` deletes it or commits it with LF while the thread runs
- **THEN** that file is no uncommitted edit, and a cluster's fix of another file is merged

#### Scenario: A fixed file the branch renamed
- **WHEN** the person's checkout has `core.autocrlf=true`, and `master` renames, while the thread runs, a file it holds with CRLF that a cluster's fix changes
- **THEN** the fix is merged into the renamed file, which keeps CRLF line endings

#### Scenario: A fix the branch has already
- **WHEN** `master` gained the same change as a cluster's fix while the thread ran
- **THEN** the rebase drops the fix, a merge commit with the `Merged-Fix` trailer and `master`'s own tree is made, and the cluster ends `fixed` with that merge commit

#### Scenario: Local edits in a merged file
- **WHEN** the working tree has an uncommitted edit of a file the merged fixes change
- **THEN** the fast-forward is refused, the run ends with a setup error naming `workflow/<thread>/integration`, and after the edit is committed and the thread resumed, the merges are not made twice

#### Scenario: Detached HEAD
- **WHEN** `npm start` starts a repairing thread while `HEAD` is detached
- **THEN** the run ends with a setup error before the build and no thread state is written

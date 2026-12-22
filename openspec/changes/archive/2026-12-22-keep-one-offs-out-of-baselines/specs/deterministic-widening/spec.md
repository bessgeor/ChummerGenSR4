## MODIFIED Requirements

### Requirement: An attempt whose levels pass is promoted on the accepted branch
When all four levels pass, the attempt SHALL be promoted as a commit on the local branch `accepted/<thread>`. The fix commit SHALL be made in the widened worktree on its branch, with the accepted commit as its parent, holding every change of the worktree that git does not ignore, and SHALL name the thread, the cluster and the repair record in its message. The accepted branch SHALL then be moved to it by a compare-and-swap ref update from the accepted commit (on the first promotion: from not existing), without changing the repository's working tree, index or checked-out branch. A widened worktree that lacks `Chummer/` or `Core/` SHALL be a setup error and make no commit. A tip that already carries the attempt's repair record SHALL be taken as the promotion after a resume, and a worktree branch whose tip carries it SHALL be taken as the fix commit; any other unexpected tip SHALL be a setup error that names the branch, which a thread that can still be resumed needs where it left it. A worktree whose staged `Chummer/` and `Core/` equal the accepted commit's (nothing to commit, for example a patch that differs only in line endings the repository normalises) SHALL fail the widening at stage `promote`, which the rollback then completes, without removing anything before the failure is checkpointed. The promoted worktree and build SHALL become the accepted source and build, and its level runs the baseline, for the next cluster; for each `not-reproduced` row the row of the retake that cleared it SHALL be the baseline row instead of the level run's, and no other row of a retake SHALL be one. When the thread concludes, every promoted widening's worktree SHALL be removed before the fixes are merged, keeping its branch; a worktree that stays registered SHALL be a setup error, and the resumed thread SHALL try again.

#### Scenario: First promotion of a thread whose working tree had uncommitted changes
- **WHEN** the thread's snapshot was taken with an uncommitted edit under `Core/` and its first attempt passes all levels
- **THEN** `accepted/<thread>` holds the snapshot commit, then the source commit with the edit, then the fix commit, and `git status` of the repository is unchanged

#### Scenario: A thread that promoted fixes concludes
- **WHEN** a thread that promoted two fixes concludes
- **THEN** neither widened worktree is registered or left in the thread's folder, and both widening branches stay at their fix commits

#### Scenario: Widened source without the class library
- **WHEN** a promotion's widened worktree holds `Chummer/` but no `Core/`
- **THEN** it ends with a setup error naming `Core/`, and no commit is made

#### Scenario: Nothing to commit
- **WHEN** every level passes and the widened worktree stages the same `Chummer/` and `Core/` as the accepted commit
- **THEN** the attempt is rejected at stage `promote`, no commit is made, and the next cluster is widened

#### Scenario: Killed after the commit
- **WHEN** the run is killed after the ref was updated and before the state recorded it, and the thread is resumed
- **THEN** the promotion takes the existing commit and no second commit is made

#### Scenario: A one-off cleared before a promotion
- **WHEN** the first attempt's `mode` level shows a one-off on top of an older difference, a retake shows only the older difference, and the attempt is promoted
- **THEN** the second attempt, which shows just the older difference there, is judged against the retake's row, and the difference is `pre-existing`

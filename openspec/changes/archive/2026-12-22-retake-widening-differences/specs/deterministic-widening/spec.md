## MODIFIED Requirements

### Requirement: Differences are attributed against the accepted source
A level run with status 2 or invalid coverage SHALL fail the level as an execution failure without attribution. Otherwise each row that is not within the threshold SHALL be classified `target` (its case and capture are a member of the cluster), `introduced` (the baseline row passed), `improved` (the baseline row did not pass, the candidate's width or height is the canonical one and was not in the baseline, the other one is the canonical one or that of the baseline, and fewer pixels differ from the canonical capture than in the baseline), `changed` (the baseline row did not pass and the candidate captures differ in size, one is missing, or their share of differing pixels exceeds the level run's threshold), `pre-existing` (the baseline row did not pass and the candidate captures have the same pixels within that threshold) or `unattributed` (no baseline row). The baseline row SHALL be the newest row for that case and capture among the runs of the accepted source: the thread's capture runs and its diagnosis check run, without those with status 2 or invalid coverage, until an attempt is promoted, then the promoted attempt's level runs, and every baseline capture. Rows without a baseline SHALL first be captured in one run on the accepted build; a baseline capture with status 2 or invalid coverage SHALL fail the level as an execution failure. When between 1 and 20 rows are `introduced`, `changed` or `unattributed` and none is `target`, the workflow SHALL capture their cases and captures again in one run with the widened build as candidate and both sides live, after the same input checks as a level run, and SHALL repeat that for the rows still so classified, at most three times in all. A row that is within the threshold in a retake, or that classified against the same baseline row would be `pre-existing` or `improved` there, SHALL become `not-reproduced`, naming its earlier classification and the retake run; every other row SHALL keep its classification. A retake with status 2 or invalid coverage SHALL be reported and SHALL change no row and not the run's status. A level SHALL pass only when it ran without execution failures and each of its rows is within the threshold, `pre-existing`, `improved` or `not-reproduced`; a difference SHALL never count as pre-existing without a baseline row.

#### Scenario: A difference the patch did not touch
- **WHEN** the `suite` level shows `career-beta/calendar` differing, the thread never captured that case, and the baseline capture on the accepted build shows it differing with the same candidate pixels
- **THEN** the row is `pre-existing`, the level passes and the row is listed as a remaining finding

#### Scenario: A difference the patch brought
- **WHEN** the `character` level shows `build-alpha/common` differing and the thread's own capture of it passed
- **THEN** the row is `introduced` and the level fails

#### Scenario: A pre-existing difference the patch changed
- **WHEN** a row differs in the level and in its baseline, and the two candidate captures differ in more pixels than the threshold allows
- **THEN** the row is `changed` and the level fails

#### Scenario: The target still differs at a wider level
- **WHEN** a capture that is a member of the cluster is not within the threshold at the `character` level
- **THEN** the row is `target` and the level fails

#### Scenario: Execution failure
- **WHEN** a level run exits with 2
- **THEN** the level fails as an execution failure, no row is attributed, and the run's status becomes 2

#### Scenario: A candidate run with execution failures
- **WHEN** the thread's capture of `build-alpha` ended with execution failures and its row for `armor` shows no candidate capture, and the `character` level shows `build-alpha/armor` differing
- **THEN** that row is no baseline, the accepted build is captured for it, and the row is attributed against that capture

#### Scenario: An input changed
- **WHEN** the settings overlay or the capture runner's environment changed between the thread's start and a level run
- **THEN** the level is not captured and the run ends with a setup error

#### Scenario: A fix that corrects the size of a capture that differs elsewhere too
- **WHEN** a patch gives a capture outside the cluster the canonical size, and the capture still differs in other pixels
- **THEN** the row is `improved` and lets the level pass, and it is listed among the level's findings

#### Scenario: A size that only came nearer
- **WHEN** a patch makes a capture outside the cluster 10 pixels too high that was 30 pixels too high
- **THEN** the row is `changed` and the level fails

#### Scenario: A one-off difference at a wider level
- **WHEN** the `mode` level shows two captures `introduced` and the retake shows both within the threshold
- **THEN** both rows are `not-reproduced`, the level passes, and both stay listed with the retake run

#### Scenario: A difference that the retake shows again
- **WHEN** a row is `introduced` and all three retakes show its capture outside the threshold
- **THEN** the row stays `introduced` and the level fails

#### Scenario: A one-off on top of a pre-existing difference
- **WHEN** a row is `changed` and a retake shows its capture with the candidate pixels of the baseline
- **THEN** the row is `not-reproduced` and does not fail the level

### Requirement: An attempt whose levels pass is promoted on the accepted branch
When all four levels pass, the attempt SHALL be promoted as a commit on the local branch `accepted/<thread>`. The fix commit SHALL be made in the widened worktree on its branch, with the accepted commit as its parent, holding every change of the worktree that git does not ignore, and SHALL name the thread, the cluster and the repair record in its message. The accepted branch SHALL then be moved to it by a compare-and-swap ref update from the accepted commit (on the first promotion: from not existing), without changing the repository's working tree, index or checked-out branch. A widened worktree that lacks `Chummer/` or `Core/` SHALL be a setup error and make no commit. A tip that already carries the attempt's repair record SHALL be taken as the promotion after a resume, and a worktree branch whose tip carries it SHALL be taken as the fix commit; any other unexpected tip SHALL be a setup error that names the branch, which a thread that can still be resumed needs where it left it. A worktree whose staged `Chummer/` and `Core/` equal the accepted commit's (nothing to commit, for example a patch that differs only in line endings the repository normalises) SHALL fail the widening at stage `promote`, which the rollback then completes, without removing anything before the failure is checkpointed. The promoted worktree and build SHALL become the accepted source and build, and its level runs the baseline, for the next cluster; of the retakes of its levels without execution failures only the rows within the threshold SHALL be baseline rows, before those of the level runs. When the thread concludes, every promoted widening's worktree SHALL be removed before the fixes are merged, keeping its branch; a worktree that stays registered SHALL be a setup error, and the resumed thread SHALL try again.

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

# deterministic-widening Specification

## Purpose
Widen each passed repair attempt without a model, from its own captures to the whole case file, attribute every new difference against the source accepted before it, promote attempts that pass every level as commits on the thread's accepted branch, and roll back those that fail.

## Requirements

### Requirement: Each passed repair attempt is widened in order
After repair, the workflow SHALL widen every cluster whose latest repair attempt passed and has no widening yet, one cluster at a time in cluster ID order, each on the source accepted before it: the thread's source snapshot plus the attempts promoted earlier in the thread, also those promoted before a next attempt of another cluster. A cluster SHALL end `covered` instead, before anything is applied, built or captured for it, when an attempt was promoted before it in the thread, the runs of the accepted source since that promotion (its level runs and the baseline captures after them) have a row for every one of its captures, and every such row is within the threshold; it is covered by the last promoted cluster, whose commit it carries. A capture without such a row, or with one that differs even when a retake cleared it, SHALL leave the cluster to be widened, and a step toward a goal SHALL never be covered. No model job SHALL run during widening. Every step of a widening (preparing the widened candidate, each level, the promotion, the rollback) SHALL be checkpointed on its own, so a resumed thread repeats only the step that was interrupted.

#### Scenario: Two passed attempts
- **WHEN** the repairs of two clusters pass
- **THEN** the cluster with the lower ID is widened first, and the second is widened only after the first was promoted or rolled back

#### Scenario: Two repairs of one cause
- **WHEN** the repairs of two clusters pass, the first is promoted, and its levels show every capture of the second within the threshold
- **THEN** the second ends `covered` by the first, although both patches change the same file, and nothing is built or captured for it

#### Scenario: A capture that still differs
- **WHEN** the promoted attempt's levels show one of the second cluster's captures still differing
- **THEN** the second cluster is widened as before

#### Scenario: Killed during a level
- **WHEN** a run is killed while the `mode` level of a widening is capturing, and the thread is resumed
- **THEN** the `narrow` and `character` levels are not captured again, and the `mode` level is captured again

#### Scenario: A next attempt after a promotion
- **WHEN** one cluster's attempt was promoted and another cluster's second attempt passes
- **THEN** the second attempt is widened on the source with the promoted patch, and the promoted cluster is not widened again

### Requirement: The widened candidate is the accepted source plus the patch
The widened source SHALL be a git worktree in `widening/<cluster>/attempt-<n>/source/` of the thread's folder on the branch `workflow/<thread>/widening/<cluster>/attempt-<n>`, started at the accepted commit: the accepted branch's commit after a promotion, else the thread's source commit. A source commit or accepted commit without `Chummer/` or `Core/` SHALL be a setup error, since the candidate cannot be built without it, and a passed attempt whose archive names no attempt commit SHALL be a setup error. What the attempt commit changed against its parent SHALL be merged onto the accepted commit by git's three-way merge, with no line-ending conversion changing a byte, and put into the worktree without a commit. A conflict (the same or adjoining lines changed on both sides, a file added on both, or deleted on one and changed on the other) SHALL reject the attempt at stage `apply` naming each such file. A merge that leaves the accepted commit's tree as it is SHALL reject it at stage `apply` too, since the accepted source already holds the patch. Every level SHALL then judge the merged source like any other. The widened worktree SHALL be built with the candidate build script through the host runner's CPU pool into the thread's folder, never into `bin/` or `out/candidate/`; exit 1 SHALL reject the attempt at stage `build` and any other non-zero status SHALL be a setup error.

#### Scenario: Accepted source without the class library
- **WHEN** the accepted commit holds `Chummer/` but no `Core/`
- **THEN** preparing the widened source ends with a setup error naming `Core/`, and nothing is built or captured

#### Scenario: An earlier promotion changed the same file
- **WHEN** an attempt commit changes line 16 of a file and an attempt promoted earlier in the thread changed line 3 of it
- **THEN** the widened source holds both changes, and the attempt is promoted when that source passes every level

#### Scenario: An earlier promotion changed the same lines
- **WHEN** an attempt commit changes a line of `Chummer/frmCreate.cs` that an attempt promoted earlier in the thread changed otherwise
- **THEN** the attempt is rejected at stage `apply` naming `Chummer/frmCreate.cs`, and nothing is built or captured for it

#### Scenario: An earlier promotion made the same change
- **WHEN** an attempt commit changes exactly what an attempt promoted earlier in the thread changed
- **THEN** the attempt is rejected at stage `apply` as already in the accepted source, and nothing is built or captured for it

#### Scenario: The widened source does not build
- **WHEN** the build script exits with 1 for the widened worktree
- **THEN** the attempt is rejected at stage `build` and no level runs

### Requirement: Levels widen from the narrow scenario to the full suite
Each widening SHALL run the levels `narrow` (the cluster's cases and captures), `character` (every capture of the cluster's cases), `mode` (every other case of the case file whose mode is a mode of the cluster's cases) and `suite` (every case of the case file not captured at an earlier level), in that order, over the thread's case file regardless of the thread's `--case` and `--capture` selection. Each level SHALL be one capture runner call on the desktop lane with the widened build as candidate and the thread's case file, settings overlay, threshold and canonical cache. A level without a case SHALL pass as `nothing new` without a run. Before each level run and each baseline capture the workflow SHALL check that the thread's canonical executable, canonical support files, settings overlay and capture tools are those the thread started with and that the capture runner's environment fingerprint is the one taken when the thread started; any change SHALL be a setup error. A level run or baseline capture whose coverage lists cases other than the selected ones (the runner also matches `--case` against fixture file names) SHALL be a setup error. The first level that fails SHALL end the ladder.

#### Scenario: Ladder of a build case
- **WHEN** a cluster's members are `build-alpha/skills` and the case file has the build cases `alpha` and `gamma` and the career case `beta`
- **THEN** `narrow` captures `build-alpha` with `skills`, `character` captures `build-alpha` with every capture, `mode` captures `build-gamma` and `suite` captures `career-beta`, each with every capture

#### Scenario: Failing early
- **WHEN** the `character` level fails
- **THEN** neither `mode` nor `suite` is captured

### Requirement: Differences are attributed against the accepted source
A level run with status 2 or invalid coverage SHALL fail the level as an execution failure without attribution. Otherwise each row that is not within the threshold SHALL be classified `target` (its case and capture are a member of the cluster), `introduced` (the baseline row passed), `improved` (the baseline row did not pass, the candidate's width or height is the canonical one and was not in the baseline, the other one is the canonical one or that of the baseline, and fewer pixels differ from the canonical capture than in the baseline), `changed` (the baseline row did not pass and the candidate captures differ in size, one is missing, or their share of differing pixels exceeds the level run's threshold), `pre-existing` (the baseline row did not pass and the candidate captures have the same pixels within that threshold) or `unattributed` (no baseline row). The baseline row SHALL be the newest row for that case and capture among the runs of the accepted source: the thread's capture runs and its diagnosis check run, without those with status 2 or invalid coverage, until an attempt is promoted, then the promoted attempt's level runs, and every baseline capture. Rows without a baseline SHALL first be captured in one run on the accepted build; a baseline capture with status 2 or invalid coverage SHALL fail the level as an execution failure. When between 1 and 20 rows are `target`, `introduced`, `changed` or `unattributed`, the workflow SHALL capture their cases and captures again in one run with the widened build as candidate and both sides live, after the same input checks as a level run, and SHALL repeat that for the rows still so classified, at most three times in all. A row that is within the threshold in a retake, or that is no `target` and classified against the same baseline row would be `pre-existing` or `improved` there, SHALL become `not-reproduced`, naming its earlier classification and the retake run; every other row SHALL keep its classification. A retake with status 2 or invalid coverage SHALL be reported and SHALL change no row and not the run's status. A level SHALL pass only when it ran without execution failures and each of its rows is within the threshold, `pre-existing`, `improved` or `not-reproduced`; a difference SHALL never count as pre-existing without a baseline row.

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
- **THEN** the row is `target`, and the level fails unless a retake shows the capture within the threshold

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

### Requirement: A failed attempt is rolled back
When a widening fails at stage `apply`, `build`, a level or `promote`, the attempt SHALL be rolled back: its worktree and build SHALL be removed, its widening branch SHALL be kept, the accepted branch SHALL not be read or changed, and the accepted source, build and baseline SHALL stay as they were, so the next cluster is widened as if the attempt had not been made. Baseline captures made during the failed widening SHALL be kept as runs of the accepted source.

#### Scenario: The second of two attempts introduces a difference
- **WHEN** the first attempt is promoted and the second fails its `mode` level with an `introduced` row
- **THEN** the accepted branch stays at the first attempt's commit, the second attempt's worktree and build are removed while its widening branch stays, and a third cluster would widen on the first attempt's commit

### Requirement: Every widening is documented and labelled
Each final widening SHALL write `widening/<cluster>/attempt-<n>/widening.json` in the thread's folder, `n` being the attempt's number, with the attempt and its record, every level (its selection, run folder, execution outcome, rows passed and failed, each failing row's attribution and baseline run, and the baseline capture's run and execution outcome), the outcome `promoted`, `rejected` or `covered`, the stage and reason of a rejection, the commit of a promotion, and for a covered one the cluster and the commit that cover it. A widening SHALL work only in its attempt's folder, so a next attempt's widening never removes an earlier one's document. The thread's `widening.json` SHALL list every current widening, the earlier widenings of clusters that got a next attempt, the accepted branch and commit, and totals. The repair record of a widened attempt SHALL get the automatic `widening` label with the outcome, stage, reason and commit; that of a covered one SHALL get none, since nothing judged its patch.

#### Scenario: Remaining findings are listed
- **WHEN** an attempt is promoted with two `pre-existing` rows at the `suite` level
- **THEN** its `widening.json` lists both rows with their baseline runs, and the report counts them as pre-existing

#### Scenario: Two widenings of one cluster
- **WHEN** a cluster's first attempt is rejected at the `character` level and its second attempt is promoted
- **THEN** `widening/<cluster>/attempt-1/widening.json` holds the rejection and `widening/<cluster>/attempt-2/widening.json` the promotion
- **AND** the thread's `widening.json` lists both

### Requirement: With fix changes the fix commit holds the fix change
In a thread with fix changes, promoting a verified attempt SHALL complete the fix change drafted by its repair with the widening's levels, archive it through the OpenSpec CLI in a staging root under the attempt's widening folder, copy the archived folder into the widened worktree at `fixes/openspec/changes/archive/<archived name>/`, and commit it together with the change of `Chummer/` and `Core/` in the fix commit. The staging root SHALL be made anew on every try. A promotion resumed after its commit was made SHALL take that commit and archive nothing again. A passed attempt without a draft SHALL be a setup error. The fix change SHALL NOT make a commit by itself: a widened worktree whose `Chummer/` and `Core/` stage the accepted trees SHALL be rejected at stage `promote` as in a thread without fix changes.

#### Scenario: Promotion with a fix change
- **WHEN** a verified attempt of a thread with fix changes is promoted
- **THEN** the fix commit's tree holds `Chummer/` and `Core/` with the patch and `fixes/openspec/changes/archive/<date>-fix-<cluster>-<suffix>/` with `proposal.md`, `tasks.md`, `verification.md`, `fix.json` and `.openspec.yaml`, and the repository's working tree is unchanged

#### Scenario: Nothing changed in Chummer/
- **WHEN** a verified attempt of a thread with fix changes has a widened `Chummer/` and `Core/` that stage the accepted trees
- **THEN** it is rejected at stage `promote` and no commit holding only the fix change is made

#### Scenario: Killed after the commit
- **WHEN** the run is killed after the fix commit with its fix change was made and the thread is resumed
- **THEN** the promotion takes the existing commit and no second fix change is archived

### Requirement: Only an attempt's selected try is widened
Widening SHALL widen only the try its attempt selected, through the commit at the top level of the attempt's `attempt.json`; a try that was not selected SHALL NOT be widened, promoted or rolled back. The widening document SHALL name the selected try.

#### Scenario: Two passed tries
- **WHEN** an attempt passed with its second of two tries selected
- **THEN** only the second try's commit is applied to the accepted commit, and `widening.json` names try 2

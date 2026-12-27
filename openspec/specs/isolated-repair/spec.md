# isolated-repair Specification

## Purpose
Defines how the workflow repairs the clusters that diagnosis confirmed: one attempt per cluster by a model agent in an owned, history-less copy of the source, a patch guard, a build in the CPU pool, a narrow capture on the desktop lane, a deadline, the archive of every attempt and the repair records.

## Requirements

### Requirement: Each confirmed cluster gets a repair attempt
After diagnosis finished, the workflow SHALL start one repair attempt for each cluster whose check outcome is `confirmed`, and none for a cluster that is `refuted`, `undecided`, abstained, failed or `budget_exhausted`. The attempts SHALL run in parallel: their model jobs up to the model pool size, their builds in the CPU pool and their checks on the desktop lanes; an attempt's tries SHALL run in parallel the same way. A cluster SHALL get a further attempt only as the loop's next attempt after a rejection, and none after an attempt passed and was promoted. `--no-repair` SHALL end the run after diagnosis, and `--only` of any node SHALL run no repair. An attempt that a stopped or killed run interrupted SHALL start again from its model jobs when the thread is resumed; a finished attempt SHALL NOT run again. When a model job of an attempt fails with `quota_exhausted`, the graph SHALL wait with the diagnosis quota waits, and then the attempt SHALL go on from its finished jobs. A model job that cannot start because the run budget is spent SHALL leave its cluster `budget_exhausted` when no try of its attempt finished. The thread's `repair.json` SHALL list each repaired cluster's status, latest attempt with its tries, earlier attempts and records, with totals.

#### Scenario: Two confirmed clusters
- **WHEN** diagnosis confirms two clusters and refutes a third
- **THEN** two repair attempts start without waiting for each other, and the refuted cluster gets none

#### Scenario: Repair turned off
- **WHEN** `npm start -- --no-repair` runs and diagnosis confirms a cluster
- **THEN** no repair job starts and `repair.json` is not written

#### Scenario: Killed during the narrow check
- **WHEN** the run is killed while an attempt's narrow check runs and the thread is resumed
- **THEN** diagnosis does not run again, the attempt starts again from its model job under a new record ID, and the earlier record stays in the store and in the cluster's records

#### Scenario: A passed attempt is not repeated
- **WHEN** a cluster's attempt passes and its widening is promoted while another cluster gets a next attempt
- **THEN** the promoted cluster gets no further repair job

### Requirement: A repair job answers with the files it changed
A repair job SHALL answer with an outcome `patched` or `no_patch`, a reason, a summary and the list of files it changed, relative to its source copy. An answer whose reason or summary is empty, whose file list is empty for `patched` or not empty for `no_patch`, or that names a path that is absolute, uses `\` or `..`, or names a file twice SHALL be `invalid_output`. A `no_patch` answer SHALL reject the attempt at stage `model` with the model's reason. An attempt whose model job fails with `invalid_output` or `refused` SHALL be rejected at stage `model`, archived, and make the cluster `failed`.

#### Scenario: Model declines
- **WHEN** the repair job answers `no_patch` with a reason
- **THEN** the attempt is rejected at stage `model` with that reason, nothing is built and nothing is captured

### Requirement: A patch guard runs before the build
The attempt's patch SHALL be every file that differs between the source commit and the attempt commit, added, modified or deleted, compared without rename detection, with a unified diff per file made from the two blobs with pinned diff options and paths `a/<path>` and `b/<path>`; without an attempt commit the patch SHALL be empty. The attempt SHALL be rejected at stage `patch`, before any build, with every rule it breaks listed, when the patch is empty, when its files differ from the answer's list, when a file lies outside `Chummer/` and `Core/`, when a file is deleted, when a file holds a NUL byte, or when it changes more than 10 files or more than 300 lines (added plus removed).

#### Scenario: Edit outside the app's source
- **WHEN** the repair job changes `bin/data/skills.xml`
- **THEN** the attempt is rejected at stage `patch` naming the file, and no build starts

#### Scenario: Undeclared file
- **WHEN** the answer lists `Chummer/frmCreate.cs` and the worktree also has a changed `Chummer/frmCareer.cs`
- **THEN** the attempt is rejected at stage `patch` naming the undeclared file

#### Scenario: Edit in the library
- **WHEN** the repair job changes `Core/XmlManager.cs` and lists it in its answer
- **THEN** the guard lets the patch through to the build

#### Scenario: Only ignored files written
- **WHEN** the repair job writes only files that the repository ignores and answers `patched`
- **THEN** no attempt commit is made and the attempt is rejected at stage `patch` because the patch is empty

### Requirement: An attempt is built in the CPU pool
An attempt that passed the guard SHALL be built with MSBuild from its source copy into an output folder of its own outside the repository, never into `bin/` or `out/candidate/`, through the host runner on the CPU pool, by `build-candidate.mjs` with `--source`, `--output` and `--log`, which verifies the canonical hash before and after. The build script SHALL exit with 0 for a build, 1 for a failed build, and 3 when the canonical hash is wrong or MSBuild cannot be found. Exit 1 SHALL reject the attempt at stage `build` with the build log in its archive; any other status but 0 SHALL be a setup error.

#### Scenario: Patch that does not compile
- **WHEN** the patched copy fails to compile
- **THEN** the attempt is rejected at stage `build`, its archive holds the build log, and no capture starts

### Requirement: An attempt is checked narrowly on the desktop lane
An attempt that built SHALL be checked by one capture runner call on the desktop lane with the attempt's executable as the candidate, the cluster's cases and captures, and the thread's case file, settings overlay, threshold and canonical cache; it SHALL NOT reuse or record a capture step. When the run exits with 1 with valid coverage and between 1 and 20 captures differ, their cases and captures SHALL be captured again with both sides live, at most three times in all, each time only what still differs; a capture within the threshold in a retake SHALL count as passed and name that run. A retake with exit 2 or invalid coverage SHALL be reported and SHALL change nothing. The attempt SHALL pass only when the run's coverage is valid, it did not exit with 2, and no capture still differs; one that does SHALL reject it at stage `check` listing each such case and capture with its difference in the first run. Exit 2 or invalid coverage SHALL reject it at stage `check` as an execution failure, reported apart from its visual result, and SHALL make the run's status 2. Exit 3 SHALL be a setup error.

#### Scenario: Discrepancy gone
- **WHEN** the narrow check of an attempt exits with 0 with valid coverage
- **THEN** the attempt passes, and its archive names the check's run folder

#### Scenario: Still different
- **WHEN** a capture of the narrow check and of its three retakes fails with a visual difference
- **THEN** the attempt is rejected at stage `check` naming that case and capture and its difference, and the run's status is not raised by it

#### Scenario: Check lost to an execution failure
- **WHEN** the narrow check exits with 2
- **THEN** the attempt is rejected at stage `check` as an execution failure, the report prints the check's execution outcome apart from its results, and the run exits with 2

#### Scenario: A clock in the capture
- **WHEN** a dialog that shows the time differs from the stored canonical capture only by the time, and a live retake shows the same time on both sides
- **THEN** the attempt passes, and its archive names the retake that cleared the capture

### Requirement: A deadline bounds each attempt
Each attempt SHALL have a deadline, the profile's `repair.deadlineMinutes` (default 60) after its model job got its place in the model pool. The model job's time limit SHALL be the smaller of its job kind's limit and the deadline, and a model job that runs past it SHALL fail with `timeout` and reject the attempt at stage `deadline`. The build SHALL be stopped at the deadline and the attempt rejected at stage `deadline`; a stop of the run SHALL still be a setup error. The narrow check SHALL NOT be cut off by the deadline. A usage-limit wait SHALL start the attempt, and its deadline, again.

#### Scenario: Build past the deadline
- **WHEN** an attempt's build is still running at its deadline
- **THEN** the build's processes are stopped, the attempt is rejected at stage `deadline`, and the run continues with the other attempts

### Requirement: Every attempt is archived
Every attempt whose model job finished, passed or rejected, SHALL be archived in the thread's `repair/<cluster>/attempt-<n>/`: `attempt.json` with the attempt and record IDs, context hash, snapshot identity, hypothesis record, the attempt's branch and its commit (null without one), the answer or the failure, the patch summary, the guard's violations, the build, the check with each selected case and capture's result, the outcome, and for a rejected attempt the stage (`model`, `deadline`, `patch`, `build` or `check`) and reason; `patch.diff`; the files before and after the patch; and the build log when a build ran. The archive SHALL be written under a temporary name and renamed when complete, and an existing archive of the same name SHALL be a setup error. An attempt interrupted by a usage limit, an `infra` failure or a stopped run SHALL NOT be archived.

#### Scenario: Rejected attempt kept
- **WHEN** an attempt is rejected at stage `build`
- **THEN** its archive holds the answer, the attempt's branch and commit, the patch, the files before and after, the build log, the stage and the reason

### Requirement: Repair jobs are recorded with their outcome
Every repair job, including a failed one and a usage-limit failure, SHALL be an eval record of job kind `repair` with origin `workflow`, the cluster as subject, the context hash, prompt version, agent, usage, result and answer, under an ID whose attempt number is the first without a stored record. A job that a usage limit stopped SHALL be recorded under `<ID>/limit/<n>`, so that the job that runs in its place has the ID; a record under that ID that the attempt does not know, of a job that an interrupted run finished after the limit, SHALL be kept as `<ID>/interrupted/<n>`. When the attempt is archived, its record SHALL get the automatic `repair` label with the outcome, the rejection stage and reason, and the time; setting it SHALL leave the other labels unchanged. Repair records SHALL NOT enter the review queue, the grader or datasets.

#### Scenario: Label after a rejected build
- **WHEN** an attempt is rejected at stage `build`
- **THEN** its record carries `repair: { outcome: rejected, stage: build }` and its other labels are unchanged

### Requirement: With fix changes an attempt is planned as subtasks
In a thread with fix changes, an attempt SHALL start with a plan job of job kind `repair` that reads the attempt's worktree and the context copy without changing them, with prompt version `repair-plan-v2` and the attempt's record ID. It SHALL answer `planned` with a reason, a summary and 1 to 5 subtasks, or `no_plan` with a reason. A subtask SHALL have the ID of its position (1 to n), a title, instructions, the files it may change under `Chummer/` or `Core/` and the IDs of the subtasks that block it, all lower than its own. An answer SHALL be `invalid_output` when a subtask's ID is out of order, a blocker is not lower, a path is unsafe or outside `Chummer/` and `Core/`, a subtask names a file twice, the plan names more than 10 files, or two subtasks of which neither blocks the other, directly or through others, name the same file. A `no_plan` answer SHALL reject the attempt at stage `model`.

#### Scenario: Cyclic blockers
- **WHEN** subtask 1 names subtask 2 as its blocker
- **THEN** the plan is `invalid_output`, the attempt is rejected at stage `model` and the cluster is `failed`

#### Scenario: Independent subtasks on one file
- **WHEN** subtasks 1 and 2 have no blockers and both name `Chummer/frmCreate.Designer.cs`
- **THEN** the plan is `invalid_output`

### Requirement: Independent subtasks are implemented in parallel and joined
Each subtask whose blockers are done SHALL start as a writable job of job kind `repair` with prompt version `repair-task-v2` and record ID `<attempt record>/task-<id>`, in its own scratch folder outside the repository that holds a worktree on the branch `workflow/<thread>/repair/<cluster>/attempt-<n>-task-<id>` and a read-only copy of the context; the worktree SHALL start at a commit on the source commit that holds its blockers' joined changes (the source commit itself without blockers), and subtasks of the same wave SHALL run at the same time up to the model pool size. A subtask's changes SHALL be committed on its branch, and its change SHALL be the files whose blobs differ between its start commit and that commit; it SHALL be exactly the files its answer lists, else the attempt SHALL be rejected at stage `patch`. The changes SHALL be joined in ID order onto the source commit by blob; a file whose joined blob is not the blob a subtask started from SHALL reject the attempt at stage `patch`, naming both subtasks. The join SHALL be written into the attempt's worktree and committed as the attempt commit, which SHALL then pass the patch guard, with the subtasks' files as the declared list, the build and the narrow check as a single attempt does. A subtask's failure or `no_patch` answer SHALL reject the attempt at stage `model` (stage `deadline` for a timeout) and start no further wave, also when the spent run budget kept another subtask of its wave from starting; a usage limit SHALL park the attempt until the quota wait ends, after which it goes on without the plan and the subtasks that finished, and the model time of the jobs that finished before the limit SHALL be charged to the thread. A run budget spent after some of the attempt's jobs finished, before the next could start, SHALL end the attempt as rejected at stage `model`, archived like any rejected attempt with the labels of its finished jobs, and the cluster SHALL be `budget_exhausted`. The deadline SHALL run from the plan job's start over every job and the build, and a subtask's time limit SHALL be the smaller of its own and what is left of the deadline when it gets its place in the model pool. A subtask's worktree holds the changes of every subtask that blocks it, directly or through others, and its prompt SHALL say so. The joined answer SHALL list the files whose joined blob differs from the source commit's. Every job SHALL be an eval record and charged to the run budget; the archive SHALL hold the plan and each subtask with its record, files and outcome, every subtask record SHALL get the attempt's `repair` label, and a passed attempt's archive SHALL hold the draft of its fix change under `fix/`. A subtask's worktree SHALL be removed when the subtask ends and its branch SHALL be kept.

#### Scenario: Two independent subtasks and a dependent one
- **WHEN** a plan has subtasks 1 and 2 without blockers and subtask 3 blocked by both
- **THEN** subtasks 1 and 2 start before either ends, each on its own branch, subtask 3 starts after both in a worktree whose start commit holds both changes, and the attempt commit holds all three changes

#### Scenario: Subtask changed an unplanned file of another subtask
- **WHEN** subtask 2 changes a file that subtask 1, which does not block it, also changed
- **THEN** the attempt is rejected at stage `patch` naming subtasks 1 and 2 and the file, and nothing is built

#### Scenario: Budget spent after the plan
- **WHEN** the plan job finishes and uses the run budget
- **THEN** no subtask starts, the attempt is archived as rejected at stage `model` with the plan job's record labelled, and the cluster is `budget_exhausted`

### Requirement: The repair prompt names the source that may change
The repair, plan and subtask prompts SHALL describe the source copy's `Chummer/` and `Core/` as the app's C# source and `bin/data/` and `bin/lang/` as its data and translations, and the repair and subtask prompts SHALL say that only C# source under `Chummer/` or `Core/` may change. The repair prompt SHALL carry the prompt version `repair-v3`, and the attempt's record SHALL carry it.

#### Scenario: Repair prompt
- **WHEN** a repair attempt of a thread without fix changes starts
- **THEN** its prompt starts with `PROMPT_VERSION=repair-v3` and names `Chummer/` and `Core/` as the source that may change

### Requirement: An attempt runs its tries side by side and selects the best
The profile's `repair.tries` (an integer from 1 to 3, default 1) SHALL set how many tries an attempt makes per confirmed hypothesis of its cluster, at most 6 in all. The tries SHALL start together, each as a single or planned attempt with the record ID `<attempt record>/try-<k>`, its own worktree and branch `workflow/<thread>/repair/<cluster>/attempt-<n>-try-<k>` (an attempt of one try keeps the attempt's own record ID and branch `workflow/<thread>/repair/<cluster>/attempt-<n>`), its hypothesis's answer, challenge and observations in its prompt, and the attempt's deadline; each SHALL go through the patch guard, the build and the narrow check on its own. A usage limit in any try SHALL park the attempt until the quota wait ends, after which the attempt goes on without the jobs that finished; their model time SHALL be charged once. The attempt SHALL pass when at least one try passed and SHALL select, among the passed tries, the one with the fewest added plus removed lines, then the fewest files, then the lowest try number. A rejected attempt's reason SHALL list each try's stage and reason. The archive SHALL hold every try in `try-<k>/` with its own `attempt.json` fields, mark the selected try and keep the selected try's branch, commit, patch, build and check at its top level; a next attempt's prompt SHALL list every try of an earlier attempt with its patch.

#### Scenario: Two passed tries
- **WHEN** an attempt has two tries that pass, the first changing 12 lines and the second 5
- **THEN** the attempt passes with the second try selected, and the first is archived as passed and not selected

#### Scenario: Every try rejected
- **WHEN** one try is rejected at stage `build` and the other at stage `check`
- **THEN** the attempt is rejected with both stages and reasons, and a next attempt's prompt shows both patches

### Requirement: Attempts work in their own worktree and branch
Before the first attempt of a thread, the workflow SHALL commit the thread's source once: the commit the snapshot was taken on, or, when the snapshot's `Chummer/`, `Core/`, `bin/data/` and `bin/lang/` differ from it, a commit on it with the snapshot's content of those folders, made with a private index without changing the repository's working tree, index or checked-out branch. The branch `workflow/<thread>/source` SHALL point at it; a branch that exists already SHALL be used as it is. Each attempt SHALL work in its own scratch folder outside the repository, made when its model job gets its place in the model pool and removed when the attempt ends (a folder or worktree that cannot be removed SHALL be named in the log): a git worktree of the repository on the branch `workflow/<thread>/repair/<cluster>/attempt-<n>` at the source commit, which is the model's working folder, and a copy of the cluster's sealed context, added read-only, without version history. No other thread's or attempt's worktree, log or file SHALL lie in the scratch folder. A context whose hash differs from the one diagnosis sealed SHALL be a setup error before the model job starts. The repair job SHALL be able to change files only in its worktree: on Claude it has Read, Grep, Glob, Edit and Write and no tool that runs commands; on Codex it runs in a workspace-write sandbox without network, and a file change outside the worktree SHALL stop the job with `infra`. After the job, whichever provider ran it, the context copy SHALL equal the sealed context and the scratch folder SHALL hold only the worktree and the context copy; a job that changed anything else SHALL fail with `infra`, before any commit, build or archive. When the job finished, the workflow SHALL commit every change of the worktree that git does not ignore on the attempt's branch, the attempt commit; a job that changed nothing SHALL make no commit. The worktree SHALL be removed when the attempt ends and its branch SHALL be kept. The prompt SHALL be built from the sealed manifest, the confirmed hypothesis, the challenge's answer and the check observations, SHALL mark them as untrusted data and SHALL name only the worktree and the context copy.

#### Scenario: Worktree at the source commit
- **WHEN** a repair job runs
- **THEN** its working folder is a worktree outside the repository on `workflow/<thread>/repair/<cluster>/attempt-<n>` at the thread's source commit, and the prompt names only that worktree and the context copy
- **AND** after the attempt the worktree is gone and the branch holds the attempt commit

#### Scenario: Snapshot taken with uncommitted edits
- **WHEN** the thread's snapshot holds an uncommitted edit under `Core/` and the first attempt starts
- **THEN** `workflow/<thread>/source` is a commit with that edit on the snapshot's commit, the attempt's worktree holds the edit, and `git status` of the repository is unchanged

#### Scenario: Two attempts side by side
- **WHEN** two attempts run at the same time
- **THEN** each edits its own worktree on its own branch, and neither worktree shows the other's edits

#### Scenario: A job edits its evidence
- **WHEN** a repair job overwrites a crop or context.json in its context copy, or adds a file to the scratch folder beside the worktree
- **THEN** the job fails with infra naming the change, the run ends with status 3, and nothing is committed, built, checked or archived

### Requirement: A try's rounds come from the shared block
The rounds of developer and reviewer of a try without fix changes SHALL be decided by the block that goal steps use. The block SHALL be told the try's rules: as many rounds as the reviews ask for, one more unreviewed round after the last review that may ask for changes, a failed review or a declined revision leaves the change to the build, and a failed job of the developer fails the try.

#### Scenario: The last review asks for changes
- **WHEN** the last review that a try may have asks for changes
- **THEN** the developer gets one more round, which nobody reviews, and the change goes to the guard and the build

#### Scenario: A revision is declined
- **WHEN** the developer answers a review that it cannot make the revision
- **THEN** the change it had made goes to the guard and the build

### Requirement: An attempt goes on after a usage limit
A usage limit SHALL cost an attempt only the job that it stopped. The jobs of the attempt that finished before it SHALL NOT run again: their answers are read from their records, and what the last finished job of a developer left is the source the next job sees, without what the stopped job wrote. The attempt SHALL keep its number and record IDs, also when another process resumes the thread, and SHALL end as it would have without the limit. The wait and the time of the stopped job SHALL NOT count against the attempt's deadline. A run budget that is spent when the attempt goes on SHALL end it like one that is spent between two of its jobs. A try whose jobs had finished SHALL be built and checked when the attempt goes on. An attempt that an earlier version of the workflow stopped at a usage limit SHALL start again under a new number.

#### Scenario: Limit in a revision
- **WHEN** a repair job made a change, a review asked for a revision, and the revision meets a usage limit after it wrote half of its edits
- **THEN** after the wait only the revision runs again, in a worktree that holds the reviewed change and none of the half, and the next review follows it

#### Scenario: Limit in one of three subtasks
- **WHEN** the plan and subtask 1 finished, subtask 2 met a usage limit and subtask 3 waits for both
- **THEN** after the wait subtasks 2 and 3 run, and subtask 3 starts from the changes of 1 and 2

#### Scenario: Restart during the wait
- **WHEN** the process ends while an attempt waits, and the thread is resumed
- **THEN** the attempt goes on at once from its finished jobs

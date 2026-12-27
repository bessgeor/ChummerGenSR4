## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Repair jobs are recorded with their outcome
Every repair job, including a failed one and a usage-limit failure, SHALL be an eval record of job kind `repair` with origin `workflow`, the cluster as subject, the context hash, prompt version, agent, usage, result and answer, under an ID whose attempt number is the first without a stored record. A job that a usage limit stopped SHALL be recorded under `<ID>/limit/<n>`, so that the job that runs in its place has the ID; a record under that ID that the attempt does not know, of a job that an interrupted run finished after the limit, SHALL be kept as `<ID>/interrupted/<n>`. When the attempt is archived, its record SHALL get the automatic `repair` label with the outcome, the rejection stage and reason, and the time; setting it SHALL leave the other labels unchanged. Repair records SHALL NOT enter the review queue, the grader or datasets.

#### Scenario: Label after a rejected build
- **WHEN** an attempt is rejected at stage `build`
- **THEN** its record carries `repair: { outcome: rejected, stage: build }` and its other labels are unchanged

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

### Requirement: An attempt runs its tries side by side and selects the best
The profile's `repair.tries` (an integer from 1 to 3, default 1) SHALL set how many tries an attempt makes per confirmed hypothesis of its cluster, at most 6 in all. The tries SHALL start together, each as a single or planned attempt with the record ID `<attempt record>/try-<k>`, its own worktree and branch `workflow/<thread>/repair/<cluster>/attempt-<n>-try-<k>` (an attempt of one try keeps the attempt's own record ID and branch `workflow/<thread>/repair/<cluster>/attempt-<n>`), its hypothesis's answer, challenge and observations in its prompt, and the attempt's deadline; each SHALL go through the patch guard, the build and the narrow check on its own. A usage limit in any try SHALL park the attempt until the quota wait ends, after which the attempt goes on without the jobs that finished; their model time SHALL be charged once. The attempt SHALL pass when at least one try passed and SHALL select, among the passed tries, the one with the fewest added plus removed lines, then the fewest files, then the lowest try number. A rejected attempt's reason SHALL list each try's stage and reason. The archive SHALL hold every try in `try-<k>/` with its own `attempt.json` fields, mark the selected try and keep the selected try's branch, commit, patch, build and check at its top level; a next attempt's prompt SHALL list every try of an earlier attempt with its patch.

#### Scenario: Two passed tries
- **WHEN** an attempt has two tries that pass, the first changing 12 lines and the second 5
- **THEN** the attempt passes with the second try selected, and the first is archived as passed and not selected

#### Scenario: Every try rejected
- **WHEN** one try is rejected at stage `build` and the other at stage `check`
- **THEN** the attempt is rejected with both stages and reasons, and a next attempt's prompt shows both patches

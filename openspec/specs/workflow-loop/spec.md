# workflow-loop Specification

## Purpose
Defines `npm run loop`, which runs workflow threads one after another with the automatic tuning after each: how it decides to start the next thread or end (`converged`, `limit`, `stopped` or `failed`), its checkpointed graph and `loop.json`, stop and resume, pausing the loop and single desktop lanes through the control file, and the state, activity and graph files it writes for readers.

## Requirements

### Requirement: npm run loop runs threads until nothing changes
`npm run loop -- [options]` SHALL accept the options of `npm start` except `--only` and `--resume`, `--max-runs <n>` (a positive integer, no limit by default) and `--saturation <n>` (a positive integer, default 2); an unknown option, a missing value or an excluded option SHALL be a setup error before anything runs. It SHALL start a loop with an ID it prints, run a workflow thread with those options, then run an automatic tuning, which tunes only when it is due, and start the next thread when the last thread merged a fix, its discovery admitted a scenario, or the tuning activated a configuration, or when its discovery admitted nothing but left feasible untried targets and fewer than `--saturation` discoveries in a row admitted nothing. A thread that did not discover SHALL count toward neither. With a goal (see `goal-stage`), it SHALL also start the next thread while the last thread that worked on the goal left it unmet, until 3 threads in a row merged no step; a thread that changed nothing and did not get to the goal SHALL count too, and one that changed something else SHALL be passed over. While the goal waits for a coverage goal (see `coverage-goal`), only the thread's discovery SHALL decide whether the loop goes on, until 3 threads in a row did not discover, and such a thread SHALL NOT count toward the 3 that merged no step. A discovery that had targets and did not rank them SHALL count as leaving no feasible untried target, and the loop's decision SHALL say that it did not rank them. It SHALL end `converged` when a thread and the tuning after it changed none of these and its discovery left no feasible untried target or completed the `--saturation`th discovery in a row that admitted nothing, and its goal, if any, is met, was given up or waits for a coverage goal, `limit` when it ran `--max-runs` threads, and `failed` when a thread exited with 2 or the tuning after it failed (exit status 2). Each thread SHALL be started with the loop's options as `npm start` would start it then, so it plans the scenarios admitted so far and builds the source merged so far. Each iteration in `loop.json` SHALL record the thread's coverage: observed and active controls, exercised and active bindings, reachable and deferred classes, out-of-reach bindings by event and control type, and targets that are feasible untried, tried, infeasible and covered, and its goal: whether it is met and why not, the forbidden uses before and after, the steps merged, not merged and rejected, and the coverage it waits for. A loop that ends with its goal unmet SHALL say so in its decision.

#### Scenario: A fix, then nothing new
- **WHEN** the first thread merges a fix and the second thread finds nothing to fix, its discovery leaves no feasible untried target and no tuning is due
- **THEN** the loop runs exactly two threads and ends `converged` with exit status 0

#### Scenario: An empty discovery with targets left
- **WHEN** a thread's discovery admits nothing but leaves feasible untried targets, and it is the first such discovery in a row with `--saturation 2`
- **THEN** the loop starts another thread

#### Scenario: Saturation
- **WHEN** the second discovery in a row admits nothing with `--saturation 2`, though feasible untried targets remain
- **THEN** the loop ends `converged` with exit status 0 and records the feasible untried targets in its last iteration's coverage

#### Scenario: Execution failures
- **WHEN** a thread of the loop exits with 2
- **THEN** the loop ends `failed` with exit status 2 and starts no further thread or tuning

#### Scenario: A failed tuning
- **WHEN** the automatic tuning after a thread fails with exit status 2, whatever the thread changed
- **THEN** the loop ends `failed` with exit status 2, names the tuning in its decision and starts no further thread

#### Scenario: Limit
- **WHEN** `npm run loop -- --max-runs 1` runs and the thread merges a fix
- **THEN** the loop ends `limit` after the tuning step and exits with 0

#### Scenario: The goal is not met
- **WHEN** a thread merges nothing and its goal is not met, and it is the first such thread in a row
- **THEN** the loop starts another thread

#### Scenario: The goal is given up
- **WHEN** three threads in a row worked on the goal and merged no step
- **THEN** the loop ends `converged`, and its decision says that the goal is not met, with the uses left and the reason

#### Scenario: The goal waits for coverage
- **WHEN** a thread's goal is held by its coverage goal and its discovery admits scenarios
- **THEN** the loop starts another thread; when discovery leaves nothing to try, the loop ends `converged` and its decision gives every measure

### Requirement: A loop is recorded and resumes where it stopped
A loop SHALL keep `out/loop/<loop>/loop.json`, written to a temporary file and renamed after every change, with its options, its status (`running`, `converged`, `limit`, `stopped` or `failed`) and every iteration: the thread's ID (recorded before the thread starts), its exit status, the clusters it fixed and merged, the scenarios its discovery admitted, and the tuning step (not due, or the tuning's cycle and outcome, recorded before it starts). A setup error or Ctrl+C in a thread or a tuning SHALL end the loop's process with status 3 and leave the loop `running`. `npm run loop -- --resume <loop>` SHALL continue the loop graph from its checkpoint, resuming the recorded thread or tuning that did not finish, without starting another for that step, and then go on; a loop that is not `running`, does not exist or is run by another process SHALL be a setup error that changes nothing. A recorded thread that has no checkpoint, or only the checkpoint of an input that was not applied, has not started: it SHALL start under its ID, or under a new ID recorded before it starts when its start left that ID in use, and a later resume SHALL take the ID `loop.json` records. A recorded tuning that the automatic tuning's state holds neither as in progress nor as ended has not started either: its step SHALL run the automatic tuning again.

#### Scenario: Interrupted during a thread
- **WHEN** a loop's second thread is stopped with Ctrl+C and the loop is resumed
- **THEN** that thread is resumed with `--resume` semantics and no third thread starts in its place

#### Scenario: Interrupted during a tuning
- **WHEN** a loop is stopped while its tuning's cycle runs and is resumed
- **THEN** the tuning in progress continues and the next thread starts only after it

### Requirement: A loop can be asked to stop
`npm run loop -- --stop <loop>` SHALL write a stop request into the loop's folder and exit with 0; a loop that does not exist SHALL be a setup error. The driver SHALL check the request before each thread and each tuning and SHALL end `stopped` with exit status 0 without starting that step; a step that is running SHALL finish first, and a resumed loop SHALL run the thread or tuning that had started to its end before it stops. A paused loop SHALL check the request once it is unpaused.

#### Scenario: Stop while a thread runs
- **WHEN** `--stop` is written while a loop's thread is capturing
- **THEN** the thread runs to its end, no tuning or further thread starts, and the loop ends `stopped`

### Requirement: A loop and its lanes can be paused and resumed
Each loop SHALL have a control file `out/loop/<loop>/control.json` with `{ paused, lanes: { <lane>: { paused } }, updatedUtc }`, defined by one exported schema with a reader and a writer that writes a temporary file and renames it; any other writer, such as a dashboard, SHALL write it the same way. A change of one flag SHALL be made while holding the lock file `control.json.lock` beside it, created exclusively before the control file is read and removed after it is written, so that changes made at the same time keep each other's flags; a lock that is not released within 5 s SHALL be a setup error that names it and leaves the control file as it was. `npm run loop -- --pause <loop> [--lane <lane>]` and `npm run loop -- --unpause <loop> [--lane <lane>]` SHALL set the loop's or the lane's flag and exit with 0; a loop that does not exist or a lane the profile does not declare SHALL be a setup error. Every node of the loop, workflow, discovery and tuning graphs, the inner nodes of every stage subgraph included, SHALL be wrapped so that, when the loop's control file says the loop is paused, the node calls LangGraph's `interrupt()` on entry before it does anything; a node that runs without a loop never pauses. Tasks that were running when the pause was set SHALL finish and keep their writes; the interrupted tasks SHALL show as interrupts of the thread's state. The loop's state SHALL show `pausing` while a task still runs and `paused` once every running graph is interrupted. When the loop is unpaused, each interrupted graph SHALL be invoked with `Command({ resume: true })` from its checkpoint, and its interrupted tasks SHALL run from their start without repeating a finished task. Paused time SHALL NOT be charged to the run budget, to an attempt's deadline or to a job's time limit, and SHALL be recorded apart from task durations. A missing control file SHALL mean nothing is paused, and one that does not match its schema SHALL be a setup error that names it.

#### Scenario: Paused during a model job
- **WHEN** a loop is paused while a hypothesis job runs
- **THEN** the job finishes and is recorded, the challenge node is interrupted on entry, the state shows `pausing` and then `paused`, and after `--unpause` the challenge job starts

#### Scenario: Pause does not spend the budget
- **WHEN** a thread with a 60 min run budget is paused for 90 min between two jobs
- **THEN** the second job starts after the unpause and the budget counts only the jobs' model time

### Requirement: The loop's state and activity are written for readers
The driver SHALL keep `out/loop/<loop>/state.json`, written by temporary file and rename whenever it changes, as `{ paused, pausing, lanes: { <lane>: { paused, busy } }, updatedUtc }`, where `busy` is `{ thread, node, subject }` of the task that holds the lane, or null. It SHALL append one line per finished task of every graph it runs, taken from LangGraph's `tasks` stream, to `out/loop/<loop>/activity.jsonl`: `{ thread, graph, stage, namespace, node, subject, lane, startedUtc, finishedUtc, pausedMs, status }`, where `graph` is `loop`, `workflow`, `discovery` or `tuning`, `stage` is the stage ID the task belongs to (the workflow graph's `start`, `capture`, `discovery`, `diagnose`, `repair`, `widen` or `conclude`, the loop's `tune`, or the node itself in a graph without stages), `namespace` is the task's checkpoint namespace, `subject` is the case, cluster or job the task works on or null, `lane` is the desktop lane it held (the one it took last when it held several) or null, and `status` is `succeeded`, `failed` or `interrupted`. The schemas of the control file, the state file and an activity line SHALL be exported from `workflow/src/loop/loop-control.ts`. `out/loop/<loop>/loop.json` SHALL hold `loopId` (always prefixed `loop-`), `startedUtc`, `status` and `threads`, the loop's threads in order, each as `{ thread, graph, startedUtc, endedUtc, reason }` with the reason it started. Every checkpoint database (loop, workflow, discovery, tuning) SHALL be opened in WAL mode with a busy timeout, so a reader can open it while a graph writes it without blocking the writer or losing a write.

#### Scenario: Two cases on two lanes
- **WHEN** a loop's thread captures cases `a` and `b` on lanes `desktop` and `vm`
- **THEN** `state.json` shows each lane busy with its thread, node `capture` and its case, and after both end `activity.jsonl` holds a line for each with its lane

### Requirement: The graphs' structure is written for readers
The loop SHALL be a LangGraph graph built by `buildLoopGraph` in `workflow/src/loop-driver/loop-graph.ts`, checkpointed in `out/loop/checkpoints.sqlite` with the loop ID as its thread ID, whose nodes start or resume a workflow thread, run the automatic tuning (its node `tune` is the compiled tuning graph) and decide whether the loop goes on, converges, reaches its limit, stops or fails. The workflow graph (`buildWorkflowGraph`, `workflow/src/graph/workflow-graph.ts`, `out/workflow/checkpoints.sqlite`), the discovery graph (`buildDiscoveryGraph`, `workflow/src/discovery/discovery-graph.ts`, `out/discovery/checkpoints.sqlite`) and the tuning graph (`buildTuningGraph`, `workflow/src/tuning/tuning-graph.ts`, `out/evals/tuning/checkpoints.sqlite`) SHALL compile from step objects that do nothing until a node runs, so a reader can compile them to read their structure and checkpoints. When `npm run loop` starts, it SHALL write `out/loop/graphs/<graph>.json` and `out/loop/graphs/<graph>.mmd` for the compiled `loop`, `workflow`, `discovery` and `tuning` graphs, from the graphs' own drawing of their nodes and edges, replacing the files of an earlier start.

#### Scenario: Graph files at start
- **WHEN** `npm run loop` starts
- **THEN** `out/loop/graphs/workflow.json` lists the workflow graph's nodes, `conclude` among them, and its edges, and `out/loop/graphs/loop.json` lists the loop graph's nodes

### Requirement: Accepted fixes are published as pull requests
With `--pull-requests`, which a resumed loop keeps, the loop SHALL publish its fixes after every thread, whatever the thread's exit status. The fixes to publish SHALL be the merges with a `Merged-Fix` trailer that the branch `HEAD` names has, directly or through a merged branch, and `origin`'s default branch lacks, oldest first, without those reverted on that branch. For each, the loop SHALL commit the fix alone on the default branch's tip, push it as `loop-fix/<thread>/<cluster>` and open a pull request whose first line names the fix and which targets the default branch and holds the hypothesis, the change, the model of each step and the result of the full check, with the captures that still differ and without paths of the machine; the commit's message SHALL hold no text of a model. A step toward a goal SHALL be published the same way, titled with its task, with what the goal's measure still found before and after and how it keeps to the goal's preferences in the place of a hypothesis. It SHALL merge the pull request with a merge commit once the newest `gate` check run of GitHub Actions on its head commit succeeded, and SHALL wait for that at most 60 minutes or until the loop is asked to stop. A failed `gate` SHALL count only once no check of GitHub Actions runs on that commit. A fix SHALL be published only after every earlier one is merged.

A pull request of the repository's own branches that names the fix SHALL be used instead of a new one; a merged one, or a default branch that holds the change already, SHALL count as merged. The loop SHALL NOT merge a pull request whose head is not exactly its fix on a commit of the default branch or that with later commits of the default branch merged, that targets another branch, that changes a file outside `Chummer/`, `Core/` and `fixes/` (for a step toward a goal, also the goal's other folders), whose files under `fixes/` name a path of the machine, that was verified with other changes to `Chummer/` or `Core/` the default branch lacks, that conflicts, or whose `gate` failed, and SHALL NOT reopen or replace one that was closed. Each fix's result and the reason it was not merged SHALL be recorded in the iteration's `publication` in `loop.json`; a failure to publish SHALL be recorded there and logged, SHALL NOT change the loop's status, and SHALL be tried again after the next thread. Without the option nothing SHALL be pushed.

#### Scenario: A fix passes CI
- **WHEN** a thread merges a fix and `gate` succeeds on its pull request
- **THEN** the pull request is merged into the default branch, `loop.json` names it, and the next thread starts

#### Scenario: CI fails
- **WHEN** `gate` fails on the pull request of the first of two fixes
- **THEN** it stays open, the second fix is not published, both reasons are recorded, and the loop goes on

#### Scenario: Interrupted while waiting
- **WHEN** the loop is stopped while it waits for CI and is resumed
- **THEN** it finds the open pull request and opens no other

#### Scenario: Somebody pushed to the branch
- **WHEN** the pull request's head holds a change that is not the loop's fix
- **THEN** the loop does not merge it and records why

#### Scenario: GitHub cannot be reached
- **WHEN** the GitHub CLI is not signed in or the network fails
- **THEN** the failure is logged and recorded, and the fix is published after a later thread

#### Scenario: A step toward a goal
- **WHEN** a thread merges a step that moves code and adapts a test of the app
- **THEN** its pull request names the task and the uses before and after, and is merged once `gate` succeeds

### Requirement: Discovered cases are published as pull requests
With `--pull-requests` the loop SHALL, after publishing its fixes, publish the cases of the working tree's `parity/discovery/registry.json` that `origin`'s default branch lacks. An entry SHALL count as lacking when the default branch has no entry of its name or actions for the same source and none of another source admitted later. The cases SHALL be grouped by the discovery that admitted them, the oldest first, and each group SHALL be added to the default branch's registry, its rendered case file and `parity/discovery/attempts.json` in one commit that changes nothing else, pushed as `loop-cases/<discovery>`, with a pull request whose first line names the discovery and which lists each case with its target, what it proved and whether the two apps differ, and the models of the jobs. The attempts of earlier discoveries that admitted nothing SHALL go with it. The loop SHALL merge it as it merges a fix, once `gate` succeeded, and SHALL NOT open the next one, nor the first while a fix's pull request waits for CI, before the one before is merged or was refused. The working tree and the loop's branch SHALL stay as they are.

When the default branch's three files changed since, or `gate` failed and the default branch moved, the loop SHALL put a commit with the merged entries on top of its branch, and SHALL NOT force-push. It SHALL NOT merge a branch that holds a commit the loop did not make of the discovery's cases, and SHALL NOT publish again cases whose pull request was closed or that the default branch lacks after their pull request was merged. The results SHALL be recorded under `cases` in the iteration's `publication` in `loop.json`; a failure SHALL be recorded and logged there, SHALL NOT change the loop's status, and SHALL be tried again after the next thread.

#### Scenario: Two discoveries
- **WHEN** the working tree holds new cases of two discoveries
- **THEN** the older one's pull request is merged before the newer one's is opened, and the default branch then holds the working tree's three files

#### Scenario: CI refuses one
- **WHEN** `gate` fails on the first of two pull requests
- **THEN** it stays open with the reason recorded, the second is published, and the next publication brings the first up to date and tries it again, also when a later discovery has replaced one of its cases

#### Scenario: CI has not ended
- **WHEN** `gate` does not end within 60 minutes or the loop is asked to stop
- **THEN** no further pull request is opened

#### Scenario: A person removed a case
- **WHEN** a merged case is removed from the default branch
- **THEN** the loop does not publish it again and records why

### Requirement: Cases with private data are not published
The loop SHALL keep back a case that holds an absolute path of a machine, an e-mail address, a link or a key, that types the name of the machine or its user, or whose character is not a tracked file under `parity/fixtures/`, and SHALL record each with its reason, without the text itself. The discovery's other cases SHALL be published. CI SHALL fail when the committed registry or attempts hold such a path, address, link or key, when the case file is not the registry's rendering, when an entry's actions hash is wrong, or when a character is missing.

#### Scenario: A typed path
- **WHEN** one of a discovery's cases types a path of the machine into a text box
- **THEN** the others are published without it, and `loop.json` names it with the reason

### Requirement: Tunings are published as pull requests
With `--pull-requests` the loop SHALL, after its fixes and before its discovered cases, publish what `origin`'s default branch lacks of the tunings merged into the branch `HEAD` names (trailer `Merged-Tuning`), oldest first, and then, for each job kind, of what changed there outside the tunings, such as a rollback; and once more when it ends after a tuning. Each SHALL be a pull request from `loop-tuning/<cycle>`, or `loop-tuning/state-<job kind>-<hash>` for such a change, whose first lines name it and what it brings and which states the outcome, the guidance, both comparisons with their pairs and intervals, the models and what was kept back. It SHALL be merged once `gate` succeeded, before the next one is opened. While one waits for CI, nothing that comes after it SHALL be published.

A pull request SHALL change only the holdout ledger and the active configurations and certificates of the job kinds its tuning changed. It SHALL add the ledger's entries the default branch lacks and remove none. A configuration SHALL be left out when the files would not hold together with it, when the default branch knows a use or rollback of the job kind's configurations that the loop's branch lacks, when it was rolled back since, or when it rests on a use or rollback whose pull request was not merged, was closed, or was merged and undone on the default branch; it was measured against that. What holds a path of a machine, an address, a link, a key or the machine's or its user's name SHALL be left out. A tuning whose merge was reverted SHALL NOT be published, and one that is not merged SHALL NOT keep the ledger's entries of a later one back. The results SHALL be recorded under `tunings` in the iteration's `publication` in `loop.json`, and a failure SHALL NOT change the loop's status.

#### Scenario: A tuning was activated
- **WHEN** a tuning activated new guidance and was merged into the loop's branch
- **THEN** its pull request shows the guidance and its measurement, and is merged once `gate` succeeds

#### Scenario: A trial was not taken
- **WHEN** a candidate saw the test items and was refused
- **THEN** a pull request adds the ledger's entry and says why the candidate was refused

#### Scenario: A person closed a tuning
- **WHEN** a person closed the pull request of an activated tuning and a later trial is published
- **THEN** the later pull request adds both entries to the ledger and does not bring the closed configuration into use

#### Scenario: A rollback
- **WHEN** a published configuration was rolled back on the loop's branch
- **THEN** a pull request restores the earlier configuration and its certificate

### Requirement: The record of a met goal is published as a pull request
With `--pull-requests` the loop SHALL, after its fixes, tunings and discovered cases, publish the record of each goal its threads met that `origin`'s default branch lacks: the goal, the hash of its file, the thread and the time. Each SHALL be a pull request of its own that adds or replaces `workflow/goals/met/<name>.json` and nothing else, merged once CI's `gate` passed on it. The loop SHALL NOT publish a record while the default branch holds another version of the goal's file, or lacks a fix or a case the loop could not merge there; for a goal of discoveries, a case that is kept back SHALL count as lacking. `loop.json` SHALL hold what became of each record, with the reason when it was not merged. A pull request that somebody closed SHALL NOT be opened again.

#### Scenario: A goal is met
- **WHEN** a thread meets a goal and every fix and case is merged into the default branch
- **THEN** the record is merged after `gate` succeeds, and the next publication opens nothing for it

#### Scenario: A step's pull request is still open
- **WHEN** a goal is met and the pull request of one of its steps was not merged
- **THEN** no record is published, `loop.json` says why, and a later publication tries again

### Requirement: A loop can take the repository's goals in order
`npm run loop -- --goals` SHALL work toward the goals of `workflow/goals/`. Before each thread it SHALL take the first ready goal (see `goal-stage`) that this loop has not left, record it in the thread's iteration in `loop.json` before the thread starts, and start the thread as with `--goal` and that name; when none is ready, the thread SHALL run without a goal. Where a loop with `--goal` would end `converged` with its goal unmet, the loop SHALL record in its decision that it leaves the goal and SHALL NOT take it again. It SHALL then go on while another goal is ready, and else end `converged`; a goal that was met SHALL make way for the next in the same way. Only threads for the same goal SHALL count toward the threads in a row and the discoveries in a row that end the work on a goal. `--goals` together with `--goal`, with an option that `--goal` refuses, or with `--case`, `--capture`, `--case-file`, `--threshold` or `--no-discovery` SHALL be a setup error before anything runs. A loop that starts anew after a failure SHALL keep the option.

#### Scenario: One goal after another
- **WHEN** a thread of a loop with `--goals` meets `coverage`, and `character-model` waited for it
- **THEN** the next thread works toward `character-model`

#### Scenario: A goal is left
- **WHEN** three threads in a row merged no step toward a goal, and another goal is ready
- **THEN** the loop records that it leaves the first, says why, and the next thread works toward the other

#### Scenario: Nothing else is ready
- **WHEN** the loop leaves a goal and no other is ready
- **THEN** it ends `converged`, and its decision says which goal is not met

### Requirement: A conflict between goals waits for a person
When the loop gives up on a goal and in each of the threads in a row that led to it a step was given up for breaking the same met goal, the loop SHALL record the goal as blocked by that one, on the machine and in its decision, and the decision SHALL say that a person has to decide. With `--goals` the loop SHALL go on with the next ready goal, and no loop SHALL take the blocked goal with `--goals` while the block holds.

#### Scenario: No way around a met goal
- **WHEN** three threads in a row each gave up a step because it broke the same met goal
- **THEN** the goal is blocked by it, the decision names both, and the next thread works toward another ready goal

#### Scenario: One step ran into it
- **WHEN** only one of the three threads gave up a step for that reason
- **THEN** the loop leaves the goal and does not block it

### Requirement: Ready goals are worked on side by side

While a supervised loop with `--goals` and `--pull-requests` runs a thread for a goal, the supervisor SHALL start a loop for every further ready goal that agents change the source for, when its areas are apart from those of the loop's goal, of every goal with an unfinished loop of its own and of every ready goal approved before it. A goal that comes after another SHALL get one only when the repository holds the other's record. None SHALL start while memory is short or the subscription has little room. The loop SHALL take no goal that has a folder, and none that shares areas with one whose loop is unfinished. A loop that has nothing else to do SHALL wait for the others and then look for goals again.

#### Scenario: Two goals with different files

- **WHEN** the loop works on one goal and another with other areas is approved
- **THEN** both are worked on at the same time

#### Scenario: Two goals with the same files

- **WHEN** two ready goals share an area
- **THEN** the one approved first is worked on, and the other waits

### Requirement: A goal beside the loop has a clone of its own

Such a goal SHALL have a clone of the repository next to the loop's folder, with its own program, packages, output and loop, kept until a person removes it. After each thread its loop SHALL end its process, and the clone SHALL merge the default branch before the next one; a conflict SHALL leave the clone as it was. The loop SHALL run no discovery and no tuning. A stop request or a pause of the loop SHALL hold for it, too. After three failures in a row it SHALL be left for a person.

#### Scenario: Another goal was merged

- **WHEN** a thread of a goal ended and the default branch has a step toward another goal
- **THEN** the goal's folder has that step before its next thread starts

#### Scenario: The loop is asked to stop

- **WHEN** a person asks the loop to stop
- **THEN** every loop beside it ends with the thread it runs, and goes on when the loop is started again

### Requirement: A fix is merged only as CI checked it

Before the loop merges a fix or a step toward a goal, the default branch SHALL have no change to the compiled folders, the goal's areas or `workflow/goals/` that the commit CI checked lacks. When it has one, the loop SHALL merge the default branch into the pull request's branch, provided that this gives the fix alone on the default branch, and SHALL wait for `gate` on the new commit. A fix that conflicts SHALL NOT be merged. One loop of a machine SHALL merge at a time, from that look to the merge.

#### Scenario: Two goals merge one after the other

- **WHEN** a step of one goal was merged while CI checked a step of another
- **THEN** the second step is built, measured and tested by CI once more together with the first, and merged only when that succeeds

#### Scenario: Only the workflow changed

- **WHEN** the default branch got a change that touches neither the source nor the goals
- **THEN** the fix is merged without a second check

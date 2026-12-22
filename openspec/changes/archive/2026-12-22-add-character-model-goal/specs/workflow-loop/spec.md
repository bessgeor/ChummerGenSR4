## MODIFIED Requirements

### Requirement: npm run loop runs threads until nothing changes
`npm run loop -- [options]` SHALL accept the options of `npm start` except `--only` and `--resume`, `--max-runs <n>` (a positive integer, no limit by default) and `--saturation <n>` (a positive integer, default 2); an unknown option, a missing value or an excluded option SHALL be a setup error before anything runs. It SHALL start a loop with an ID it prints, run a workflow thread with those options, then run an automatic tuning, which tunes only when it is due, and start the next thread when the last thread merged a fix, its discovery admitted a scenario, or the tuning activated a configuration, or when its discovery admitted nothing but left feasible untried targets and fewer than `--saturation` discoveries in a row admitted nothing. A thread that did not discover SHALL count toward neither. With a goal (see `goal-stage`), it SHALL also start the next thread while the last thread that worked on the goal left it unmet, until 3 threads in a row merged no step; a thread that changed nothing and did not get to the goal SHALL count too, and one that changed something else SHALL be passed over. A discovery that had targets and did not rank them SHALL count as leaving no feasible untried target, and the loop's decision SHALL say that it did not rank them. It SHALL end `converged` when a thread and the tuning after it changed none of these and its discovery left no feasible untried target or completed the `--saturation`th discovery in a row that admitted nothing, and its goal, if any, is met or was given up, `limit` when it ran `--max-runs` threads, and `failed` when a thread exited with 2 or the tuning after it failed (exit status 2). Each thread SHALL be started with the loop's options as `npm start` would start it then, so it plans the scenarios admitted so far and builds the source merged so far. Each iteration in `loop.json` SHALL record the thread's coverage: observed and active controls, exercised and active bindings, reachable and deferred classes, out-of-reach bindings by event and control type, and targets that are feasible untried, tried, infeasible and covered, and its goal: whether it is met and why not, the forbidden uses before and after, and the steps merged, not merged and rejected. A loop that ends with its goal unmet SHALL say so in its decision.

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

### Requirement: Accepted fixes are published as pull requests
With `--pull-requests`, which a resumed loop keeps, the loop SHALL publish its fixes after every thread, whatever the thread's exit status. The fixes to publish SHALL be the merges with a `Merged-Fix` trailer that the branch `HEAD` names has, directly or through a merged branch, and `origin`'s default branch lacks, oldest first, without those reverted on that branch. For each, the loop SHALL commit the fix alone on the default branch's tip, push it as `loop-fix/<thread>/<cluster>` and open a pull request whose first line names the fix and which targets the default branch and holds the hypothesis, the change, the model of each step and the result of the full check, with the captures that still differ and without paths of the machine; the commit's message SHALL hold no text of a model. A step toward a goal SHALL be published the same way, titled with its task, with the forbidden uses before and after and how it keeps to the goal's preferences in the place of a hypothesis. It SHALL merge the pull request with a merge commit once the newest `gate` check run of GitHub Actions on its head commit succeeded, and SHALL wait for that at most 60 minutes or until the loop is asked to stop. A failed `gate` SHALL count only once no check of GitHub Actions runs on that commit. A fix SHALL be published only after every earlier one is merged.

A pull request of the repository's own branches that names the fix SHALL be used instead of a new one; a merged one, or a default branch that holds the change already, SHALL count as merged. The loop SHALL NOT merge a pull request whose head is not exactly its fix on a commit of the default branch, that targets another branch, that changes a file outside `Chummer/`, `Core/` and `fixes/` (for a step toward a goal, also the goal's other folders), whose files under `fixes/` name a path of the machine, that was verified with other changes to `Chummer/` or `Core/` the default branch lacks, that conflicts, or whose `gate` failed, and SHALL NOT reopen or replace one that was closed. Each fix's result and the reason it was not merged SHALL be recorded in the iteration's `publication` in `loop.json`; a failure to publish SHALL be recorded there and logged, SHALL NOT change the loop's status, and SHALL be tried again after the next thread. Without the option nothing SHALL be pushed.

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

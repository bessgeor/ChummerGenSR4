# workflow-loop Specification

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: A goal is a file with gates, metrics, areas and a budget
A goal SHALL be a JSON file under `goals/` with an objective, at least one gate (a name, a command and whether it needs the desktop), any number of metrics (a name, a command and a numeric target), the glob patterns of the files a planned change may touch, and a budget of changes and model minutes. `npm run goal -- --goal <file>` SHALL validate the file before anything runs; an invalid or missing field SHALL be a setup error that names it.

#### Scenario: A goal without gates
- **WHEN** a goal file has an empty `gates` list
- **THEN** `npm run goal` exits with 3 naming `gates`, and no branch, worktree or agent job is created

### Requirement: Gates decide whether a goal is achieved
`assess` SHALL run every gate and metric in the goal branch's worktree and record each command's exit status, output and duration. A gate SHALL pass only when its command exits with 0; any other status, a timeout or a command that cannot start SHALL fail it. A metric SHALL be the JSON number on the last line of its command's output; any other output SHALL fail the assessment with the metric named, never count as zero. The run SHALL end `achieved` only when every gate of the latest assessment passes. A metric higher than in the assessment before the last change SHALL keep that change from being merged and be reported as a regression.

#### Scenario: A metric that prints no number
- **WHEN** a metric command exits with 0 and prints `done`
- **THEN** the assessment fails naming the metric, no plan is made from it, and the run ends `failed` with exit status 2

#### Scenario: Every gate passes
- **WHEN** an assessment finds every gate passing
- **THEN** the run ends `achieved` with exit status 0, whatever the judge answered

### Requirement: The judge is recorded but does not decide
After each assessment a judge agent SHALL answer whether the goal is met, naming the criteria it relied on. Its verdict SHALL be recorded beside the gates' result. A verdict that differs from the gates SHALL be recorded as a disagreement and SHALL neither end nor continue the run.

#### Scenario: The judge says met while a gate fails
- **WHEN** a gate fails and the judge answers that the goal is met
- **THEN** the run plans the next change and the judge's record is labelled as disagreeing with the gates

### Requirement: Plans are validated before they run
A planner agent SHALL propose the next OpenSpec change for the failing gates and metrics. A plan SHALL be rejected when `openspec validate --strict` fails on it, when it has more than eight tasks, when a task names a dependency that does not exist or forms a cycle, or when it touches a file outside the goal's areas. A rejected plan SHALL be proposed again with the reasons, at most the number of times the profile sets; after that the run SHALL end `failed`. An accepted plan SHALL be committed on the goal branch before any task runs.

#### Scenario: A plan outside the areas
- **WHEN** the planner's change edits `bin/ChummerGenSR4.exe.config` and the goal's areas are `Core/**`
- **THEN** the plan is rejected naming the file, and the planner is asked again with that reason

### Requirement: A planned change waits for approval unless the run is unattended
Before executing an accepted change, the run SHALL wait until `npm run goal -- --approve <run>` is given. A run started with `--unattended` SHALL not wait, and SHALL refuse to start unless the planner has a current certificate.

#### Scenario: Unattended without a certificate
- **WHEN** `npm run goal -- --goal <file> --unattended` runs and the planner's prompt version has no certificate
- **THEN** it exits with 3 naming the planner, before any agent job

### Requirement: Tasks run in their own worktrees and merge only when they pass
Each task SHALL run in a worktree on its own branch from the goal branch: an implementer agent changes and commits, the checks run, a reviewer agent reports findings, and fix rounds answer blocking findings and failed checks within separate limits. A `[desktop]` task SHALL pass only when a workflow thread run on its branch ends `verified_for_scope`. A task that passes SHALL be merged into the goal branch with a merge commit; a task that fails after its last fix round SHALL stop the change, which SHALL be reported with the task, its last checks and its findings, and the run SHALL end `failed`. Nothing SHALL be pushed. When the run ends `achieved`, the goal branch SHALL be merged into the branch the run started on.

#### Scenario: A task that keeps failing its checks
- **WHEN** a task's tests still fail after the last fix round
- **THEN** its branch is not merged, the change's later tasks do not start, and the run ends `failed` naming the task and the failing check

#### Scenario: A desktop task with a visual difference
- **WHEN** a `[desktop]` task's workflow thread ends with differences remaining
- **THEN** the task does not pass and gets a fix round with the thread's report

### Requirement: A goal run resumes, stops and reports its state
A run SHALL keep `out/goal/<run>/run.json` with its goal, its branch, every assessment, verdict, plan, task and its outcome, written to a temporary file and renamed after every change. `--resume <run>` SHALL continue from the node that did not finish, `--stop <run>` SHALL end it `stopped` after the running node, and `--status <run>` SHALL print its state. The run SHALL end `budget_exhausted` when it reaches its budget of changes or model minutes. Exit status SHALL be 0 for `achieved`, `budget_exhausted` and `stopped`, 2 for `failed`, and 3 for a setup error, which leaves the run resumable.

#### Scenario: Interrupted while a task runs
- **WHEN** a run is stopped with Ctrl+C during a task's fix round and resumed
- **THEN** the task continues in the same worktree and branch, and no task or plan is started twice

### Requirement: Every agent decision of a goal run is an eval record
Every planner, implementer, reviewer and judge job SHALL write an eval record. A plan's record SHALL be labelled with whether its change merged, how far it moved each metric, its fix rounds and its model time; an implementer's with whether its checks passed the first time and its fix rounds; a review finding's with whether a fix round acted on it and whether that changed the task's outcome; a judge's with whether it agreed with the gates.

#### Scenario: Labels after a merged change
- **WHEN** a planned change merges and the next assessment lowers a metric from 40 to 31
- **THEN** the plan's record is labelled merged with a metric delta of -9, and each judge record of the run is labelled by its agreement with the gates

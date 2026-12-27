# loop-dashboard Specification

## Purpose
Defines `npm run dashboard`, the local page of the self-fixing loop: the stages and what runs in each, read from LangGraph's own state, each stage's durations and counts, and pause and resume for the loop and each desktop lane.

## Requirements

### Requirement: npm run dashboard serves the loop dashboard locally
`npm run dashboard` SHALL serve the dashboard on 127.0.0.1 only, on `--port` (default 4318), until Ctrl+C, and print its address. It SHALL bundle the page's React client with esbuild when it starts, and a bundle that fails to build or a port it cannot listen on SHALL end it with status 3 and the error. The page SHALL load nothing from the network. Every request SHALL name the server by its loopback address and, when the browser sends an origin, come from a page of this server; any other request SHALL be refused with 403. The server SHALL forbid other pages to show it in a frame.

#### Scenario: Started
- **WHEN** `npm run dashboard` runs with port 4318 free
- **THEN** it prints `http://127.0.0.1:4318/` and the page loads from it

#### Scenario: Another site's page
- **WHEN** a page of another origin sends a request to the dashboard
- **THEN** the request is refused with 403 and nothing is written

### Requirement: The page shows the loop's stages and each graph's own drawing
The page SHALL draw the stages start thread, capture and compare, discovery, diagnose, repair, widen, step toward the goal, conclude and tune, with the decisions "any difference?" and "anything changed?" and the loop back to the next thread. A stage SHALL be the workflow's subgraph of that stage ID (the loop graph's `tune` node for tune), and each stage SHALL list the nodes LangGraph reports inside it. For each graph, the page SHALL also show LangGraph's own Mermaid drawing of the compiled graph with its subgraphs (`getGraphAsync({ xray: true })` and `drawMermaid()`), unchanged except that running nodes are marked. The graphs SHALL be compiled with inert steps, and the dashboard SHALL NOT run a node.

#### Scenario: A stage without a box
- **WHEN** the workflow exports a stage ID that the loop diagram has no box for
- **THEN** the workflow test of the stage view fails naming the stage ID

#### Scenario: The node view
- **WHEN** the page shows the workflow graph's drawing while a repair task runs
- **THEN** the drawing has a subgraph for each stage drawn by LangGraph, and the repair node inside the repair subgraph is marked

### Requirement: The page shows what runs now from LangGraph's state
For each thread that may be running, the dashboard SHALL read the thread's state with `getState()` on its graph's checkpoints, opened read-only, with the running stages' own states (`subgraphs: true`): a task of the next step that has not written its result is open since the checkpoint's creation. An open task of a loop that a process runs SHALL be shown as running while the loop is not paused, also when it stopped at an earlier pause or failed before the thread was resumed; as paused once the loop is paused; and, while the loop is pausing, as paused when it stopped at a pause and no lane is busy with it. A pushed task's case or cluster SHALL be read from the checkpoint's pending send, and a capture's lane from the loop's state. The threads that may be running SHALL be the loop's own and those of its threads that have not ended; a node that runs another graph's thread SHALL be marked in its graph's drawing and SHALL NOT be listed or counted beside that thread's own tasks. The tasks of a loop that no process runs SHALL be shown as pending and SHALL NOT count as running; without a loop, the dashboard SHALL list the threads with pending tasks and say that it cannot tell a running thread from an interrupted one, and show them as pending. Each stage with running tasks SHALL be highlighted with their count, and the page SHALL list each running and paused task with its graph, thread, node, case or cluster, lane and time running. A thread whose state cannot be read SHALL be listed as an error with the message, not left out.

#### Scenario: Two cases and a repair running
- **WHEN** a workflow thread of the loop captures one case, compares another and repairs a cluster
- **THEN** capture and compare shows 2 running and repair shows 1 running, with each case name, the cluster and the lane of the capture

#### Scenario: Resumed after a pause
- **WHEN** the loop is unpaused and a repair that had stopped at the pause runs again beside one that has finished since
- **THEN** the page shows that repair as running and does not list the finished one

#### Scenario: Resumed after a failure
- **WHEN** a task inside a stage failed and the resumed loop runs it again
- **THEN** the page shows the task as running in its stage

#### Scenario: Unreadable checkpoints
- **WHEN** a graph's checkpoint file cannot be opened
- **THEN** the page shows an error naming the file and the message, and no stage of that graph shows a running count

### Requirement: The page shows each stage's stats
For each stage the page SHALL show the p80 duration of its tasks: the nearest-rank 80th percentile of the finished tasks of the stage in the loop's activity log (by the stage of each line's namespace; every task of the discovery graph is discovery and of the tuning graph tune), each lasting from start to finish less its paused time, leaving out routing nodes, waits for a usage limit, tasks that stopped at a pause, and tasks that run a stage's subgraph or another graph's thread; when the log has no task of the stage, of the durations of its succeeded eval records (hypothesis and challenge for diagnose, repair and review for repair, rank and scenario for discovery, the goal's jobs for the step toward the goal, and without a loop tune for tune), naming that source; else none. It SHALL show these counts, over the loop's threads, or over every workflow and discovery thread without a loop: threads started; discrepancies, clusters and new clusters from the threads' triage totals; scenarios run and discoveries made (scenario records labelled `proven`); hypotheses made, by check outcome, leaving out jobs that failed or abstained; repair tries, rejected tries, and rejected tries per cluster (labelled repair records grouped by thread and cluster, the records of one planned or reviewed try counted once), mean and maximum; widenings, promotions, and the mean number of widenings of the groups that ended without a promotion (widenings before rejection); steps toward a goal that ended and those promoted; fixes merged and merges failed from the threads' outcomes, a fix that solved several clusters counted once; and tunings run. A stat without data SHALL be shown as missing, never as zero, and a document or store that cannot be read SHALL be shown as an error with its path and message.

#### Scenario: p80 from the activity log
- **WHEN** the activity log holds five finished repair tasks of 4, 6, 8, 10 and 30 minutes, one of them paused for 2 minutes of its 10
- **THEN** the repair stage shows a p80 of 8 minutes from the activity log

#### Scenario: Fallback to record durations
- **WHEN** the activity log has no diagnose task and the store holds hypothesis and challenge records
- **THEN** the diagnose stage shows the p80 of their durations and names the eval records as its source

#### Scenario: Rejections per cluster
- **WHEN** one cluster of a thread has three repair records, two rejected, and another cluster has one passed record
- **THEN** the repair stage shows 2 rejected of 4 tries, 1 rejected try per cluster on average and 2 at most

#### Scenario: Unreadable triage
- **WHEN** a thread's `triage.json` does not match its schema
- **THEN** the page shows an error naming the file, and the discrepancy count says it leaves that thread out, and the counts of fixes merged say nothing about it

### Requirement: The page pauses and resumes the loop and each lane
The page SHALL show the loop's status (`running`, `pausing` while paused with tasks still running, `paused`, `ended` with its outcome, or `interrupted` when it has not ended and no process holds its lock) and, for each desktop lane, whether it is paused and the task it runs. A pause or resume of the loop or of one lane SHALL do what `npm run loop -- --pause` and `--unpause` do, keeping the other flags and writing an agent lane's flag to its folder, and SHALL require the token of the page that showed the button. A control for an ended loop, for an unknown loop or for a lane the loop does not have SHALL be refused with an error message that stays on the page until the next control, and SHALL write nothing. The dashboard SHALL NOT stop, start or resume a thread in any other way.

#### Scenario: Pause the loop
- **WHEN** the loop is running a capture and a repair and the user presses Pause loop
- **THEN** the control file says the loop is paused and the page shows it as pausing until both tasks have finished, then as paused

#### Scenario: The page reads while the loop writes
- **WHEN** the dashboard reads a document of the loop at the moment the loop replaces it
- **THEN** the loop tries again until it has replaced the document, and goes on

#### Scenario: Pause a lane
- **WHEN** the user presses Pause lane on lane `vm` while it captures a case
- **THEN** the control file says lane `vm` is paused, the loop's other flags are unchanged, and the page shows the lane as pausing after its capture

#### Scenario: A long capture
- **WHEN** a loop that a process runs has written no state for ten minutes because one capture takes that long
- **THEN** the page shows the loop as running

#### Scenario: A stopped driver
- **WHEN** the process of a loop that has not ended stopped during a capture
- **THEN** the page shows the loop as interrupted, no lane as busy and no stage as running

#### Scenario: A control without the token
- **WHEN** a control request lacks the page's token
- **THEN** it is refused with 403 and the control file is unchanged

### Requirement: The loop serves the dashboard while it runs
`npm run loop`, for a start and for `--resume`, SHALL start the dashboard on port 4318 in a process of its own, which prints its address, unless `--no-dashboard` is given; `--no-dashboard` with another command SHALL be a setup error. With `--self-repair` the supervisor SHALL start it, so that it stays between the loop's processes; before each of them it SHALL start one that no longer runs, and after the program changed it SHALL replace it. The dashboard SHALL end when the process that started it ends, for whatever reason. A dashboard that cannot start, ends with an error or finds its port in use SHALL be reported and SHALL NOT stop the loop or change its exit status. A port in use SHALL be tried again for 15 seconds; when another dashboard still answers there it SHALL be left running and named.

#### Scenario: Started with the loop
- **WHEN** `npm run loop` starts with port 4318 free
- **THEN** it prints `http://127.0.0.1:4318/`, and the page shows the loop

#### Scenario: The loop is killed
- **WHEN** the process that started the dashboard is killed
- **THEN** the dashboard ends by itself

#### Scenario: The dashboard crashes
- **WHEN** the dashboard's process ends with an error
- **THEN** the loop prints that it did, goes on, and starts it again before its next process

#### Scenario: One runs already
- **WHEN** `npm run dashboard` already serves port 4318
- **THEN** it keeps running, and the loop runs without starting another

### Requirement: The page shows costs and retros
The page SHALL show what the stored model jobs cost at API prices by goal, block and job kind, of all time or of the last days a person picks; for each job kind that ran, how many runs count and when its next retro is due; and the latest retros with their findings and the runs that show them. A cost that is not known SHALL be shown as missing, and the page SHALL say how many jobs a sum leaves out. A source that cannot be read SHALL be an error on the page, not an empty list.

#### Scenario: The last week
- **WHEN** a person picks the last 7 days
- **THEN** the costs are those of the jobs that finished in them, and the counts and retros stay as they are

#### Scenario: A job without a known cost
- **WHEN** one of six jobs of a kind has no known cost
- **THEN** the kind's sum is that of the other five and its row says that the cost of one is not known

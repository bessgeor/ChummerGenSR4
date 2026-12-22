## MODIFIED Requirements

### Requirement: The page shows the loop's stages and each graph's own drawing
The page SHALL draw the stages start thread, capture and compare, discovery, diagnose, repair, widen, step toward the goal, conclude and tune, with the decisions "any difference?" and "anything changed?" and the loop back to the next thread. A stage SHALL be the workflow's subgraph of that stage ID (the loop graph's `tune` node for tune), and each stage SHALL list the nodes LangGraph reports inside it. For each graph, the page SHALL also show LangGraph's own Mermaid drawing of the compiled graph with its subgraphs (`getGraphAsync({ xray: true })` and `drawMermaid()`), unchanged except that running nodes are marked. The graphs SHALL be compiled with inert steps, and the dashboard SHALL NOT run a node.

#### Scenario: A stage without a box
- **WHEN** the workflow exports a stage ID that the loop diagram has no box for
- **THEN** the workflow test of the stage view fails naming the stage ID

#### Scenario: The node view
- **WHEN** the page shows the workflow graph's drawing while a repair task runs
- **THEN** the drawing has a subgraph for each stage drawn by LangGraph, and the repair node inside the repair subgraph is marked

### Requirement: The page shows each stage's stats
For each stage the page SHALL show the p80 duration of its tasks: the nearest-rank 80th percentile of the finished tasks of the stage in the loop's activity log (by the stage of each line's namespace; every task of the discovery graph is discovery and of the tuning graph tune), each lasting from start to finish less its paused time, leaving out routing nodes, waits for a usage limit, tasks that stopped at a pause, and tasks that run a stage's subgraph or another graph's thread; when the log has no task of the stage, of the durations of its succeeded eval records (hypothesis and challenge for diagnose, repair and review for repair, rank and scenario for discovery, the goal's jobs for the step toward the goal, and without a loop tune for tune), naming that source; else none. It SHALL show these counts, over the loop's threads, or over every workflow and discovery thread without a loop: threads started; discrepancies, clusters and new clusters from the threads' triage totals; scenarios run and discoveries made (scenario records labelled `proven`); hypotheses made, by check outcome, leaving out jobs that failed or abstained; repair tries, rejected tries, and rejected tries per cluster (labelled repair records grouped by thread and cluster, the records of one planned or reviewed try counted once), mean and maximum; widenings, promotions, and the mean number of widenings of the groups that ended without a promotion (widenings before rejection); steps toward a goal that ended and those promoted; fixes merged and merges failed from the threads' outcomes; and tunings run. A stat without data SHALL be shown as missing, never as zero, and a document or store that cannot be read SHALL be shown as an error with its path and message.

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

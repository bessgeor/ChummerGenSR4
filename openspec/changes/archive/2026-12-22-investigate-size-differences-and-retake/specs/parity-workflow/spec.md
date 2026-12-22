## MODIFIED Requirements

### Requirement: Triage groups discrepancies into clusters with stable identity
Triage SHALL read every compared case's report and put each discrepancy into the first cluster whose representative has the same image hash and a core position match of at least 97 %, across cases. Each cluster SHALL get an identity that is reused when a stored identity has the same image hash and a core position match of at least 97 %, and is otherwise derived from the image hash and the core and stored. A report row with status `size-mismatch` SHALL be a member of a cluster as well: its change of size, the candidate's width and height less the canonical ones, SHALL stand in the place of the image hash, and its core SHALL be the band of canonical rows between the rows that are equal from the top of both captures and those that are equal from their bottom, or the whole canonical capture when the widths differ. Two such members SHALL be the same change when their change of size is the same and, when the widths are equal, their bands start and end at most 8 pixels apart; a stored identity SHALL be reused by the same rule. Such a member SHALL record both sizes and name both whole captures as its crops. Report rows that failed or miss a capture, and completeness entries that are `execution-lost` or `unaccounted`, SHALL be listed apart from the clusters and SHALL NOT be dropped. Triage SHALL write the thread's `triage.json` with each case's capture and compare outcome, the clusters with their members and crops, the other findings and totals. OCR text SHALL NOT decide membership or identity. An identity that the same thread stored on an earlier triage that did not finish SHALL keep its ID and SHALL be reported as new. Each case's `triage.json` entry SHALL record whether its canonical sides came from the cache, ran live or both (`mixed`). A report that cannot be read or does not match its schema SHALL be a setup error, and so SHALL a report that another run replaced after the compare step recorded it.

#### Scenario: Same change in two cases
- **WHEN** two cases each report a discrepancy with the same image hash at nearly the same place
- **THEN** both are members of one cluster

#### Scenario: Identity in a later run
- **WHEN** a later thread reports a discrepancy with the same image hash and a core a few pixels away
- **THEN** its cluster has the identity the earlier thread stored

#### Scenario: Missing capture
- **WHEN** a report row has status `missing-candidate`
- **THEN** it is listed under the other findings with its case and capture

#### Scenario: Triage run again in the same thread
- **WHEN** triage stored a new identity and the thread was resumed before `triage.json` was written
- **THEN** the second triage reports that cluster with the same identity as new

#### Scenario: Partly cached canonical sides
- **WHEN** a case has one canonical side from the cache and one that ran live
- **THEN** its triage entry says `mixed`

#### Scenario: Report replaced by another run
- **WHEN** another run compares the same capture again with other options between this run's compare and its triage
- **THEN** triage fails with a setup error naming the case and the run folder

#### Scenario: One cause resizes many windows
- **WHEN** 45 captures of windows of different sizes are each 5 pixels higher on the candidate, with the differing rows in the same place
- **THEN** they are the members of one cluster, and none of them is listed under the other findings

#### Scenario: A resized window that differs elsewhere too
- **WHEN** a capture has the same change of size as a cluster's members, but its differing band ends more than 8 pixels lower
- **THEN** it is a member of another cluster

### Requirement: The workflow graph is made of stage subgraphs
The workflow graph SHALL consist of one node per stage, each a compiled LangGraph subgraph sharing the thread's state: `start` (the build), `capture` (the captures and compares of the planned cases, then triage, the retake and the inventory), `discovery` (the thread's discovery thread, when the planned scope shows no difference), `diagnose`, `repair`, `widen` and `conclude`. The stage IDs SHALL be exported from the workflow's code and SHALL NOT change. The routing between stages, the next attempts back to `repair` and the stages a thread's options leave out SHALL be edges of the workflow graph. Fan-outs SHALL stay inside their stage, so a pending task's arguments are in its stage's checkpoint namespace. `getGraphAsync({ xray: true })` SHALL draw every stage with its inner nodes, and `getState(config, { subgraphs: true })` SHALL return the running stage's state and pending tasks. The host steps, model jobs, documents, exit statuses and outcomes SHALL be those of the same thread without stages. A thread checkpointed before the workflow graph had stages SHALL NOT be resumed: `npm start -- --resume` SHALL end with a setup error that says so, and a new thread SHALL reuse the old thread's recorded capture and compare steps.

#### Scenario: Stages in the drawing
- **WHEN** the workflow graph is drawn with `xray`
- **THEN** its nodes are `start`, `capture`, `discovery`, `diagnose`, `repair`, `widen` and `conclude`, and `capture` contains `capture`, `compare`, `triage`, `retake` and `inventory`

#### Scenario: A fan-out seen from outside
- **WHEN** a thread captures three cases on one lane and its state is read with subgraphs during the first capture
- **THEN** the `capture` stage's state shows the capture task of the first case with its case index in the `capture` namespace

#### Scenario: Killed inside a stage
- **WHEN** a run is killed while a challenge job of the `diagnose` stage runs and the thread is resumed
- **THEN** the hypothesis jobs are not run again and the challenge job runs again

#### Scenario: A thread of the flat graph
- **WHEN** `npm start -- --resume` names a thread checkpointed before the workflow graph had stages
- **THEN** it exits with 3 saying the thread cannot be resumed and that a new thread reuses its recorded steps

## ADDED Requirements

### Requirement: Differences are retaken before a model looks at them
When a thread goes on to diagnose its clusters (diagnosis on and no `--only`), a `retake` node SHALL follow triage. It SHALL capture every cluster that only one case shows once more, in one capture runner call with the union of their cases and captures, the thread's case file, overlay, threshold and candidate, and the canonical side always live. A cluster that several cases show SHALL be investigated without a retake. Before it captures, the node SHALL check that the inputs of the captures and the environment are those the thread started with, and SHALL otherwise end the run with a setup error. A cluster SHALL be dropped as `not-reproduced` only when the run ended without execution failures and every one of its members was captured on both executables and is within the threshold; a member that differs again makes it `recurred`, and a member that was not observed, a run with status 2 or invalid coverage makes it `inconclusive`, and both SHALL be investigated. No model job SHALL start for a dropped cluster.

A dropped cluster SHALL NOT be lost: it SHALL stay in `triage.json`, be listed with its verdict and reason in the thread's `retake.json` and on the end-of-run report's `Retake` lines, end with the disposition `not_reproduced`, and be recorded in the store under its identity with the run that showed it. When a later triage finds that identity in other captures than the recorded ones, the cluster SHALL be `seen-again` and SHALL be investigated without another retake. Once a cluster is `several-cases` or `seen-again`, or `recurred` with a difference in size or inside one of its members' cores and not only elsewhere in the same capture, its identity SHALL be recorded as recurring, and in every later thread that finds it in one case it SHALL be `seen-again`: no later retake SHALL drop it. When it finds the identity in the recorded captures themselves, the cluster SHALL be dropped without another retake. When the canonical capture came from the cache and changed in the retake while the candidate's did not change in any pixel, a later run with the same two files, the canonical one again from the cache, SHALL count as the recorded captures.

The report SHALL print the retake's execution outcome apart from its verdicts. The retake SHALL NOT change the exit status.

#### Scenario: A one-off difference
- **WHEN** one case shows a cluster and the retake of its capture is within the threshold
- **THEN** no model job runs for it, `retake.json` lists it as `not-reproduced`, and the thread's outcome is `findings_remaining`

#### Scenario: A difference that shows up some of the time
- **WHEN** a cluster was dropped in one thread and a later thread's new capture shows it again
- **THEN** it is `seen-again` and is diagnosed, without another retake

#### Scenario: A retake that matches after one that did not
- **WHEN** a cluster `recurred` in one thread and the next thread reuses the same captures
- **THEN** it is `seen-again` and is diagnosed, and nothing is captured for it

#### Scenario: The recorded captures are reused
- **WHEN** the next thread reuses the capture step whose cluster was dropped
- **THEN** the cluster is dropped again and nothing is captured for it

#### Scenario: The retake has execution failures
- **WHEN** the retake run ends with status 2
- **THEN** every retaken cluster that did not differ again is `inconclusive` and is diagnosed

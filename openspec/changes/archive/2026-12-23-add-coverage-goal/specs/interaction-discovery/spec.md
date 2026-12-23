## MODIFIED Requirements

### Requirement: The scenario registry keeps proven scenarios and findings
A scenario that executed and either proved something or showed a finding (only one that proved something, when the workflow thread that discovers has differences left) SHALL be admitted to `parity/discovery/registry.json` with its case, fixture case, mode, scenario name, actions and their hash, target, source hash, proofs, visual outcome and differing captures, discovery thread, run ID, record IDs and time, unless an entry recorded for the same source hash has the same fixture case and actions, which SHALL make it a `duplicate`; such an entry of another source hash SHALL be replaced by it. A register step that runs again in the same thread SHALL neither count that thread's own admissions as earlier proofs nor as duplicates. The registry SHALL be rendered into the case file `parity/cases/discovered.json`, one character entry per registry entry with its own actions and scenario name, and both files SHALL be written together. A registry that does not match its schema, a case file that differs from the registry's rendering, a registry whose startup delay or settle time differs from the fixture case file's, and the registry's own case file named as the fixture case file SHALL each be a setup error. Discovery SHALL NOT commit them. Rank and scenario records SHALL get the automatic `discovery` label: a scenario `proven`, `not-proven`, `invalid-plan`, `failed-plan`, `execution-failed` or `abstained`, with its number of differing captures when it executed; the rank `proven` when a selected target was proven, `not-proven` when one executed and none was proven, else `untested`.

#### Scenario: Finding without new coverage
- **WHEN** a scenario executed, proved nothing and one of its captures differs beyond the threshold
- **THEN** it is admitted with the visual outcome `finding`, `discovered.json` gains its entry, and `npm start -- --case-file parity/cases/discovered.json` captures, compares and triages it

#### Scenario: Hand-edited case file
- **WHEN** `parity/cases/discovered.json` was edited so that it differs from the registry's rendering and discovery starts
- **THEN** it exits with 3 naming the file

#### Scenario: The registry's own case file as the fixture case file
- **WHEN** `--case-file` names `parity/cases/discovered.json`
- **THEN** discovery exits with 3 before any job runs and rewrites nothing

### Requirement: A workflow thread whose scope shows no difference discovers
A workflow thread SHALL run discovery in its `discovery` stage, a subgraph of the workflow graph between `capture` and `conclude`, when discovery is on for it, its inventory ran, every planned case's capture and compare ended with status 0, and triage found no cluster and no other finding, or when its goal waits for a coverage goal and `coverage-goal` lets it discover beside the differences left; otherwise it SHALL NOT discover. Clusters the retake dropped SHALL NOT count as clusters here, and when it dropped any, a capture or compare status of 1 SHALL NOT prevent discovery. Discovery SHALL be off with `--no-discovery`, `--only`, `--no-diagnosis`, or a case file that is the registry's own case file. The discovery SHALL be a discovery thread with the ID `disc-<workflow thread>`, checkpointed and foldered as `npm run discover` threads are, whose baseline is the workflow thread, whose fixture case file is the thread's `--case-file` or else `parity/cases/characters.json`, whose settings overlay, threshold, canonical cache, unattended flag and rank and scenario configurations are the workflow thread's, and whose targets are the profile's `discovery.targets` (default 3, or the coverage goal's number while the goal waits for it). A workflow thread that is resumed SHALL resume that discovery thread when it is unfinished and SHALL read its conclusion without running it again when it is finished. A setup error of the discovery SHALL end the workflow run with status 3, and the workflow thread SHALL stay resumable. The workflow thread SHALL record the discovery thread, its exit status, the scenarios it admitted and those of them that differ.

#### Scenario: Clean scope
- **WHEN** every planned case captures and compares with status 0 and triage finds no discrepancy
- **THEN** the thread runs discovery thread `disc-<thread>` with the thread as its baseline, then concludes

#### Scenario: A difference remains
- **WHEN** triage finds a cluster that the retake does not drop
- **THEN** the thread diagnoses it and, unless its goal waits for a coverage goal, does not discover

#### Scenario: Resumed during discovery
- **WHEN** the run is stopped while its discovery's scenario jobs run and the workflow thread is resumed
- **THEN** the same discovery thread continues, its finished jobs are not run again, and no second discovery thread starts

#### Scenario: Only one-off differences
- **WHEN** triage finds two clusters, the retake drops both, and there is no other finding
- **THEN** the thread runs discovery and then concludes with both clusters `not_reproduced`

## MODIFIED Requirements

### Requirement: A rank job orders the targets with archived fixes as priors
One `rank` job SHALL see a sealed context with every target that has no verdict carried over and those targets' attempts, the fixture cases of the case file with their mode, form class, actions, captures and a copy of their character file, the plan vocabulary of the active and reachable classes, and the priors of those targets, beside a source snapshot whose compiled source equals the candidate's recorded source. Each archived fix change SHALL be scored against each target (3 when its patch changes the target class's code or designer file, 1 per fixture case of the target's mode among its cases, and up to 4 for the Jaccard share of shared words between its OCR texts and the target's control and page texts); the best three that share anything SHALL be copied into the context's `priors/` with their scores and reasons, and a `fix.json` that does not parse SHALL be a setup error. The answer SHALL rank every target of its context exactly once with a score from 0 to 1, a feasibility (`feasible`, `uncertain` or `infeasible`), a fixture case or none, and a non-empty reason; anything else SHALL fail the job as `invalid_output`. The `--targets` targets that are not `infeasible` SHALL be selected from the judged and the carried verdicts together, untried ones first by score, then tried ones by score and fewest attempts, ties by ID.

A target whose stored `feasible` or `uncertain` verdict has the same key as the target has now SHALL NOT be judged again: its verdict is carried over. An `infeasible` verdict SHALL NOT be carried over: its target gets no scenario and so no attempt that would change its key, so every discovery SHALL judge it again. The key SHALL cover the rank prompt version with its tuning, the job's provider, model and effort, the plan's action types, the source inventory's hash, the snapshot's identity, the tab texts, the vocabulary's hash, the shown fixture cases with their character files and facts, the target itself, its attempts and its priors, and nothing about other targets, the baseline thread or the commit. The register step SHALL store in `out/discovery/rank-verdicts.json`, for each target its thread's rank judged, the latest verdict with its key, record and thread, a rank written ahead under the keys of the thread that wrote it, which SHALL offer only the verdicts its own job judged. A verdicts file that cannot be read or breaks its schema SHALL be a setup error that names it. A discovery with nothing to judge SHALL run no rank job: its rank is the carried verdicts, under the record of the latest of them, whose label stays, or under the record of a rank written ahead that it took. A rank record SHALL be labelled, counted as measurable and given gold only by the scenarios of targets it ranked.

#### Scenario: A target left out of the ranking
- **WHEN** the rank answer omits one target of its context
- **THEN** the job fails as `invalid_output`, no scenario job runs and the run exits with 2

#### Scenario: Infeasible target not selected
- **WHEN** the best-scored target is ranked `infeasible`
- **THEN** it gets no scenario job and the next targets are selected

#### Scenario: Untried before tried
- **WHEN** the two best-scored targets have attempts and the third has none, with `--targets 1`
- **THEN** the third is selected

#### Scenario: A target attempted since
- **WHEN** a discovery follows one that registered, on the same source and fixtures, one target has a new attempt and no verdict is `infeasible`
- **THEN** the rank job judges that target alone and the other verdicts are carried over into the selection

#### Scenario: An infeasible target beside a changed one
- **WHEN** one target's verdict is `infeasible` and another target has a new attempt
- **THEN** the rank job judges both, and the first is selected if it is now judged `feasible`

#### Scenario: An unchanged discovery
- **WHEN** every target's stored verdict is `feasible` or `uncertain` and has the key the target has now
- **THEN** no rank job runs and the targets are selected from the carried verdicts

#### Scenario: An unchanged infeasible target
- **WHEN** a target's stored verdict is `infeasible` and nothing changed since
- **THEN** the rank job judges it again, also when no other target is to be judged

#### Scenario: A changed fixture
- **WHEN** a fixture case's character file changed since the verdicts were stored
- **THEN** every target whose context shows that case is judged again

### Requirement: The scenario registry keeps proven scenarios and findings
A scenario that executed and either proved something or showed a finding (only one that proved something, when the workflow thread that discovers has differences left) SHALL be admitted to `parity/discovery/registry.json` with its case, fixture case, mode, scenario name, actions and their hash, target, source hash, proofs, visual outcome and differing captures, discovery thread, run ID, record IDs and time, unless an entry recorded for the same source hash has the same fixture case and actions, which SHALL make it a `duplicate`; such an entry of another source hash SHALL be replaced by it. The record IDs SHALL be those of the rank job that judged the target, an earlier thread's when its verdict was carried over, and of the scenario job. A register step that runs again in the same thread SHALL neither count that thread's own admissions as earlier proofs nor as duplicates. The registry SHALL be rendered into the case file `parity/cases/discovered.json`, one character entry per registry entry with its own actions and scenario name, and both files SHALL be written together. A registry that does not match its schema, a case file that differs from the registry's rendering, a registry whose startup delay or settle time differs from the fixture case file's, and the registry's own case file named as the fixture case file SHALL each be a setup error. Discovery SHALL NOT commit them. Rank and scenario records SHALL get the automatic `discovery` label: a scenario `proven`, `not-proven`, `invalid-plan`, `failed-plan`, `execution-failed` or `abstained`, with its number of differing captures when it executed; the rank record `proven` when a selected target it judged was proven, `not-proven` when one of those executed and none was proven, else `untested`. A selected target whose verdict was carried over SHALL NOT count toward the thread's rank label, and a thread whose rank is the carried verdicts alone, with no rank job and no rank written ahead, SHALL label no rank record.

#### Scenario: Finding without new coverage
- **WHEN** a scenario executed, proved nothing and one of its captures differs beyond the threshold
- **THEN** it is admitted with the visual outcome `finding`, `discovered.json` gains its entry, and `npm start -- --case-file parity/cases/discovered.json` captures, compares and triages it

#### Scenario: Hand-edited case file
- **WHEN** `parity/cases/discovered.json` was edited so that it differs from the registry's rendering and discovery starts
- **THEN** it exits with 3 naming the file

#### Scenario: The registry's own case file as the fixture case file
- **WHEN** `--case-file` names `parity/cases/discovered.json`
- **THEN** discovery exits with 3 before any job runs and rewrites nothing

#### Scenario: Only a carried target ran
- **WHEN** the only selected target's verdict was carried over, the rank job judged the other targets and the selected target's scenario is proven
- **THEN** the thread's rank record is labelled `untested` and the earlier rank record keeps its label

### Requirement: Scenarios can be written ahead
While a thread of a supervised loop runs and its discovery has not started, the supervisor SHALL write its rank and scenarios ahead in the discovery thread `disc-<workflow thread>-ahead`, whose baseline is the loop's thread before, when that one discovered and neither work on an ability nor a retro is due. The limits, pause and end of the work beside the loop's threads SHALL hold for it, and a usage limit SHALL end it. It SHALL NOT build, use the desktop, or change the registry, the attempts or the rank verdicts.

A discovery thread SHALL wait while a live process writes ahead for it, and SHALL then take the finished answers when their source hash and case file are its own. The writing thread carries verdicts over as any discovery does; the verdicts it carried over SHALL NOT be taken with its rank. A discovery thread SHALL take a rank only when it ranks each of the targets it has to judge itself, without those covered since or carried over, and select the targets with a written scenario first. A plan SHALL be validated against the thread's own contexts, and its attempt, admission and labels SHALL be recorded as for any other. What is missing SHALL be asked for as usual, and the model time of the answers SHALL count for the thread.

#### Scenario: Captures wait for the screen
- **WHEN** a thread's captures wait for hours and its scenarios were written ahead meanwhile
- **THEN** its discovery runs them right after the captures and calls no model for them

#### Scenario: The writer was killed
- **WHEN** the supervisor is killed after the rank and before the scenarios were written, and the thread's discovery starts
- **THEN** it does not wait, takes the rank and asks for the scenarios

#### Scenario: Another source
- **WHEN** the app's source differs from the one the scenarios were written for
- **THEN** none of them is used

#### Scenario: Verdicts carried over while writing ahead
- **WHEN** the writing thread carried one target's verdict over and judged the other, and the discovery thread carries the same verdict over
- **THEN** the discovery thread takes the written rank for the judged target without asking a model, and stores that verdict under the writing thread's key

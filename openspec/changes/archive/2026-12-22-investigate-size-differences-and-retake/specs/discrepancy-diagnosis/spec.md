## MODIFIED Requirements

### Requirement: Each cluster is diagnosed from a sealed context
Before any model job, the workflow SHALL write for each cluster that the retake did not drop a context made only of recorded evidence: the cluster's members with their cores, crops and both sides' OCR text, or, for a member whose captures differ in size, both sizes and both whole captures instead of crops and text; for each member case its mode, fixture file name and fixture hash and the expanded actions up to the capture; the cases and captures a check may name; and the identity of a history-less snapshot of the app's source and data that the thread shares. The context SHALL be identified by the SHA-256 of its manifest, building it again from the same run SHALL give the same hash, and every job of the cluster SHALL record that hash. Prompts SHALL be built from the manifest only and SHALL mark text taken from the run as untrusted data. The prompt of every job about a size difference SHALL say what its evidence holds, SHALL name no cause, and SHALL carry a prompt version of its own. No certificate covers those prompts, so an `--unattended` thread SHALL leave clusters of size differences undiagnosed and say so, and freezing a dataset SHALL leave their records out. Each job SHALL work in a copy of its cluster's context folder and of the snapshot, made in a scratch folder outside the repository and removed when the job ends (a copy that cannot be removed is named in the log and does not replace the job's result), so that no log of another job, other thread, instruction file or version history of the repository lies around its working folder, whichever way a provider limits reads; the snapshot SHALL have no version history and SHALL be of the source the captured candidate was built from: a candidate build SHALL record next to the candidate the identity of the compiled source (`Chummer/` and `Core/`) as it was when the build started, and when the compiled source of the snapshot differs from that record, or the candidate has none, the run SHALL end with status 3 and no job SHALL run, also with `--only diagnose` on recorded captures. Data and language files are copied into each staged app at capture time, so they are capture inputs and not build inputs, and editing them SHALL NOT make diagnosis fail. A recorded file that the context needs and cannot read SHALL be a setup error.

#### Scenario: Same run, same context
- **WHEN** a thread is resumed and the context of a cluster is built again
- **THEN** its hash equals the hash recorded by the jobs before the interruption

#### Scenario: Source edited without a rebuild
- **WHEN** a file under `Chummer/` or `Core/` is edited after the candidate was built and `npm start -- --only diagnose` runs on the recorded captures
- **THEN** the run ends with status 3 naming the recorded and the current identity and saying to build again, and no job runs

#### Scenario: Data file edited without a rebuild
- **WHEN** a file under `bin/data` or `bin/lang` is edited and the candidate is not rebuilt
- **THEN** diagnosis runs

#### Scenario: Candidate without a recorded source
- **WHEN** the candidate was built outside the workflow and `--only diagnose` runs
- **THEN** the run ends with status 3 saying that the build step has to record the source, and no job runs

#### Scenario: Job folders
- **WHEN** a job runs
- **THEN** its working folder and the snapshot beside it are copies outside the repository and the thread's folder, the prompt names only those copies, and they are made only when the job gets its place in the model pool and removed after the job

#### Scenario: Missing crop
- **WHEN** a crop listed in `triage.json` no longer exists
- **THEN** the run ends with status 3 naming the file, and no job of that cluster runs

#### Scenario: Context of a size difference
- **WHEN** a cluster's members have captures of different sizes
- **THEN** its context records both sizes of each member and holds both whole captures, and its prompts say so without naming a cause

### Requirement: A hypothesis is challenged independently
After triage the workflow SHALL start one hypothesis job per cluster that the retake did not drop, in parallel up to the model pool size. A hypothesis SHALL either abstain with a reason, or give a causal claim, a mechanism class, source locations in the snapshot, evidence, a confidence and one to four predicted observations, each naming a case and capture of the check vocabulary and whether it `differs` or `matches`. For every cluster with a hypothesis, a challenge job SHALL run in a fresh session that sees the context and the hypothesis and SHALL either give an alternative explanation of the same shape whose claim differs and that predicts at least one capture the hypothesis also predicts with the other expectation, or say why there is no alternative. A location whose file is not in the snapshot or whose line is outside the file (a final line break ends the last line and does not start another), a prediction outside the vocabulary or repeated, and an alternative that does not disagree on a shared capture SHALL make the job `invalid_output`. A job that a stopped run interrupted SHALL run again on resume; a finished job SHALL NOT.

#### Scenario: Fan-out
- **WHEN** triage reports three clusters
- **THEN** three hypothesis jobs start without waiting for each other (up to the pool size), and challenge jobs start once every hypothesis job finished

#### Scenario: Abstention
- **WHEN** a hypothesis job abstains
- **THEN** no challenge job runs for that cluster and its diagnosis is reported as abstained with the reason

#### Scenario: Alternative that does not disagree
- **WHEN** the challenger's alternative predicts every shared capture the same way as the hypothesis
- **THEN** the challenge job fails with `invalid_output`

#### Scenario: Killed during the challenge
- **WHEN** the run is killed while a challenge job runs and the thread is resumed
- **THEN** the hypothesis job is not run again and the challenge job runs again

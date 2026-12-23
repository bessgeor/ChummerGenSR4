## ADDED Requirements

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

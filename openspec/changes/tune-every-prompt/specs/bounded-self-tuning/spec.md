## MODIFIED Requirements

### Requirement: New hypothesis records trigger a tuning
`npm run eval -- tune auto [--job <kind>] [--force]` SHALL count, for each evaluated job kind or the one of `--job`, the eval records of origin `workflow` and a succeeded result that no earlier automatic tuning counted, as listed in `out/evals/tuning/auto.json`: of `scenario` those with a proven plan, of `rank` those whose thread tried a target. Records whose prompt had the section about a size difference SHALL NOT be counted, since a freeze leaves them out. Records of the other kinds than `hypothesis` whose context or snapshot is gone SHALL NOT be counted either. The job kind with the most records for its threshold SHALL be looked at: the profile's `autoTuning.every` for `hypothesis` (a positive integer, default 12), and `every` in `autoTuning.challenge` (default 12), `autoTuning.rank` (24) and `autoTuning.scenario` (60), of which `false` turns the job kind's tuning off. With fewer than that and without `--force`, it SHALL print the count and the threshold and exit with 0 without any other effect. Otherwise, or with `--force` for the job kind of `--job` (default `hypothesis`), it SHALL record a new tuning as in progress with the records it counts, freeze the next version of the dataset named by the job kind's `dataset` (default `auto-<kind>`) with seed `auto` and a test share of 50 %, record the dataset, and run a tuning cycle on it with `reached` for `rank` and `scenario` and the first metric for the others, the job kind's `minPass` (default 0.5, for `rank` and `scenario` 0.3) and `candidates` (1 to 3, default 1), under the cycle's existing rules. A tuning in progress SHALL be continued, without freezing or counting again, before anything is counted. `auto.json` SHALL be written to a temporary file and renamed. Exit status SHALL be 0 when not due or when the cycle ended `activated` or `no_improvement`, 1 for `rejected`, 2 for `failed` and 3 for a setup error, after which the tuning SHALL stay in progress.

#### Scenario: Not due
- **WHEN** 7 hypothesis records were added since the last automatic tuning and `every` is 12
- **THEN** `tune auto` prints 7 of 12, freezes nothing and exits with 0

#### Scenario: Due
- **WHEN** 13 new hypothesis records exist
- **THEN** `tune auto` freezes the next version of `auto-hypothesis`, runs a cycle on it and marks the 13 records counted

#### Scenario: Stopped during the cycle
- **WHEN** `tune auto` is stopped while its cycle's candidate runs and is started again
- **THEN** it resumes that cycle without freezing another version or counting records

#### Scenario: Another job kind is due
- **WHEN** 60 new proven scenarios and 5 new hypothesis records exist
- **THEN** `tune auto` tunes the `scenario` prompt on `auto-scenario` by `reached`

## ADDED Requirements

### Requirement: An automatic dataset stays small and fresh
The dataset an automatic tuning freezes SHALL hold the newest contexts of the job kind's records that can be measured, at most 12 in each partition. A test item SHALL be left out when, together with the test items already taken, as many candidates as the holdout allows have seen them. When the dataset has no item in a partition, the cycle SHALL end `no_improvement` naming the partition before any model job, and its records SHALL stay counted.

#### Scenario: Test items that enough candidates saw
- **WHEN** three candidates have seen the newest test item
- **THEN** the next automatic dataset lacks it and holds the next older one

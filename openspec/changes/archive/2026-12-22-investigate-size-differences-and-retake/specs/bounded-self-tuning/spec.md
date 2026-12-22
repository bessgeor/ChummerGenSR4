## MODIFIED Requirements

### Requirement: New hypothesis records trigger a tuning
`npm run eval -- tune auto [--force]` SHALL count the eval records of job kind `hypothesis`, origin `workflow` and a succeeded result whose IDs no earlier automatic tuning counted, as listed in `out/evals/tuning/auto.json`. Records whose prompt had the section about a size difference SHALL NOT be counted, since a freeze leaves them out. With fewer than the profile's `autoTuning.every` (a positive integer, default 12) and without `--force`, it SHALL print the count and the threshold and exit with 0 without any other effect. Otherwise it SHALL record a new tuning as in progress with the records it counts, freeze the next version of the dataset named by `autoTuning.dataset` (default `auto-hypothesis`) with seed `auto` and a test share of 50 %, record the dataset, and run a tuning cycle on it with the job kind's first metric, `autoTuning.minPass` (default 0.5) and `autoTuning.candidates` (1 to 3, default 1), under the cycle's existing rules. A tuning in progress SHALL be continued, without freezing or counting again, before anything is counted. `auto.json` SHALL be written to a temporary file and renamed. Exit status SHALL be 0 when not due or when the cycle ended `activated` or `no_improvement`, 1 for `rejected`, 2 for `failed` and 3 for a setup error, after which the tuning SHALL stay in progress.

#### Scenario: Not due
- **WHEN** 7 hypothesis records were added since the last automatic tuning and `every` is 12
- **THEN** `tune auto` prints 7 of 12, freezes nothing and exits with 0

#### Scenario: Due
- **WHEN** 13 new hypothesis records exist
- **THEN** `tune auto` freezes the next version of `auto-hypothesis`, runs a cycle on it and marks the 13 records counted

#### Scenario: Stopped during the cycle
- **WHEN** `tune auto` is stopped while its cycle's candidate runs and is started again
- **THEN** it resumes that cycle without freezing another version or counting records

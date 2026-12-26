## MODIFIED Requirements

### Requirement: An automatic dataset stays small and fresh
The dataset an automatic tuning freezes SHALL hold the newest items of the job kind's records that can be measured and frozen, at most 24 in each partition and 12 for `rank`; an item is a context and, for `challenge`, the hypothesis it challenged. A test item SHALL be left out when, together with the test items already taken, as many candidates as the holdout allows have seen them. When a partition has fewer than 8 items, the cycle SHALL end `no_improvement` naming the partition before any model job, and its records SHALL stay counted. A candidate of an automatic tuning SHALL be activated only when at least 8 test items were compared and the mean of its paired differences on them is above zero and above its standard error.

#### Scenario: Test items that enough candidates saw
- **WHEN** three candidates have seen the newest test item
- **THEN** the next automatic dataset lacks it and holds the next older one

#### Scenario: Records that cannot be frozen
- **WHEN** 13 new hypothesis records exist and the thread folders of all are gone
- **THEN** `tune auto` counts them, starts no tuning and exits with 0

#### Scenario: A candidate that reaches less
- **WHEN** a `scenario` candidate is better on development and its mean on the test items falls
- **THEN** it is not activated

#### Scenario: Guidance without an effect
- **WHEN** a candidate answers as many test items right as the active configuration
- **THEN** it is not activated, and the cycle names the reason

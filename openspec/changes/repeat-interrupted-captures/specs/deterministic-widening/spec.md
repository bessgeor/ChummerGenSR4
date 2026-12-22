## MODIFIED Requirements

### Requirement: Differences are attributed against the accepted source
A level run with status 2 or invalid coverage SHALL fail the level as an execution failure without attribution. Otherwise each row that is not within the threshold SHALL be classified `target` (its case and capture are a member of the cluster), `introduced` (the baseline row passed), `improved` (the baseline row did not pass, the candidate's width or height is the canonical one and was not in the baseline, the other one is the canonical one or that of the baseline, and fewer pixels differ from the canonical capture than in the baseline), `changed` (the baseline row did not pass and the candidate captures differ in size, one is missing, or their share of differing pixels exceeds the level run's threshold), `pre-existing` (the baseline row did not pass and the candidate captures have the same pixels within that threshold) or `unattributed` (no baseline row). The baseline row SHALL be the newest row for that case and capture among the runs of the accepted source: the thread's capture runs and its diagnosis check run, without those with status 2 or invalid coverage, until an attempt is promoted, then the promoted attempt's level runs, and every baseline capture. Rows without a baseline SHALL first be captured in one run on the accepted build; a baseline capture with status 2 or invalid coverage SHALL fail the level as an execution failure. When between 1 and 20 rows are `target`, `introduced`, `changed` or `unattributed`, the workflow SHALL capture their cases and captures again in one run with the widened build as candidate and both sides live, after the same input checks as a level run, and SHALL repeat that for the rows still so classified, at most three times in all. A row that is within the threshold in a retake, or that is no `target` and classified against the same baseline row would be `pre-existing` or `improved` there, SHALL become `not-reproduced`, naming its earlier classification and the retake run; every other row SHALL keep its classification. A retake with status 2 or invalid coverage SHALL be reported and SHALL change no row and not the run's status. A level SHALL pass only when it ran without execution failures and each of its rows is within the threshold, `pre-existing`, `improved` or `not-reproduced`; a difference SHALL never count as pre-existing without a baseline row.

#### Scenario: A difference the patch did not touch
- **WHEN** the `suite` level shows `career-beta/calendar` differing, the thread never captured that case, and the baseline capture on the accepted build shows it differing with the same candidate pixels
- **THEN** the row is `pre-existing`, the level passes and the row is listed as a remaining finding

#### Scenario: A difference the patch brought
- **WHEN** the `character` level shows `build-alpha/common` differing and the thread's own capture of it passed
- **THEN** the row is `introduced` and the level fails

#### Scenario: A pre-existing difference the patch changed
- **WHEN** a row differs in the level and in its baseline, and the two candidate captures differ in more pixels than the threshold allows
- **THEN** the row is `changed` and the level fails

#### Scenario: The target still differs at a wider level
- **WHEN** a capture that is a member of the cluster is not within the threshold at the `character` level
- **THEN** the row is `target`, and the level fails unless a retake shows the capture within the threshold

#### Scenario: Execution failure
- **WHEN** a level run exits with 2
- **THEN** the level fails as an execution failure, no row is attributed, and the run's status becomes 2

#### Scenario: A candidate run with execution failures
- **WHEN** the thread's capture of `build-alpha` ended with execution failures and its row for `armor` shows no candidate capture, and the `character` level shows `build-alpha/armor` differing
- **THEN** that row is no baseline, the accepted build is captured for it, and the row is attributed against that capture

#### Scenario: An input changed
- **WHEN** the settings overlay or the capture runner's environment changed between the thread's start and a level run
- **THEN** the level is not captured and the run ends with a setup error

#### Scenario: A fix that corrects the size of a capture that differs elsewhere too
- **WHEN** a patch gives a capture outside the cluster the canonical size, and the capture still differs in other pixels
- **THEN** the row is `improved` and lets the level pass, and it is listed among the level's findings

#### Scenario: A size that only came nearer
- **WHEN** a patch makes a capture outside the cluster 10 pixels too high that was 30 pixels too high
- **THEN** the row is `changed` and the level fails

#### Scenario: A one-off difference at a wider level
- **WHEN** the `mode` level shows two captures `introduced` and the retake shows both within the threshold
- **THEN** both rows are `not-reproduced`, the level passes, and both stay listed with the retake run

#### Scenario: A difference that the retake shows again
- **WHEN** a row is `introduced` and all three retakes show its capture outside the threshold
- **THEN** the row stays `introduced` and the level fails

#### Scenario: A one-off on top of a pre-existing difference
- **WHEN** a row is `changed` and a retake shows its capture with the candidate pixels of the baseline
- **THEN** the row is `not-reproduced` and does not fail the level

## MODIFIED Requirements

### Requirement: A finding names its evidence and one exit
A finding SHALL name the runs that show it with a reason for each, say how far it holds, name how its success is measured, and go to one exit: tuning, an eval case or tooling debt. An answer that names a run the job was not shown, or tuning for a job kind that no eval measures, SHALL be refused.

#### Scenario: An invented run
- **WHEN** a finding names a run that is not in the table
- **THEN** the answer is invalid and no retro is stored

## ADDED Requirements

### Requirement: A finding's measure shows its problem
The measure of a finding SHALL be a share or a mean over a field of the retro's table, with a target. The harness SHALL work out the value itself and refuse the answer when the table lacks the field, when the field or value belongs to one row only by its name, time or whole text, or when the target is reached by the table or by the runs the finding names. The value found SHALL be stored with the finding.

#### Scenario: A target that is reached already
- **WHEN** a finding asks for at most 20% rejected reviews and 10% of the table's are rejected
- **THEN** the answer is invalid and the job is told that the target is reached today

#### Scenario: A number that misses the problem
- **WHEN** none of the runs that a finding names has the value it wants to see less often
- **THEN** the answer is invalid

### Requirement: Later work decides whether a finding is solved
A finding SHALL count as solved only while the newest runs or tasks since its retro reach the target, over as many as the retro's table had, at least 5 and at most 40. Until there are that many it SHALL count as waiting. The next retro of the same kind and `npm run retro -- findings` SHALL say where each finding stands.

#### Scenario: Merged, but no better
- **WHEN** a finding's proposal is merged and the later runs still miss its target
- **THEN** the finding is not reached, and the next retro of that kind reads so

#### Scenario: Too few runs since
- **WHEN** a finding came from 20 runs and 7 have ended since
- **THEN** it waits for later work

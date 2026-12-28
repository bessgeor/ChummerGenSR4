## MODIFIED Requirements

### Requirement: Later work decides whether a finding is solved
A finding SHALL count as solved only while the newest runs or tasks since its retro reach the target and hold the limit of its guard, over as many as the retro's table had, at least 5 and at most 40. Until there are that many it SHALL count as waiting. A mean that the later ones no longer hold SHALL count as a broken guard. A goal that ended has no later tasks, so for a retro of a goal the later ones SHALL be the ended tasks that worked for any goal since. The next retro of the same kind and `npm run retro -- findings` SHALL say where each finding stands and what got worse.

#### Scenario: Merged, but no better
- **WHEN** a finding's proposal is merged and the later runs still miss its target
- **THEN** the finding is not reached, and the next retro of that kind reads so

#### Scenario: Too few runs since
- **WHEN** a finding came from 20 runs and 7 have ended since
- **THEN** it waits for later work

#### Scenario: Reached with harm
- **WHEN** the later runs reach a finding's target but break the limit of its guard
- **THEN** the finding is not reached, and its state names the guard's value now

## ADDED Requirements

### Requirement: A finding names what must not get worse
Beside its measure a finding SHALL name a guard: another share or mean over the retro's table, with a limit. The harness SHALL refuse the answer when the guard cannot be worked out, is the measure's own number, breaks its limit today, has a limit that no value can break, or has a limit more than 20 points from today's share or more than half of today's mean away from it. The guard's value SHALL be stored with the finding.

#### Scenario: A limit that lets harm pass
- **WHEN** 90% of the table's subjects are kept and a finding's guard allows 40%
- **THEN** the answer is invalid and the job is told today's value

#### Scenario: A finding from before guards
- **WHEN** a stored finding has a measure and no guard
- **THEN** it is still read, and its target alone decides

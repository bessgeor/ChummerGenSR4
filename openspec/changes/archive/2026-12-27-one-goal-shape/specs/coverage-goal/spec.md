## MODIFIED Requirements

### Requirement: A goal can wait for a coverage goal
A goal file MAY name in `after` a coverage goal, another file of `workflow/goals/`, whose measure SHALL hold the percentage of each count to reach, the library whose methods are counted, what makes an item of each count, the exceptions and what the counts cannot see, and which SHALL say how many targets a thread's discovery takes meanwhile. What a build does before the first step SHALL stand in the goal that waits, as a comparison it must pass. A file that is missing or breaks its schema SHALL be a setup error before anything runs. While the coverage goal is not met, a thread SHALL only cover: it SHALL run the released app alone, in a copy that notes which methods it runs beside the released app itself, SHALL run no build of the source, and SHALL NOT retake, diagnose or repair a difference. Its `goal` stage SHALL measure the coverage and end with the goal unmet, before any model job; the reason SHALL give every measure, or say that the coverage goal is met. Later threads SHALL NOT measure a met goal again until its file changes. A covering thread whose captures had execution failures SHALL conclude without measuring. Until the coverage goal is met and a build was compared, `--case`, `--capture`, `--case-file`, `--threshold` and `--no-discovery` SHALL be refused with the goal, and a covering thread's discovery SHALL take the coverage goal's number of targets unless the profile sets one, SHALL run whatever its captures showed, and SHALL admit only a scenario that proved something.

#### Scenario: Too little is compared
- **WHEN** a thread with `--goal character-model` measures a coverage below the goal
- **THEN** no job of the goal runs, the goal is unmet with every measure in the reason, and the thread goes on to its discovery

#### Scenario: A difference that stays
- **WHEN** a capture of a covering thread differs between two runs of the released app
- **THEN** no job looks at the difference, and the thread measures and still discovers

#### Scenario: Enough is compared
- **WHEN** every measure reaches its percentage
- **THEN** the thread ends without a step, and the next thread builds the source and compares it, without measuring the coverage again

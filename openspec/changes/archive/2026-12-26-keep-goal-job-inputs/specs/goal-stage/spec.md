## MODIFIED Requirements

### Requirement: Steps are remembered, labelled and size the next task
Every job of a step SHALL be an eval record whose label `goal` holds the step's outcome, the phase and reason of a rejection, the uses before and after, the rounds, and whether it ended because its captures failed to run. Each finished step SHALL be kept with its size, style, models and model time over all threads, and the planner SHALL see them. The planned size SHALL be one of 400, 800, 1600 and 3200 changed lines: 1600 at first, one lower after a rejection of a step that had a change, one higher after two promotions in a row; a step that ended because its captures failed to run SHALL count for neither. A step that was accepted and not merged SHALL count as rejected in this history. The thread's `goal.json` SHALL hold the measures, every step and the reason the stage ended. `npm run eval -- goal` SHALL report the steps of a goal, what they removed and cost, where they were rejected and the next size.

#### Scenario: A smaller task after a rejection
- **WHEN** the first step of a goal is given up because its tests kept failing
- **THEN** the next plan may take about 800 changed lines

#### Scenario: No step yet
- **WHEN** `npm run eval -- goal` runs before any step finished
- **THEN** it says so and exits with 0

#### Scenario: The desktop failed
- **WHEN** a step ends because the characters could not be saved for a reason of the desktop
- **THEN** its jobs' labels say so, and the next plan may take as many lines as this one

## ADDED Requirements

### Requirement: What a goal's job saw is kept
Before a job of a goal starts, the loop SHALL write to the thread's folder everything its prompt is made of, the commit of its source and the files of its context, under the name of its record. The prompt SHALL be made from these alone, so that the same question can be asked again after the step ended. A job whose input cannot be written SHALL NOT start.

#### Scenario: A review asked again
- **WHEN** a step ended after two reviews
- **THEN** each review's kept input gives the prompt it had, with the change as it was then and the findings before it

## ADDED Requirements

### Requirement: A loop can take the repository's goals in order
`npm run loop -- --goals` SHALL work toward the goals of `workflow/goals/`. Before each thread it SHALL take the first ready goal (see `goal-stage`) that this loop has not left, record it in the thread's iteration in `loop.json` before the thread starts, and start the thread as with `--goal` and that name; when none is ready, the thread SHALL run without a goal. Where a loop with `--goal` would end `converged` with its goal unmet, the loop SHALL record in its decision that it leaves the goal and SHALL NOT take it again. It SHALL then go on while another goal is ready, and else end `converged`; a goal that was met SHALL make way for the next in the same way. Only threads for the same goal SHALL count toward the threads in a row and the discoveries in a row that end the work on a goal. `--goals` together with `--goal`, with an option that `--goal` refuses, or with `--case`, `--capture`, `--case-file`, `--threshold` or `--no-discovery` SHALL be a setup error before anything runs. A loop that starts anew after a failure SHALL keep the option.

#### Scenario: One goal after another
- **WHEN** a thread of a loop with `--goals` meets `coverage`, and `character-model` waited for it
- **THEN** the next thread works toward `character-model`

#### Scenario: A goal is left
- **WHEN** three threads in a row merged no step toward a goal, and another goal is ready
- **THEN** the loop records that it leaves the first, says why, and the next thread works toward the other

#### Scenario: Nothing else is ready
- **WHEN** the loop leaves a goal and no other is ready
- **THEN** it ends `converged`, and its decision says which goal is not met

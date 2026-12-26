## ADDED Requirements

### Requirement: The loop serves the dashboard while it runs
`npm run loop`, for a start and for `--resume`, SHALL start the dashboard on port 4318 in a process of its own, which prints its address, unless `--no-dashboard` is given; `--no-dashboard` with another command SHALL be a setup error. With `--self-repair` the supervisor SHALL start it, so that it stays between the loop's processes; before each of them it SHALL start one that no longer runs, and after the program changed it SHALL replace it. The dashboard SHALL end when the process that started it ends, for whatever reason. A dashboard that cannot start, ends with an error or finds its port in use SHALL be reported and SHALL NOT stop the loop or change its exit status. A port in use SHALL be tried again for 15 seconds; when another dashboard still answers there it SHALL be left running and named.

#### Scenario: Started with the loop
- **WHEN** `npm run loop` starts with port 4318 free
- **THEN** it prints `http://127.0.0.1:4318/`, and the page shows the loop

#### Scenario: The loop is killed
- **WHEN** the process that started the dashboard is killed
- **THEN** the dashboard ends by itself

#### Scenario: The dashboard crashes
- **WHEN** the dashboard's process ends with an error
- **THEN** the loop prints that it did, goes on, and starts it again before its next process

#### Scenario: One runs already
- **WHEN** `npm run dashboard` already serves port 4318
- **THEN** it keeps running, and the loop runs without starting another

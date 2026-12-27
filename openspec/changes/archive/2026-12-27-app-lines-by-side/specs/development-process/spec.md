## MODIFIED Requirements

### Requirement: The harness holds no code of the app
No tracked file on the harness's side of `ci/ownership.json` SHALL hold a line of the C# code in the folders the adapter names as the app's compiled folders, in a longer line or a string too, unless a listed exception covers it. A line SHALL count when it has at least 20 characters and names at least three things besides the language's words. `ci/app-lines.mjs` SHALL fail for each such line and SHALL name its place in the harness and in the app, and SHALL fail when it finds no code of the app to compare with. Continuous integration SHALL run it when the app's code or a file it looks through changes. Each exception SHALL give its reason, and only a person SHALL add one.

#### Scenario: A sample copied from the app
- **WHEN** a workflow test holds a string with a line of `Core/`
- **THEN** the check fails and names the test's line and the app's

#### Scenario: A line that is anybody's
- **WHEN** a file of `parity/src/` holds `using System.Text;`, which the app holds too
- **THEN** the check passes

#### Scenario: Nothing to compare with
- **WHEN** the folders the adapter names hold no C# code
- **THEN** the check fails instead of passing

#### Scenario: A record that quotes the app
- **WHEN** a file of `openspec/changes/` on the harness's side quotes a line of `Core/`
- **THEN** the check fails and names both lines

# development-process Specification

## Purpose
Defines how a change to this repository is proposed, validated, verified with recorded evidence, and archived, so that every step of the modernization is small, reviewable and backed by evidence.

## Requirements

### Requirement: Changes are proposed as OpenSpec changes
Every change to the repository SHALL be an OpenSpec change under `openspec/changes/<change-name>/` using the `spec-driven` schema. It SHALL contain a proposal, a design, spec deltas (or an explicit `skip_specs: true` opt-out when no behavior changes), and a task list of about eight tasks at most. Each change SHALL be delivered as exactly one pull request, on a branch named after the change. A pull request the parity loop opens for its own fixes, tunings or discovered cases SHALL need no change. One for a repair of its own code SHALL hold its change already archived.

#### Scenario: Planning artifacts come first
- **WHEN** a contributor starts a change
- **THEN** the first commit on the change's branch contains its proposal, design, spec deltas and tasks
- **AND** implementation commits follow that commit

#### Scenario: One change per pull request
- **WHEN** a pull request that the parity loop did not open is opened
- **THEN** it adds or archives exactly one OpenSpec change
- **AND** its branch is named after that change

### Requirement: Specs and changes validate strictly
The repository SHALL pin an exact OpenSpec CLI version as a development dependency and SHALL provide `npm run openspec:validate`, which runs `openspec validate --all --strict`. The command SHALL exit non-zero when any spec or change is invalid, and a change SHALL NOT be merged while it fails.

#### Scenario: Validation from a fresh clone
- **WHEN** a contributor runs `npm install` and then `npm run openspec:validate` in a fresh clone
- **THEN** the pinned CLI validates every spec and change in strict mode
- **AND** the command exits with status 0 only if every item is valid

#### Scenario: Invalid change fails validation
- **WHEN** a change contains a requirement without a scenario
- **THEN** `npm run openspec:validate` reports the change as invalid
- **AND** exits with a non-zero status

### Requirement: Verification is recorded with evidence
Every change SHALL include `verification.md` beside its proposal. It SHALL list the commands that were run with their observed results, keep fixture-tested scope separate from live evidence, and name what remains unverified. Where a run drives the application's UI, it SHALL report execution outcomes separately from visual outcomes. A failed step SHALL be recorded as a failure with its output, never as a skip, a warning or a success.

#### Scenario: Live gate unavailable
- **WHEN** a live dependency needed to verify a requirement is unavailable
- **THEN** `verification.md` lists that requirement as unverified
- **AND** fixture results are not presented as live evidence

#### Scenario: Failed step is preserved
- **WHEN** a verification command fails
- **THEN** `verification.md` records the failure and its output
- **AND** the related task is not marked done

#### Scenario: Live run of the canonical executable
- **WHEN** a change runs `bin/ChummerGenSR4.exe`
- **THEN** `verification.md` records its SHA-256 before and after the run
- **AND** both values equal the recorded canonical hash

### Requirement: Completed changes are archived
A change SHALL be archived with `openspec archive <change-name>` in the final commit of its pull request, after its verification is recorded. Archiving SHALL merge the change's spec deltas into `openspec/specs/` and move the change, including `verification.md`, under `openspec/changes/archive/`.

#### Scenario: Archive merges deltas and keeps evidence
- **WHEN** the final commit archives a verified change
- **THEN** `openspec/specs/` contains the change's requirements
- **AND** the archived change folder still contains its `verification.md`
- **AND** `npm run openspec:validate` still passes

### Requirement: Continuous integration runs what a change affects
The repository SHALL run GitHub Actions for every pull request and every push to `master`, in full on a schedule, and on request. A plan job SHALL decide from the changed files which of these run: the type check, the contract checks (drift and TypeScript round trip), the validation of specs and fixes, the workflow's test files, the tests of the parity tools, and the build of the app with its tests. A workflow test file SHALL run when a file it can reach changed. A change the planner cannot place SHALL run everything. A push to `master` SHALL be planned from the last commit on `master` whose run passed.

#### Scenario: Only the tests that reach a file
- **WHEN** a pull request changes one file under `workflow/src/`
- **THEN** the test files that reach it run
- **AND** the other test files do not

#### Scenario: Unknown file
- **WHEN** a pull request changes a file that belongs to no known area
- **THEN** every job and every test file runs

#### Scenario: Contract drift
- **WHEN** a commit changes a schema without regenerating `contracts/generated/`
- **THEN** the contracts job fails at the drift check

#### Scenario: Newer push
- **WHEN** a pull request gets a new push while its run is in progress
- **THEN** the older run is cancelled

### Requirement: One gate decides a merge
The workflow SHALL end with a job named `gate` that runs whatever happened before it. It SHALL pass only when the plan succeeded, every planned job succeeded and every other job was skipped. A failed, cancelled or unexpectedly skipped job SHALL fail it. While a pull request has the label `skip-ci`, the plan SHALL be empty and the run SHALL carry a warning that nothing was tested; the check of the changes' origin SHALL run nevertheless.

#### Scenario: Planned job fails
- **WHEN** a planned job fails or is cancelled
- **THEN** `gate` fails and names the job

#### Scenario: Skipped by label
- **WHEN** a pull request has the label `skip-ci`
- **THEN** nothing is tested, `gate` passes when every change and commit says its origin, and the run shows a warning
- **AND** the push to `master` after the merge plans the change again

### Requirement: Continuous integration has no secrets and no private machines
The workflow SHALL use only a read-only token, pin every action to a commit, and run only on machines hosted by GitHub.

#### Scenario: Pull request from a fork
- **WHEN** a fork's pull request runs CI
- **THEN** its code runs on a machine hosted by GitHub with a token that cannot write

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

### Requirement: The app's tests stand apart from the harness's
Tests of the app's own code SHALL stand in projects under `tests/`. No project file under `parity/` SHALL reference or compile a file of the app's compiled folders or of `tests/`, and `ci/app-lines.mjs` SHALL fail for each one that does and SHALL name it. Continuous integration SHALL run the app's tests and every other test that reads the app when the app's code changes. A step toward the goal `character-model` SHALL run the tests of both sides.

#### Scenario: A tool test that compiles a file of the app
- **WHEN** a project under `parity/tests/` includes `Chummer/TreeNodeView.cs`
- **THEN** the check fails and names the project's line and the file

#### Scenario: A change of the app's library
- **WHEN** a pull request changes a file of `Core/`
- **THEN** the tests in `tests/`, the parity tools' tests on the project and the workflow tests that read the app run

### Requirement: The app's tests keep their share of its library
For a pull request that changes the app or its tests, CI SHALL measure which share of the code lines of the app's library the C# tests of the app run, on the commit the change is merged into and on the merged result. It SHALL fail when the second share is smaller, by however little, and SHALL print both. It SHALL name the methods that tests ran before, that are still there and that no test runs now, also when the share is kept; such a method alone SHALL NOT fail it. A method that is gone SHALL count by the only new method with the same name and parameters, or else with the same class and name. A measure without a result SHALL fail.

#### Scenario: A test is emptied
- **WHEN** a pull request changes a test so that no test runs `Gear.Load` any more, and nothing else
- **THEN** the job fails, prints both shares and names `Gear.Load`

#### Scenario: Other tests make up for it
- **WHEN** no test runs `Gear.Load` any more and new tests run as many other lines
- **THEN** the job passes and names `Gear.Load`

#### Scenario: Untested code is added
- **WHEN** a pull request adds code to the library that no test runs, and no test
- **THEN** the job fails

### Requirement: Every change says who decided it
The `proposal.md` of a change SHALL hold one line `Origin: evolution` or `Origin: explicit` between its title and its first section, and every commit that is no merge SHALL carry the same choice in one trailer `Change-Origin`. `evolution` SHALL mean that the harness decided the change itself, and `explicit` that a person asked for it, also when an agent wrote it. The harness SHALL write the trailer in every commit it makes of its own fixes, goal steps, tunings, cases, goal records, repairs and abilities.

#### Scenario: A person's change
- **WHEN** a contributor proposes a change that a person asked for
- **THEN** its proposal says `Origin: explicit`
- **AND** its commits end with trailers, one of them `Change-Origin: explicit`

#### Scenario: The harness publishes cases it discovered
- **WHEN** the harness commits discovered cases for a pull request
- **THEN** the commit has the trailer `Change-Origin: evolution`

### Requirement: Continuous integration checks the origin of changes
Every run for a pull request SHALL check the commits that neither its base branch nor the default branch has, and the proposals they add as they are at the pull request's head. It SHALL fail and name each commit and proposal whose origin is missing, given twice or neither of the two values. It SHALL check neither merge commits nor commits whose first parent does not hold the check. On a branch of the harness (`loop-…`) a missing trailer or line SHALL be a warning, since a running harness can be older than this rule.

#### Scenario: Commit without its origin
- **WHEN** a pull request holds a commit without the trailer, made on a commit that has the check
- **THEN** the job `origin` fails and names the commit
- **AND** `gate` fails

#### Scenario: Pull request from before the rule
- **WHEN** a pull request holds commits that were made before the check existed
- **THEN** the job `origin` passes

#### Scenario: Older harness
- **WHEN** a harness that does not know the rule pushes a commit without the trailer to its branch `loop-cases/…`
- **THEN** the job `origin` passes with a warning that names the commit

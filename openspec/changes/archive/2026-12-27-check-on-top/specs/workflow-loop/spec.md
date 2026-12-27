# workflow-loop Specification Delta

## MODIFIED Requirements

### Requirement: Accepted fixes are published as pull requests
With `--pull-requests`, which a resumed loop keeps, the loop SHALL publish its fixes after every thread, whatever the thread's exit status. The fixes to publish SHALL be the merges with a `Merged-Fix` trailer that the branch `HEAD` names has, directly or through a merged branch, and `origin`'s default branch lacks, oldest first, without those reverted on that branch. For each, the loop SHALL commit the fix alone on the default branch's tip, push it as `loop-fix/<thread>/<cluster>` and open a pull request whose first line names the fix and which targets the default branch and holds the hypothesis, the change, the model of each step and the result of the full check, with the captures that still differ and without paths of the machine; the commit's message SHALL hold no text of a model. A step toward a goal SHALL be published the same way, titled with its task, with what the goal's measure still found before and after and how it keeps to the goal's preferences in the place of a hypothesis. It SHALL merge the pull request with a merge commit once the newest `gate` check run of GitHub Actions on its head commit succeeded, and SHALL wait for that at most 60 minutes or until the loop is asked to stop. A failed `gate` SHALL count only once no check of GitHub Actions runs on that commit. A fix SHALL be published only after every earlier one is merged.

A pull request of the repository's own branches that names the fix SHALL be used instead of a new one; a merged one, or a default branch that holds the change already, SHALL count as merged. The loop SHALL NOT merge a pull request whose head is not exactly its fix on a commit of the default branch or that with later commits of the default branch merged, that targets another branch, that changes a file outside `Chummer/`, `Core/` and `fixes/` (for a step toward a goal, also the goal's other folders), whose files under `fixes/` name a path of the machine, that was verified with other changes to `Chummer/` or `Core/` the default branch lacks, that conflicts, or whose `gate` failed, and SHALL NOT reopen or replace one that was closed. Each fix's result and the reason it was not merged SHALL be recorded in the iteration's `publication` in `loop.json`; a failure to publish SHALL be recorded there and logged, SHALL NOT change the loop's status, and SHALL be tried again after the next thread. Without the option nothing SHALL be pushed.

#### Scenario: A fix passes CI
- **WHEN** a thread merges a fix and `gate` succeeds on its pull request
- **THEN** the pull request is merged into the default branch, `loop.json` names it, and the next thread starts

#### Scenario: CI fails
- **WHEN** `gate` fails on the pull request of the first of two fixes
- **THEN** it stays open, the second fix is not published, both reasons are recorded, and the loop goes on

#### Scenario: Interrupted while waiting
- **WHEN** the loop is stopped while it waits for CI and is resumed
- **THEN** it finds the open pull request and opens no other

#### Scenario: Somebody pushed to the branch
- **WHEN** the pull request's head holds a change that is not the loop's fix
- **THEN** the loop does not merge it and records why

#### Scenario: GitHub cannot be reached
- **WHEN** the GitHub CLI is not signed in or the network fails
- **THEN** the failure is logged and recorded, and the fix is published after a later thread

#### Scenario: A step toward a goal
- **WHEN** a thread merges a step that moves code and adapts a test of the app
- **THEN** its pull request names the task and the uses before and after, and is merged once `gate` succeeds

## ADDED Requirements

### Requirement: A fix is merged only as CI checked it

Before the loop merges a fix or a step toward a goal, the default branch SHALL have no change to the compiled folders, the goal's areas or `workflow/goals/` that the commit CI checked lacks. When it has one, the loop SHALL merge the default branch into the pull request's branch, provided that this gives the fix alone on the default branch, and SHALL wait for `gate` on the new commit. A fix that conflicts SHALL NOT be merged. One loop of a machine SHALL merge at a time, from that look to the merge.

#### Scenario: Two goals merge one after the other

- **WHEN** a step of one goal was merged while CI checked a step of another
- **THEN** the second step is built, measured and tested by CI once more together with the first, and merged only when that succeeds

#### Scenario: Only the workflow changed

- **WHEN** the default branch got a change that touches neither the source nor the goals
- **THEN** the fix is merged without a second check

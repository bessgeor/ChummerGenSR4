## ADDED Requirements

### Requirement: Discovered cases are published as pull requests
With `--pull-requests` the loop SHALL, after publishing its fixes, publish the cases of the working tree's `parity/discovery/registry.json` that `origin`'s default branch lacks. An entry SHALL count as lacking when the default branch has no entry of its name or actions for the same source and none of another source admitted later. The cases SHALL be grouped by the discovery that admitted them, the oldest first, and each group SHALL be added to the default branch's registry, its rendered case file and `parity/discovery/attempts.json` in one commit that changes nothing else, pushed as `loop-cases/<discovery>`, with a pull request whose first line names the discovery and which lists each case with its target, what it proved and whether the two apps differ, and the models of the jobs. The attempts of earlier discoveries that admitted nothing SHALL go with it. The loop SHALL merge it as it merges a fix, once `gate` succeeded, and SHALL NOT open the next one, nor the first while a fix's pull request waits for CI, before the one before is merged or was refused. The working tree and the loop's branch SHALL stay as they are.

When the default branch's three files changed since, or `gate` failed and the default branch moved, the loop SHALL put a commit with the merged entries on top of its branch, and SHALL NOT force-push. It SHALL NOT merge a branch that holds a commit the loop did not make of the discovery's cases, and SHALL NOT publish again cases whose pull request was closed or that the default branch lacks after their pull request was merged. The results SHALL be recorded under `cases` in the iteration's `publication` in `loop.json`; a failure SHALL be recorded and logged there, SHALL NOT change the loop's status, and SHALL be tried again after the next thread.

#### Scenario: Two discoveries
- **WHEN** the working tree holds new cases of two discoveries
- **THEN** the older one's pull request is merged before the newer one's is opened, and the default branch then holds the working tree's three files

#### Scenario: CI refuses one
- **WHEN** `gate` fails on the first of two pull requests
- **THEN** it stays open with the reason recorded, the second is published, and the next publication brings the first up to date and tries it again, also when a later discovery has replaced one of its cases

#### Scenario: CI has not ended
- **WHEN** `gate` does not end within 60 minutes or the loop is asked to stop
- **THEN** no further pull request is opened

#### Scenario: A person removed a case
- **WHEN** a merged case is removed from the default branch
- **THEN** the loop does not publish it again and records why

### Requirement: Cases with private data are not published
The loop SHALL keep back a case that holds an absolute path of a machine, an e-mail address, a link or a key, that types the name of the machine or its user, or whose character is not a tracked file under `parity/fixtures/`, and SHALL record each with its reason, without the text itself. The discovery's other cases SHALL be published. CI SHALL fail when the committed registry or attempts hold such a path, address, link or key, when the case file is not the registry's rendering, when an entry's actions hash is wrong, or when a character is missing.

#### Scenario: A typed path
- **WHEN** one of a discovery's cases types a path of the machine into a text box
- **THEN** the others are published without it, and `loop.json` names it with the reason

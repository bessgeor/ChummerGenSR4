## MODIFIED Requirements

### Requirement: Runs are staged in a run-scoped folder with the canonical settings
Each run SHALL create `out/runs/<runId>/` and stage both executables there, each with copies of the canonical `data`, `lang`, `settings`, `sheets` and `export` folders from `bin/`, and with copies of the fixtures. Both staged `settings` folders SHALL also get the settings files of `parity/fixtures/settings/`, before any overlay; one with the name of a canonical settings file SHALL be a setup error. Both executables SHALL load the staged fixture copies. A case whose actions hold `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload` SHALL get one copy of its fixture per side, so that neither side opens a file the other changed; every other case SHALL have one copy for both sides. Nothing the run writes SHALL land outside `out/runs/<runId>/`, except the app's own registry key.

#### Scenario: Committed files are untouched
- **WHEN** a run completes
- **THEN** `git status` shows no change to tracked files

#### Scenario: Saving case
- **WHEN** a case with `saveReload` runs on both sides
- **THEN** the candidate side opens a copy of the repository fixture, not the file the canonical side saved

#### Scenario: A clicking case
- **WHEN** a case whose only acting action is a `click` runs on both sides
- **THEN** each side opens its own copy of the repository fixture

#### Scenario: A fixture with its own settings
- **WHEN** a case's character names `optional-rules.xml`, which is in `parity/fixtures/settings/`
- **THEN** both executables open the character with that settings file

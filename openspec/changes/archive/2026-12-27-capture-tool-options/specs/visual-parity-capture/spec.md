## MODIFIED Requirements

### Requirement: The canonical executable is verified and never modified
Before any case runs, the runner SHALL compute the SHA-256 of the executable given with `--canonical-exe` and compare it with the pinned hash given with `--canonical-sha256`. It SHALL launch only a run-scoped copy whose hash also matches. It SHALL compute both hashes again after the last case. It SHALL NOT write to that executable's folder. Every hash SHALL be recorded in the run summary.

#### Scenario: Hash mismatch before the run
- **WHEN** the canonical executable does not have the pinned hash
- **THEN** the runner exits with the setup error status before launching anything

#### Scenario: Hashes recorded
- **WHEN** a run completes
- **THEN** the summary holds the canonical hash before and after the run for the source file and for the staged copy
- **AND** all four equal the pinned hash

### Requirement: Runs are staged in a run-scoped folder with the canonical settings
Each run SHALL create `out/runs/<runId>/` and stage both executables there, each with copies of the files and folders named with `--support-files` from the canonical executable's folder, and with copies of the fixtures. Both staged `settings` folders SHALL also get the settings files of `parity/fixtures/settings/`, before any overlay; one with the name of a canonical settings file SHALL be a setup error. Both executables SHALL load the staged fixture copies. A case whose actions hold `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload` SHALL get one copy of its fixture per side, so that neither side opens a file the other changed; every other case SHALL have one copy for both sides. Nothing the run writes SHALL land outside `out/runs/<runId>/`, except the app's own registry key. A named file or folder that is missing SHALL be a setup error.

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

### Requirement: Canonical sides can be reused from a capture cache
When the capture runner is given `--canonical-cache <dir>`, it SHALL compute for each case a key over the staged canonical executable's hash, a fingerprint of the staged canonical app folder after the overlay, the fixture's hash, the case name and mode, the expanded actions in order, the capture filter, the timing settings, the screens with each monitor's scale, the system DPI, the OS version and patch level, the cultures, the Windows colour, theme, system colour, font smoothing, window metric, text scale and high contrast settings windows are drawn with, the app's options in the registry key given with `--app-registry-key` (without the values whose names start as `--app-registry-ignored` says) and the hashes of the capture runner's own assemblies. If an entry with that key exists, it SHALL copy the entry's captures into the run, check each copy against the recorded SHA-256, and use the recorded action outcomes instead of launching the canonical executable. Otherwise it SHALL run the canonical side live and, if the side completed, store it under the key without overwriting an existing entry; it SHALL store only after the run's final check that the canonical executable is unchanged and after it has written the results, the coverage and the timing, so a run that ends as a setup error before then stores nothing. A missing or corrupted entry file SHALL be a setup error naming the entry. The candidate side SHALL always run live. The summary SHALL record each side's source (`live` or `cache`), the entry key and the run that stored it, and the cache folder with its hits, misses and stores. The cache folder SHALL be outside the repository or under `out/`. Without the option nothing SHALL be read from or written to a cache.

#### Scenario: Second run with unchanged inputs
- **WHEN** a run with `--canonical-cache <dir>` completes and the same command runs again with nothing changed
- **THEN** the second run does not launch the canonical executable
- **AND** each canonical side in its summary has source `cache` and names the first run
- **AND** its coverage audits the cached sides like live ones

#### Scenario: An input changes
- **WHEN** the case's actions, the fixture, the overlay or the screens differ from the stored run
- **THEN** the key differs and the canonical side runs live

#### Scenario: Corrupted entry
- **WHEN** a cached capture's file no longer has its recorded SHA-256
- **THEN** the run ends with the setup error status naming the entry

#### Scenario: Failed side
- **WHEN** a live canonical side fails
- **THEN** nothing is stored for that case

## ADDED Requirements

### Requirement: The capture runner is told which app it runs
The capture runner SHALL know no app by itself. A run, and a request for the environment's fingerprint, without the options each needs (`--canonical-exe` and `--canonical-sha256` for a run, `--app-registry-key` for both) SHALL be a setup error that names the missing option, before anything is staged or written. `--canonical-sha256` SHALL take 64 lower-case hexadecimal digits and `--support-files` names without a folder. The candidate SHALL be the canonical executable's file name in `out/candidate/bin/` unless `--candidate-exe` names another. `npm run parity` SHALL give the options from the repository's adapter, and one given after it SHALL replace the adapter's.

#### Scenario: A run without the hash
- **WHEN** the capture runner starts without `--canonical-sha256`
- **THEN** it exits with status 3, names the option and creates no run folder

#### Scenario: A support file outside
- **WHEN** `--support-files` holds `../outside`
- **THEN** the command line is a setup error

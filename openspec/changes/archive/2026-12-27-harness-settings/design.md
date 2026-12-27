# Design

## Decisions

- **YAML.** A person edits the file, so it needs comments, which JSON lacks. TOML would do as well.
- **The package `yaml`, not a parser of our own.** It is under ISC, has no dependencies, refuses a key given twice, and was in the lock file already through another package, so the program takes on nothing new. `js-yaml` (MIT) and `smol-toml` (BSD-3-Clause) fit too, but would each add at least one package. The version is pinned like every other.
- **Beside the adapter, not in it.** The adapter holds what is true of the repository the harness works on. These settings are the harness's own and would be the same for another repository.
- **A function reads it, not a module at its start.** Only what needs a setting reads the file, so a mistake in it does not stop commands that use none.
- **Numbers of a job kind add to the default.** An entry names only what differs. A job kind the program does not know is refused, so a misspelt name is no silent default.
- **Out of the loop's reach.** How often the harness looks back on itself is a person's choice. The loop's reach is a list of files, and none of these is on it; the pattern of tests an ability may adjust leaves the new test out.

## What proves it

Fixture tests prove the reading, the defaults, the refusals and the loop's reach. No live run is involved, and the canonical executable is not touched.

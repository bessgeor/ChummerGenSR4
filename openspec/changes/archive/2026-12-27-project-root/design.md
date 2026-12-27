# Design

## Decisions

- **An environment variable, not an option.** The adapter is read while the program's modules load, before any command reads its options, and the loop starts further processes, which inherit the variable. An option would have to be added to each of the commands and passed on by hand.
- **A full path.** A relative one would mean another folder in each process with a working folder of its own.
- **The loop's processes start in the harness's folder**, where Node finds the packages they load. Builds and captures still run in the project's.
- **A setup error while modules load ends the process with 3.** Nothing can catch it later, and Node's own status 1 reads as visual differences.
- **`--self-repair` is refused for now.** Its worktrees, pushes and checkout updates all work in `repositoryRoot`. Splitting them belongs to publishing for each side.

## What proves it

Tests start real commands for a scratch project. That a whole round runs on a project in another folder is not proved here; it is rehearsed before the harness moves. The canonical executable is not touched.

# Design

## The npm package instead of a download of our own

npm already does what a download with a hash check would do: `package-lock.json` holds the package's SHA-512, and
`npm ci` refuses anything else. It puts the files into the harness's own `node_modules`, with the MIT license in them.
The package has no dependencies and no install script. Its installer, which would replace GSD Path skills in the user's
account, is a program of its own that nothing starts.

## Why the files are compared again before use

The lock protects the download, not the files on the disk afterwards. The harness starts jobs that write files, so the
engine's 636 files are compared with one recorded SHA-256 each time the harness opens the engine. This reads 21 MB. A
changed, missing or additional file is a setup error. Python runs with `-B`, so it adds no compiled files.

A new version needs a new fingerprint, which a person or our threads record after reading what changed.

## The environment

- Every variable whose name holds a key, token, secret or password is left out, and so are those that would bill a job
  to another account. `GSD_PATH_JEV` is left out because it sends the change to an outside service.
- Python's own variables (`PYTHONPATH` and the like) are left out, since they could put other code in place of the
  package's.
- `HOME` and `USERPROFILE` name a folder of the harness. GSD Path reads settings from `~/.gsd-path/config.json`, and the
  user's own must not change how a goal is built. Git still reads the user's settings, through `GIT_CONFIG_GLOBAL`.
- The worktrees of the tasks go to a folder the caller names.

A task's model job needs the user's real home for its sign-in. The command that runs a task comes with the next change
and restores it.

## Only named scripts

The caller picks a script from a short list, so the installer and the update check, which goes to the network, cannot be
started by mistake. Later changes add the scripts they need.

## Evidence

Tests on a scratch repository run the real scripts, on Linux and on Windows in CI. A whole goal was built with this
version in the prototypes (closed pull requests 219 and 270), outside this code.

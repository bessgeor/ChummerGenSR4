# Verification

Tested on Linux, Node 22 and Python 3, with `workflow/tests/gsd-path.test.ts`. The same file runs in CI on Windows.

- **One pinned version**: the lock file's hash equals that of the package that was read. The unpacked package is the
  same, file by file, as the copy used in that reading and in the prototypes. A changed, a removed and an added file and
  another version are each refused; a folder without the package says to run `npm ci`.
- **Apart from the account**: a script's environment holds none of the keys and switches it was given. The package's own
  settings script reads a user's `config.json` with the user's environment, and not with the harness's.
- **Failures as they are**: the real `workflow_run.py` refuses a repository without a plan, and the caller gets its
  status 1 and its output. A Python that does not exist and a stopped script are setup errors.
- **Out of the loop's reach**: test over all three reaches.
- After the scripts ran, the package still matches its fingerprint.
- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.

## Not verified

- A whole goal built through this code. The prototypes built one with the same version (closed pull requests 219 and
  270); the build loop is a later change.
- The user's PC. It needs `npm ci` after this is loaded, and nothing calls the engine there yet.

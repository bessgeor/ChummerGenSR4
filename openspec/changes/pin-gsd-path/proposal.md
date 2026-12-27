# Pin GSD Path as the harness's engine

Origin: explicit

## Why

GSD Path 1.7.1 becomes the engine that takes a goal from its intent to its finished build, called as a command-line
tool. It is code of others that starts programs, so the harness must run exactly the version that was read and tried,
and must keep it away from the user's own copy, settings and keys. This is the first of eight changes. Nothing in the
loop calls the engine yet.

## What Changes

- `@opengsd/gsd-path` 1.7.1 (MIT) becomes an npm dependency of `workflow`, at that exact version. The lock file holds
  the hash of the package that was read.
- The harness gets one way to run the engine's scripts. It first compares the installed files with a recorded
  fingerprint, and gives the scripts an environment without keys and with a home folder of the harness's own.
- The loop cannot change this code or its test.

## Impact

- Area: only the harness (`workflow/`). No change to the app, to a prompt or to what judges the work.
- A machine that runs the harness needs `npm ci` once. The engine needs Python 3 and git, on Windows also Git Bash,
  but only when it is called.
- Evidence: tests that run the installed package on Linux and in CI on Windows.

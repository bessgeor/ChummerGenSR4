# Agent guide

This repository holds the app and what the harness knows of it. The harness itself is in [bessgeor/harness](https://github.com/bessgeor/harness), whose `AGENTS.md` describes how it works.

## Canonical executable

- `bin/ChummerGenSR4.exe` is the canonical build and is immutable. Never rebuild, replace, copy over or edit it.
- The app's Release configuration builds `ChummerGenSR4.exe` into `bin/`, so never build it with the default output path. Build it from the harness's folder with `npm run build:candidate -- --project <full path of this folder>`, which writes to `out/candidate/bin/`.
- Before and after any run that launches it, record its SHA-256. Both must equal `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## What lies here

- `Chummer/` (the app), `Core/` (its library) and `tests/` (their tests, `dotnet test tests/AppTests.slnx`).
- `workflow/adapter.json`: what the harness has to know of this app. Only a person changes it. The harness's sample project holds a copy that has to stay equal.
- `workflow/goals/`, `workflow/evals/`, `parity/cases/`, `parity/discovery/`, `parity/inventory/` and `fixes/`: goals, evals, test cases and records. The harness writes most of them.
- `parity/fixtures/characters/`: add a character only after reviewing its content (names, notes, links, images), and declare its mode in the case file.
- `openspec/`: the specs of the app's build and library, and the changes that made them.

## Changes

- One change per pull request, on a branch from `master`.
- Every commit ends with the trailer `Change-Origin: evolution` (the harness decided it itself) or `Change-Origin: explicit` (a person asked for it, also through an agent), in one paragraph with its other trailers. A new `proposal.md` has the same choice as a line `Origin:` between its title and its first section.
- Never copy a line of the harness into the app or of the app into the harness: they have different licenses.

## Continuous integration

- CI fetches the harness at the commit in `workflow/harness-version.json` and plans, builds and checks with it. The harness's loop moves that commit by pull requests of its own; a person can, too.
- `gate` is the one check a merge needs. The label `skip-ci` leaves out everything but the origin of the commits.

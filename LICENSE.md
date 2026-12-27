# Licenses

This repository holds two programs under two licenses, and game content under neither.

## The harness: Apache License 2.0

Copyright 2026 bessgeor

The program that has agents change the app, tests what they did and tunes itself is licensed under the [Apache License, Version 2.0](LICENSES/Apache-2.0.txt). You may use, change and pass it on, commercially too, if you keep the license and copyright notices and say what you changed. It comes without warranty.

It is `workflow/`, `parity/`, `contracts/`, `ci/`, `.github/`, `.run/`, `docs/`, `openspec/`, `fixes/`, `AGENTS.md` and the npm files in the root, except:

- app code or patches of it quoted there, such as those in `workflow/evals/benchmark/`: they stay under the app's license;
- the character and settings files in `parity/fixtures/`, which hold game content (see below);
- the skills and commands in `.agents/` and `.claude/`, which OpenSpec generates and licenses under the MIT License.

The harness starts the app as a separate program and does not contain its code. Some test projects in `parity/tests/` do compile files of `Chummer/` and `Core/` in, so a built copy of those tests may be passed on only under the GNU General Public License, version 3. Their own source is under the Apache License.

## The app: GNU General Public License, version 3

Copyright 2012-2013 Keith Rudolph; copyright later contributors, who are named in the git history

ChummerGen is `Chummer/`, `Core/`, `ChummerGenSR4.sln`, the program in `bin/` and the archives in `base_data/`. Keith Rudolph published it on [Google Code](https://code.google.com/archive/p/chummer) under the GNU GPL v3, as that project's record says, and every change made to it here is under the same [license](LICENSES/GPL-3.0.txt). It comes without warranty.

The app's icons are from the Silk icon set by Mark James, under its own terms.

## Game content

Shadowrun, its names and its game data belong to their owners. Nothing here licenses them to you. This project is unofficial and not endorsed by them.

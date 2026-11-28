# Proposal

## Why

The character model already lives in `Core`, which cannot use Windows Forms, but it is still bound to XML: `Character`, its equipment, improvements, options and data lookups read and write `XmlDocument`, `XmlNode` and `XmlTextWriter` directly, about 1,150 times across the library, and the library targets only `net481`. A model that reads and writes no XML itself, on `netstandard2.0`, can be loaded and tested without the app, its data files or the .NET Framework. That move is too large for one change and has no visual discrepancy to drive it, so it is stated as a goal for `npm run goal`, with checks that decide when it is reached.

## What Changes

- **A closure checker.** `goals/checks/ModelClosure`, a .NET 10 console tool, reads a built assembly with `System.Reflection.Metadata`, collects every type reachable from a root type (base types, interfaces, generic arguments, fields, properties, events, method signatures, and the types and members that method bodies reference), and lists every reachable reference to a type in a forbidden namespace with the member that makes it. `--forbid System.Xml --forbid System.Windows.Forms --forbid System.Drawing --root Chummer.Character` checks the character model. It exits with 0 when nothing forbidden is reachable, 1 when something is (the list on standard output), and 3 when the assembly or root type cannot be read; `--count` prints the number of references as a JSON number on the last line instead.
- **A parity gate.** `goals/checks/parity-verified.mjs` runs `npm start` with the arguments it is given and exits with 0 only when the thread's `outcome.json` concludes `verified_for_scope`; any other outcome or a non-zero workflow exit is 1, with the outcome printed.
- **The goal.** `goals/character-model.json`:
  - objective: `Core` targets `netstandard2.0`, and `Character` and every type reachable from it contain no XML code; reading and writing `.chum` files, printing and game data lookups go through interfaces whose XML implementations live outside that closure; the app behaves as the canonical executable does.
  - gates: `Core` builds for `netstandard2.0`; the closure checker passes for `Chummer.Character` with `System.Xml`, `System.Windows.Forms` and `System.Drawing` forbidden; the candidate builds; the workflow and parity tests pass; a full parity run is `verified_for_scope` (desktop).
  - metric: the closure checker's `--count`, target 0.
  - areas: `Core/**`, `Chummer/**`, `ChummerGenSR4.sln`, `openspec/**`. The checks under `goals/` are outside the areas, so no planned change can weaken them.
- The baseline (every gate's result and the metric on the current source) is recorded in `verification.md`.

Area: tooling (`goals/`) and docs. The Chummer app, `Core` and `bin/` are untouched; they change only when `npm run goal` runs this goal. Evidence: closure checker tests on fixture assemblies, a test of the parity gate with stored outcomes, the baseline assessment, and a live parity run of the gate on the current source with the canonical hash before and after.

## Capabilities

### New Capabilities

- `character-model-goal`: the closure checker, the parity gate and the goal file for an XML-free character model on `netstandard2.0`.

## Impact

- New: `goals/character-model.json`, `goals/checks/ModelClosure/` with its tests, `goals/checks/parity-verified.mjs`; the CI job builds and tests the checker.
- Edited: `AGENTS.md` and `README.md`.

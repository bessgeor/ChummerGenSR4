# Tasks

Each task names the tasks it builds on as `(after: …)`, by number in this list or as `<change>#<number>` for a task of another change; `[desktop]` marks a task that needs a live run on the desktop.

## 1. Capture runner

- [ ] 1.1 Add `answerMessageBox` with `button`, let `click` select a radio button, stage one fixture copy per side for every case with an acting action, and give each failed action a `kind` in `coverage.json`; update both schemas and the generated code. Evidence: hosted parity tests for each action and control type pair of the design's table, a Yes/No message box answered with each button, an answer with no message box open, a radio button, a clicking case whose sides save to separate copies, and each failure kind; `npm run contracts:check` passes.

## 2. Inventory

- [ ] 2.1 Parse code-file methods and follow each binding's calls across the app's sources by name with a visited set; record `opens`, `prompts` and `effects`, code-assigned context menus per tree view, reachable classes with their entries, and unsafe bindings; refuse the generic deferral for a reachable class and update `parity/inventory/scope.json`. Evidence: workflow tests for an effect three calls deep, one in another class, `Close()` on the form, a network call, a menu assigned to tree nodes in code, a reachable dialog, a refused deferral, a binding that opens a deferred class, and the inventory of the app's own source.
- [ ] 2.2 (after: 1.1, 2.1) Make the events an action proves depend on the control type, prove a `contextMenu`'s strip `Opening` and item `Click` instead of the control's bindings, turn provable bindings into per-handler targets, and count the rest out of reach by event and control type. Evidence: workflow tests for a context menu on a button with its own `Click`, a check box toggle proving `CheckedChanged`, a label's `Click` and a main menu item out of reach, and targets for a karma button and a node menu item.

## 3. Discovery

- [ ] 3.1 (after: 2.1) Keep the plan actions as a hand-written list with exclusions checked against the schema, keep `include` in the answer enum, validate acting actions with the type table, menus without accelerators and the window stack with dialogs and message boxes, and bump the prompts to `rank-v3` and `scenario-v2`. Evidence: workflow tests for the vocabulary check failing on an unlisted schema action, an `include` answer as `invalid-plan`, each action on a right and a wrong type, `SplitButton`, `&Sell Item`, a plan that adds gear and returns to the form, and a karma plan answering its confirmation.
- [ ] 3.2 (after: 1.1, 2.2, 3.1) Give a plan `failed-plan` only for the same failure kind at the same action on both sides, write `parity/discovery/attempts.json` after every register step, and select feasible untried targets first. Evidence: workflow tests for a both-sides `no-change`, a candidate-only failure staying `execution-failed` with exit 2, attempts written with no admission, a second discovery picking untried targets, and an infeasible target never counted as untried.

## 4. Loop and evaluation

- [ ] 4.1 (after: 3.2) Make the loop go on while feasible untried targets remain until `--saturation` empty discoveries in a row, and record coverage in `outcome.json` and `loop.json`. Evidence: workflow tests for going on after an empty discovery, converging at saturation, converging with nothing feasible left, a thread without discovery, and the coverage records.
- [ ] 4.2 (after: 3.2) Label scenario records with `yield`, take an eval sample's yield from its own capture (`run --capture`) or from the record when its plan is unchanged, score acting plans in `valid` and `reached`, certify on `yield` refusing unscored samples, and accept `yield` for tuning with `--capture`. Evidence: workflow tests for each yield source, an unscored sample refused by `certify`, and `reached` for an acting gold plan.

## 5. Docs, verification and archive

- [ ] 5.1 (after: 2.2, 4.1, 4.2) Document the actions, validation, targets, reachable and unsafe classes, attempts, saturation and yield in `AGENTS.md` and `README.md`. Evidence: `npm run workflow:typecheck`, `npm run workflow:test`, `npm run parity:test`, `npm run contracts:check` and `npm run openspec:validate` pass (recorded in `verification.md`).
- [ ] 5.2 (after: 5.1) [desktop] Run a discovery live from a green thread until it admits a career scenario that spends karma through its confirmation and a scenario that opens a dialog; record in `verification.md` the canonical hash before and after, the coverage totals and out-of-reach counts before and after, each plan's outcome, execution outcomes apart from visual results, the yield labels, fixture-tested scope apart from live evidence, and what remains unverified.
- [ ] 5.3 (after: 5.2) Archive the change with `openspec archive expand-discovery-reach`. Evidence: `npm run openspec:validate` passes after the archive.

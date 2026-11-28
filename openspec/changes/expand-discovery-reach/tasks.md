# Tasks

Each task names the tasks it builds on as `(after: …)`, by number in this list or as `<change>#<number>` for a task of another change; `[desktop]` marks a task that needs a live run on the desktop.

## 1. Actions

- [ ] 1.1 Derive discovery's plan actions from the case file schema (with `include` as the one documented exclusion), add `control`, `value` and `item` to plans and registry entries, map every plan action to its case file action, add the context menu's events to `actionEvents`, and add the drift test. Evidence: workflow tests for a plan with each new action, the drift test failing on a schema action that discovery neither offers nor excludes, and a context menu proving `Opening` and the item's `Click`.
- [ ] 1.2 (after: 1.1) Validate acting actions against the inventory: the control belongs to the class acted in and its type takes the action, a menu item belongs to the control's menu, value and item texts are bounded, and a failed action is the plan's `failed-plan`. Evidence: workflow tests for each action on a right and a wrong control type, an unknown control, a menu item of another menu, and a plan whose action changes nothing.

## 2. Targets and scope

- [ ] 2.1 (after: 1.1) Add binding targets per handler for every unexercised binding an action raises, keep only events no action raises as out of reach, and bump the prompts to `rank-v3` and `scenario-v2` with the new actions and target kind. Evidence: workflow tests for a `Click` and a `ValueChanged` binding becoming targets, a covered binding dropped, and out-of-reach counts per event.
- [ ] 2.2 (after: 2.1) Record each handler's `opens` and `effects` in the inventory, make deferred classes that active handlers open `reachable` with their entry bindings, refuse the generic "no case opens it" deferral for them, defer unsafe bindings, and update `parity/inventory/scope.json`. Evidence: workflow tests for a handler opening a dialog directly and through a method, a reachable dialog's controls as targets, a refused deferral, an unsafe binding rejected by the validator, and the inventory of the app's own source.

## 3. Attempts and saturation

- [ ] 3.1 (after: 2.1) Record each target's attempts in the registry by source hash and rank untried targets first; make the loop go on while untried targets remain until `--saturation` discoveries in a row admitted nothing, and record coverage in `outcome.json` and `loop.json`. Evidence: workflow tests for selection order with attempts, a loop that goes on after an empty discovery with untried targets, one that converges at saturation, one that converges with no target left, and the coverage records.

## 4. Evaluation

- [ ] 4.1 (after: 3.1) Label scenario records with `yield`, score it for scenario runs, certify on it and accept it as a tuning target. Evidence: workflow tests for the yield of an admitted plan, of a plan that proved only what the registry had, of an abstention, and a certificate on yield.

## 5. Docs, verification and archive

- [ ] 5.1 (after: 1.2, 2.2, 4.1) Document the actions, binding targets, reachable and unsafe classes, attempts, saturation and yield in `AGENTS.md` and `README.md`. Evidence: `npm run workflow:typecheck`, `npm run workflow:test` and `npm run openspec:validate` pass (recorded in `verification.md`).
- [ ] 5.2 (after: 5.1) [desktop] Run a discovery live from a green thread until it admits a scenario with an acting action on a career form and one that opens a dialog; record in `verification.md` the canonical hash before and after, the coverage totals before and after, each plan's outcome, execution outcomes apart from visual results, the yield labels, fixture-tested scope apart from live evidence, and what remains unverified.
- [ ] 5.3 (after: 5.2) Archive the change with `openspec archive expand-discovery-reach`. Evidence: `npm run openspec:validate` passes after the archive.

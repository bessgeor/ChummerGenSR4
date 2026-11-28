## MODIFIED Requirements

### Requirement: Targets come from the baseline's gaps
Discovery SHALL write `targets.json` with one target per group of `unobserved` controls of an active or reachable class that share the chain of tab pages containing them (ID `<Class>/<page>/…` by page control names, or `<Class>/-` for controls on no tab page), one target per tab control of an active class with an unexercised `SelectedIndexChanged`, `Selected`, `Selecting`, `Deselecting` or `Deselected` binding (ID `<Class>.<tabControl>#selection`), and one target per handler of an active or reachable class with at least one unexercised binding whose event a case file action raises (ID `<Class>#<handler>`, listing those bindings and their controls). Controls and bindings that a registry entry recorded for the same source hash proved SHALL count as covered, and a target left with nothing SHALL be dropped. Unexercised bindings of events that no case file action raises SHALL be counted per event as out of reach and SHALL NOT become targets. A thread without targets SHALL conclude without model jobs.

#### Scenario: Controls on one page
- **WHEN** the baseline leaves `lblWeaponAP` and `lblWeaponRC` of `frmCareer`, both inside page `tabWeapons` of page `tabStreetGear`, unobserved
- **THEN** one target `frmCareer/tabStreetGear/tabWeapons` lists both controls

#### Scenario: Proved by the registry
- **WHEN** a registry entry for the current source hash proved every control of a target
- **THEN** that target is not in `targets.json`

#### Scenario: A karma spending button
- **WHEN** the baseline leaves the `Click` binding of `cmdImproveBOD` in `frmCareer`, handled by `cmdImproveBOD_Click`, unexercised
- **THEN** the target `frmCareer#cmdImproveBOD_Click` lists that binding and the control `cmdImproveBOD`

#### Scenario: An event no action raises
- **WHEN** a `MouseDown` binding of an active class is unexercised
- **THEN** it is counted under `MouseDown` as out of reach and is in no target

### Requirement: Plans are validated before they use the lane
A plan SHALL be valid only when its case is a fixture case of the case file; it has at most 24 actions, each a case file action other than `include` and without `optional`, with exactly the fields that action takes; it has one to four captures with unique names matching `^[a-z0-9][a-z0-9-]*$` and ends with a capture; every `selectTab` name is a known tab text of the class acted in (a designer text of one of its tab pages, a `Tab_` string of the English language file, or a page an exercise proof of the baseline names for that class); every `waitFor` label is a designer text of a control of an active or reachable class or a string of the English language file; every `wait` is 0 to 10 000 milliseconds; every `setValue`, `click`, `selectItem` and `contextMenu` names a control of the class acted in (the fixture case's form, or the dialog the plan's last opening action reached) whose type takes that action, and acts on no binding deferred as unsafe; every `contextMenu` item is an item of that control's context menu; and every `setValue` value and `selectItem` item is non-empty and at most 200 characters. Discovery's plan actions SHALL be the case file schema's actions except `include`; a schema action that discovery neither offers nor excludes with a reason SHALL fail the workflow tests. An invalid plan SHALL get the outcome `invalid-plan` with every reason and SHALL NOT be captured. A valid plan whose acting action the capture runner reports as changing nothing SHALL get the outcome `failed-plan` with that action, SHALL be recorded on its target, and SHALL NOT count as an execution failure of the thread's suite.

#### Scenario: Unknown tab
- **WHEN** a build plan selects the tab `Lifestyles`, which no tab page, language string or baseline proof names
- **THEN** the plan is `invalid-plan` with that reason and the capture run does not include it

#### Scenario: Include is not allowed
- **WHEN** a plan contains an `include` action
- **THEN** the plan is `invalid-plan`

#### Scenario: A click on a label
- **WHEN** a plan clicks `lblBOD`, a label of `frmCareer`
- **THEN** the plan is `invalid-plan` because a label does not take `click`

#### Scenario: Acting in a dialog
- **WHEN** a plan clicks `cmdAddGear`, then selects `Commlink` in `cboCategory` of `frmSelectGear`, which `cmdAddGear_Click` opens
- **THEN** the plan is valid and its `selectItem` is checked against `frmSelectGear`'s controls

#### Scenario: An unsafe binding
- **WHEN** a plan clicks a menu item whose handler opens a `SaveFileDialog`
- **THEN** the plan is `invalid-plan` naming the unsafe binding

## ADDED Requirements

### Requirement: Targets are tried in order of what is untried
The registry SHALL record, per source hash, every target a discovery ranked with each attempt's outcome (`admitted`, `no-new-proof`, `invalid-plan`, `failed-plan` or `abstained`). The rank job SHALL see each target's attempts, and selection SHALL take untried targets first by score, then tried targets by score and fewest attempts. `outcome.json` SHALL count the targets that are untried, tried and covered.

#### Scenario: A second discovery
- **WHEN** a discovery tried the five best targets and admitted nothing, and the next thread discovers on the same source
- **THEN** it selects untried targets before any of those five

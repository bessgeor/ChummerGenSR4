## MODIFIED Requirements

### Requirement: The scope declares every class as active or deferred
`parity/inventory/scope.json` SHALL declare every inventoried class exactly once as `active` or `deferred` with a non-empty reason, and SHALL list the events deferred in every class, each with a non-empty reason. A class the scope file does not declare, a declared class the source does not have, an unknown scope value or an empty reason SHALL be a setup error. A deferred class that a handler of an active class opens SHALL be `reachable`, with the opening bindings as its entries, unless its reason names something other than that no case opens it; a reachable class deferred only because no case opens it SHALL be a setup error naming the class and the opening handler. Controls and bindings of a deferred class that is not reachable, bindings of a deferred event, and bindings whose handler has an unsafe effect SHALL be `deferred` with that reason and SHALL NOT count toward the active totals; those of a reachable class SHALL count toward the active totals.

#### Scenario: A new form
- **WHEN** the source gains a form that the scope file does not declare
- **THEN** the inventory fails with a setup error naming the form

#### Scenario: A dialog is deferred
- **WHEN** `frmAbout` is declared `deferred` because nothing in an active class opens it
- **THEN** each of its controls and bindings is `deferred` with that reason in the manifest

#### Scenario: A reachable dialog deferred as unopened
- **WHEN** `frmExpense` is declared `deferred` with the reason that no case opens it and `frmCareer`'s `cmdKarmaGained_Click` opens it
- **THEN** the inventory fails with a setup error naming `frmExpense` and `cmdKarmaGained_Click`

## ADDED Requirements

### Requirement: Handlers record the forms they open and their unsafe effects
For each binding the inventory SHALL record `opens`, the form classes its handler creates with `new`, in its body or in a method of the same class its body calls by name, and `effects`, those of `OpenFileDialog`, `SaveFileDialog`, `FolderBrowserDialog`, `Process.Start`, a print document or preview, and `Application.Exit` that the same code uses. A binding with an effect SHALL be `deferred` with the reason `unsafe: <effect>`.

#### Scenario: A dialog opened through a method
- **WHEN** `cmdAddGear_Click` calls `PickGear()`, and `PickGear` creates a `frmSelectGear`
- **THEN** the binding `frmCreate.cmdAddGear.Click` records `opens: ["frmSelectGear"]`

#### Scenario: Saving to a file
- **WHEN** a menu item's handler creates a `SaveFileDialog`
- **THEN** its binding is `deferred` with the reason `unsafe: SaveFileDialog` and is in no target

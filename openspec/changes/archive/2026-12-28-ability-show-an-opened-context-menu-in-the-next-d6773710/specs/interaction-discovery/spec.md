## MODIFIED Requirements

### Requirement: Targets come from the baseline's gaps
Discovery SHALL write `targets.json` with one target per group of `unobserved` controls of an active or reachable class that share the chain of tab pages containing them (ID `<Class>/<page>/…` by page control names, or `<Class>/-` for controls on no tab page), except that the unobserved context menu and menu items that a shown menu can tell are one target per menu (ID `<Class>/<page>/…#menu-<menu>`, with the pages common to the controls on which the menu can be told, and a text that says a `contextMenu` without item on one of those controls followed by a capture proves it), one target per tab control of an active or reachable class with an unexercised `SelectedIndexChanged`, `Selected`, `Selecting`, `Deselecting` or `Deselected` binding (ID `<Class>.<tabControl>#selection`), and one target per handler of an active or reachable class with at least one provable binding that is unexercised or has an unproved prompt that counts for it (ID `<Class>#<handler>`, listing the unexercised bindings, those unproved prompts and their controls; see the requirement on coverage per prompt). A binding SHALL be provable when its control is not windowless and its control type takes a case file action that proves its event, when its control is an item of a context menu of a control that takes `contextMenu` and no other item of that control's menus has its text (accelerator ampersands left out), or when it is the `Opening` of a menu with such an item or of a menu that a shown menu can tell. The plan vocabulary SHALL mark as capturable each menu that a shown menu can tell. Controls, bindings and prompts that a registry entry recorded for the same source hash proved SHALL count as covered, and a target left with nothing SHALL be dropped. Unexercised bindings that are not provable SHALL be counted as out of reach by event and by control type and SHALL NOT become targets. A thread without targets SHALL conclude without model jobs.

#### Scenario: Controls on one page
- **WHEN** the baseline leaves `lblWeaponAP` and `lblWeaponRC` of `frmCareer`, both inside page `tabWeapons` of page `tabStreetGear`, unobserved
- **THEN** one target `frmCareer/tabStreetGear/tabWeapons` lists both controls

#### Scenario: Proved by the registry
- **WHEN** a registry entry for the current source hash proved every control of a target
- **THEN** that target is not in `targets.json`

#### Scenario: A karma spending button
- **WHEN** the baseline leaves the `Click` binding of the button `cmdImproveBOD` in `frmCareer`, handled by `cmdImproveBOD_Click`, unexercised
- **THEN** the target `frmCareer#cmdImproveBOD_Click` lists that binding and the control `cmdImproveBOD`

#### Scenario: A label's click
- **WHEN** a `Click` binding of a `Label` is unexercised
- **THEN** it is counted out of reach under `Click` and `Label` and is in no target

#### Scenario: A main menu item
- **WHEN** a `Click` binding of a `ToolStripMenuItem` of the main menu is unexercised
- **THEN** it is counted out of reach under `Click` and `ToolStripMenuItem` and is in no target

#### Scenario: A context menu no capture has shown
- **WHEN** the baseline leaves a context menu and its items unobserved and a shown menu can tell the menu
- **THEN** one target `<Class>/<pages>#menu-<menu>` lists them and says how a capture proves them

### Requirement: Plans are validated before they use the lane
A plan SHALL be valid only when its case is a fixture case of the case file; it has at most 24 actions, each a plan action (every case file action but `include`) without `optional`, with every field that action needs and no field it does not take; it has one to four captures with unique names matching `^[a-z0-9][a-z0-9-]*$` and ends with a capture; and every action is valid in one of the windows the plan may act in at that point. The first window SHALL be the case's form class; after an acting action whose binding can open inventoried forms the plan SHALL go on in one of them or in the window it was in, and after a `click` on a button whose designer or handler sets a `DialogResult` or closes its form in the window before it, in another form that the click or the action that opened the dialog can open, or, when the click can show a message box, in the window it was in. An action SHALL be invalid when it acts on an unsafe binding or closes the case's form in any of these windows. In a window: every `selectTab` name SHALL be a known tab text of its class (a designer text of one of its tab pages, a `Tab_` string of the English language file, or a page an exercise proof of the baseline names for that class); every `waitFor` label SHALL be a designer text of a control of an active or reachable class or a string of the English language file; every `wait` SHALL be 0 to 10 000 milliseconds; every `setValue`, `click`, `selectItem` and `contextMenu` SHALL name a control of the class whose declared type, or whose WinForms base type for a type the source declares, takes that action, and SHALL act on no unsafe binding; every `contextMenu` item, when there is one, SHALL be, without `&`, the text of an item of one of the control's context menus; a `contextMenu` without item SHALL name a control with a context menu, SHALL count as acting on the control's focus events and on the `Opening` of each of its menus, and SHALL leave the plan in its window; every `answerMessageBox` SHALL follow an acting action whose binding can show a message box; and every `setValue` value and `selectItem` item SHALL be non-empty and at most 200 characters. The plan actions SHALL be a list of their own with, for each, its fields, needed and optional, its validation and its case file action, and a list of exclusions with reasons; a case file schema action in neither list SHALL fail the workflow tests. An invalid plan SHALL get the outcome `invalid-plan` with every reason and SHALL NOT be captured.

#### Scenario: Unknown tab
- **WHEN** a build plan selects the tab `Lifestyles`, which no tab page, language string or baseline proof names
- **THEN** the plan is `invalid-plan` with that reason and the capture run does not include it

#### Scenario: Include is not allowed
- **WHEN** a plan contains an `include` action
- **THEN** the plan is `invalid-plan`

#### Scenario: A click on a label
- **WHEN** a plan clicks `lblBOD`, a label of `frmCareer`
- **THEN** the plan is `invalid-plan` because a label does not take `click`

#### Scenario: Into a dialog and back
- **WHEN** a plan clicks `cmdAddGear`, selects `Commlink` in `cboCategory`, clicks `cmdOK` of `frmSelectGear` and then selects a tab of `frmCreate`
- **THEN** the `selectItem` is checked against `frmSelectGear` and the `selectTab` against `frmCreate`, and the plan is valid

#### Scenario: A tree whose code can open a dialog
- **WHEN** a plan selects an item of a tree whose code can open a dialog, and then clicks a button of the form that has the tree
- **THEN** the plan is valid

#### Scenario: A confirmation
- **WHEN** a career plan clicks `cmdImproveBOD`, whose code can show a message box, and then answers it with `Yes`
- **THEN** the plan is valid

#### Scenario: An unsafe binding
- **WHEN** a plan clicks a button whose code reaches a `SaveFileDialog`
- **THEN** the plan is `invalid-plan` naming the unsafe binding

#### Scenario: A menu opened to be shown
- **WHEN** a plan performs `contextMenu` without an item on a control with a context menu whose `Opening` is not unsafe
- **THEN** the plan is valid, its case action has no item and the plan goes on in the same window

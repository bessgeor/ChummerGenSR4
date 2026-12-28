# interaction-inventory Specification

## Purpose
Defines the interaction inventory: the forms, user controls, controls and event bindings the app's designer files declare, the scope that marks each class active or deferred with a reason, and the coverage manifest, which counts a control as observed or a binding as exercised only from what the candidate's recorded UI trees prove.

## Requirements

### Requirement: The source inventory lists every form, control and event binding
The inventory SHALL read every WinForms designer file under `Chummer/` and `Core/` that has an `InitializeComponent` method and list each class (form or user control) with its base type, its designer and code files, the instance name it sets, its controls and components (name, type, container, text, translation tag, context menu, designer line) and its event bindings (target control and member, event, handler, the handler's file and line, the binding's designer line), with the ID `<Class>.<target>.<Event>` and `(self)` as the target of the class's own events. Containment SHALL follow `Controls.Add` and the tool strip item lists. An event binding it cannot read, a containment or binding that names an undeclared field, a class without a code file, a handler its code file does not define, a string assignment that is not made of string literals, a string with an escape the parser does not read, or two bindings with the same ID SHALL fail the inventory with the file and line; the inventory SHALL NOT leave such an entry out. `source-inventory.json` SHALL record the SHA-256 of the files it read.

#### Scenario: Binding with its handler
- **WHEN** a designer file declares `cmdAdd`, adds it to `panSkills` and binds `this.cmdAdd.Click += new System.EventHandler(this.cmdAdd_Click);`, and the code file defines `cmdAdd_Click`
- **THEN** the inventory lists control `cmdAdd` in `panSkills` and the interaction `<Class>.cmdAdd.Click` with the handler's file and line

#### Scenario: Handler missing
- **WHEN** a binding names a method that the class's code file does not define
- **THEN** the inventory fails naming the designer file, its line and the handler

#### Scenario: The app's own source
- **WHEN** the inventory reads the repository's `Chummer/` folder
- **THEN** every designer class is listed and every binding's handler is found

### Requirement: The scope declares every class as active or deferred
`parity/inventory/scope.json` SHALL declare every inventoried class exactly once as `active` or `deferred` with a non-empty reason, and SHALL list the events deferred in every class, each with a non-empty reason. A class the scope file does not declare, a declared class the source does not have, an unknown scope value or an empty reason SHALL be a setup error. A deferred class that a provable, safe binding of an active or reachable class opens SHALL be `reachable`, with those bindings as its entries; a reachable class whose reason is only that no case opens it SHALL be a setup error naming the class and an opening binding. Controls and bindings of a deferred class that is not reachable, bindings of a deferred event, and unsafe bindings SHALL be `deferred` with their reason and SHALL NOT count toward the active totals; those of a reachable class SHALL count toward them.

#### Scenario: A new form
- **WHEN** the source gains a form that the scope file does not declare
- **THEN** the inventory fails with a setup error naming the form

#### Scenario: A dialog is deferred
- **WHEN** `frmAbout` is declared `deferred` because nothing in an active class opens it, and no binding of an active class opens it
- **THEN** each of its controls and bindings is `deferred` with that reason in the manifest

#### Scenario: A reachable dialog deferred as unopened
- **WHEN** `frmExpense` is declared `deferred` with the reason that no case opens it and `frmCareer`'s `cmdKarmaGained_Click` opens it
- **THEN** the inventory fails with a setup error naming `frmExpense` and `frmCareer.cmdKarmaGained.Click`

### Requirement: The coverage manifest is built only from proven results
The coverage manifest SHALL list every planned case and capture with the candidate side's outcome in the run's coverage (`observed` for a performed capture, else `failed`, `filtered`, `missing`, `not-run`, `optional-absent` or `skipped-optional`), or `not-captured` when no run read holds the case; every control of an active or reachable class as `observed`, with the case and capture of every recorded tree in which a node matched it or that shows it in a context menu (see the requirement on shown context menus), `windowless` when no tree observed it, its declared type is never a window of its own (a component, a tool strip item, a pop-up menu, a dialog or a grid column) and it is neither a context menu nor a menu item that a shown menu can tell, or `unobserved`; the totals of controls to observe SHALL leave the windowless ones out; every binding of an active or reachable class as `exercised`, with its proofs, `unexercised` or `deferred`; and, per case and capture, the automation IDs that matched no control. A node's control name SHALL be its automation ID when the node is a WinForms window and the ID is not a number, and none otherwise. A node SHALL count only when it is shown: its parent is shown and its bounds overlap those of every WinForms window above it; an element that is not a window and has no rectangle SHALL be shown with its parent. A shown node SHALL match a control when its control name names a control declared in the class whose context it is in; the root and the instances of inventoried classes, recognized by the instance name their designer sets or by a declared control of that class's type, SHALL set the context of their subtree. A tab control SHALL show the page named by its one shown `TabItem` child that has children and a name, and that item SHALL match the tab control's tab page whose designer text is that name when exactly one has it. A binding SHALL be `exercised` only by one of four proofs. A tab proof: a tab control showed a page in two consecutive performed captures of a case, a different one in each, with a performed `selectTab` action and no `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload` action between them; then its `SelectedIndexChanged`, `Selected`, `Selecting`, `Deselecting` and `Deselected` bindings are exercised in that case. An action proof: the candidate side performed a `setValue`, `click` or `selectItem` action on a control, the latest performed capture before it had only `wait` and `waitFor` actions after it up to the action, and that capture's tree matched the control in exactly one class `K`; then the bindings of `K.<control>` to `TextChanged` and `ValueChanged` (for `setValue`), `Click`, and `CheckedChanged` when the control is a check box or radio button (for `click`), or `SelectedIndexChanged`, `SelectedValueChanged` and `AfterSelect` (for `selectItem`) are exercised, with a proof naming the case, the capture and the action with its index. A menu item proof: the candidate side performed a `contextMenu` action with an item on a control that the latest performed capture before it matched in exactly one class `K`, as for an action proof; then, when exactly one item of that control's context menus in `K` has the invoked text, the `Click` binding of that item and the `Opening` binding of its menu are exercised; when more than one has it, no binding is, since the action does not record which menu opened; and no binding of the control itself is. A shown menu proof: see the requirement on shown context menus, which exercises only the menu's `Opening`. An `answerMessageBox` or `saveReload` action SHALL prove no binding. A control's presence in the source SHALL NOT make it observed, and its presence on screen SHALL NOT make its bindings exercised. A performed candidate capture without its tree, a tree for a capture that was not performed or that belongs to another run, a run whose summary records no trees, a case found in two runs or in no plan, a planned capture a run does not plan, or a document that does not match its schema, including one the inventory itself would write, SHALL be a setup error and SHALL NOT be written.

#### Scenario: Control on screen
- **WHEN** the tree of `build-Diego/skills` holds a visible node with automation ID `cmdAddKnowledgeSkill` under the `frmCreate` node, and `frmCreate` declares that control
- **THEN** the control is `observed` with `build-Diego/skills` listed

#### Scenario: Tab change proves the selection event
- **WHEN** `street-gear-lifestyle` shows page `Lifestyle` and `street-gear-armor` shows `Armor` of tab control `tabStreetGearTabs`, with `selectTab:Armor` performed between them
- **THEN** `frmCreate.tabStreetGearTabs.SelectedIndexChanged` is `exercised` in that case

#### Scenario: Value edit proves the change event
- **WHEN** capture `character-info` matched `frmCreate.txtCharacterName` and the next action, `setValue:txtCharacterName`, was performed
- **THEN** `frmCreate.txtCharacterName.TextChanged` is `exercised` with a proof naming the case, `character-info` and the action

#### Scenario: Restart between captures
- **WHEN** a `saveReload` and a `selectTab` lie between a capture showing page `Gear` and one showing `Common`
- **THEN** the tab control's selection bindings get no proof from them

#### Scenario: Action without a capture before it
- **WHEN** a `click` on `cmdOK` follows a `selectItem` with no capture between them
- **THEN** the `click` proves nothing

#### Scenario: Control scrolled out of its panel
- **WHEN** a node with automation ID `lblSkillName` lies below the bounds of the panel window above it
- **THEN** it is neither matched nor unresolved

#### Scenario: Visible button is not exercised
- **WHEN** a button is observed in every capture and no action clicked it
- **THEN** its `Click` binding is `unexercised`

#### Scenario: Missing tree
- **WHEN** a run's candidate side performed capture `skills` and the run has no tree for it
- **THEN** the inventory fails with a setup error naming the run, case and capture

#### Scenario: Failed capture
- **WHEN** the candidate side's `skills` capture failed
- **THEN** that tuple is `failed` and no control is observed from it

#### Scenario: A context menu on a button with its own click
- **WHEN** a capture matched `frmCareer.cmdDeleteGear` and the next action, `contextMenu` on `cmdDeleteGear` with an item of `cmsDeleteGear`, was performed
- **THEN** `cmsDeleteGear`'s `Opening` and that item's `Click` are `exercised`, and `frmCareer.cmdDeleteGear.Click` is not

#### Scenario: An item text two menus of a tree have
- **WHEN** the menus `cmsArmor` and `cmsArmorGear` of `treArmor` each have an item `Notes` and `contextMenu` on `treArmor` with `Notes` was performed
- **THEN** neither item's `Click` and neither menu's `Opening` is `exercised`

#### Scenario: A check box toggle
- **WHEN** a capture matched check box `chkJoinGroup` and the next action, `click` on it, was performed
- **THEN** its `Click` and `CheckedChanged` bindings are `exercised`

### Requirement: The inventory describes the candidate's source
When it reads capture runs, the inventory SHALL describe only the source the candidate was built from: when the compiled-source identity of the working tree's `Chummer/` and `Core/` differs from the one the candidate's build recorded, or none was recorded, it SHALL fail with a setup error. `npm run inventory` SHALL also fail with a setup error when a run's candidate SHA-256 differs from the one the build recorded beside the source identity, or when none was recorded, so its runs must show the candidate that build left.

#### Scenario: Source changed after the build
- **WHEN** a designer file changes after the candidate was built and the inventory reads a capture run
- **THEN** the inventory fails with a setup error asking for a new build

#### Scenario: No runs, no build
- **WHEN** `npm run inventory` runs without `--run` and no candidate was built
- **THEN** it writes both documents with nothing observed and exits with 0

### Requirement: npm run inventory builds the documents from capture runs
`npm run inventory -- --run <folder>...` SHALL write `source-inventory.json` and `coverage-manifest.json` to `--out` (default `out/inventory/<UTC time>/`) from the given capture runs, which must have been made with `--ui-tree`, and SHALL accept `--case-file` and `--scope`. It SHALL exit 0 when the documents are written and 3 for a setup error, and print the manifest's totals. Without `--run`, every tuple SHALL be `not-captured` and every active control that can show as a window `unobserved`.

#### Scenario: Run without trees
- **WHEN** `npm run inventory -- --run <folder>` reads a run made without `--ui-tree`
- **THEN** it exits with 3 naming the run

### Requirement: Bindings record what their code opens, asks and does
For each binding the inventory SHALL follow the calls of its handler to methods defined in `Chummer/` and `Core/`, with no depth limit and each method read once: a call without a receiver or on `this` or `base` resolved by name first in the calling method's class and otherwise in every class that defines a method of that name, a call on any other receiver in every class that defines it, `new <Class>(…)` to that class's constructors, and raising an event a class of the app declares to the methods the code subscribes to it; `InitializeComponent`, which only builds a form's controls and components, SHALL NOT be followed. It SHALL record over the code reached: `opens`, the inventoried form classes it creates; `prompts`, the texts of the `MessageBox.Show` calls it reaches (see the requirement on prompts by language string); and `effects`, those of `OpenFileDialog`, `SaveFileDialog`, `FolderBrowserDialog`, `Process.Start`, `PrintDocument`, `PrintPreviewDialog`, `frmViewer`, `HttpWebRequest`, `WebClient`, `HttpClient`, `Application.Exit`, and `Close()` or `Dispose()` called by the main form or a form the code makes its MDI child on its own instance, or on the main form's MDI children; a dialog that closes itself has no effect. A binding with an effect SHALL be unsafe with the reason `unsafe: <effect>`, and a binding that opens a class that is deferred and not reachable SHALL be unsafe with the reason `unsafe: opens <class>`. The inventory SHALL also record, per tree view, the context menus that designer lines assign to it and that its class's code assigns to tree nodes (to the class's only tree view, or to each of them when it has several).

#### Scenario: An effect three calls away
- **WHEN** `tsbSave_Click` calls `mnuFileSave_Click`, which calls `SaveCharacter`, which calls `SaveCharacterAs`, which creates a `SaveFileDialog`
- **THEN** the binding `frmCareer.tsbSave.Click` is unsafe with the reason `unsafe: SaveFileDialog`

#### Scenario: An effect in another class
- **WHEN** `tsbPrint_Click` calls `Print` on a view model whose `Print` creates a `frmViewer`
- **THEN** the binding is unsafe with the reason `unsafe: frmViewer`

#### Scenario: Closing the form under test
- **WHEN** `mnuFileClose_Click` calls `this.Close()`
- **THEN** its binding is unsafe with the reason `unsafe: Close`

#### Scenario: Menus assigned to tree nodes
- **WHEN** `frmCareer.cs` assigns `cmsQuality` to the `ContextMenuStrip` of nodes it adds, and `frmCareer` has several tree views
- **THEN** each of its tree views' context menus include `cmsQuality`, and a plan that opens it on a tree whose nodes do not carry it fails the same way on both sides

### Requirement: Bindings record their prompts by language string
For each `MessageBox.Show` a binding's code reaches, the inventory SHALL record the English language string it shows when its text is a `LanguageManager` string, and the literal text otherwise. A text passed as a parameter SHALL be each argument the reached calls pass for it, and a name the method assigns SHALL be each text assigned to it. `.Replace(…)` calls on a name or a language string fill its placeholders and SHALL NOT change which text it is. A text joined with `+` SHALL read its parts in order, with `{…}` standing for each part the code computes, and what the method adds to the name with `+=` SHALL stand as one `{…}` after the text the name starts with, with the added language strings among the prompt's keys. A text whose language strings and literals before the additions hold no letter or digit SHALL be recorded without a text. A prompt the code reaches only through calls by a name that several classes define, other than a method of the calling class, a constructor or the subscribers of an event, SHALL be recorded as ambiguous. A prompt whose string key, added ones included, the English language file does not hold SHALL fail the inventory naming the key and the method.

#### Scenario: Karma prompts
- **WHEN** `cmdImproveBOD_Click` can show `Message_NotEnoughKarma` and the karma expense confirmation
- **THEN** its binding records both prompts with their English texts

#### Scenario: A message with added lines
- **WHEN** `mnuSpecialCyberzombie_Click` starts its message with `Message_CyberzombieRequirements`, adds `Message_CyberzombieRequirementsEssence` with `+=` and shows it
- **THEN** its prompt is the requirements string followed by any text, with both keys

#### Scenario: A load message of another class
- **WHEN** a handler calls `Load` on an XML document and two classes of the app define a `Load` that shows a message box
- **THEN** those prompts are recorded as ambiguous

### Requirement: A shown context menu counts for the menu it can be told to be
The inventory SHALL record the name a context menu's window answers with, which is its automation ID: the `Name` its designer gives it, which may differ from its field name, or an empty one when its designer creates it in a container, whose site has no name; an inventory without it SHALL stay readable and identify no menu. A performed `contextMenu` action without item SHALL prove only when the latest performed capture before it matched the control in exactly one class, the first performed capture after it, with only `wait` and `waitFor` between, holds a shown menu in its tree, and that menu can be told among the control's menus: for a window with a name, the one menu with that name, or, among several with it, the one that alone holds every shown item; for a window without one, the one menu without a name whose items are exactly the shown ones, where for a tree view no other menu of the class without a name may have the same items. Then the menu, and each of its items whose text no other item of the menu has and exactly one shown item has, SHALL be `observed` in that capture, and the menu's `Opening` SHALL be `exercised`; no item's `Click` and no binding of the control SHALL be. A shown menu is a `ControlType.Menu` node under the root of the tree, whatever the class of its window. A capture with a shown menu SHALL observe nothing else and SHALL compare nothing another action or tab selection did. A menu that cannot be told, one in a window that is not a WinForms one included, SHALL prove nothing. The coverage SHALL count such a menu or item only when that capture matched, and SHALL name a menu or item that no shown menu can tell as out of reach for that reason.

#### Scenario: A menu with a shared window name
- **WHEN** `treArmor` opens menus that share the name `cmsWeapon` and the shown items are all held by one of them only
- **THEN** that menu and its items are `observed` and its `Opening` is `exercised`

#### Scenario: Two menus fit
- **WHEN** two menus of the control have the window's name and both hold every shown item
- **THEN** nothing is observed or exercised from the capture

#### Scenario: A menu of Windows over a capture
- **WHEN** a `click` is followed by a `contextMenu` without item that opens a text box's own menu, and then by a capture
- **THEN** nothing is observed from that capture and the `click` gets no proof from it

#### Scenario: A menu window without a name
- **WHEN** the tree's menu node has an empty automation ID and its items are all and only those of one menu `treArmor` can open
- **THEN** that menu and its items are `observed` and its `Opening` is `exercised`

#### Scenario: Menus without a name that hold the same items
- **WHEN** a tree view shows a menu without a name whose only item `Notes` is also the only item of another such menu of the class
- **THEN** nothing is observed or exercised from the capture

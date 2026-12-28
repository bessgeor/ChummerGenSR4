# Show an opened context menu in the next capture and tell which it is

Origin: evolution

## Why

The coverage goal counts things that no case of the loop could reach. What the program could not do:

```text
A case cannot open a context menu and leave it open for a capture, and nothing tells which of a
control's menus opened. So no picture ever shows a ContextMenuStrip or its items, and a menu's
Opening is counted only when an item text happens to be unique among all the control's menus.

This is the largest group out of reach that one reviewable change can bring:
- Controls: 412 are listed under "It has no window of its own that a capture could show, such as a
menu item." The change brings 152 of them: 49 context menus of frmCareer and frmCreate and 103 of
their top-level items.
- Actions: 38 are listed under "a case cannot do it: Opening". The change brings 17 of them.

The cause is in the inventory and in the app:
- Every tree view lists all node menus of its class as `nodeMenus` (33 in frmCareer, 31 in
frmCreate), because the code gives menus to nodes, not to trees.
- `contextMenu` presses the menu key, invokes the first item with the text and closes the menu. Its
record says nothing about the menu.
- The designer `Name` of a menu, which is what its window is called, is often not its field name. In
frmCareer eight menus are named "cmsWeapon", four "cmsGearLocation", three "cmsCyberwareGear", and
two each "cmsWeaponAccessory", "cmsWeaponMod", "cmsCyberware" and "contextMenuStrip1". The inventory
does not record these names.
```

## What Changes

```text
`contextMenu` without `item` now opens a control's menu, reads and pictures it, closes it with
nothing invoked, and shows it in the next capture.

**The change**
- **Case and contract:** the new form is recorded as `contextMenu:<control>`. `contextMenu` with
`item` behaves as before. The schema descriptions and examples say so.
- **Capture:** the menu is drawn over the next capture, and its tree gets a `ControlType.Menu` node
with its items for that capture only. The action fails if no menu opens, it cannot be pictured, or
it stays on screen. The capture fails if another window became active.
- **Inventory and coverage:** the designer parser records each context menu's window name. It is
empty for menus created in a container, as the app's are. Such a menu is told by its items. All of
them must be shown, and on a tree view no other unnamed menu of the class may have the same ones. A
menu that cannot be told proves nothing and is reported as out of reach for that reason.
- **Discovery:** plans, the registry, the job schema, targets and vocabulary can use the new form.
- **Tests and specs:** `workflow/tests/context-menu-pictures.test.ts`, `MenuCaptureTests.cs`,
`ShownMenuTests.cs` and three spec files.

**It covers less than the pull request said**
The figures of 49 menus and 17 `Opening` bindings relied on window names that neither real app
gives. These are my counts from reading the designer files, not from running the code:
- **Menus:** 33 can be told, with about 97 top-level items. These are the 25 split-button menus,
plus `cmsGear`, `cmsVehicleWeapon`, `cmsLifestyleNotes` and `cmsAdvancedLifestyle` in both forms.
- **Not told:** menus holding only `Notes`, only `Rename Location` or only `Add as Plugin` cannot be
told apart on a tree view. Neither can some pairs with identical items.
- **`Opening`:** I expect only the two `cmsVehicleWeapon` bindings to become newly provable. The
planned 17 belong to menus that cannot be told.
- **Ammo menus:** they are told only while the weapon's burst counts give the same item texts as the
designer file.

**What this revision answers**
- **Failing window test:** it expected a menu created in a container to have no window name, but on
.NET 10 the window answered `cmsWeapon`. The app runs on .NET Framework 4.8.1, where both real apps
gave no name. The test is now `A_menu_whose_window_has_no_name_is_shown_without_one` and uses a menu
with neither a container nor a `Name`. It also checks that the WinForms window path was taken.
Comments and one spec scenario now say the container behaviour is .NET Framework's.
- **CI `lines`:** the sample in the workflow test uses made-up field and window names.
- **Empty automation ID on the real apps:** menus are now told by their items, as described above.

I had no way to run code here, so neither the tests nor the `lines` check has been run on this
revision.
```

## Capabilities

- `interaction-discovery`: see `specs/interaction-discovery/spec.md`.
- `interaction-inventory`: see `specs/interaction-inventory/spec.md`.
- `visual-parity-capture`: see `specs/visual-parity-capture/spec.md`.

## Impact

- `contracts/examples/parity-cases.example.json`
- `contracts/generated/csharp/ParityCases.g.cs`
- `contracts/generated/csharp/UiTree.g.cs`
- `contracts/schemas/parity-cases.schema.json`
- `contracts/schemas/parity-ui-tree.schema.json`
- `parity/src/Parity.Capture/Execution/SideExecutor.cs`
- `parity/src/Parity.Capture/Interop/NativeMethods.cs`
- `parity/src/Parity.Capture/Timing/TimedAppSession.cs`
- `parity/src/Parity.Capture/Ui/AppSession.cs`
- `parity/src/Parity.Capture/Ui/ControlActions.cs`
- `parity/src/Parity.Capture/Ui/IAppSession.cs`
- `parity/src/Parity.Capture/Ui/IContextMenu.cs`
- `parity/src/Parity.Capture/Ui/SessionMenu.cs`
- `parity/src/Parity.Capture/Ui/UiaContextMenu.cs`
- `parity/src/Parity.Capture/Ui/Win32HoverWindows.cs`
- `parity/src/Parity.Capture/Ui/WinFormsName.cs`
- `parity/src/Parity.Cases/ActionExpander.cs`
- `parity/src/Parity.Cases/ParityCase.cs`
- `parity/src/Parity.Cases/ShowContextMenuAction.cs`
- `parity/tests/Parity.Hosted.Tests/ShownMenuTests.cs`
- `parity/tests/Parity.Tests/Fakes/FakeControlAccess.cs`
- `parity/tests/Parity.Tests/Fakes/ScriptedUiDriver.cs`
- `parity/tests/Parity.Tests/MenuCaptureTests.cs`
- `workflow/src/coverage/screen-coverage.ts`
- `workflow/src/discovery/job-schemas.ts`
- `workflow/src/discovery/plan-validator.ts`
- `workflow/src/discovery/plan-vocabulary.ts`
- `workflow/src/discovery/registry-document.ts`
- `workflow/src/discovery/targets.ts`
- `workflow/src/inventory/coverage-manifest.ts`
- `workflow/src/inventory/designer-parser.ts`
- `workflow/src/inventory/reach.ts`
- `workflow/src/inventory/source-inventory-document.ts`
- `workflow/src/inventory/tree-matching.ts`
- `workflow/tests/context-menu-pictures.test.ts`

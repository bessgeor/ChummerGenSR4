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
A `contextMenu` action may now leave out `item`. It opens the control's menu, reads and pictures it,
closes it without invoking anything, and shows it in the next capture.

**Fixed since the review**
- `ParityCase.Acts` now includes `ShowContextMenuAction`, so a case that only shows menus still gets
its own character copy per side. The existing staging requirement stays true. `MenuCaptureTests`
asserts it.
- A shown menu that is still on screen after Escape now fails the action. `UiaContextMenu` watches
the window for up to 2 s after the settle, and the picture is disposed on failure. There is a new
test for this, a fake member, and matching spec text and a scenario.

**The whole change**
- **Case and schemas:** the new form is recorded as `contextMenu:<control>`. The schema descriptions
and an example cover it.
- **Capture:** the menu's picture is drawn over the next capture, and that capture's tree ends with
the menu and its items. Any other action except `wait` and `waitFor` forgets the menu. A capture
fails if another window became active.
- **Inventory:** it records each menu's designer window name and identifies a shown menu by that
name. Menus sharing a name are told apart by their item texts.
- **Manifest and coverage:** an identified menu and its unambiguous items count as observed, and its
`Opening` as exercised. Menus that cannot be told apart get their own out-of-reach reason.
- **Discovery:** each menu that can be told gets its own target. Plans and the registry accept
`contextMenu` without `item`, and the vocabulary marks which menus a capture can tell.
- **Tests and specs:** new TypeScript, unit and hosted tests, and spec deltas for inventory,
discovery and capture.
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
- `parity/src/Parity.Capture/Timing/TimedAppSession.cs`
- `parity/src/Parity.Capture/Ui/AppSession.cs`
- `parity/src/Parity.Capture/Ui/ControlActions.cs`
- `parity/src/Parity.Capture/Ui/IAppSession.cs`
- `parity/src/Parity.Capture/Ui/IContextMenu.cs`
- `parity/src/Parity.Capture/Ui/SessionMenu.cs`
- `parity/src/Parity.Capture/Ui/UiaContextMenu.cs`
- `parity/src/Parity.Capture/Ui/Win32HoverWindows.cs`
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

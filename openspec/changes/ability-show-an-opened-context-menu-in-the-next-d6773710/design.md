# Design

The plan it was written from:

```text
Contracts: in contracts/schemas/parity-cases.schema.json change only the text that describes
contextMenu: `item` may be left out; then the menu is opened, checked to have opened, and shown by
the next capture, after which it is gone. The schema requires only `type`, so no rule changes. Add
such an action to the matching file in contracts/examples. In
contracts/schemas/parity-ui-tree.schema.json extend the description: after a contextMenu without
item the tree ends with the menu as a node under the root (controlType ControlType.Menu,
automationId as the app reports for the menu window, its class name and bounds) followed by its
items as its children (ControlType.MenuItem, name without accelerators, enabled, bounds). No field
is added; do not write contracts/generated.
Parity.Cases: add a record for the new form (control only) whose Describe gives
`contextMenu:<control>` with no `=`. Keep ContextMenuAction and its text unchanged. In
ActionExpander a contextMenu with control and without item maps to the new record, and one with item
maps as today; every other field rule stays.
Parity.Capture, the menu: IContextMenu gains the opened window's automation ID, its class name and
screen bounds, its items in order (name without accelerators, enabled, bounds), and its picture as
the window paints itself. Take the picture as Win32HoverWindows takes a tooltip's, and only once two
pictures are equal (StillPicture). UiaContextMenu reads these from the element that WaitForMenu
already finds. ControlActions gets a method that opens the menu through
IControlAccess.OpenContextMenu, reads and pictures it, closes it with Escape and settles. A menu
that does not open fails as no-menu as today; a picture that cannot be taken fails the action.
Parity.Capture, the session: add a class beside SessionHover that holds the pictured menu until the
next capture. That capture draws the menu over the window's picture with TooltipPicture.Compose at
the menu's screen place, and fails as no-change when another window became active since.
DescribeTree appends the menu node and its item nodes for that capture only. Any other action except
wait and waitFor drops the pending menu, and a hover and a pending menu end each other. IAppSession
gets an overload `ContextMenu(string control)`; AppSession implements it. TimedAppSession measures
it under the existing ContextMenu operation, so the timing contract does not change. SideExecutor
performs the new record through the overload. Keep every existing member and record string as it is.
Inventory, the name: designer-parser.ts reads `this.<field>.Name = "<text>";` of a ContextMenuStrip
into an optional `windowName` of the control in source-inventory-document.ts. It is optional so
stored inventories stay readable; an inventory without it identifies no menu. Make sure a stored
inventory of the same source is built again, the way the change that added `tooltips` handled it.
Inventory, identity in reach.ts: add one function that names the menu a control opened from what a
tree shows. The candidates are `menusOf(control)` whose `windowName` equals the node's automation
ID; an empty automation ID identifies nothing. One such candidate is the menu. Among several, a
candidate fits when every shown item name is the text without accelerators of one of its top-level
items, and the menu is identified only when exactly one fits. Add a second function that says
whether a menu can be told at all: some control of the class lists it, and on that control no other
candidate has the same window name and all of its item texts. A top-level item can be told when its
menu can and its text is unique within that menu. `isProvable` additionally accepts the Opening of a
menu that can be told. Check with the thread's inventory that no binding made provable this way
opens a deferred class.
Inventory, tree-matching.ts and coverage-manifest.ts: matchTree counts nothing for a
ControlType.Menu node under the root with a WinForms class name, nor for its children, so its ID is
not reported as unresolved. Add a helper that returns the shown menu's ID and item names. In the
manifest, a performed `contextMenu:<control>` (no `=`) proves something only when the capture before
it (waits aside) matched the control in exactly one class and the capture right after it (waits
aside) holds a menu node the identity function resolves. Then that capture is where the menu control
and each told item with exactly one node of its name are seen, and `<Class>.<menu>` Opening gets an
action proof. A capture with a menu over it is treated like one with a tooltip: it shows no other
control, proves no tab change and compares no other action. Menus and items that can be told get the
status unobserved instead of windowless; all others keep windowless. Trees without a menu node and
records with `=` mean what they meant.
Coverage: in screen-coverage.ts a menu or item that can be told has no blocker and counts only
through `seenIn` with a matching compared capture, as every control does. A context menu or
top-level item that cannot be told gets a blocker that says so (it cannot be told from another menu
that opens on the same control, or no control lists it) instead of the no-window reason. Submenu
items, main-menu items and other windowless types keep the existing reason. No goal, exception or
scope file changes.
Discovery, plan and registry: in plan-validator.ts `contextMenu` takes control and optionally item.
Add the notion of an optional field to the plan action entry instead of loosening the check for
other actions. Without item the control must have a menu; the raised bindings are the focus events
and the Opening of each of its menus; an unsafe one forbids the plan; the state stays in the same
window. The case action then has no item. In registry-document.ts the stored contextMenu action
allows a missing item; entries with one stay valid. In job-schemas.ts extend the description carried
by the answer schema, as `hoverDescription` does, and leave the versioned prompt texts alone. The
text says: contextMenu with item null opens the menu and the next capture shows it; follow it
directly with a capture; that capture proves the menu, its items and its Opening only; on a tree
view first select a node that has the wanted menu.
Discovery, targets and vocabulary: in targets.ts unobserved menus and their items do not join the
page group of their class. Each menu gets its own `controls` target `<Class>/<pages of its
anchors>#menu-<menu>`, holding the menu and its unobserved told items, the pages of the controls
that list it, and a `proof` text like the one tooltips targets carry. Opening bindings that became
provable go to their handler target, and the outOfReach counts fall by them. In plan-vocabulary.ts
each menu entry gets an optional flag, present when a capture can tell it, so a job sees from
vocabulary.json which menus are worth opening. Check every place that reads a target's kind, ID or
`proof` (context building, covered-by-registry, state lists).
Existing tests and fakes: FakeMenu and ScriptedUiDriver get the new members. A test that says a
contextMenu without item is refused, that a ContextMenuStrip is always windowless, or that a menu's
Opening is out of reach without a unique item text may be changed only in that statement. Keep the
change well under 3000 lines: no submenus, no main menu, no new case field, no item invoked by menu
name.
```

Its reason:

```text
Evidence, all read and nothing run:
- `tree-matching.ts` puts ContextMenuStrip and ToolStripMenuItem in `windowlessTypes`, and
`screen-coverage.ts` blocks every windowless control with `noWindow`.
- `reach.ts` `isProvable` allows a menu's Opening only through `menuItemsByText`, which needs a text
unique among all menus of the control.
- `ControlActions.ContextMenu` and `UiaContextMenu` never read the opened window's automation ID and
never keep the menu up. `ActionExpander` refuses a contextMenu without `item`.
- The thread's suite already opens the split buttons' menus with an item (cmdAddArmor,
cmdAddLifestyle, cmdAddWeapon, cmdAddCyberware, cmdAddVehicle), so the menu key opens them and the
designer texts are what the menus show.
- The manifest reads the candidate's tree, and the inventory is built from the candidate's source,
so the recorded window name and the reported one come from the same designer line.

The tooltips group (329) in the stored coverage is stale. The merged hover ability is in the source
from schema to discovery, so hover is not proposed again.

How the 169 items were chosen, from the designer files and the stored inventory:
- A menu the designer assigns to a split button is that button's only candidate: 16 in frmCareer, 9
in frmCreate.
- A tree-node menu counts when its window name is its own among the tree's candidates, or when its
item texts fit no other candidate of that name. cmsArmor, cmsGear, cmsMartialArts, cmsVehicle and
cmsWeapon are told apart this way although all are named "cmsWeapon".
- Left out because they cannot be told: cmsArmorGear, cmsVehicleGear, cmsVehicleWeapon, the four
location menus, the three "cmsCyberwareGear" menus, both accessory menus and both weapon-mod menus.
Also left out: cmsGearPlugin and the two undo menus, which no control lists, and the four burst
items whose text the code computes from the weapon.

Why this ability and not another:
- **Keys on trees and search boxes** (36 KeyDown, 10 KeyUp), **double-click** (26) and
**mouse-down** (45) are sound but each brings far fewer items.
- **Invoking an item whose text several menus share** (about 74 Click) needs the same menu identity.
It follows this change cheaply but is left out to keep it reviewable.
- **Main-menu items and the dialogs only they open** (frmOptions with 251 controls and others) are
not taken now. Their scope reasons say "no case opens it", only a person changes the scope file, and
several of those items save, print or close.

One thing could not be checked by reading and the trial must settle it: that UI Automation reports a
ContextMenuStrip window's `Name` as automation ID on the rebuilt app. If it does not, nothing is
counted falsely; the gain is nil and the trial says so.
```

What its tests show:

```text
**workflow/tests/context-menu-pictures.test.ts** (no network, model or desktop; runs on Linux), with
small inline inventories and trees:
1. The designer parser records a menu's `windowName`, including one that differs from its field
name, and an inventory without the field still parses.
2. Identity:
- a window name of its own identifies the menu, also when a shown item text differs from the
designer's;
- a shared name with item texts that fit one candidate identifies it;
- a shared name with texts that fit two candidates identifies nothing;
- an empty automation ID identifies nothing;
- a name no candidate has identifies nothing.
3. Manifest:
- a performed `contextMenu:<control>` between a capture that matched the control and a capture whose
tree ends with the menu node makes the menu and its told items observed in that capture and the
menu's Opening exercised;
- an item whose shown name differs from its text is not observed;
- that capture shows no other control and gives no proof to another action or a tab change;
- a failed action, a missing capture before, or an unidentified menu proves nothing;
- a stored tree without menu nodes and a `contextMenu:<control>=<item>` record give the same
manifest as before.
4. Coverage: a told menu has no blocker and is covered only when its capture is a matching compared
one; an untold menu has the new reason; a main-menu item keeps the old one.
5. Targets and vocabulary: one `controls` target per menu with pages and proof; Opening provable
only for told menus; the flag in the vocabulary.
6. Plan: contextMenu without item is valid on a control with menus, refused on one without,
forbidden when an Opening is unsafe, and becomes a case action without item. A registry action with
and without item parses.

**parity/tests/Parity.Tests/MenuCaptureTests.cs** (class MenuCaptureTests, no window, no input; new
fakes under Fakes/):
- The expander maps a contextMenu without item to the new record and still maps one with item as
before.
- The record text is `contextMenu:<control>`.
- SideExecutor performs it through the scripted driver.
- The control action reads the menu, pictures it and closes it; a menu that does not open fails as
no-menu.
- The pending menu is drawn over the next capture at the right place, described as nodes for that
capture only, dropped by any other acting action, and fails the capture when another window became
active.

**parity/tests/Parity.Hosted.Tests/ShownMenuTests.cs** (class ShownMenuTests, own form):
- A tree node with a ContextMenuStrip whose `Name` differs from its field. The real control access
opens it with the menu key, reports that `Name` as automation ID with the item names, yields a
non-empty picture, and leaves no menu window open afterwards.
```

## MODIFIED Requirements

### Requirement: Context menus open without the pointer
A `contextMenu` action SHALL name a `control` and MAY name an `item`. It SHALL focus the control and press the context menu key, so that WinForms shows the menu of a tree view's selected node or of the control, and wait for the menu, which is the process's visible top-level window other than the active window that holds menu items. With an `item` it SHALL invoke the menu item whose name, without accelerator ampersands, is `item`. Without an `item` it SHALL read the menu window's class and, as its automation ID, the `Name` a WinForms window answers `WM_GETCONTROLNAME` with (of another window, the automation ID UI Automation reports), its bounds, the name, enabled state and bounds of each of its own items that is on screen, and its picture, taken once two in a row are the same; close the menu with nothing invoked; and keep what it read for the next capture. That capture SHALL draw the menu's picture over the active window's picture where the menu stood, and its recorded UI tree SHALL hold, under the root, a `ControlType.Menu` node with the menu window's automation ID and class, with a `ControlType.MenuItem` node for each item under it. Any other action but `wait` and `waitFor` SHALL forget a menu that no capture has shown, and a capture SHALL fail when another window became active since the menu opened. The action SHALL fail when no menu opens within 5 s, the menu has no such item, the menu cannot be read or pictured, or a menu opened without an `item` is still on screen after it was closed, and SHALL close a menu it opened without invoking anything when it fails. It SHALL NOT move the pointer.

#### Scenario: Plugin added from the gear tree
- **WHEN** a case selects a gear item in `treGear` and performs `contextMenu` with item `Add as Plugin`
- **THEN** the gear selection dialog is the active window

#### Scenario: Missing menu item
- **WHEN** the menu that opens has no item named `item`
- **THEN** the action is `failed` listing the items the menu has
- **AND** no menu stays open

#### Scenario: A shown menu
- **WHEN** a case performs `contextMenu` on `treQualities` without an `item` and then captures
- **THEN** the picture shows the window with the menu drawn over it, the tree holds the menu and its items, no item was invoked and no menu stays open

#### Scenario: A shown menu without a name
- **WHEN** the WinForms menu window of a `contextMenu` without an `item` gives no name, as one a .NET Framework app creates in a container
- **THEN** the menu is shown by the next capture with an empty automation ID in its tree

#### Scenario: A shown menu that does not close
- **WHEN** the menu of a `contextMenu` without an `item` is still on screen after it was closed
- **THEN** the action is `failed`

#### Scenario: No menu to show
- **WHEN** a case performs `contextMenu` without an `item` on a control that opens no menu
- **THEN** the action is `failed`

#### Scenario: An action before the capture
- **WHEN** a `click` follows a `contextMenu` without an `item` and then a capture is taken
- **THEN** the capture shows no menu

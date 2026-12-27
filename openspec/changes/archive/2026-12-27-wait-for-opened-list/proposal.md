# Wait for the items of an opened combo box

Origin: explicit

## Why

`selectItem` opens a combo box whose items are not visible while it is closed, and then looked for the item exactly
once. Windows can take a moment to show the opened list, so a correct item was sometimes reported as missing. The window
test `SelectItem_selects_an_item(ComboBox)` failed in CI this way, on master too.

## What Changes

- After opening a combo box, `selectItem` looks for the item until it shows, for at most 2 s.

## Impact

- `UiaControlAccess.FindItem` in the capture tool, so the next run retakes every case's pictures.
- An item that is really missing from a combo box fails the action 2 s later than before.

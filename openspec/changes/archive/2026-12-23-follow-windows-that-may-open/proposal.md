## Why

A scenario plan is checked in the window it acts in. The check took every form a binding's code can open as open. Selecting an item in a tree can reach the code of ten dialogs that it hardly ever opens, so the next click on the form was refused because "the dialog has no such control". In the first seven discovery rounds 12 of 70 plans were refused, all for this reason, and most were the ones that press a Delete button and answer its message box.

## What Changes

- After an action that can open a form, a plan may go on in that form or in the one before it. After a click that closes a dialog but can also show a message box, it may go on in either as well. It may also go on in the next form the code opens once a dialog closes.
- An unsafe binding, and a click that closes the case's form, are still refused in any of these windows.

## Capabilities

### Modified Capabilities
- `interaction-discovery`: the window a plan acts in becomes the windows it may act in.

## Impact

`workflow/src/discovery/plan-validator.ts`. A plan that is wrong about the window now fails in both apps and is recorded as `failed-plan`.

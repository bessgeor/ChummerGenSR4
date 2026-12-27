# Compile a change of the program before its review

## Why

The job that writes a repair or an ability runs no command, so it cannot tell whether its change compiles. The program compiled the change only after the review job had approved it, and the window tests of an ability only after its trial on the desktop. A change with a compiler error so cost a paid review, and with an error in a window test also a trial and a turn on the desktop lane, before anybody learned of it.

## What Changes

- After the rules and the generated code, and before the review, the program compiles the change: TypeScript always, and with C# the parity tools with their tests and window tests.
- What does not compile goes back to the developer with the messages.
- The checks after the review stay as they are.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what happens before a review.

## Impact

- `workflow/src/self/self-checks.ts`, `self-work.ts`.

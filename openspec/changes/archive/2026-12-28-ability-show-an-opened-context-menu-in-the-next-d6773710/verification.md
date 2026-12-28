# Verification

The loop checked the change before it committed this:

- The program compiles with it.
- The new tests (`parity/tests/Parity.Tests/MenuCaptureTests.cs`, `workflow/tests/context-menu-pictures.test.ts`) pass with the change and not without it.
- The changed capture tool used the ability on both real apps: every action succeeded, the original app looked different after it, and the unchanged tool did not pass the same trial:

```text
{
"case": "career-Skull Carver - career",
"actions": [
{
"type": "selectItem",
"control": "treQualities",
"item": "Adept"
},
{
"type": "contextMenu",
"control": "treQualities"
},
{
"type": "selectTab",
"name": "Street Gear"
},
{
"type": "waitFor",
"label": "Selected Lifestyles"
},
{
"type": "contextMenu",
"control": "cmdAddLifestyle"
},
{
"type": "selectTab",
"name": "Armor"
},
{
"type": "waitFor",
"label": "Selected Armor"
},
{
"type": "selectItem",
"control": "treArmor",
"item": "Form-Fitting Full-Body Suit"
},
{
"type": "capture",
"name": "before"
},
{
"type": "contextMenu",
"control": "treArmor"
},
{
"type": "capture",
"name": "after"
}
]
}
```

- Both apps looked the same in that trial.
- Its window tests passed on the loop's machine.
- Revised for CI refused b2b8892 and a reviewer's comment.
- A reviewer approved it after 3 revisions.
- Found the cause: claude-fable-5-2.
- Wrote the change and its test: claude-sonnet-5-6.
- Reviewed it: claude-opus-5-6.

## Unverified

- All other tests: CI runs them on the pull request.
- The ability in the loop's own cases: its next runs are the first.

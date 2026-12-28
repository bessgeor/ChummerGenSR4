# Verification

The loop checked the change before it committed this:

- The program compiles with it.
- The new tests (`workflow/tests/rank-verdicts.test.ts`) fail on the source as it was and pass with the change.
- By the loop's own word the code that judges its work gets neutral.
- A reviewer approved it after 1 revision.
- Found the cause: claude-fable-5-2.
- Wrote the change and its test: claude-sonnet-5-6.
- Reviewed it: claude-opus-5-6.

## Unverified

- All other tests: CI runs them on the pull request.
- Whether it solves the finding: the loop's later work is held against the target.

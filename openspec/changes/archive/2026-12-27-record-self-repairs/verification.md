# Verification

## Tests

- `fix-changes.test.ts`, `fix-promotion.test.ts` and `self-program-repository.test.ts`: pass, with the real OpenSpec CLI on Linux.
- `self-repair.test.ts`: 24 pass, 0 fail. A whole repair with the real CLI and git, and stand-ins for the models and GitHub, ends as one merged commit with the code, the test and the archived change; a cause that names the machine is left out.
- `ability-growth.test.ts` and `app-names.test.ts`: 31 pass, 0 fail.
- `npm run workflow:typecheck` passes, `npm run ci:test`: 44 pass, `node ci/app-lines.mjs`: no line of the app's code.

## Unverified

- A repair by real models on the loop's PC. None has been needed since the harness could make one.

# Verification

## Tests

Run on Linux after the last change of the code:

- `ability-growth.test.ts`: 31 pass, 0 fail. In one test an ability goes from its plan to its pull request with the real OpenSpec CLI and git, and stand-ins for the models, the desktop and GitHub. A changed spec, a missing text and a modified requirement that does not exist each go back to the developer, only the sound one is reviewed, and the pushed commit passes the rules of CI's job `proposal`.
- `self-repair.test.ts`, `self-program-repository.test.ts`, `beside-round.test.ts`, `fix-changes.test.ts`, `fix-promotion.test.ts` and `app-names.test.ts`: 55 pass, 0 fail. A proposal without text for the specs says so in its change.
- `npm run workflow:typecheck` passes, `npm run ci:test`: 44 pass, `node ci/app-lines.mjs`: no line of the app's code.

## Unverified

- An ability or a proposal by real models on the loop's PC, and what the text adds to its cost.
- A CLI that cannot run: no test makes it fail that way. The code ends the work as it does when the machine cannot compile.

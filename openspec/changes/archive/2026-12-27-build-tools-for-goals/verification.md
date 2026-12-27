# Verification

Checked on Linux on December 27, 2026:

- The program compiles (`npm run workflow:typecheck`).
- `build-tool.test.ts`: 9 tests pass. With scripted agents and a real git repository they show the pull request that comes out, what the plan refuses, a review that objects, an interruption, a pull request that could not be opened, one try after a closed proposal, and that only runs after the merge count toward the target.
- The affected tests pass: `ability-growth` and `self-repair` 55; `retro-success`, `retro-job`, `dashboard` and `app-names` with `build-tool` 53; `due-retro`, `beside-round`, `retro-tasks` and `retro-costs` with three of the former 73.
- `npm run openspec:validate` passes.

## Unverified

- All other tests: CI runs them on Windows.
- The prompts with real models: no tool was planned, written or reviewed by one yet.
- The running loop on the PC. The first tool it builds is the first real one.
- Whether a tool improves its number: only later runs of the loop can show that.

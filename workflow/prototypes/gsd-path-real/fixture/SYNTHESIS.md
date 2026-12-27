# Synthesis

<!-- Written by the decider role. The planner treats Decisions as settled. -->

The calendar source was ruled by the user, see User rulings.

## Settled

- Dependencies — none, runtime or development; this rules out a Temporal polyfill (INTENT.md § Scope: out, § Constraints)
- Start-up — plain `node`, no flags; dropping this rule alone would not help, since the flagged Temporal on 22.24.0 lacks `yearOfWeek` (INTENT.md § Constraints; evidence-stack.md § the flagged Temporal on Node 22 gives the ISO week but not the week's year)
- Input format — plain comma split, no quoted fields, notes keep their commas (INTENT.md § Scope: out, § Current state)
- `tally total` order — sorted by project name, code changes and README stays (INTENT.md § Current state, ruling fix-code)
- Bad rows — refuse the whole log, one stderr line per bad row, no totals, exit 2 (INTENT.md SC4, N4)
- Rounding — once, on the sum, half up on the decimal value, two decimals (INTENT.md E7, N5)
- Budget bands — `near` from exactly 80 % through exactly 100 %, `over` above 100 % (INTENT.md SC3, E4)
- Code shape — ES modules, pure functions with I/O in `src/cli.js`, `node:test` tests in `test/*.test.js` (evidence-codebase.md § Map)

## Decisions

### Hours arithmetic

- **Decision**: Keep each validated hours string, parse it to a BigInt at a decimal scale, add exactly at a common scale, never pass through Number.
- **Runner-up**: Sum Numbers and format with `Intl.NumberFormat`; lost because it passes the E7 examples yet differs from exact half up in 8986 of 998001 tested pairs.
- **Evidence**: evidence-pitfalls.md § BigInt fixed-point from the source strings gives exact sums and half-up rounding; § Intl.NumberFormat on a float sum is still wrong; § the current code sums binary Numbers
- **Confidence**: high

### Two-decimal output

- **Decision**: One shared function rounds the exact sum to integer cents (add half, then divide) and builds the text from the cents. All commands use it.
- **Runner-up**: Pass the exact decimal string to `Intl.NumberFormat`; correct, but lost because it still needs the exact string built first and adds formatter options to get right.
- **Evidence**: evidence-pitfalls.md § BigInt fixed-point from the source strings gives exact sums and half-up rounding; § Intl.NumberFormat formats a decimal string exactly
- **Confidence**: high

### Budget comparison

- **Decision**: Compare unrounded exact integers at a common scale: `over` is `used > budget`, else `near` is `used*10n >= budget*8n`, else `ok`.
- **Runner-up**: Compare the rounded hours; lost because it hides a real overrun such as 100.001 of 100, which N3 forbids. Float comparison also fails E4.
- **Evidence**: evidence-pitfalls.md § float budget comparisons misclassify the exact boundaries
- **Confidence**: high

### Reading budget values

- **Decision**: `JSON.parse`, then feed `String(value)` to the same strict decimal parser as hours; a value that does not match (exponent form, non-number) is an error.
- **Runner-up**: The reviver's `context.source`; keeps the original text, but lost because it was not checked on older 22.x.
- **Evidence**: evidence-pitfalls.md § budgets.json values arrive as binary Numbers
- **Confidence**: medium

### Hours validation

- **Decision**: Accept only `^\d+(\.\d+)?$` with a non-zero value, checked on the string.
- **Runner-up**: `Number()` plus a finite and positive check; lost because it accepts `0x10` and `1e3`, which are not plain decimals.
- **Evidence**: evidence-pitfalls.md § Number() is too lenient to validate the strings fed to the exact parser; evidence-codebase.md § invalid or missing hours are not rejected
- **Confidence**: high

### CRLF logs

- **Decision**: Treat CRLF as a line ending: strip one trailing `\r` per line before splitting fields.
- **Runner-up**: Refuse such rows; lost because `Number("1.5\r")` is accepted today, so logs whose hours are the last field would stop working.
- **Evidence**: evidence-pitfalls.md § Number() is too lenient to validate the strings fed to the exact parser
- **Confidence**: medium

### Unreadable input files

- **Decision**: A log or budgets file that cannot be read or parsed gives one stderr line and exit 2.
- **Runner-up**: Leave the uncaught error; lost because it exits 1, which SC3 reserves for a project over budget.
- **Evidence**: evidence-codebase.md § an unreadable file produces a stack trace
- **Confidence**: medium

### Calendar source

- **Decision**: One pure function in `src/week.js` gives the ISO week and its year from a `YYYY-MM-DD` string with the UTC functions of `Date`; the same module checks that a date is a real day by building it and comparing the parts.
- **Runner-up**: Node 26 with `Temporal`; lost because the user cannot move from Node 22 yet.
- **Evidence**: evidence-stack.md § Node 22.24.0 has no Temporal without a flag; § Node 26 is the release that enables Temporal by default
- **Confidence**: high

## For the planner

- **Wave-1 blockers**:
  - The week function: E1's three dates, every day from 2000 to 2050 against a second method, and refusal of impossible days such as 2026-02-30.
- **Walking skeleton**: `tally week` on a valid log: parse with line numbers, exact sums per week and project, sorted TAB lines with two decimals. Then add formats, budget and the rest.
- **Pitfalls → tasks**:
  - Float loss starts in `parseEntries`, not at printing → parsing and summing task changes both `src/entries.js` and `src/total.js`.
  - Passing 1.005 and 0.1 + 0.2 does not prove rounding → arithmetic task also tests 0.003 + 0.022 → `0.03` and 1.00499999999999999999 → `1.00`.
  - Blank lines are filtered and the header is dropped before mapping → validation task takes line numbers from the original file.
  - Existing CLI test expects `3.5` and `0.75`, and SC5 makes the former `3.50` → `total` task updates that test.
  - `test/sample.csv` is already in name order → `total` task tests an unsorted log.
  - ISO week year differs from calendar year at year ends → `week` task keys on the week's year, tested with E1.
  - Boundaries fail in floats → `budget` task tests 0.1 + 0.2 of 0.3 (`near`), 0.7 + 0.1 of 1 (`near`) and 100.001 of 100 (`over`).
  - Input has no quoting but output does → format task escapes only as E3 names.

## User rulings

- Calendar source for ISO weeks → option 2: keep Node 22 without flags; a small hand-written ISO week function on the UTC functions of `Date` is allowed, tested against E1 and against every day from 2000 to 2050 with a second, independent method. "I can't move to 26 yet, and a test over all days is better than trust."

## Still unknown

- [RESEARCH] Temporal in Node 22 — answered: no; the user ruled, see User rulings.
- [RESEARCH] Decimal half-up rounding without a dependency — answered: see Hours arithmetic.
- Whether an older or later 22.x release differs from 22.24.0 on Temporal — not run, no backport found; accept risk (matters only for option 2, which does not use Temporal).
- A budget of zero (percentages undefined; E5 says unused is `ok`) — not in INTENT.md; accept risk, planner states the behaviour in the task.
- An empty project name — SC4 names only date and hours; accept risk, not refused.
- Budgets with more than 15 significant digits lose precision in `JSON.parse` — accept risk.

# Verification

Host: Windows 10 Pro 22H2, Node 22.17.0. No screenshot was taken and no model job ran for this change.

## Tests

| Command | Result |
|---|---|
| `context.test.ts`, `fix-priors.test.ts`, `discovery-plans.test.ts` | 22 tests, 22 passed |
| `context.test.ts` with the source change taken out | 9 tests, 2 failed: the sealing of an `answerMessageBox` action and the comparison with the contract's fields |
| `npm run workflow:typecheck` | exit 0 |
| `npm run openspec:validate` | 20 passed, 0 failed |

The complete workflow suite was not run locally; the pull request's CI runs it.

## The recorded run

The run that stopped with `Unrecognized key: "button"` had captured and compared 134 cases and triaged 3 clusters. `DiagnosisService.prepare` of this change, on that run's triage, case file, reports and recorded candidate source, sealed all 3 contexts into a scratch folder; the scenarios of one of them hold message box actions. The source snapshot matched the recorded candidate. `bin/ChummerGenSR4.exe` has its pinned SHA-256 `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## Unverified

Resuming the stopped run through its operator command, and the model jobs that follow the sealed contexts.

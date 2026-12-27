# Verification

| Requirement | Evidence |
|---|---|
| Tooling debt goes to a person as a pull request | `publish-debt.test.ts` with a real git repository and a GitHub kept in memory: the branch, its files, the commit's origin, the limit of three, trials and other exits left out, the refused merge, a try that was cut short |
| Debt that holds something private stays on the machine | The same test: a path is cut out, an item that names the machine is left out and counted |
| A retro knows what became of earlier debt | The same test for an approved, a deleted and a refused item, and `retro-job.test.ts` for what the next retro reads |

On December 27, 2026 the changes made from three of the trial's real retros passed `npm run openspec:validate`: ten items. Two others were left out by the check for private texts. The dashboard's new line was looked at in a browser with one of these retros.

The type check and the affected tests passed on Linux.

## Not verified

- A pull request opened by the loop on GitHub, and CI on it. The first one shows both.
- Whether a retro heeds what was decided.

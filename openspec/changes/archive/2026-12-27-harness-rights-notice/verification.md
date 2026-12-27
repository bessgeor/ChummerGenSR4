# Verification

- The GPL's text: compared word by word with SPDX's copy (`spdx-license-list` 6.12.0), quotation marks and the copyright sign aside. One link differs: the last paragraph points to `gnu.org/licenses/why-not-lgpl.html`, SPDX's copy to the same page under `philosophy/`.
- Every path `LICENSE.md` names exists.
- The app's license: the record of the original project in Google Code's archive holds `"license":"gpl3"`, as read by the author of the earlier draft (pull request 202); not read again here.
- The first commits to `workflow/`, `parity/` and `contracts/` are of September 30 and October 1, 2026, and `ci/` is newer, so 2026 is the harness's year.
- App files in the harness: `node ci/app-lines.mjs` finds no line of the app outside the benchmark and no project under `parity/` that links it.
- `npm run ci:test` (44 tests) and `npm run openspec:validate` pass. `ci/ownership.json` counts `LICENSE.md` and `LICENSES/` as the project's.
- The owner approved the notice and gave the name in the copyright line, on December 27, 2026.
- Not verified: the legal reading. No lawyer has looked at it. The app was neither built nor started.

# Verification

- License texts: compared word by word with SPDX's copies. Apache 2.0 is the same; the GPL v3 differs only in the style of its quotation marks.
- Every path `LICENSE.md` names exists.
- The app's license: the record of the original project in Google Code's archive (`google-code-archive/v2/code.google.com/chummer/project.json`) holds `"license":"gpl3"`. No commit of this repository added a license file for the app, and its GitHub export (`Arkeas/chummer`) has none.
- Authors: `git log` over `workflow/`, `parity/`, `contracts/` and `ci/` names only bessgeor (428 commits) and Claude (78).
- Dependencies: the licenses in `package-lock.json` are MIT, ISC, BSD, Apache 2.0, BlueOak and Unlicense, or offer one of them as a choice; `khroma`, which names none there, is MIT by its readme. The NuGet packages give MIT or Apache 2.0, except two that name no license expression: `Tesseract.Data.English` (its own license file, not read) and Microsoft's reference assemblies (a link).
- App files in the harness: `Parity.Tests` and `Parity.Hosted.Tests` compile files of `Chummer/` in or reference `Core/`; no other project does. A search for diffs and copied code found the benchmark's patch of the app.
- `npm run openspec:validate` passes.
- Not verified: the legal reading. No lawyer has looked at it.

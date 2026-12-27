# Design

## Context

- The app: Google Code's record of the original project (`chummer`, 2012) gives its license as `gpl3`. Neither its GitHub export nor the forks since carry a license file. Keith Rudolph and five others wrote it before this fork.
- The harness: every commit to its folders is by bessgeor or by Claude working for them. Its code starts the app as a separate program. Only `Parity.Tests` and `Parity.Hosted.Tests` compile app files in, and `workflow/evals/benchmark/` quotes a patch of the app.
- The harness's npm and NuGet packages are under MIT, ISC, BSD, Apache 2.0, BlueOak or similar permissive licenses. None is under the GPL, LGPL or AGPL.

## Decisions

- **Apache 2.0 for the harness.** It allows commercial use, also inside closed projects, grants the contributors' patents and leaves the copyright holder free to sell the harness or publish later versions differently. The GPL v3 accepts Apache 2.0 code, so the tests that compile app files in stay lawful to pass on.
  - MIT: as open, but without a patent grant.
  - GPL v3 or AGPL v3: anyone who passes on a changed harness must publish it, which protects a later sale better, but others avoid it in commercial work.
  - Functional Source License: forbids competing products for two years, then becomes Apache 2.0. It is not open source, and its limit conflicts with the GPL in the tests that compile app files in.
  - No license: keeps every choice open, and nobody may use the harness.
- **Two license texts in `LICENSES/` and one map.** A single `LICENSE` in the root would claim one license for both programs.

## Risks

- A published version stays under its license for good. Later versions can be licensed differently, as long as other people's contributions allow it.
- How far copyright protects code that agents wrote is unsettled. That weakens any license which forbids something, and Apache 2.0 forbids little.
- That the app's license is the GPL v3 rests on Google Code's record, since the code itself names none.

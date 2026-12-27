# Design

## Context

- Google Code's record of the original project (`chummer`, 2012) gives its license as `gpl3`. No file of this repository said so.
- The harness starts the app as a separate program. Only `Parity.Tests` and `Parity.Hosted.Tests` compile app files in, and a few files quote lines of the app.

## Decisions

- **All rights reserved, not a license.** Reserving gives nothing away, and any license can follow. A published license can't be taken back for the versions it covers.
- **The harness is everything that is not listed as the app's.** A new file is then the harness's unless the list says otherwise.
- **The two mixed test projects are not put under the GPL as a whole.** That would license the tests of the harness's own tools too, for good. Only the tests of the app's code are the app's. The notice says what follows for a built copy, which holds both.
- **The GPL's text stands in `LICENSES/`.** A single `LICENSE` in the root would claim one license for both programs.

## Risks

- This is a reading of the licenses by an agent, not by a lawyer.
- That the app's license is the GPL v3 rests on Google Code's record, since the code itself names none.

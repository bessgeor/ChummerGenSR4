# Design

## Context

- Google Code's record of the original project (`chummer`, 2012) gives its license as `gpl3`. No file of this repository said so.
- The harness starts the app as a separate program. No project of it links the app since the app's tests moved to `tests/`, and only the benchmark quotes a patch of the app.

## Decisions

- **All rights reserved, not a license.** Reserving gives nothing away, and any license can follow. A published license can't be taken back for the versions it covers.
- **The harness is everything that is not listed as the app's.** A new file is then the harness's unless the list says otherwise.
- **The GPL's text stands in `LICENSES/`.** A single `LICENSE` in the root would claim one license for both programs.

## Risks

- This is a reading of the licenses by an agent, not by a lawyer.
- That the app's license is the GPL v3 rests on Google Code's record, since the code itself names none.

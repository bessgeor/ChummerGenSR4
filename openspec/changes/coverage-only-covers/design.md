# Design

## Decisions

- **The copy of the original takes the build's place.** The capture runner compares two apps. A thread that only covers puts a copy of the original in `out/candidate/bin/`, so capture, compare, inventory and discovery work as they are and the capture tool does not change. The canonical file is only read; `Parity.ModelReach` changes the copy. Every picture of the copy is compared with one of the original, so a copy that behaved otherwise would show and would not count.
- **Two runs, not one.** The original's picture comes from the canonical cache once it is stored. The copy's run gives the UI tree and the methods, and shows that the case does the same twice. A case that does not is no use for a later comparison, so it does not count. It runs once more, both sides live, before that is said.
- **Members are matched by name.** The library was split from the original, so most members have the same name and parameters. One whose parameters changed type is matched by its name when each side has exactly one such member left. Nothing else is guessed: such a member counts as one that only the build has.
- **Nothing is handed over by a list.** The waiting goal's threads capture the whole suite with the build, as every thread does, and diagnose and repair what differs. The comparison before the first step runs every case in the instrumented build and names each one that is not alike. So a case that was never compared cannot be missed, whoever added it.
- **The two records.** `coverage-met.json` says that the cases cover enough, `coverage-compared.json` that a build was like the original in them. Both name the goal file's hash, so a changed goal is measured and compared again.
- **The goal starts one thread later.** The thread that meets the coverage goal captured no build, so it ends, and the next one builds and compares.

## What proves it

Fixture tests prove the routing, the counting, the matching of members and the comparison. Making the copy, building the library and listing both was run on Linux with the real files. Only a live run on Windows proves that the copy starts and shows what the original shows.

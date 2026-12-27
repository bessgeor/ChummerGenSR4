# Verification

- The affected tests of the workflow and of CI's scripts, the type check and `npm run openspec:validate` pass on Linux. The C# test compiles there and runs in CI.
- The real source lists 2,778 controls, 1,284 actions, 184 messages and 329 tooltips that the goal counts. With made-up ways that share them out over all 641 stored cases the check passes in four seconds, so every control these cases use is in the source.
- Three planted changes each failed it: a renamed text box in one form (the box and its three events), a renamed button in one form (the button and its click), and a removed stored case (the case and everything it was declared for).
- `bin/ChummerGenSR4.exe` is unchanged.
- Not tried: ways from a real thread, as the coverage goal was not met yet.

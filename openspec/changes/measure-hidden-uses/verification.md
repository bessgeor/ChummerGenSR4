# Verification

- `Parity.ModelClosure.Tests`: 41 pass, with planted models that hold a control or XML type as `object`, in a list, behind `IDisposable`, through `dynamic`, by member name, by `Activator`, by `DynamicInvoke`, and behind an interface directly, through a helper and through a type in between. What the framework prescribes and what the model hands out is no finding.
- The real library, built on Linux from master with the app beside it, has 803 uses in 52 of 97 types instead of 755 in 46. The 48 new ones are 44 members that name `ITreeNodeView`, which the app fills with tree nodes of the screen, and 4 places that take in an `object`. None is late-bound. Without the allowed interfaces it would be 840. The names of Windows Forms and drawing types in the model stay at 0.
- `workflow/tests/goal*.test.ts`, `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- Not seen: an `Action` that a window gives the model looks like any other notification.

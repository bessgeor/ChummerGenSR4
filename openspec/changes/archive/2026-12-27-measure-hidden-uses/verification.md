# Verification

- `Parity.ModelClosure.Tests`: 39 pass, with planted models that hold a control or XML type as `object`, in a list, behind `IDisposable`, through `dynamic`, by member name, by `Activator`, by `DynamicInvoke`, and behind an interface directly, through a helper and through a type in between. What the framework prescribes and what the model hands out is no finding.
- The real library, built on Linux from master with the app beside it, has 840 uses in 54 of 97 types instead of 755 in 46. The 85 new ones are 44 uses of `ITreeNodeView`, which the app fills with tree nodes of the screen, 37 of five other types with screen code behind them, and 4 places that take in an `object`. None is late-bound. The names of Windows Forms and drawing types in the model stay at 0.
- `workflow/tests/goal*.test.ts`, `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- Not seen: an `Action` that a window gives the model looks like any other notification.

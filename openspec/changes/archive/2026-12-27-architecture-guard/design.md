# Design

- **The tool that measures the goal guards it.** `Parity.ModelClosure` takes about a second. ArchUnitNET and NetArchTest were tried on this library: they miss uses in strings and behind untyped values, so they could pass what the goal forbids.
- **It builds nothing of its own.** The job `dotnet` has built the app and the tools already.
- **It fails closed.** The record holds the hash of the goal's file. Passing over a record that no longer fits would let any edit of the file, also of a note, end the guard unseen. A deleted record is one line in a pull request that a person sees.
- **It runs only once a record exists**, since the job needs the harness's packages for it.
- **The audit is not repeated.** It is a model's job, and CI has no model.
- **Coverage is guarded elsewhere.** Whether an item is still covered shows only when cases run on the released app, which CI cannot do.
- **What the loop does when its fix breaks a met goal** is a change of its own. Until then the fix's pull request stays open with a failed `gate`, as with any failed check.

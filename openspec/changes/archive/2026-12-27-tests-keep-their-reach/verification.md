# Verification

- `npm run ci:test` and `npm run openspec:validate` pass on Linux.
- A trial on CI's Windows machine (closed pull request 233) measured two commits with coverlet 10.1.1. The tests reach 297 of the library's 1,953 methods, the same number and names on both sides. Without `ImprovementManagerTests.cs` they reach 274, and the job was refused with the 23 methods by name.
- The whole step took 75 seconds the first time and 42 the second.
- The rule for methods that take other parameters came after the trial and is covered by `app-reach.test.mjs`.

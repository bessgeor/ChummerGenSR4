# Verification

- `npm run ci:test` and `npm run openspec:validate` pass on Linux.
- A trial on CI's Windows machine (closed pull request 233) measured two commits with coverlet 10.1.1. The tests reach 297 of the library's 1,953 methods, the same number and names on both sides. Without `ImprovementManagerTests.cs` they reach 274, and the job was refused with the 23 methods by name.
- The whole step took 75 seconds the first time and 42 the second.
- The rule was a check method by method then. The person chose the share of code lines afterwards, which a second trial on that machine tried: with a comment added to a test the share stayed at 17.511 % (4,076 of 23,277 lines) and the step passed in 50 seconds. Without `ImprovementManagerTests.cs` it was 15.908 %, and the step failed in 71 seconds and named the 23 methods.

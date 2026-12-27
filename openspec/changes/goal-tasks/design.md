# Design

- **The planner fills fields, and the loop writes the file.** A model that wrote the file itself could miss the format, and the loop needs the tests as data anyway.
- **"Interface contract" is always "None".** GSD Path's checker refuses a contract that only one task has, and we plan one task at a time. The planner gets a field for it once it plans several tasks that build on each other.
- **A test is its method, not its display name.** The results file names both. Rows of a theory have one method, which counts only when all rows passed.
- **The name stays, the text may change.** Frozen text would block refactoring, since tests must follow renamed code. So a machine keeps the name, and the reviewer judges the text.
- **What a person took away binds nobody.** The first test run of a thread shows which named tests are still there. Without that, a test that a person removed would block every later step.
- **GSD Path is not a dependency of the harness here.** CI fetches the one version, checks its content by hash and runs one script of it on a scratch repository. Installing it on the machine that runs the harness is a later decision of the person.
- **A plan does not have to show that its tests fail before the change.** A preparatory task may pin down what the app does today. Whether a test shows anything is asked of the challenger and the reviewer.

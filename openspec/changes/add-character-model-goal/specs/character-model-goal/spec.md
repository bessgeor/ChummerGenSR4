## ADDED Requirements

### Requirement: The closure checker lists every forbidden reference reachable from a root type
`goals/checks/ModelClosure` SHALL read a built assembly, collect the types reachable from `--root` through base types, interfaces, generic arguments, fields, properties, events, method signatures and the types and members referenced by method bodies, among the types the assembly defines, and list each reachable reference to a type whose namespace is or starts with a `--forbid` namespace, with the type and member that make it. It SHALL exit with 0 when there is none, 1 when there is any, and 3 when the assembly cannot be read or the root type is not in it. With `--count` it SHALL print the number of references as a JSON number on its last line and exit with 0, or with 3 as above.

#### Scenario: A reference only in a method body
- **WHEN** a type reachable from the root calls `XmlDocument.Load` in a method body and nowhere else names an XML type
- **THEN** the checker exits with 1 and lists that method as the reference

#### Scenario: A type outside the closure
- **WHEN** a type of the assembly uses `XmlNode` but no type reachable from the root references it
- **THEN** the checker exits with 0

#### Scenario: Missing root type
- **WHEN** `--root Chummer.Character` names a type the assembly does not define
- **THEN** the checker exits with 3 naming the type, and `--count` prints no number

### Requirement: The parity gate passes only for a verified run
`goals/checks/parity-verified.mjs` SHALL run `npm start` with its arguments and exit with 0 only when the workflow exits with 0 and the thread's `outcome.json` concludes `verified_for_scope`. Any other conclusion, a missing outcome or a non-zero workflow exit SHALL exit with 1 and print the conclusion and the workflow's exit status.

#### Scenario: Differences remain
- **WHEN** the thread concludes with differences remaining
- **THEN** the gate exits with 1 and prints that conclusion

### Requirement: The character model goal states its gates, metric and areas
`goals/character-model.json` SHALL be a valid goal file whose gates are: `Core` builds for `netstandard2.0`; the closure checker exits with 0 for `Chummer.Character` with `System.Xml`, `System.Windows.Forms` and `System.Drawing` forbidden, on the `netstandard2.0` build of `Core`; the candidate builds; the workflow and parity tests pass; and the parity gate passes on the full suite, marked `desktop`. Its metric SHALL be the closure checker's `--count` for the same root and namespaces, on the `netstandard2.0` build of `Core` when the project builds one and on its `net481` build otherwise, with target 0. Its areas SHALL be `Core/**`, `Chummer/**`, `ChummerGenSR4.sln` and `openspec/**`, and SHALL NOT include `goals/**` or `bin/**`.

#### Scenario: The baseline
- **WHEN** the goal's gates and metric run on the source this change starts from
- **THEN** the `netstandard2.0` and closure gates fail, the other gates pass, and the metric prints a positive count that `verification.md` records

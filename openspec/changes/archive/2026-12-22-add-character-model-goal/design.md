# Design

## Decisions

- **The compiled code is the measure, not the agents and not the screenshots.** `Parity.ModelClosure` starts at the root type and follows every type its members, signatures, base types, attributes and method bodies name, through the app's own assemblies. It counts each member that names a forbidden namespace, and strings that hold markup or such a name, since that is where XML would hide. Types it cannot resolve are findings, never silence. It also lists types outside the model that do forbidden work behind an interface of the model; they are allowed, and shown to the reviewer.
- **Equal screens and saves are a condition, never progress.** A step must lower the measure or be declared preparatory, at most twice in a row. It must also save every test character as before and pass the same widening as a fix.
- **An agent audits the measure.** At zero, an Opus job looks for ways around it. Its findings become the next step's subject.
- **The goal file is outside the goal's areas.** A step may change the app, its library and the app's two test projects only, so no agent can edit what it is measured by, the comparison or the released app. It may not drop or skip tests.
- **A step reuses the widening, the accepted branch and the merge.** Its comparison is a widening without targets. A fix and a step therefore cannot differ in what "accepted" means.
- **Every phase is a node.** A step takes hours, so a stopped thread repeats one phase at most. A check that fails goes back to the developer with what it found, up to a number of rounds; the developer's unfinished work is kept in between.
- **Exactly the reviewed commit is accepted.** Tests are built and run inside the step's source, and a project that an agent changed could write there, even over the released app. The promotion restores the checked commit first, and a changed tracked file fails the tests.
- **The tests run before the first step.** Otherwise a machine that cannot pass one, such as for its language, would have every step blamed for it. The number that ran is the floor for every later step, since a count of `[Fact]` in the text can be fooled.
- **Saves are compared before screens.** The run takes minutes and finds broken loading and saving. When the build already saved something otherwise, the accepted build is run once, and only what changed against it counts.
- **Preferences inform and never refuse.** Long files, wide lines and partial types are counted for the reviewer, the history and the pull request. A hard limit would make agents split code to satisfy a number.
- **The task size tunes itself.** 1600 changed lines at first, one rung down after a rejected change and one up after two accepted ones in a row. Rejected plans say nothing about size.
- **Not with fixes in the same thread.** A merged fix changes what the captures show, so the goal waits for the next thread.

## Alternatives

- *A list of tasks written up front*: it would be a person's plan, and out of date after the first step.
- *Text search for `Xml`*: it misses what a type depends on and counts names in comments.
- *A second loop for the goal*: it would compete for the desktop and need its own acceptance.

## Risks

- `DataSet` and the serializers are forbidden as well as XML, but XML from another library would only be found by its text or by the audit.
- The saved characters cover saving and loading through the main window. Printing, exporting and the files of game data a character never uses are not compared; the reviewer is told to look at them.
- One step takes about three hours on the suite of today, so the goal takes many threads.
- `core-library` describes `Core/` as .NET Framework. The accepted step that changes this leaves the spec behind, since the loop's own changes carry no OpenSpec change; a follow-up has to update it.

# goal-stage Specification

## Purpose
Defines how a thread works toward a goal beyond equal screens: the goal's file, its measure on the compiled code, and the steps that agents plan, write and review and the loop proves before it accepts them.

## Requirements

### Requirement: A goal is a file that says how the compiled code shows it
Every goal SHALL be a file `workflow/goals/<name>.json` of one shape: the goal in sentences, each with what proves it; the goal it comes after; its measure, which names the tool that computes it and the tool's settings; the way a step is taken, discovering a case or developing a change; notes; and the date and pull request in which a person approved the measure. A goal without an approval is only proposed: a thread toward it, or toward a goal that comes after it, SHALL be a setup error before anything runs. `--goal <name>` SHALL read a goal whose steps develop changes. Its measure SHALL hold the library and root type of the model, the namespaces it may not use, and the target framework; the file SHALL also hold what must pass besides the measure (the comparison with the released app and the app's test projects), the preferences for code (file length, line width, whole types) and the folders a step may change. A goal that does not exist, breaks its schema or names itself otherwise SHALL be a setup error before anything runs. The thread SHALL keep the goal as it was at its start; a kept goal of a shape that the program no longer reads SHALL be taken as the file has it now. `--goal` SHALL be refused with `--only`, `--no-diagnosis`, `--no-repair`, `--no-widening` and `--unattended`. No goal's folders SHALL contain the goal files, the measuring tool, the test cases or `bin/`.

#### Scenario: The character model
- **WHEN** a thread starts with `--goal character-model`
- **THEN** its goal asks for a .NET Standard `Core/` and a `Chummer.Character` whose dependencies hold no XML code, and prefers files of at most 600 lines, lines of at most 100 characters and no partial types

#### Scenario: A goal without a proof
- **WHEN** a goal file has a sentence without what proves it
- **THEN** reading it is a setup error, before a build

#### Scenario: An unknown goal
- **WHEN** `npm start -- --goal nothing` runs
- **THEN** it exits with 3 naming the file it looked for, before a build

#### Scenario: A proposed goal
- **WHEN** a thread starts with `--goal` and the file names no approval
- **THEN** it exits with 3 and says that a person has to approve the measure

### Requirement: The model's dependencies are measured on the compiled library
`Parity.ModelClosure` SHALL read the built library, start at the root type and follow every type that a reached type's base types, interfaces, attributes, members, signatures and method bodies name, through the app's assemblies beside it. An assembly SHALL count as the framework's only when it has such a name and is signed. It SHALL report each member that names a type of a forbidden namespace, each string that holds markup or such a name, and each type it cannot resolve, with the library's target framework. It SHALL also report as findings what could bring a forbidden type in unseen:

- a value the model takes in without its type (`untyped`): a field, a parameter of a method, or a result the app gives through an interface or delegate, that is `object`, `dynamic`, a framework type a control can pass as, an unconstrained type parameter, or made of one of them; not what the framework prescribes, such as `Equals(object)`, nor what the model hands out
- a type or member chosen while running (`late-bound`): the binder of `dynamic`, reflection, expressions, `Activator.CreateInstance` with a type, `Type.InvokeMember` and `Delegate.DynamicInvoke`
- each member that names an interface or base type of the model behind which a type outside it uses a forbidden namespace, itself or through what it reaches outside the model (`interface`)

It SHALL list those types outside the model. It SHALL exit with 0 without findings, 1 with findings and 3 when it cannot check, such as when the root type is missing.

#### Scenario: XML behind a field's type
- **WHEN** the root has a field of a class whose method body calls `System.Xml`
- **THEN** that method is a finding

#### Scenario: Markup in a string
- **WHEN** a model method builds `"<name>"` as text
- **THEN** the string is a finding

#### Scenario: The root type is gone
- **WHEN** a step renames the root type
- **THEN** the tool exits with 3 and the step goes back to its developer

#### Scenario: A control kept as an object
- **WHEN** a model type has a field of type `object` or `List<object>`
- **THEN** the field is a finding

#### Scenario: A window behind an interface
- **WHEN** the model names an interface that a class of the app implements through a class that derives from a control
- **THEN** each member of the model that names the interface is a finding

#### Scenario: A prescribed parameter
- **WHEN** a model type overrides `Equals(object)`
- **THEN** that is no finding

### Requirement: A thread works toward its goal once nothing is left to fix
A thread with a goal SHALL enter the `goal` stage when none of its clusters may have another attempt, no fix was promoted and no capture or compare of its plan had execution failures. It SHALL measure the accepted source and, while the goal is not reached, take one step after another, at most the profile's `goal.steps` (default 3), and start none after `goal.budgetMinutes` (default 240) of model time. When the thread's source holds edits of files that the branch it started on lacks, no step could be merged, so the stage SHALL end with the goal unmet, naming the files, before any other work. Before the thread's first step it SHALL run every test project of the goal on the accepted source; when they fail there, the stage SHALL end with the goal unmet and say why. A planner that knows no next task SHALL end the stage. While its coverage goal is not met or no build was compared, the stage SHALL take no step (see `coverage-goal`). The accepted source SHALL be built in the thread's own folder before it is measured or compared with. After the stage the thread SHALL discover only when its scope showed no difference and no step was promoted, or while it only covers for a coverage goal that is not met.

#### Scenario: Uncommitted edits
- **WHEN** a thread starts while `Core/Options.cs` has an uncommitted edit
- **THEN** the goal is unmet, its reason names the file, and no job, test or build of the stage runs

#### Scenario: Tests this machine cannot pass
- **WHEN** a test of the app fails before the first step in every run
- **THEN** no job runs, and `goal.json` names the test as the reason the goal is unmet

#### Scenario: A fix comes first
- **WHEN** a thread with a goal promotes a fix
- **THEN** it concludes without entering the stage, and the next thread, whose captures show the fix, works toward the goal

### Requirement: A step is planned, challenged, written, checked, reviewed and proven
A step SHALL pass these phases, each a node of the stage: an agent plans one task with the cases that show it first; another challenges the plan, and a second refused plan SHALL end the step; a developer changes a worktree on the step's own branch; the loop applies the change to the accepted source, builds it, measures it and runs the test projects that need no desktop; another agent reviews the change; the loop runs the test projects that need the desktop, compares the saved characters and widens the change over the suite as it does a repair. The planner and the reviewers SHALL not be able to change the source. A job that changed anything outside its folder SHALL end the run as a setup error.

A check SHALL refuse a change that is empty, touches a file outside the goal's folders or one that is no source file, changes more than twice the planned number of lines, drops or skips tests, or adds a line that names the repository's, the user's or the temporary folder of this machine. It SHALL refuse a step after which the model has more forbidden uses, the library left the goal's framework, or nothing was gained, unless the plan declared the step preparatory. More than two preparatory steps in a row SHALL be refused. The preferences SHALL be reported to the reviewer and SHALL refuse nothing. Tests SHALL pass only in a run that ended without a failure, with at least as many tests as ran on the accepted source and without a changed tracked file; a project SHALL run at most three times, and a test that takes 15 minutes SHALL be stopped and count as failed, by its name. The tests that the step's plan names, and those that the plans of accepted steps toward the goal named, SHALL be among the tests that passed. The programs of a test run SHALL be stopped with it. A worktree or repository that somebody else has on a step's branch SHALL never be removed: the thread SHALL end with a setup error naming the folder.

Whatever a phase refuses SHALL go back to the developer with what was found, also when a developer's job stopped before it answered, up to `goal.rounds` (default 6) rounds and `goal.reviewRounds` (default 3) refusing reviews; then, and after `goal.stepMinutes` (default 240) of model time, the step SHALL be given up. A given-up step SHALL leave the accepted source as it was and SHALL keep its branch. What is accepted SHALL be exactly the tree that was checked and reviewed, whatever builds and tests left beside it. A usage limit SHALL be waited for, and the job repeated with what it had left.

#### Scenario: Accepted
- **WHEN** a step passes every phase
- **THEN** it is one commit on the accepted branch with the trailers `Goal` and `Goal-Step`, it is merged like a fix when the thread concludes, and the next step starts from it

#### Scenario: The tests fail
- **WHEN** a test fails twice in a row after the developer's first round
- **THEN** the developer gets its name and message, and no review or desktop run took place

#### Scenario: A build overwrites a tracked file
- **WHEN** building a test project of the step writes `bin/ChummerGenSR4.exe` in the step's source
- **THEN** the step goes back to the developer naming the file, and no commit holds it

#### Scenario: Only looks the same
- **WHEN** a change that is not preparatory leaves the number of forbidden uses as it was
- **THEN** it is refused before any screen is captured

#### Scenario: A test was deleted
- **WHEN** a change leaves the test projects with fewer tests than before
- **THEN** it is refused before it is built

#### Scenario: A planned test is missing
- **WHEN** every test passes, and one that the plan names did not run
- **THEN** the step goes back to the developer with the test's name, before a review

### Requirement: Saved characters stay the same
Before the comparison of the screens, the loop SHALL open every test character of the suite in the released app and in the step's build, change its name, save it and open it again, and compare the two saved files with generated identifiers numbered in their order. When they differ, it SHALL compare them with what the accepted build saves, and only a difference to that SHALL refuse the step. A run that did not save every character SHALL be repeated once. When it fails again only in the step's build, and the accepted build saves them all, the step SHALL go back to the developer; else the step SHALL end as an execution failure and the thread SHALL exit with 2.

#### Scenario: A lost attribute
- **WHEN** the step's build saves a character without an element that the accepted build saves
- **THEN** the developer gets the character's name and the first lines that differ

#### Scenario: An old difference
- **WHEN** the accepted build already saved the character otherwise than the released app, and the step's build saves what the accepted build saves
- **THEN** the step goes on

### Requirement: A goal is met only when an audit agrees
When the measure shows no forbidden use and the goal's framework, an agent SHALL read the source for what the measure cannot see, such as XML behind an interface or in text. The goal SHALL be `met` only when it finds nothing; its findings SHALL be given to the next step's planner. A failed audit SHALL leave the goal `unmet`.

#### Scenario: Hidden, not removed
- **WHEN** the measure shows no use and the audit finds a loader that the model calls through a delegate
- **THEN** the goal is not met and the next step is planned to address it

### Requirement: Steps are remembered, labelled and size the next task
Every job of a step SHALL be an eval record whose label `goal` holds the step's outcome, the phase and reason of a rejection, the uses before and after, the rounds, and whether it ended because its captures failed to run. Each finished step SHALL be kept with its size, style, models, model time and planned tests over all threads, and the planner SHALL see them. The planned size SHALL be one of 400, 800, 1600 and 3200 changed lines: 1600 at first, one lower after a rejection of a step that had a change, one higher after two promotions in a row; a step that ended because its captures failed to run SHALL count for neither. A step that was accepted and not merged SHALL count as rejected in this history. The thread's `goal.json` SHALL hold the measures, every step and the reason the stage ended. `npm run eval -- goal` SHALL report the steps of a goal, what they removed and cost, where they were rejected and the next size.

#### Scenario: A smaller task after a rejection
- **WHEN** the first step of a goal is given up because its tests kept failing
- **THEN** the next plan may take about 800 changed lines

#### Scenario: No step yet
- **WHEN** `npm run eval -- goal` runs before any step finished
- **THEN** it says so and exits with 0

#### Scenario: The desktop failed
- **WHEN** a step ends because the characters could not be saved for a reason of the desktop
- **THEN** its jobs' labels say so, and the next plan may take as many lines as this one

### Requirement: What a goal's job saw is kept
Before a job of a goal starts, the loop SHALL write to the thread's folder everything its prompt is made of, the commit of its source and the files of its context, under the name of its record. The prompt SHALL be made from these alone, so that the same question can be asked again after the step ended. A job whose input cannot be written SHALL NOT start.

#### Scenario: A review asked again
- **WHEN** a step ended after two reviews
- **THEN** each review's kept input gives the prompt it had, with the change as it was then and the findings before it

### Requirement: A step's rounds come from the shared block
The rounds of developer and reviewer of a step SHALL be decided by the block that repair tries use. The block SHALL be told the step's rules: the rounds and reviews of the thread's settings, and that the step is given up after the last refusal, a failed review or a declined revision, while a failed job of the developer gets another round that is told what is still open. The step's state SHALL be saved between two jobs.

#### Scenario: The developer's job fails
- **WHEN** a job of the developer that was to answer a failed build fails and rounds are left
- **THEN** the next round is told the build's failure and that the last job did not finish it

#### Scenario: The last review asks for changes
- **WHEN** the last review that a step may have asks for changes
- **THEN** the step is given up with the review's findings as the reason

### Requirement: Each goal has a state
A goal SHALL be `proposed` until a person approved its measure, `waiting` while the goal it comes after is not guarded, `blocked` while a met goal stands in its way (see `workflow-loop`), `approved` when work on it may start, and `guarded` once a thread met it and merged every accepted step. A goal SHALL be guarded only as long as its file is the one that was met. The first thread that met it SHALL be recorded on the machine, and a record in the repository, `workflow/goals/met/<name>.json`, SHALL count the same. The loop SHALL name the state of every goal in the repository when it starts or resumes. Of several `approved` goals the one whose approval has the earliest date, and then the lowest pull request number, SHALL come first. A goal MAY come after any other goal. A thread that is to work toward a goal whose predecessor was not met SHALL be a setup error that names both, unless the predecessor is a coverage goal, for which the thread then covers (see `coverage-goal`). A block SHALL hold until the file of one of the two goals changes, the met one is no longer guarded, or a person deletes the machine's record of the block. A goal that comes after itself, or after one that does not exist, SHALL be a setup error.

#### Scenario: A goal waits
- **WHEN** `character-model` comes after `coverage` and no thread met `coverage`
- **THEN** the loop says that `coverage` is approved and `character-model` waits for it

#### Scenario: A guarded goal changes
- **WHEN** a person changes the file of a guarded goal
- **THEN** the goal is approved and not guarded, until a thread meets it again

#### Scenario: A goal waits for one that changes the source
- **WHEN** a thread is started for a goal that comes after `character-model`, which no thread met
- **THEN** the start is refused with the names of both goals

#### Scenario: A person decides on a blocked goal
- **WHEN** a goal is blocked by a met one and a person changes one of their files
- **THEN** the goal is no longer blocked

### Requirement: A planned task is a task file of GSD Path
The planner SHALL give each task a title, the reason, instructions, the files it may touch, the cases that show it first, the goal's sentences it serves, acceptance criteria, and one to five tests that show it, each with one of the goal's test projects and its full name. A plan without one of these, or with a sentence or project the goal does not have, SHALL be refused and asked for again. The loop SHALL write the task as a task file of GSD Path 1.7.1, with one command that runs the named tests, keep it beside the step's folder, and show it to the challenger, the developer and the reviewer. CI SHALL have GSD Path's own checker read such a file on every change of the harness, from the package version and content that a person looked through.

#### Scenario: A plan without a test
- **WHEN** a planner's task names no test
- **THEN** the plan is refused, and the planner is asked again

#### Scenario: The format drifts
- **WHEN** a change of the harness writes a task that GSD Path's checker refuses
- **THEN** CI fails with what the checker says

### Requirement: The tests of accepted tasks stay
A test that the plan of an accepted and merged step named SHALL have to pass, under its name, in every later step toward the goal. When a later step alters its text, the reviewer SHALL be told which test it is. A named test that is no longer there when a thread starts its first step SHALL be named in the log and SHALL bind no step of that thread.

#### Scenario: A later step drops a planned test
- **WHEN** a later step renames a test that an accepted step's plan named, and the number of tests stays the same
- **THEN** the step goes back to the developer with the test's name

#### Scenario: A later step changes a planned test
- **WHEN** a later step changes the data or the body of such a test, and it passes
- **THEN** the reviewer is asked whether the test still shows what it did

### Requirement: A met goal is kept by every later change
CI SHALL measure the built app for every goal that has a record in `workflow/goals/met/` and is measured on the compiled library, whenever the app, the parity tools, a goal file or a record changes. It SHALL fail when the measure shows a forbidden use or another target framework, and SHALL name the goal and the uses. It SHALL also fail when a record's goal file changed since the goal was met, or does not exist; a pull request that deletes the record SHALL end the guard. A check that could not run SHALL fail. A person can run the same check with `node --import tsx workflow/src/goal/check-guarded.ts <project folder> <folder of the built app>`.

#### Scenario: Forbidden code comes back
- **WHEN** `character-model` was met and a pull request adds one use of `System.Xml` to a type the model reaches
- **THEN** the job fails and names the type, the member and the use

#### Scenario: A goal is eased
- **WHEN** a pull request changes the file of a met goal and leaves its record
- **THEN** the job fails and names the record to delete

#### Scenario: No goal was met
- **WHEN** the repository holds no record
- **THEN** nothing is measured and the job does what it did before

### Requirement: A step keeps the goals that were met
The check of a step SHALL measure its build for every other goal that is guarded and measured on the compiled library, before the tests run, and what the quick tests that keep such a goal run, once the tests passed. What the step breaks SHALL go back to the developer with the goal, the type, the member and the use. A step that is given up for this SHALL name the met goals it broke in the thread's outcome.

#### Scenario: A step breaks a met goal
- **WHEN** a step's build uses a namespace that a met goal forbids
- **THEN** no test runs, the developer gets another round with the uses, and the step is accepted once they are gone

#### Scenario: A step drops a test that keeps a met goal
- **WHEN** with a step the quick tests run a smaller share of the methods than a met goal asks for
- **THEN** the developer gets another round with the methods that no quick test runs

### Requirement: A goal says what keeps it
Every sentence of a goal whose steps change the source SHALL say what keeps it true once the goal is met: the goal's measure, or quick tests, which use no model and no window. A goal with a sentence kept by quick tests SHALL say the percentage of methods they have to run and what a person agreed to leave out, and SHALL have a test project that needs no desktop. Reading a goal file without this SHALL be a setup error. Counted SHALL be the methods with code of their own in the goal's library, and those of the app whose class is no window or control and which name no type of Windows Forms.

#### Scenario: The character model
- **WHEN** the goal `character-model` is read
- **THEN** its measure keeps the sentences about the library and the model, and quick tests that run every counted method keep the app's behaviour

#### Scenario: A sentence that nothing keeps
- **WHEN** a sentence says what proves it and not what keeps it
- **THEN** reading the goal is a setup error, before a build

### Requirement: A goal is met only once it is kept
While quick tests run less than the goal asks for, the goal SHALL not be met. When the measure is met and that is all that is missing, the stage SHALL plan steps that lower the number of methods without a quick test, and such a step SHALL go back to its developer when it does not. No other step SHALL be refused for it. The planner SHALL see the methods that no quick test runs. The audit SHALL run only once the tests run enough, and SHALL ask whether they would notice when a later change breaks what matters. The thread's `goal.json` SHALL hold what the tests run.

#### Scenario: The last use is gone
- **WHEN** a step removes the last forbidden use and quick tests run half of the methods
- **THEN** the goal is not met, and the next step is planned to add tests

#### Scenario: A step without a test
- **WHEN** a step removes forbidden uses and adds a method that no quick test runs
- **THEN** the step is not refused for that

### Requirement: Later changes keep the quick tests
CI SHALL run the quick tests for every goal that has a record in `workflow/goals/met/` and is kept by them, whenever it measures the goal again. It SHALL fail when a test fails or when the tests run a smaller percentage than the goal asks for, and SHALL name the methods that no quick test runs.

#### Scenario: A test is removed
- **WHEN** a met goal asks for every method and a pull request removes the only quick test of one
- **THEN** the job fails and names the method

## MODIFIED Requirements

### Requirement: A goal is a file that says how the compiled code shows it
`--goal <name>` SHALL read `workflow/goals/<name>.json`: the goal in sentences, the library and root type of the model, the namespaces it may not use, the interfaces and base types of the model that the app may stand behind with forbidden work and why, the target framework, the preferences for code (file length, line width, whole types), the folders a step may change, the app's test projects and notes. A goal that does not exist, breaks its schema or names itself otherwise SHALL be a setup error before anything runs. The thread SHALL keep the goal as it was at its start. `--goal` SHALL be refused with `--only`, `--no-diagnosis`, `--no-repair`, `--no-widening` and `--unattended`. No goal's folders SHALL contain the goal files, the measuring tool, the test cases or `bin/`.

#### Scenario: The character model
- **WHEN** a thread starts with `--goal character-model`
- **THEN** its goal asks for a .NET Standard `Core/` and a `Chummer.Character` whose dependencies hold no XML code, and prefers files of at most 600 lines, lines of at most 100 characters and no partial types

#### Scenario: An unknown goal
- **WHEN** `npm start -- --goal nothing` runs
- **THEN** it exits with 3 naming the file it looked for, before a build

### Requirement: The model's dependencies are measured on the compiled library
`Parity.ModelClosure` SHALL read the built library, start at the root type and follow every type that a reached type's base types, interfaces, attributes, members, signatures and method bodies name, through the app's assemblies beside it. An assembly SHALL count as the framework's only when it has such a name and is signed. It SHALL report each member that names a type of a forbidden namespace, each string that holds markup or such a name, and each type it cannot resolve, with the library's target framework. It SHALL also report as findings what could bring a forbidden type in unseen:

- a value the model takes in without its type (`untyped`): a field, a parameter of a method, or a result the app gives through an interface or delegate, that is `object`, `dynamic`, a framework type a control can pass as, an unconstrained type parameter, or made of one of them; not what the framework prescribes, such as `Equals(object)`, nor what the model hands out
- a type or member chosen while running (`late-bound`): the binder of `dynamic`, reflection, expressions, `Activator.CreateInstance` with a type, `Type.InvokeMember` and `Delegate.DynamicInvoke`
- each member that names an interface or base type of the model behind which a type outside it uses a forbidden namespace, itself or through what it reaches outside the model (`interface`), unless the goal file's `allowed` names that interface or base type with a reason

It SHALL list those types outside the model, also behind an allowed one. It SHALL exit with 0 without findings, 1 with findings and 3 when it cannot check, such as when the root type is missing.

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
- **THEN** each member of the model that names the interface is a finding, and none is when the goal file allows the interface

#### Scenario: A prescribed parameter
- **WHEN** a model type overrides `Equals(object)`
- **THEN** that is no finding

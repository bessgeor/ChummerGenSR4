# interaction-discovery Specification

## Purpose
Defines interaction discovery: targets derived from what a baseline's coverage manifest left unobserved or unexercised, a rank job and scenario jobs that propose tab-selection scenarios for them, a plan validator that admits a plan to the desktop lane, proof taken only from the recorded UI trees of the scenarios' capture run, and the registry of admitted scenarios rendered into a case file.

## Requirements

### Requirement: npm run discover runs a resumable discovery thread
`npm run discover -- --from <thread>` SHALL run a discovery thread of its own LangGraph graph, checkpointed in `out/discovery/checkpoints.sqlite` under a thread ID it prints at the start, and `npm run discover -- --resume <thread>` SHALL continue a stopped thread with the options it was started with. It SHALL accept `--case-file`, `--settings-overlay`, `--threshold`, `--canonical-cache` or `--live-canonical` with the defaults of `npm start`, `--targets <n>` from 1 to 10 (default 3) and `--unattended`; an unknown option, a missing value or contradicting options SHALL be a setup error. Its folder SHALL be `out/discovery/threads/<thread>/`. The exit status SHALL be 0 when the thread concluded with nothing below; 1 when an admitted scenario showed a visual difference; 2 when its capture run had status 2 or invalid coverage for a reason other than the cases of plans that are `failed-plan`, or a rank or scenario job failed with `invalid_output` or `refused`; and 3 for a setup error, after which the thread SHALL stay resumable.

#### Scenario: Interrupted and resumed
- **WHEN** a discovery thread is stopped while its scenario jobs run and is resumed
- **THEN** the finished jobs are not run again and the thread continues with its stored options

#### Scenario: Unknown option
- **WHEN** `npm run discover -- --from t --targets 0` is run
- **THEN** it exits with 3 naming the option and starts no thread

#### Scenario: Only failed plans
- **WHEN** the capture run has status 2 only because two plans failed the same action the same way on both sides
- **THEN** both plans are `failed-plan` and the discovery does not exit with 2 for them

### Requirement: The baseline describes the candidate discovery runs
Discovery SHALL read the source inventory and coverage manifest of the `--from` thread's `inventory/` folder, and SHALL fail with a setup error when either is missing, when the source inventory of the working tree has another source hash, when the candidate's build recorded no source or another compiled source than the working tree's, or when a baseline run's candidate SHA-256 differs from the one the build recorded. It SHALL build the capture tools and fingerprint the environment before any job runs, and SHALL NOT build the candidate. A fixture case file or baseline document that changes while the thread runs, a resumed thread included, SHALL be a setup error, since the targets and sealed contexts describe them.

#### Scenario: Designer file changed since the baseline
- **WHEN** a designer file changes after the baseline thread ran and discovery starts
- **THEN** it exits with 3 naming the different source hash and runs no job

### Requirement: Targets come from the baseline's gaps
Discovery SHALL write `targets.json` with one target per group of `unobserved` controls of an active or reachable class that share the chain of tab pages containing them (ID `<Class>/<page>/…` by page control names, or `<Class>/-` for controls on no tab page), except that the unobserved context menu and menu items that a shown menu can tell are one target per menu (ID `<Class>/<page>/…#menu-<menu>`, with the pages common to the controls on which the menu can be told, and a text that says a `contextMenu` without item on one of those controls followed by a capture proves it), one target per tab control of an active or reachable class with an unexercised `SelectedIndexChanged`, `Selected`, `Selecting`, `Deselecting` or `Deselected` binding (ID `<Class>.<tabControl>#selection`), and one target per handler of an active or reachable class with at least one provable binding that is unexercised or has an unproved prompt that counts for it (ID `<Class>#<handler>`, listing the unexercised bindings, those unproved prompts and their controls; see the requirement on coverage per prompt). A binding SHALL be provable when its control is not windowless and its control type takes a case file action that proves its event, when its control is an item of a context menu of a control that takes `contextMenu` and no other item of that control's menus has its text (accelerator ampersands left out), or when it is the `Opening` of a menu with such an item or of a menu that a shown menu can tell. The plan vocabulary SHALL mark as capturable each menu that a shown menu can tell. Controls, bindings and prompts that a registry entry recorded for the same source hash proved SHALL count as covered, and a target left with nothing SHALL be dropped. Unexercised bindings that are not provable SHALL be counted as out of reach by event and by control type and SHALL NOT become targets. A thread without targets SHALL conclude without model jobs.

#### Scenario: Controls on one page
- **WHEN** the baseline leaves `lblWeaponAP` and `lblWeaponRC` of `frmCareer`, both inside page `tabWeapons` of page `tabStreetGear`, unobserved
- **THEN** one target `frmCareer/tabStreetGear/tabWeapons` lists both controls

#### Scenario: Proved by the registry
- **WHEN** a registry entry for the current source hash proved every control of a target
- **THEN** that target is not in `targets.json`

#### Scenario: A karma spending button
- **WHEN** the baseline leaves the `Click` binding of the button `cmdImproveBOD` in `frmCareer`, handled by `cmdImproveBOD_Click`, unexercised
- **THEN** the target `frmCareer#cmdImproveBOD_Click` lists that binding and the control `cmdImproveBOD`

#### Scenario: A label's click
- **WHEN** a `Click` binding of a `Label` is unexercised
- **THEN** it is counted out of reach under `Click` and `Label` and is in no target

#### Scenario: A main menu item
- **WHEN** a `Click` binding of a `ToolStripMenuItem` of the main menu is unexercised
- **THEN** it is counted out of reach under `Click` and `ToolStripMenuItem` and is in no target

#### Scenario: A context menu no capture has shown
- **WHEN** the baseline leaves a context menu and its items unobserved and a shown menu can tell the menu
- **THEN** one target `<Class>/<pages>#menu-<menu>` lists them and says how a capture proves them

### Requirement: A rank job orders the targets with archived fixes as priors
One `rank` job SHALL see a sealed context with every target and its attempts, the fixture cases of the case file with their mode, form class, actions, captures and a copy of their character file, the plan vocabulary of the active and reachable classes, and the priors, beside a source snapshot whose compiled source equals the candidate's recorded source. Each archived fix change SHALL be scored against each target (3 when its patch changes the target class's code or designer file, 1 per fixture case of the target's mode among its cases, and up to 4 for the Jaccard share of shared words between its OCR texts and the target's control and page texts); the best three that share anything SHALL be copied into the context's `priors/` with their scores and reasons, and a `fix.json` that does not parse SHALL be a setup error. The answer SHALL rank every target exactly once with a score from 0 to 1, a feasibility (`feasible`, `uncertain` or `infeasible`), a fixture case or none, and a non-empty reason; anything else SHALL fail the job as `invalid_output`. The `--targets` targets that are not `infeasible` SHALL be selected, untried ones first by score, then tried ones by score and fewest attempts, ties by ID.

#### Scenario: A target left out of the ranking
- **WHEN** the rank answer omits one target
- **THEN** the job fails as `invalid_output`, no scenario job runs and the run exits with 2

#### Scenario: Infeasible target not selected
- **WHEN** the best-scored target is ranked `infeasible`
- **THEN** it gets no scenario job and the next targets are selected

#### Scenario: Untried before tried
- **WHEN** the two best-scored targets have attempts and the third has none, with `--targets 1`
- **THEN** the third is selected

### Requirement: Scenario jobs propose plans in the case-file actions
Each selected target SHALL get one `scenario` job, sent side by side up to the model pool size, that sees a sealed context with the target and its attempts, its rank, the fixture cases with their actions and a copy of their character file, and the plan vocabulary: the known tab texts and `waitFor` labels, and for each active and reachable class its controls with their types, context menus and menu item texts, the forms each binding opens, the bindings that can show a message box, and the unsafe bindings; beside the snapshot. Every file a context lists SHALL carry its SHA-256 in the context, and a file that differs when the context is read again SHALL be a setup error. The answer SHALL be a plan (a fixture case, actions, the target's controls it expects to show, a reason) or an abstention with a reason; a plan naming an unknown case or expecting a control outside the target, or an empty reason, SHALL fail the job as `invalid_output`. Rank and scenario jobs SHALL run read-only in a scratch copy of their context and the snapshot, SHALL be recorded as eval records with their context hash and prompt version, SHALL wait out a usage limit as diagnosis jobs do, and SHALL end the run with a resumable setup error on `infra` or `timeout`. A job that finds the run budget spent when it gets its place SHALL NOT start, and its target SHALL end `budget_exhausted`.

#### Scenario: Usage limit
- **WHEN** a scenario job fails with `quota_exhausted`
- **THEN** the thread waits as diagnosis does and runs the job again, and both attempts keep their records

#### Scenario: Abstention
- **WHEN** a scenario job abstains
- **THEN** its target gets no plan, its record is labelled `abstained`, and the exit status is not changed by it

### Requirement: Plans are validated before they use the lane
A plan SHALL be valid only when its case is a fixture case of the case file; it has at most 24 actions, each a plan action (every case file action but `include`) without `optional`, with every field that action needs and no field it does not take; it has one to four captures with unique names matching `^[a-z0-9][a-z0-9-]*$` and ends with a capture; and every action is valid in one of the windows the plan may act in at that point. The first window SHALL be the case's form class; after an acting action whose binding can open inventoried forms the plan SHALL go on in one of them or in the window it was in, and after a `click` on a button whose designer or handler sets a `DialogResult` or closes its form in the window before it, in another form that the click or the action that opened the dialog can open, or, when the click can show a message box, in the window it was in. An action SHALL be invalid when it acts on an unsafe binding or closes the case's form in any of these windows. In a window: every `selectTab` name SHALL be a known tab text of its class (a designer text of one of its tab pages, a `Tab_` string of the English language file, or a page an exercise proof of the baseline names for that class); every `waitFor` label SHALL be a designer text of a control of an active or reachable class or a string of the English language file; every `wait` SHALL be 0 to 10 000 milliseconds; every `setValue`, `click`, `selectItem` and `contextMenu` SHALL name a control of the class whose declared type, or whose WinForms base type for a type the source declares, takes that action, and SHALL act on no unsafe binding; every `contextMenu` item, when there is one, SHALL be, without `&`, the text of an item of one of the control's context menus; a `contextMenu` without item SHALL name a control with a context menu, SHALL count as acting on the control's focus events and on the `Opening` of each of its menus, and SHALL leave the plan in its window; every `answerMessageBox` SHALL follow an acting action whose binding can show a message box; and every `setValue` value and `selectItem` item SHALL be non-empty and at most 200 characters. The plan actions SHALL be a list of their own with, for each, its fields, needed and optional, its validation and its case file action, and a list of exclusions with reasons; a case file schema action in neither list SHALL fail the workflow tests. An invalid plan SHALL get the outcome `invalid-plan` with every reason and SHALL NOT be captured.

#### Scenario: Unknown tab
- **WHEN** a build plan selects the tab `Lifestyles`, which no tab page, language string or baseline proof names
- **THEN** the plan is `invalid-plan` with that reason and the capture run does not include it

#### Scenario: Include is not allowed
- **WHEN** a plan contains an `include` action
- **THEN** the plan is `invalid-plan`

#### Scenario: A click on a label
- **WHEN** a plan clicks `lblBOD`, a label of `frmCareer`
- **THEN** the plan is `invalid-plan` because a label does not take `click`

#### Scenario: Into a dialog and back
- **WHEN** a plan clicks `cmdAddGear`, selects `Commlink` in `cboCategory`, clicks `cmdOK` of `frmSelectGear` and then selects a tab of `frmCreate`
- **THEN** the `selectItem` is checked against `frmSelectGear` and the `selectTab` against `frmCreate`, and the plan is valid

#### Scenario: A tree whose code can open a dialog
- **WHEN** a plan selects an item of a tree whose code can open a dialog, and then clicks a button of the form that has the tree
- **THEN** the plan is valid

#### Scenario: A confirmation
- **WHEN** a career plan clicks `cmdImproveBOD`, whose code can show a message box, and then answers it with `Yes`
- **THEN** the plan is valid

#### Scenario: An unsafe binding
- **WHEN** a plan clicks a button whose code reaches a `SaveFileDialog`
- **THEN** the plan is `invalid-plan` naming the unsafe binding

#### Scenario: A menu opened to be shown
- **WHEN** a plan performs `contextMenu` without an item on a control with a context menu whose `Opening` is not unsafe
- **THEN** the plan is valid, its case action has no item and the plan goes on in the same window

### Requirement: Valid plans run in one capture run and prove coverage only from trees
The valid plans SHALL run in one capture runner call on the desktop lane, with UI trees and the thread's overlay, threshold and canonical cache, after checking that the capture inputs and the capture runner's environment fingerprint are those the thread started with (else a setup error), from a generated case file in the thread folder with one entry per plan named `<mode>-<file>@<scenario>`; exit status 3, a run that covered other cases and a run of another candidate than the built one SHALL be setup errors. Each plan's execution outcome SHALL be `executed` when both sides of its case have no failure, nothing not run, contiguous records and no reason the coverage audit gave for the case; `failed-plan` when both sides recorded their first failure at the same action index with the same failure kind and the case has no other audit reason; else `execution-failed`. Its visual outcome SHALL be `clear` when every result row of its case is within the threshold, else `finding` with the differing captures, also when it did not execute, from the rows of the captures it performed before it stopped; a plan that did not execute and whose case has no result row SHALL have no visual outcome. The visual outcome SHALL be reported apart from the execution outcome. Its proofs SHALL be the controls not observed in the baseline that the coverage manifest of the scenario run lists as observed in its case, the bindings that manifest lists as exercised in its case and the baseline did not, and the prompts that count for a binding which that manifest lists as proved in its case and the baseline did not, each only when the registry has not proved it for the source hash. A plan SHALL be `proven` only when it executed and has a proof, and `not-proven` when it executed without one; the plan, its expected controls and the model's answer SHALL NOT count as coverage. The discovery SHALL exit with 2 when a plan is `execution-failed`; a `failed-plan` SHALL NOT change the exit status.

#### Scenario: The tree shows a target control
- **WHEN** a scenario's capture tree shows `lblInitiateGradeLabel`, unobserved in the baseline
- **THEN** the scenario is `proven` with that control among its proofs

#### Scenario: Expected but not shown
- **WHEN** a plan expects `lblWeaponAP` and its trees never show it
- **THEN** the plan is `not-proven` and the control stays unobserved

#### Scenario: Failed action
- **WHEN** the candidate side of a scenario fails its `waitFor` and the canonical side performs it
- **THEN** the scenario is `execution-failed`, has no proof, and the run exits with 2

#### Scenario: The same failure on both sides
- **WHEN** both sides fail the third action, a `setValue`, with the kind `no-change`
- **THEN** the scenario is `failed-plan`, its target's attempt is `failed-plan`, and the exit status is unchanged

#### Scenario: A difference before the failed action
- **WHEN** a capture before the action both sides fail the same way differs beyond the threshold
- **THEN** the scenario is `failed-plan` with the visual outcome `finding` naming that capture, it is not admitted, and the exit status is unchanged

### Requirement: The scenario registry keeps proven scenarios and findings
A scenario that executed and either proved something or showed a finding (only one that proved something, when the workflow thread that discovers has differences left) SHALL be admitted to `parity/discovery/registry.json` with its case, fixture case, mode, scenario name, actions and their hash, target, source hash, proofs, visual outcome and differing captures, discovery thread, run ID, record IDs and time, unless an entry recorded for the same source hash has the same fixture case and actions, which SHALL make it a `duplicate`; such an entry of another source hash SHALL be replaced by it. A register step that runs again in the same thread SHALL neither count that thread's own admissions as earlier proofs nor as duplicates. The registry SHALL be rendered into the case file `parity/cases/discovered.json`, one character entry per registry entry with its own actions and scenario name, and both files SHALL be written together. A registry that does not match its schema, a case file that differs from the registry's rendering, a registry whose startup delay or settle time differs from the fixture case file's, and the registry's own case file named as the fixture case file SHALL each be a setup error. Discovery SHALL NOT commit them. Rank and scenario records SHALL get the automatic `discovery` label: a scenario `proven`, `not-proven`, `invalid-plan`, `failed-plan`, `execution-failed` or `abstained`, with its number of differing captures when it executed; the rank `proven` when a selected target was proven, `not-proven` when one executed and none was proven, else `untested`.

#### Scenario: Finding without new coverage
- **WHEN** a scenario executed, proved nothing and one of its captures differs beyond the threshold
- **THEN** it is admitted with the visual outcome `finding`, `discovered.json` gains its entry, and `npm start -- --case-file parity/cases/discovered.json` captures, compares and triages it

#### Scenario: Hand-edited case file
- **WHEN** `parity/cases/discovered.json` was edited so that it differs from the registry's rendering and discovery starts
- **THEN** it exits with 3 naming the file

#### Scenario: The registry's own case file as the fixture case file
- **WHEN** `--case-file` names `parity/cases/discovered.json`
- **THEN** discovery exits with 3 before any job runs and rewrites nothing

### Requirement: The discovery document reports execution apart from visual results
`conclude` SHALL write `discovery.json` with the baseline thread, the source hash, the targets with their rank, each selected target's scenario record, plan, validation reasons, case, execution outcome, visual outcome, proofs and admission, the capture run's folder with its status, coverage validity and failures apart from its rows passed and failed, the coverage before and after (baseline counts plus what the run proved), and the registry's entry count before and after. It SHALL print one line per selected target and a `Discovery:` line with the counts.

#### Scenario: Nothing proven
- **WHEN** every plan executed and none proved anything or differed
- **THEN** the coverage after equals the coverage before, nothing is admitted, and the exit status is 0

### Requirement: Unattended discovery needs certificates
`npm run discover -- --unattended` SHALL start only when the certificates folder holds valid `rank` and `scenario` certificates for the thread's provider, model, effort and prompt version of each; otherwise it SHALL exit with 3 listing every problem.

#### Scenario: No scenario certificate
- **WHEN** only a `rank` certificate exists and `--unattended` is given
- **THEN** discovery exits with 3 naming the missing `scenario` certificate

### Requirement: A workflow thread whose scope shows no difference discovers
A workflow thread SHALL run discovery in its `discovery` stage, a subgraph of the workflow graph between `capture` and `conclude`, when discovery is on for it, its inventory ran, every planned case's capture and compare ended with status 0, and triage found no cluster and no other finding, or when its goal waits for a coverage goal and no capture or compare had execution failures; otherwise it SHALL NOT discover. Clusters the retake dropped SHALL NOT count as clusters here, and when it dropped any, a capture or compare status of 1 SHALL NOT prevent discovery. Discovery SHALL be off with `--no-discovery`, `--only`, `--no-diagnosis`, or a case file that is the registry's own case file. The discovery SHALL be a discovery thread with the ID `disc-<workflow thread>`, checkpointed and foldered as `npm run discover` threads are, whose baseline is the workflow thread, whose fixture case file is the thread's `--case-file` or else `parity/cases/characters.json`, whose settings overlay, threshold, canonical cache, unattended flag and rank and scenario configurations are the workflow thread's, and whose targets are the profile's `discovery.targets` (default 3, or the coverage goal's number while the goal waits for it). A workflow thread that is resumed SHALL resume that discovery thread when it is unfinished and SHALL read its conclusion without running it again when it is finished. A setup error of the discovery SHALL end the workflow run with status 3, and the workflow thread SHALL stay resumable. The workflow thread SHALL record the discovery thread, its exit status, the scenarios it admitted and those of them that differ.

#### Scenario: Clean scope
- **WHEN** every planned case captures and compares with status 0 and triage finds no discrepancy
- **THEN** the thread runs discovery thread `disc-<thread>` with the thread as its baseline, then concludes

#### Scenario: A difference remains
- **WHEN** triage finds a cluster that the retake does not drop
- **THEN** the thread diagnoses it and, unless its goal waits for a coverage goal, does not discover

#### Scenario: Resumed during discovery
- **WHEN** the run is stopped while its discovery's scenario jobs run and the workflow thread is resumed
- **THEN** the same discovery thread continues, its finished jobs are not run again, and no second discovery thread starts

#### Scenario: Only one-off differences
- **WHEN** triage finds two clusters, the retake drops both, and there is no other finding
- **THEN** the thread runs discovery and then concludes with both clusters `not_reproduced`

### Requirement: Attempts are recorded even when nothing is admitted
After every register step, discovery SHALL write `parity/discovery/attempts.json` with, per source hash and target, every attempt: the outcome of the target's scenario job (`admitted`, `no-new-proof`, `invalid-plan`, `failed-plan`, `execution-failed`, `abstained` or `job-failed`), the discovery thread and the time. A target SHALL be tried once it got a scenario job: one that failed with `invalid_output` or `refused` is the attempt `job-failed`, and a job that did not start because the budget was spent SHALL be no attempt. The file SHALL be written when the registry has no entry, SHALL NOT be rendered into a case file, and a file that does not match its schema SHALL be a setup error. `outcome.json` SHALL count the targets that are feasible untried (not `infeasible` in the latest rank and without an attempt), tried, infeasible and covered. A target SHALL be covered when the registry has proved every one of its controls, or of its bindings and prompts, for the source hash, whichever scenario proved them, also when `targets.json` therefore leaves it out; it SHALL count as covered only.

#### Scenario: Nothing admitted on a fresh source
- **WHEN** a discovery on a source with no registry entry tries three targets and all end `no-new-proof`
- **THEN** `attempts.json` holds the three attempts, no registry or case file is written, and the next discovery on that source selects other targets first

#### Scenario: A job without a usable answer
- **WHEN** a target's scenario job fails with `invalid_output`
- **THEN** the discovery exits with 2, `attempts.json` holds the target's attempt `job-failed`, and the next discovery on that source selects untried targets before it

#### Scenario: Always infeasible
- **WHEN** a target is ranked `infeasible` in the latest rank
- **THEN** it is not counted as feasible untried and gets no scenario job

### Requirement: Plans act on the controls of hosted user controls
The inventory SHALL record, for each form and user control, the user-control classes it hosts: those its designer declares as fields and those its code creates with `new`. The plan vocabulary SHALL list the controls of hosted classes under the hosting class, and an acting action on such a control SHALL be valid in the window of the hosting class as for the hosting class's own controls.

#### Scenario: Improving a skill
- **WHEN** a career plan clicks `cmdImproveSkill`, a control of `SkillControl`, which `frmCareer` hosts
- **THEN** the plan is valid

#### Scenario: A control of a class the form does not host
- **WHEN** a build plan clicks a control of `SpiritControl` and `frmCreate` hosts no `SpiritControl`
- **THEN** the plan is `invalid-plan` naming the control

### Requirement: Handlers with several prompts are covered per prompt
A binding whose code can show more than one message box SHALL be covered only when each of its prompts was proved; until then it SHALL stay a target that names its unproved prompts. A prompt SHALL be proved for a binding when, after a performed acting action on that binding's control, the next performed capture's tree shows a message box whose text is the prompt's English language string. A prompt recorded without a text, which no message box can match, and an ambiguous prompt, which may be another class's, SHALL count for nothing toward the binding's coverage, and a binding with at most one other prompt SHALL be covered once it is exercised.

#### Scenario: Not enough karma first
- **WHEN** a plan clicks `cmdImproveBOD` on a character without karma and the capture shows `Message_NotEnoughKarma`
- **THEN** that prompt is proved, and `frmCareer#cmdImproveBOD_Click` stays a target naming its confirmation prompt

#### Scenario: Both karma prompts proved
- **WHEN** captures showed `Message_NotEnoughKarma` and the karma expense confirmation after a click on `cmdImproveBOD`, and its code also reaches a settings load message only through a name several classes define
- **THEN** `frmCareer#cmdImproveBOD_Click` is no target

### Requirement: A discovery can be aimed and sees each fixture's facts
The rank and scenario contexts SHALL hold, for each fixture case, its mode, karma, nuyen, build points, whether magic and resonance are enabled, its metatype and whether its form shows the initiation or submersion page, read from its character file, the rules on in the settings file it names when that is not `default.xml`, and for each binding target its unproved prompts. `npm run discover` SHALL accept `--target <id>`, repeatable, which selects only the named targets, and `--case <case>`, which limits the plans to that fixture case; an unknown target or case SHALL be a setup error before any job runs.

#### Scenario: Aiming at the karma confirmation
- **WHEN** `npm run discover -- --from <thread> --target "frmCareer#cmdImproveBOD_Click" --case "career-Шпала - карьера"` runs
- **THEN** only that target gets a scenario job, the plan must use that case, and the context shows the case's 12 karma

#### Scenario: A rule that shows a control
- **WHEN** a fixture names a settings file that turns on `allowskilldicerolling`
- **THEN** its facts list that rule among the rules that are on

### Requirement: Scenarios can be written ahead
While a thread of a supervised loop runs and its discovery has not started, the supervisor SHALL write its rank and scenarios ahead in the discovery thread `disc-<workflow thread>-ahead`, whose baseline is the loop's thread before, when that one discovered and neither work on an ability nor a retro is due. The limits, pause and end of the work beside the loop's threads SHALL hold for it, and a usage limit SHALL end it. It SHALL NOT build, use the desktop, or change the registry or the attempts.

A discovery thread SHALL wait while a live process writes ahead for it, and SHALL then take the finished answers when their source hash and case file are its own. It SHALL take a rank only when it ranks each of its targets, without those covered since, and select the targets with a written scenario first. A plan SHALL be validated against the thread's own contexts, and its attempt, admission and labels SHALL be recorded as for any other. What is missing SHALL be asked for as usual, and the model time of the answers SHALL count for the thread.

#### Scenario: Captures wait for the screen
- **WHEN** a thread's captures wait for hours and its scenarios were written ahead meanwhile
- **THEN** its discovery runs them right after the captures and calls no model for them

#### Scenario: The writer was killed
- **WHEN** the supervisor is killed after the rank and before the scenarios were written, and the thread's discovery starts
- **THEN** it does not wait, takes the rank and asks for the scenarios

#### Scenario: Another source
- **WHEN** the app's source differs from the one the scenarios were written for
- **THEN** none of them is used

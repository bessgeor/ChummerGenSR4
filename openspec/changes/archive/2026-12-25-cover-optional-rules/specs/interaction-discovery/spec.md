## MODIFIED Requirements

### Requirement: A discovery can be aimed and sees each fixture's facts
The rank and scenario contexts SHALL hold, for each fixture case, its mode, karma, nuyen, build points, whether magic and resonance are enabled, its metatype and whether its form shows the initiation or submersion page, read from its character file, the rules on in the settings file it names when that is not `default.xml`, and for each binding target its unproved prompts. `npm run discover` SHALL accept `--target <id>`, repeatable, which selects only the named targets, and `--case <case>`, which limits the plans to that fixture case; an unknown target or case SHALL be a setup error before any job runs.

#### Scenario: Aiming at the karma confirmation
- **WHEN** `npm run discover -- --from <thread> --target "frmCareer#cmdImproveBOD_Click" --case "career-Шпала - карьера"` runs
- **THEN** only that target gets a scenario job, the plan must use that case, and the context shows the case's 12 karma

#### Scenario: A rule that shows a control
- **WHEN** a fixture names a settings file that turns on `allowskilldicerolling`
- **THEN** its facts list that rule among the rules that are on

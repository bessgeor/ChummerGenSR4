## MODIFIED Requirements

### Requirement: A fix change records the discrepancy, the work and its verification
A fix change SHALL be named `fix-<cluster>-<suffix>`, the suffix being the last eight characters of the thread ID. Its `proposal.md` SHALL say `Origin: evolution` under its title and describe the discrepancy (the cluster, its image hash and members with case, capture, change core, differing pixels and OCR text), the hypothesis with its claim, mechanism, cited locations, evidence and confidence, the challenge's outcome and the check's observations. Its `tasks.md` SHALL list every subtask as a checked task with its files, its blockers and the record that implemented it. Its `verification.md` SHALL list the narrow check and each widening level with its run folder, execution outcome (capture status, coverage, failures) apart from its visual result (rows passed and failed, and the attribution of each failing row). The change SHALL also hold `fix.json`, a record of the same facts that the workflow validates with a schema when it reads it; the markdown SHALL be rendered from that record.

#### Scenario: A promoted fix with two subtasks
- **WHEN** an attempt with two subtasks, the second blocked by the first, is promoted
- **THEN** its fix change's `tasks.md` lists both as checked tasks, the second naming the first as its blocker, and `fix.json` lists both with their records and files

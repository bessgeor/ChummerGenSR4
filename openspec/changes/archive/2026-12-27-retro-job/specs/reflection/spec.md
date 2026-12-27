## ADDED Requirements

### Requirement: A job kind looks back on its runs
`npm run retro -- run --job <kind>` SHALL run one model job that reads the counted runs of a job kind since its last retro and what followed them, and answers with findings or with nothing. It SHALL store the answer with the runs it covers, and SHALL change nothing else.

#### Scenario: A second retro
- **WHEN** a job kind had a retro and three more of its runs count since
- **THEN** the next retro covers these three and the runs that had not ended at the last one

#### Scenario: Nothing new
- **WHEN** no run counts since the last retro
- **THEN** the command ends with a setup error and runs no model

### Requirement: A finding names its evidence and one exit
A finding SHALL name the runs that show it with a reason for each, say how far it holds, and go to one exit: tuning, an eval case or tooling debt. An answer that names a run the job was not shown, or tuning for a job kind that no eval measures, SHALL be refused.

#### Scenario: An invented run
- **WHEN** a finding names a run that is not in the table
- **THEN** the answer is invalid and no retro is stored

### Requirement: A retro sees no subject that tuning is tested on
For the job kinds that evals measure, a retro SHALL be given only runs of the development half of their subjects, also where such a job only followed the run it reads.

#### Scenario: A hypothesis of the hidden half
- **WHEN** a retro of hypotheses runs and half of the runs are about hidden subjects
- **THEN** neither its table nor its copies hold anything of those runs

### Requirement: A trial does not count
A retro with another model, a time limit or other code to read SHALL be marked as a trial, and counts and later retros SHALL ignore it. With a time limit it SHALL see nothing that finished later.

#### Scenario: Runs from before a fix
- **WHEN** a trial is limited to the time before a fix
- **THEN** it sees neither later runs nor what became of work that ended later

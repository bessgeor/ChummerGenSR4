# reflection Specification

## Purpose
Every kind of model job looks back on its own runs and on what followed them, by numbers a person sets, so that what went wrong more than once is found without a person reading the logs.

## Requirements

### Requirement: Runs of a model job are counted for its retros
`npm run retro -- counts` SHALL say for every kind of model job how many runs of the harness's own work it has, how many count toward its next retro, and when that retro is due by the settings. It SHALL run no model and write nothing.

#### Scenario: Enough runs
- **WHEN** a job kind's first retro is after 5 runs and 5 of its runs count
- **THEN** the command says that a retro is due

### Requirement: A run counts once what follows from it has ended
A run SHALL count only when its thread concluded, or the work on the harness's own code it belongs to got an outcome that waits for nothing. A run whose work recorded no end SHALL count two days after it finished. Runs of evals, and runs that a usage limit or the machine ended, SHALL NOT count.

#### Scenario: A proposal that waits for a person
- **WHEN** a run belongs to a proposal whose pull request is still open
- **THEN** the run does not count, however old it is

#### Scenario: A thread that was cut off
- **WHEN** a thread stopped without its last document three days ago
- **THEN** its runs count

### Requirement: A job that changed starts its count again
A new version of a prompt in the code or a new model SHALL start the count of its job kind again. A tuning SHALL NOT.

#### Scenario: A tuned prompt
- **WHEN** a tuning goes live after 30 runs of a prompt version
- **THEN** the next run is the 31st that counts

### Requirement: The cost of model jobs is added up
`npm run retro -- costs` SHALL add up what the stored model jobs cost at API prices, by job kind, by block of work and by goal, of all time or of the last days it is asked for. It SHALL run no model, write nothing and ask nothing over the network.

#### Scenario: A fix with several jobs
- **WHEN** a repair and two reviews of one difference in one thread cost $1, $2 and $2
- **THEN** they are one block of the kind fix that cost $5

### Requirement: A missing cost is worked out from tokens
A cost that the provider reported SHALL be taken as it is. A job without one SHALL be priced by its tokens, its model and a price list, and the output SHALL say how much of the total was worked out. A job whose cost cannot be known SHALL be counted as such and SHALL NOT count as free.

#### Scenario: A job of the API
- **WHEN** a job of the API used a million tokens of plain input on a model that costs $4 for them
- **THEN** its cost is $4 and counts as worked out

#### Scenario: A model without a price
- **WHEN** the price list does not know a job's model
- **THEN** the sums leave the job out and the output says that its cost is not known

### Requirement: A job's cost belongs to the goal it worked for
The goal of a job SHALL be the one its thread worked on. The job's record SHALL name it, or null for none; for a record stored before that, it SHALL be read from the thread's outcome. While that goal waits for its coverage goal, the thread's discovery and the abilities built for its coverage SHALL belong to the coverage goal. The jobs that build a tool for a finding SHALL belong to the goal whose runs the finding names. Evals, tunings and repairs of the harness's own code SHALL belong to no goal.

#### Scenario: A discovery before the coverage is met
- **WHEN** a thread's goal waits for the goal `coverage` and its discovery writes a scenario
- **THEN** the scenario's cost belongs to `coverage`

#### Scenario: A thread that is still running
- **WHEN** a job of a thread toward `character-model` is recorded and the thread has no outcome yet
- **THEN** the job's cost belongs to `character-model`

#### Scenario: A tool for a goal
- **WHEN** the loop builds a tool for a finding about reviews of `character-model`
- **THEN** the cost of its plan, change and review belongs to `character-model`

### Requirement: A job kind looks back on its runs
`npm run retro -- run --job <kind>` SHALL run one model job that reads the counted runs of a job kind since its last retro and what followed them, and answers with findings or with nothing. It SHALL store the answer with the runs it covers, and SHALL change nothing else.

#### Scenario: A second retro
- **WHEN** a job kind had a retro and three more of its runs count since
- **THEN** the next retro covers these three and the runs that had not ended at the last one

#### Scenario: Nothing new
- **WHEN** no run counts since the last retro
- **THEN** the command ends with a setup error and runs no model

### Requirement: A finding names its evidence and one exit
A finding SHALL name the runs that show it with a reason for each, say how far it holds, name how its success is measured, and go to one exit: tuning, an eval case or tooling debt. An answer that names a run the job was not shown, or tuning for a job kind that no eval measures, SHALL be refused.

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

### Requirement: The loop starts the retros that are due
While a thread of a supervised loop runs and no work on an ability is due, the supervisor SHALL start a retro of a job kind that is due by the settings, one at a time. Of several kinds that are due it SHALL take the one whose last retro is the longest ago, a kind without one first. The limits, pause and end of the work beside the loop's threads SHALL hold for it. It SHALL NOT use the checkout's files other than to read them, nor the desktop.

#### Scenario: Two kinds are due
- **WHEN** reviews had a retro yesterday, repairs never had one, and both have enough new runs
- **THEN** the retro of repairs starts, and that of reviews once it ended

#### Scenario: Little room
- **WHEN** a retro is due and more than 60% of a weekly limit is used
- **THEN** none starts

### Requirement: A retro without an answer is not repeated at once
After a retro that ended without a valid answer or ran out of time, the loop SHALL NOT start one of the same job kind for a day. A retro that a usage limit, the machine or the end of the loop cut short SHALL stay due.

#### Scenario: An invalid answer
- **WHEN** the retro of reviews gave no valid answer an hour ago
- **THEN** no retro of reviews starts, and one of another kind that is due may

### Requirement: A retro is held against the present code
A retro SHALL be given the code of the program and of its capture and comparison tools as they are now, and SHALL be asked to leave out what that code has solved since the runs. A trial that is given other code SHALL read only that code.

#### Scenario: A problem that the capture tool solved
- **WHEN** older runs failed because of the clock and the capture tool shows a fixed time now
- **THEN** the retro can read that in the tool's code and does not name it as open

### Requirement: Kinds of task look back, too
The harness SHALL count the ended tasks of four kinds and give each kind retros by its own numbers: a fix of one difference in one thread, a goal step, a discovery, and a change of the harness's own code. A task SHALL count once: when one of its jobs has ended by the rule for runs and none of them waits for something, or two days after its last job. It SHALL NOT count when every one of its jobs was cut short. A new prompt version or model SHALL NOT start the count of a kind of task again.

#### Scenario: A difference repaired twice
- **WHEN** a thread diagnosed one difference, repaired it twice and reviewed both repairs, and has concluded
- **THEN** these jobs are one fix that counts

#### Scenario: An open proposal
- **WHEN** the pull request of an ability is still open
- **THEN** that change of the harness does not count

### Requirement: A retro of tasks sees every job of a task together
A retro of a kind of task SHALL be given the new ended tasks since its last retro, each with its jobs in order, and some of them in full. A finding SHALL name the tasks that show it and go to an eval case or to tooling debt. Jobs about hidden subjects of tuning SHALL be left out, and the task SHALL say how many were.

#### Scenario: A hidden hypothesis
- **WHEN** a fix began with a hypothesis about a subject of the hidden half
- **THEN** the retro sees the repair and its review, and that one job is not shown

### Requirement: A goal looks back once it ended

Once threads of the machine met a goal, or gave it up because its steps would break met goals, the supervisor SHALL start a retro of that goal before the retros of the kinds of job and task, under the same limits, once for each such end. The retro SHALL be given the goal, one line for every task that worked for it up to the newest 400, numbers over all of them with what the goal's measure still found after each merged step, and some tasks in full. Jobs about hidden subjects of tuning SHALL be left out, and a task SHALL say how many were. A finding SHALL name the tasks that show it and go to an eval case or to tooling debt. A retro of a goal that has not ended SHALL be a trial.

#### Scenario: A goal is met

- **WHEN** a thread met a goal and jobs that worked for it are recorded
- **THEN** the loop starts one retro of the goal, and no second one

#### Scenario: A blocked goal is met later

- **WHEN** a goal had a retro after it was blocked, and is met after a person had it tried again
- **THEN** the loop looks back on the whole way once more

#### Scenario: A look in between

- **WHEN** a person asks for a retro of a goal that is still worked on
- **THEN** its findings are stored as a trial, and the retro after the goal's end still runs

### Requirement: A finding's measure shows its problem
The measure of a finding SHALL be a share or a mean over a field of the retro's table, with a target. The harness SHALL work out the value itself and refuse the answer when the table lacks the field, when the field or value belongs to one row only by its name, time or whole text, or when the target is reached by the table or by the runs the finding names. The value found SHALL be stored with the finding.

#### Scenario: A target that is reached already
- **WHEN** a finding asks for at most 20% rejected reviews and 10% of the table's are rejected
- **THEN** the answer is invalid and the job is told that the target is reached today

#### Scenario: A number that misses the problem
- **WHEN** none of the runs that a finding names has the value it wants to see less often
- **THEN** the answer is invalid

### Requirement: Later work decides whether a finding is solved
A finding SHALL count as solved only while the newest runs or tasks since its retro reach the target, over as many as the retro's table had, at least 5 and at most 40. Until there are that many it SHALL count as waiting. A goal that ended has no later tasks, so for a retro of a goal the later ones SHALL be the ended tasks that worked for any goal since. The next retro of the same kind and `npm run retro -- findings` SHALL say where each finding stands.

#### Scenario: Merged, but no better
- **WHEN** a finding's proposal is merged and the later runs still miss its target
- **THEN** the finding is not reached, and the next retro of that kind reads so

#### Scenario: Too few runs since
- **WHEN** a finding came from 20 runs and 7 have ended since
- **THEN** it waits for later work

### Requirement: Missing tools are built as a part of a goal
With self-repair on, and when no ability is due, the loop SHALL build what a finding of kind tooling debt asks for beside its threads, when the finding is of the last retro of its kind, its target is not reached and the runs it names worked for a goal that is approved and not met. The goal's own work SHALL go on meanwhile. The result SHALL be a pull request under the rules for proposals, which the loop does not merge, and at most one SHALL be open at a time. It SHALL be made from the newest commit of the default branch, also when the running program is older. It SHALL NOT start while that commit changes the packages the program needs, or while the program in the checkout differs from what the checkout last took from the default branch.

#### Scenario: A finding about a running goal
- **WHEN** the last retro of reviews found that reviews of the goal's steps repeat an objection
- **THEN** the loop opens a pull request that names the goal, the finding and its target

#### Scenario: A finding about a goal that is met
- **WHEN** the runs that a finding names worked for a goal that is met
- **THEN** nothing is built for it

#### Scenario: The default branch is newer
- **WHEN** the harness was merged to since the running thread started, and a tool is due
- **THEN** it is made from the merged code, and the checkout stays as it is

#### Scenario: A finding the code has solved
- **WHEN** the plan shows that the present code already does what the finding asks for
- **THEN** the finding is recorded as solved with the reason, and no change is written

### Requirement: Work after the merge decides whether a tool helped
Only runs or tasks that started after the tool's merge was taken in SHALL count toward the target of its finding. When they miss it, or when the pull request was closed without a merge, the loop SHALL try at most once more and tell the new plan what was tried and why it ended. A try that answered several findings SHALL count for each of them, but a finding that no tool was built for by itself SHALL still get one.

#### Scenario: A tool that did not help
- **WHEN** a tool is merged and enough later runs still miss the target
- **THEN** the loop starts a second try, and after that none

#### Scenario: Only joined so far
- **WHEN** two shared tools that a finding was joined to were closed without a merge
- **THEN** the finding is still due for a tool of its own

### Requirement: Findings left to a person are named
`npm run retro -- findings` SHALL say of each open finding of kind tooling debt, of the last retro of its kind, that it is left to a person when the runs it names worked for no goal or for one that is met or not approved, with that reason.

#### Scenario: Runs from before goals
- **WHEN** the runs of a finding worked for no goal
- **THEN** the command says that the finding is left to a person because of that

#### Scenario: A finding whose turn comes
- **WHEN** the runs of an open finding worked for a goal that is approved and not met
- **THEN** the command does not call it left to a person

### Requirement: The loop revises its open proposals of tools
While the pull request of a tool is open and its branch holds what the loop pushed, the loop SHALL revise it beside its threads, before it builds another tool, when CI's `gate` failed on it or a member of the repository wrote under it. What a revision is told, starts from and has to keep, and how often it is made, SHALL be as for an ability, but for the trial and the window tests, which a tool has none of. It SHALL keep the tool's plan, pass the rules for proposals, the review and the checks, and be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. One that changes nothing SHALL leave the pull request as it is.

#### Scenario: A reviewer names a flaw
- **WHEN** a member of the repository comments on the open pull request of a tool
- **THEN** the loop's developer and reviewer are given the comment, and a commit that answers it is pushed to the same pull request

#### Scenario: The comment was answered
- **WHEN** a revision for a comment was pushed, or changed nothing, and nobody wrote since
- **THEN** no further revision starts for that comment

#### Scenario: A push that failed
- **WHEN** a revision was made and GitHub could not be reached
- **THEN** it is pushed later without new work

### Requirement: One tool answers findings of the same problem
The plan of a tool SHALL be shown the other open findings about work for the same goal, and SHALL name those that its change answers because they have the same cause. The loop SHALL refuse a plan that names any other finding. The named findings SHALL be shown to the developer and the reviewer and in the pull request, and nothing else SHALL be built for them while it is open. Each SHALL be held against its own measure.

#### Scenario: The same problem seen twice
- **WHEN** the retros of discoveries and of scenarios both found that the reason of a failed plan is lost
- **THEN** one pull request names both findings with their measures

#### Scenario: Helped only one
- **WHEN** later work reaches the target of one joined finding and misses that of the other
- **THEN** the first is solved and the other is due again

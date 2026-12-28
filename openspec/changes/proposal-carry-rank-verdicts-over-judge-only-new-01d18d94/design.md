# Design

The plan it was written from:

```text
Add workflow/src/discovery/rank-verdicts.ts. It defines the document of
out/discovery/rank-verdicts.json: { schemaVersion: 1, verdicts: Record<target ID, { key (64 hex
digits), ranking { targetId, score, feasibility, case, reason }, recordId, thread, judgedUtc }> },
one verdict per target, the latest. Export: rankVerdictPaths(folders: Pick<DiscoveryPaths, 'root'>)
giving the file and a lock file beside it, built with join from folders.root; readRankVerdicts(file)
(a missing file is an empty document; one that cannot be read or breaks the schema is a SetupError
that names the file and says deleting it costs one full rank); recordRankVerdicts(paths, verdicts)
which, under acquireExclusiveLock with a wait of 5 s, reads the file, replaces the entries of the
given targets and writes it through a temporary file and a rename with its targets in key order, as
attempts.ts does; rankVerdictKeys(context: RankContext, basis: { promptVersion, agent: { provider,
model, effort } }) returning a key per target of the context; carriedVerdicts(context, keys,
document); and mergedRankings(judged, carried), sorted by target ID.
The key of a target is sha256Text(canonicalJson(...)) over: a key version 1, basis.promptVersion,
basis.agent, planActionTypes, context.sourceSha256, context.source.identity, context.tabTexts,
context.vocabulary.sha256, context.fixtures, the target itself, context.attempts[target.id] or an
empty list, and the entries of context.priors whose target is this target. Leave out baselineThread,
source.commit, source.candidate and everything about other targets, so the key is the same in a
later thread while nothing the verdict depends on changed. carriedVerdicts returns, by target ID,
the stored verdict of each target of the context whose stored key equals its key, whose
ranking.targetId is the target's ID and for which validateRank({ rankings: [ranking] }, { targets:
[target], fixtures: context.fixtures }) is empty, each with the target's attempts from the context.
In workflow/src/discovery/discovery-state.ts add the type CarriedVerdict { ranking: Ranking,
recordId: string, judgedUtc: string, attempts: readonly Attempt[] } and two optional fields of
Prepared: carried (Record<target ID, CarriedVerdict>, absent when none holds) and rankKeys (the key
of each target of the sealed rank context). Both are optional so that stored checkpoints stay
readable; a thread prepared before behaves as today. In workflow/src/discovery/discovery-context.ts
remove .min(1) from RankContextSchema.targets and say in its comment that the context holds the
targets the job is to judge, none when every verdict was carried over; do not change
contextSchemaVersion.
In DiscoveryService.prepare (discovery-service.ts): read the verdicts file where the attempts are
read, before the tools are built. Seal the rank context with all ranked targets as today, then
compute rankVerdictKeys from the sealed context with promptVersion
tunedPromptVersion(rankPromptVersion, dispatchedTuningOf(options.tuning, 'rank')) and the provider,
model and effort of options.agents.jobs.rank, and carriedVerdicts from the document. When any
verdict is carried, seal folders.rank again with the same input but only the targets without a
carried verdict, only their attempts and only the priors whose target is one of them, and log how
many targets keep their verdict and how many are judged. Return rankContext with the hash of the
context that stays in folders.rank, rankKeys for its targets only, and carried when it is not empty.
The path with no ranked target (rankContext null) stays as it is.
In DiscoveryService.rank: after reading the sealed context, merge with the carried verdicts whatever
answers: when aheadRank gives a rank, return it with output.rankings = mergedRankings(its rankings,
carried); else when the context has no target, return without a job { status: 'done', answer: {
recordId: the recordId of the carried verdict with the latest judgedUtc, provider, model and effort
of options.agents.jobs.rank, output: { rankings: the carried rankings } }, waiting: null, failure:
null, records: [] } with chargedMs 0; else run the job exactly as today on the sealed context and,
when its state has an answer, replace output.rankings by the merged list. The eval record keeps the
job's own output. In DiscoveryService.select, take the attempts from the sealed context plus each
carried verdict's attempts, for selectableRankings and for the scenario contexts.
In workflow/src/discovery/scenario-run.ts, register: (a) the first provenance record of an admitted
scenario is prepared.carried?.[job.targetId]?.recordId, else state.rankJob.answer.recordId; (b)
after the attempts are written, when prepared.rankKeys and a rank answer exist, call
recordRankVerdicts with, for each target in rankKeys, its key, its ranking from
state.rankJob.answer.output.rankings, recordId state.rankJob.answer.recordId, the thread ID and the
register time; running register again must write the same; (c) in label, set the rank record's label
only when state.rankJob.records includes the answer's recordId, and compute its outcome only from
the scenarios whose target is not in prepared.carried. A thread that writes ahead never registers
and so records nothing; do not record at rank, select or validate.
In workflow/src/evals/discovery-dataset.ts, goldOf: for a rank record count only the scenarios whose
subject.id is a targetId of the record's own output.rankings. In
workflow/src/tuning/auto-dataset.ts, measurableRecords for 'rank': a record counts when a scenario
of its thread that ran (proven or not-proven) has a target the record's output ranks. For records
that ranked every target both give what they gave before.
Do not change prompts.ts, job-schemas.ts, validation.ts, ahead.ts, any existing test or AGENTS.md.
Write the text for the specs in the proposal's own OpenSpec change
(specs/interaction-discovery/spec.md): the requirement 'A rank job orders the targets with archived
fixes as priors' gains that a target whose stored verdict has the same key is not judged again, what
the key covers, that verdicts are recorded by the register step in out/discovery/rank-verdicts.json,
and that a discovery with nothing to judge runs no rank job; with scenarios for a target attempted
since, an unchanged discovery and a changed fixture. Run npm run workflow:typecheck and npm run
workflow:test; discovery-ahead.test.ts, discovery-attempts.test.ts, discovery-graph.test.ts,
eval-discovery.test.ts and tuning-auto-kinds.test.ts must pass unchanged.
```

Its reason:

```text
A store of verdicts per target, keyed by what the rank job sees for that target, lets prepare seal a
rank context with only the targets whose key has no stored verdict; the rank job then writes
verdicts for those alone (about the 5 to 10 targets attempted in the last discovery, or no job at
all), and the carried verdicts are merged before selection. The output tokens fall because fewer
targets are judged, not because anything is counted differently. The prompt rank-v7 and validateRank
stay as they are, since the job's context is only narrower, as with --target; so no certificate,
tuning or pinned prompt test is touched. Verdicts are recorded in the register step, beside the
attempts, and not at rank time: the existing test 'work cut short goes on where it stopped' in
discovery-ahead.test.ts expects two ahead threads cut short on the same source to rank each. The
file lies under out/discovery/, not beside attempts.json, so the existing tests that run a later
discovery with a new output folder still see a full rank. It needs files outside a repair's list
(scenario-run.ts, evals, tuning, a new file), so it is a proposal. Effect neutral: a rank record
that judged only some targets is labelled, counted as measurable and given gold only from scenarios
of targets it ranked, and records that ranked everything are treated as before. Limits: the first
discovery after the merge still judges everything once, and so does the first after any change of
the app's source, since the key holds the source hash as the finding asks. The key also holds the
vocabulary's hash and the tab texts; I could not check from the evidence that they stay the same
between threads, though by their construction (source, scope, language file, and tab texts already
in the designer or language file) they should; if they do not, nothing carries over and the measure
will not move. Nothing was run here: the plan and the test come from reading the source and the
existing tests. AGENTS.md's sentence 'One rank job ranks every target' is a person's to update.
```

What its tests show:

```text
New file workflow/tests/rank-verdicts.test.ts, built on the existing helpers of
workflow/tests/discovery-harness.ts (discoveryHarness, formTree, fixtureCase, alphaCharacter,
threadOf) and existing exports only (getRecord, measurableRecords, node:fs, node:path,
node:assert/strict, node:test). The fake reply for a rank job reads context.json from
job.workspace.folder, notes the target IDs it was asked, and ranks exactly those; each test runs
several discoveries on one harness, so they share the output folder, and reads the later
discovery.json from the thread named in the lines logged since the run before. Test 1, 'a later
discovery judges only the target attempted since': trees that never show the Skills page, targets 1;
run 1 is asked both targets and tries frmCreate/tabRanks without proof; run 2 must be asked only
frmCreate/tabRanks (on the source as it was it is asked both, which is the failure), selects the
untried frmCreate.tabAllPages#selection, and its discovery.json lists both rankings with the
selection target's reason from run 1; run 2's rank record is labelled untested and
measurableRecords(store, 'rank') holds run 1's rank record only; run 3 is asked only the selection
target. Test 2, 'a discovery with nothing new to judge runs no rank job, and a changed fixture has
everything judged again': the rank calls both targets infeasible; after run 2 the count of rank
calls is still 1 (2 on the source as it was), run 2 exits 0 with rank status done, no records of its
own, both rankings and both targets listed as infeasible; then the character file is rewritten with
another karma value and run 3 is asked both targets again. No path is written out: every path is
joined from harness.root or harness.out.
```

# Carry rank verdicts over; judge only new, changed or tried targets

Origin: evolution

## Why

A retro of the loop's work for the goal coverage found something missing:

```text
The rank job must judge every target in its context and gets no verdicts from earlier ranks. Each
run therefore searches the same source and fixtures again and writes a score, case and reason for
hundreds of targets, of which selection takes a handful. The next discovery throws the rest away.
The tested candidate had the same hash in all eight runs shown in full (r1 to r16). Lasting
verdicts, such as a menu that is never shown or a tab that build mode always removes, are worked out
again each time. Where verdicts do change without a new source, it is often noise: one plain text
box target of the build form scored 0.85, 0.42, 0.5, 0.25 and 0.6 in r1, r2, r3, r10 and r16. The
current code reuses a rank only when it was written ahead for the same discovery thread (ahead.ts),
so this is not solved.

Cause: DiscoveryService.prepare (workflow/src/discovery/discovery-service.ts) seals every open
target into the rank context, and DiscoveryService.rank runs one rank job over all of them. Nothing
keeps a verdict after its thread: the only reuse is aheadRank (ahead.ts), which takes a rank written
ahead for the same discovery thread. So each discovery writes a score, case and reason for every
target again (137 verdicts and 24380 output tokens in r35 for 10 selected targets), although the
source hash, the fixtures, the target and its attempts were the same as in the discovery before for
all but the few targets tried since.

Solved when: mean outputTokens: 41818.9143 when found, target at most 8000
```

## What Changes

```text
The loop now carries rank verdicts over between discoveries, so the rank job judges only targets
that are new, changed or tried since.

**Code**
- New `workflow/src/discovery/rank-verdicts.ts` keeps one verdict per target in
`out/discovery/rank-verdicts.json`. Each has a key over what the rank job sees of that target.
- `prepare` seals a rank context with only the targets that have no matching verdict.
- `rank` merges the carried verdicts into the answer, and runs no job when there is nothing to
judge.
- `select` uses the carried targets' attempts.
- The register step records the verdicts. Admitted scenarios name the rank record that judged their
target.
- A rank record is labelled, counted as measurable and given gold only by targets it ranked.
- A rank written ahead drops the verdicts its writer carried over, and its own verdicts are stored
under the writer's keys.
- `RankContextSchema` now allows no targets. The new prepared fields are optional, so stored
checkpoints stay readable.

**Tests**
- `workflow/tests/rank-verdicts.test.ts` covers judging only the tried target, running no job when
nothing changed, and judging everything again after a fixture change.
- This round adds a case for a rank written ahead together with carried verdicts.

**Spec text**
The proposal now restates every changed requirement in full, with its scenarios, under `## MODIFIED
Requirements`:
- **`interaction-discovery`:** the rank requirement, "The scenario registry keeps proven scenarios
and findings" and "Scenarios can be written ahead".
- **`bounded-self-tuning`:** "New hypothesis records trigger a tuning".
- **`agent-evaluation`:** "Rank and scenario jobs are evaluated".

I also corrected one sentence in the rank requirement. A discovery with nothing to judge that took a
rank written ahead keeps that rank's record, not the latest carried one.

**Effect:** neutral.

**Limits**
- The first discovery after the merge, and the first after any app source change, still judges every
target.
- The sentence "One rank job ranks every target" in `AGENTS.md` is left for a person to update.
```

## Capabilities

- `agent-evaluation`: see `specs/agent-evaluation/spec.md`.
- `bounded-self-tuning`: see `specs/bounded-self-tuning/spec.md`.
- `interaction-discovery`: see `specs/interaction-discovery/spec.md`.

## Impact

- `workflow/src/discovery/ahead.ts`
- `workflow/src/discovery/discovery-context.ts`
- `workflow/src/discovery/discovery-service.ts`
- `workflow/src/discovery/discovery-state.ts`
- `workflow/src/discovery/rank-verdicts.ts`
- `workflow/src/discovery/scenario-run.ts`
- `workflow/src/evals/discovery-dataset.ts`
- `workflow/src/tuning/auto-dataset.ts`
- `workflow/tests/rank-verdicts.test.ts`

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
**The whole change:** the loop carries rank verdicts over between discoveries, so the rank job
judges only targets that are new, changed, tried since, or `infeasible`.

- `rank-verdicts.ts` (new) keeps the latest verdict per target in
`out/discovery/rank-verdicts.json`, keyed by what the rank job sees of that target.
- `prepare` seals a rank context without the targets whose `feasible` or `uncertain` verdict still
holds. `rank` merges those verdicts into the answer, and runs no job when nothing is left to judge.
- `select` uses the carried targets' attempts. The register step records the verdicts, and admitted
scenarios name the rank record that judged their target.
- A rank record is labelled, counted as measurable and given gold only by the targets it ranked.
- A rank written ahead drops the verdicts its writer carried over, and its own verdicts are stored
under the writer's keys.
- `RankContextSchema` allows no targets. The new prepared fields are optional, so stored checkpoints
stay readable.

**This revision**
- Removed the exception that carried `infeasible` verdicts once when nothing else was to be judged,
along with the `takenWithoutJob` field and its marking.
- Added a case: with nothing changed, only the `infeasible` target is asked again. When it turns
`feasible`, it is reported as left to try, so the loop goes on.
- Updated the `interaction-discovery` spec text: the carry-once rule and the "A second unchanged
discovery" scenario are gone, and "An unchanged infeasible target" replaces them.

**Effect and cost:** held `feasible` and `uncertain` targets still count as left to try while
untried, and are judged again once tried. From the review's r35 figures (27 `infeasible` of 137
verdicts, 24,380 output tokens), a discovery judging those plus about 10 tried targets would write
about 6,600 tokens, under the 8,000 target. That is an estimate, not a measurement. The first
discovery after the merge, or after an app source change, still judges every target.

The sentence "One rank job ranks every target" in `AGENTS.md` is still for a person to update.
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

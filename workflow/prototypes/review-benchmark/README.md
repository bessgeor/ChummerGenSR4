# Our reviewer on a public review benchmark (prototype, not part of the harness)

20 of the 50 pull requests of Martian's [Code Review Bench](https://github.com/withmartian/code-review-benchmark), 4 of each
project, drawn at random (Python `random.seed(20261227)`). `data.json` holds their human-checked problems, the published findings
of Claude Code (March 2026, from Martian's data) and those of a plain Claude Opus 5.5 prompt (October 2026, default effort, first
run, from [ironbee-ai/code-review-benchmarks](https://github.com/ironbee-ai/code-review-benchmarks)). Claude Code has no list
where its published review was of another pull request.

Both sources are MIT licensed: Copyright (c) 2025 Martian (withmartian.com); ironbee-ai/code-review-benchmarks, see its LICENSE.

`run.mts` runs the goal reviewer on them, without what is only about Chummer in its prompt, and judges all three lists with one
judge. It writes only to the work folder.

## Result, December 27, 2026

One run each, the same judge (Opus 5.5) for all lists. It agrees with Martian's published Opus 5.5 verdicts on 62 of 63 problems.

| Reviewer | Known problems found | Critical and high ones | Findings that match one |
|---|---|---|---|
| Ours (Opus 5.6, high) | 36 of 72 | 20 of 29 | 35 of 130 |
| Plain Opus 5.5 prompt, published | 44 of 72 | 24 of 29 | 46 of 118 |
| Claude Code of March 2026, published, 18 pull requests | 27 of 63 | 12 of 23 | 28 of 65 |
| Ours on those 18 | 30 of 63 | 16 of 23 | 29 of 113 |

Ours against Claude Code: +5 points, 95% interval -9 to +19 (resampled by pull request). Ours against the plain prompt: -11 points,
-23 to 0. A finding that matches nothing is not thereby wrong: the list of known problems is incomplete. In two pull requests our
reviewer described a known problem in its summary and approved anyway. Reviews cost $16.36, the judge $1.38, at API prices.

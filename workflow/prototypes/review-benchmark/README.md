# Our reviewer on a public review benchmark (prototype, not part of the harness)

20 of the 50 pull requests of Martian's [Code Review Bench](https://github.com/withmartian/code-review-benchmark), 4 of each
project, drawn at random (Python `random.seed(20261227)`). `data.json` holds their human-checked problems, the published findings
of Claude Code (March 2026, from Martian's data) and those of a plain Claude Opus 5.5 prompt (October 2026, default effort, first
run, from [ironbee-ai/code-review-benchmarks](https://github.com/ironbee-ai/code-review-benchmarks)). Claude Code has no list
where its published review was of another pull request.

Both sources are MIT licensed: Copyright (c) 2025 Martian (withmartian.com); ironbee-ai/code-review-benchmarks, see its LICENSE.

`run.mts` runs the goal reviewer on them, without what is only about Chummer in its prompt, and judges all three lists with one
judge. It writes only to the work folder.

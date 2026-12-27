# Design

## Decisions

- **A part of the goal, not a goal file.** A tool's success is a number over later runs of the goal's own jobs. If the goal waited for that number, both would wait for each other. So the goal goes on, the tool is built beside its threads, and the finding keeps the measure.
- **No approval of single findings.** The person approved the goal. What the loop makes for it is judged where its other changes to judging code are: in the pull request, by whoever reviews proposals.
- **Always a proposal.** Most findings are about prompts and the order of checks, which judge the loop's work. One way for all is simpler than two, and the loop gets no new right to merge.
- **The plan may refuse the finding.** The finding is another model's word and may be outdated, so the plan first checks it against the present code. `solved`, `out_of_reach` and `gave_up` end the work on it until a later retro names the problem again.
- **Only the last retro of a kind counts.** It read what the earlier ones found and where that stands, and names again what is still open.
- **Runs that started before the merge don't count** toward the target, because they ran without the tool.
- **Twice at most** for a finding. Tries that the machine or an interruption ended don't count, and three of those a day end the work until the next day.
- **One open tool at a time**, and it holds up neither abilities nor retros. The review sees one change at a time, and the number says which change helped.
- **The number can be cheated.** The planner and the reviewer are told to refuse a change that only alters what is measured or recorded, and the pull request asks its reviewer to look for that. No program checks it.

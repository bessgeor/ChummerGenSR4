# Design

## Decisions

- **The plan decides what belongs together,** because it reads the source and the findings. Comparing titles or measures by program would miss that three findings with three measures are one problem.
- **It only names findings it is shown,** which a program checks: open ones about work for the same goal. In doubt it leaves one out, since a wrong join costs more than a second plan, which can answer that the code has solved it.
- **Only a change joins findings.** When the plan ends with "solved" or "out of reach", the others keep their turn, so one wrong answer closes one finding.
- **Each finding keeps its own measure.** A shared tool that helped one and not the other leaves the other open.
- **A shared try counts for each finding it named, but one try is always left for a tool of its own.** Not counting it would allow two tries for each of several findings of one problem; counting it fully would let one wrong join use up a finding's chances.
- **The joined findings are kept with the tool's evidence,** because a revision reads only that. Tools from before this change have none and stay readable.

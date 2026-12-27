# Design

- **Open findings are data.** They were a class inside the self-repair. Now they are a value beside the change's state and three functions, so a loop that stores its state between two jobs can use them too.
- **One optional rule.** `RoundRules.findings` names the steps of a round in their order, the steps that check several things, and what every round has to answer. A step that refuses a change shows that those before it passed. Without the rule the last finding counts, as before.
- **The order fits the block already.** The program's rules and the generated code are its `check` before the review; the checks and the use in the real app come after the approval, as the goal loop's proofs do.
- **Two ends stay the loop's own.** A developer who is stuck and a review that fails end the work with the words its records have today, since a later revision's prompt quotes them.
- **`change` became five short methods**, one for each step, in place of one of a hundred lines.

# Design

- **GSD Path's instructions, not a copy.** Each prompt points to the package's role and template. What is ours stands
  under `LOCAL RULES`: a job runs no command, asks no person itself, and leaves the state to the harness.
- **One graph for the phases** (`<thread>/intent`). It shares its jobs, waiting and checkpoints with the planning
  (`phase-graph.ts`, taken out of `plan-loop.ts`, whose behaviour stays). GSD Path's state says which phase is done, so a
  phase that ended just before a stop is not repeated.
- **Only a job's own file is taken** from its copy of the project. Jobs run side by side, and each copy also holds the
  others' files as they were before.
- **The harness writes `RESEARCH.md`.** It is a table with a strict form. The defining job only names which dimensions
  (domain, stack, pitfalls, similar) answer each open question, and a dimension without a question gets no job.
- **Questions to a person** come from define and decide, at most five at once, each with possible answers. The graph waits
  until all have an answer. A job that asks only what was answered is sent back.
- **The approval comes later than GSD Path thinks.** GSD Path names the milestone only with the event `milestone intent
  approved` at the end of define. The harness uses that event, and compares the person's approval, given after decide,
  before it plans.
- **Web access** is a field of a job (`web`), off unless set. The Claude CLI gets `WebSearch` and `WebFetch`, Codex its
  search. The adapter for the Claude API has no such tools and leaves the job to the CLI. What a job looks up leaves the
  machine, so the prompt forbids code and names of the project in it. That is an instruction, not a lock.
- **Models:** Sonnet inspects, Fable defines and decides, Opus researches. A profile can change each.

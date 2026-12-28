# Design

- What speaks against a pull request, how often it is answered and where an unfinished revision goes on are shared with abilities (`ability-revision.ts`); both histories store the same shape of revision. It is optional in `tools.json`, so tools that are open already can be revised.
- A revision keeps the plan, with its declared effect. The reviewer still holds the change against that effect. When a comment can only be answered by another plan, no change passes, the pull request stays as it is, and a person closes it with a comment.
- It starts from the merge base of the pull request and the default branch, as CI tests the merge with the newest one anyway.
- The parts of the prompts about revisions are now shared, with their words unchanged, so the version of the abilities' prompts stays.

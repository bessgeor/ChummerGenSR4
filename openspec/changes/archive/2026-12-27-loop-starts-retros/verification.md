# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `due-retro.test.ts`, with made-up records and a scripted agent: which job kind is due and which goes first; a kind whose new runs are all hidden; the day's wait after a retro without an answer, and none after one that was cut short; a retro as the loop runs it, from a store on disk, after which none is due.
- `retro-job`, `retro-counts`, `beside-round`, `discovery-ahead`, `app-names` and `project-root` tests pass, and those of the agents except the one that needs Windows. The full suite runs in CI on Windows.
- The choice of the model rests on a trial on the owner's records: four retros by Claude Fable and four by Claude Opus over the same runs from before two known fixes. Each of the eight named the problem of pull request 186, none the one of pull request 158. The causes in the code that they named were there. A ninth, by Claude Opus over 13 repairs, named four problems, of which three are still open and one was fixed since in code the retro is not shown. The median cost of the first eight was $3.03.
- Not verified live: a retro that the loop started. The composition in `loop-main.ts` is only type-checked.

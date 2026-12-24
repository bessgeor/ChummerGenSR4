# Design

## Decisions

- **No list of missing abilities anywhere.** The prompts name no ability and no control. The gap comes from `coverage.json`, so what is found is the loop's own finding.
- **The supervisor does the work.** The loop's process holds the program in memory and the lock of the run. It ends between two threads with a status of its own (4) while the loop stays `running`; the supervisor works, may update the checkout, and resumes it in a new process. A resumed loop repeats `start_thread`, so no thread is lost.
- **Always a proposal.** An ability decides which items count as reached, so it judges the loop's work.
- **Tried in the real app before anybody reviews it.** Unit tests with fakes would pass for an ability that does nothing on a real window. The trial runs the changed tool on both apps; the original app has to look different after the ability was used. The unchanged tool must not pass the same trial, as a new test must fail without its change. Whether the rebuilt app looks the same is not asked: a difference there may be a real one, and the pull request names it.
- **On the loop's lanes.** The trial takes a desktop lane of this machine, where the changed tool gets no key and a time limit, under the loop's control file, and also waits while the loop itself is paused, so whatever pauses them while a person uses the machine holds it too.
- **The program generates the contracts' code**, not the job, so the schemas are what a reviewer reads.
- **Existing tests may be adjusted, not weakened.** Some say that an action does not exist, and fakes implement the interfaces that grow. The check reads the cases of the whole file before and after, without comments: each has to be there under its name, with at least its assertions and rows of data, no new condition, catch, early return or skip. A changed expected value or a weaker assertion still passes it; that is what the review and the person who merges look at.
- **Limits.** One try follows a thread, three a day, three a week for the same items, so that a gap it cannot close does not eat the budget.

## Risks

- The commit of a proposal runs on the owner's machine before a person read it, after a review by another model and a check of its lines, as repairs do already.
- That a trial raises nothing unsafe in the app, and that the difference comes from the ability alone, is the reviewer's judgement: the program cannot know what a new action does.
- A trial shows that something happened in the original app, not that it was the right thing.
- With `--self-repair` the loop now also takes newer program code in when an ability is due, not only after a failure.
- A repair's proposal and an ability's can be open at once, when the loop fails while the ability waits.

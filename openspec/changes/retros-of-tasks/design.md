# Design

## Decisions

- **A task is found from the job records.** The jobs of a fix and of a goal step share the thread and the subject, those of a discovery and of a change of the harness the thread. Scenarios written ahead belong to the discovery they were written for. Nothing new is stored while the harness works.
- **A task counts once it has ended,** by the same rule as a run: its thread concluded or its work on the harness has an outcome that waits for nothing, else two days after its last job. A task in which every job was cut short does not count.
- **A new prompt does not start the count again.** A task has jobs of several kinds, and one of their prompts changes often, so a count that starts again would seldom reach its number. The retro reads the present code and is asked to leave out what it has solved.
- **One job kind, one answer.** The model job stays `retro`; only what is put in its folder and the words for it differ. A finding names tasks as it names runs.
- **Hidden subjects stay hidden.** A job of the hidden half is left out of its task, in the table and in the copies. The task says how many were, so that a gap does not look like a job that never ran.
- **No tuning from tasks.** A tuning belongs to one job's prompt, which has its own retro.
- **The table stays small.** It holds the newest tasks, 40 at most and no more than fit in 300 jobs. A job in it has its kind, status, time, cost and the short parts of its answer. A task in full has at most 12 jobs with their logs, failed and rejected ones first, then the costliest.
- **The retro of a goal** is a further topic with a table of its own, and can use the same job.
